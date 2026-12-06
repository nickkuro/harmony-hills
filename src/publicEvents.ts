import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  type ButtonInteraction,
  type Client,
  type GuildTextBasedChannel,
} from "discord.js";
import * as store from "./db/store.js";
import { discordTime, formatDuration } from "./shiftTime.js";
import { SHIFT_KIND_META, publicStart, shiftEnd, type ShiftRow } from "./types.js";

/**
 * The public face of an event.
 *
 * An event has two posts. The one in the events channel is for staff: it
 * carries the sign-up buttons, the head-count and the attendance control, and
 * what it is really asking is *are you working this*. This is the other one —
 * a plainer post in a channel the whole server can see, asking the only
 * question a guest has an answer to: **do you want telling when it starts.**
 *
 * They are kept separate rather than one post with more buttons on it because
 * they are read by different people for different reasons. A member of the
 * public should not be looking at a roster of who is rostered on, and staff
 * should not have to hunt for the sign-up buttons among a crowd of maybes.
 *
 * Only events get one, and only where a public channel has been set. With none
 * set, everything here is a no-op and events behave exactly as they did.
 */

export const INTEREST_PREFIX = "app:interest";

/** Colour of a public post, matching the event colour on the staff side. */
const PUBLIC_COLOUR = SHIFT_KIND_META.event.color;

/**
 * The announcement itself.
 *
 * No sign-up list and no names: the count is the only thing about who else is
 * coming that a public channel has any business showing, and it is there to
 * tell a reader the thing is real rather than to identify anybody.
 */
export function buildPublicEventEmbed(shift: ShiftRow): EmbedBuilder {
  const interested = store.countEventInterest(shift.id);
  // The public's own time, where workers arrive before them to set up.
  const startsAt = publicStart(shift);
  const endsAt = shiftEnd(shift);

  const embed = new EmbedBuilder()
    .setTitle(
      `${shift.state === "cancelled" ? "🚫 " : "🎪 "}${shift.title}`,
    )
    .setColor(shift.state === "cancelled" ? 0x6b7280 : PUBLIC_COLOUR);

  const details = [
    `**When:** ${discordTime(startsAt)} (${discordTime(startsAt, "R")})`,
    `**Until:** ${discordTime(endsAt, "t")} · ${formatDuration(Math.round((endsAt - startsAt) / 60_000))}`,
  ];
  if (shift.location) details.push(`**Where:** ${shift.location}`);

  /*
   * The banner goes above the description rather than above the details, which
   * is where the staff embed puts it. A guest reading this has one question —
   * is it still on — and burying the answer under a paragraph about cake is
   * how somebody turns up to a field nobody is standing in.
   */
  const banner =
    shift.state === "cancelled"
      ? "### This event has been called off."
      : shift.state === "completed"
        ? "### This event has now been held. Thank you to everyone who came."
        : null;

  embed.setDescription(
    [banner, shift.publicDescription, details.join("\n")].filter(Boolean).join("\n\n"),
  );

  if (shift.state === "scheduled") {
    embed.setFooter({
      text:
        interested === 0
          ? "Press Interested and you'll be reminded before it starts."
          : `${interested} interested · press the button and you'll be reminded before it starts.`,
    });
  }

  return embed;
}

export function buildPublicEventComponents(
  shift: ShiftRow,
): ActionRowBuilder<ButtonBuilder>[] {
  // Nothing left to be reminded about once it is off or over, so the button
  // comes away rather than sitting there taking presses that mean nothing.
  if (shift.state !== "scheduled") return [];

  const interested = store.countEventInterest(shift.id);

  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`${INTEREST_PREFIX}:${shift.id}`)
        .setLabel(interested === 0 ? "Interested" : `Interested (${interested})`)
        .setEmoji("🔔")
        .setStyle(ButtonStyle.Primary),
    ),
  ];
}

/**
 * Posts the public announcement, if there is anywhere to post it.
 *
 * Returns the shift with the post recorded on it, or unchanged where no public
 * channel is configured or the channel could not be posted to. Deliberately
 * never throws: the staff post is the one that matters, and an event must not
 * fail to be scheduled because a public channel has been deleted.
 */
export async function publishPublicEvent(
  client: Client,
  shift: ShiftRow,
): Promise<ShiftRow> {
  if (shift.kind !== "event") return shift;

  const config = store.getConfig(shift.guildId);
  const channelId = config.eventPublicChannelId;
  if (!channelId) return shift;

  try {
    const channel = await client.channels.fetch(channelId);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return shift;

    const message = await (channel as GuildTextBasedChannel).send({
      embeds: [buildPublicEventEmbed(shift)],
      components: buildPublicEventComponents(shift),
      // Nothing is pinged here. The staff post pings the roles that have to
      // turn up; this one is an invitation, and an invitation that pings a
      // whole server is an annoyance.
      allowedMentions: { parse: [] },
    });

    return (
      store.updateShift(shift.id, {
        publicChannelId: channel.id,
        publicMessageId: message.id,
      }) ?? shift
    );
  } catch (error) {
    console.error("[events] couldn't post the public announcement", error);
    return shift;
  }
}

/** Discord's codes for a message and a channel that are not there any more. */
const UNKNOWN_MESSAGE = 10008;
const UNKNOWN_CHANNEL = 10003;

/**
 * Re-renders the public post after a change — a new time, a cancellation, or
 * another person pressing Interested.
 *
 * A post that has genuinely been deleted forgets itself, so the announce
 * control comes back and staff can post a fresh one rather than pressing
 * against a message that isn't there. Only for those two codes: a rate limit
 * or an outage is Discord being briefly unavailable, and detaching a perfectly
 * good announcement over one is how a working post stops being updated for
 * good.
 */
export async function refreshPublicEvent(
  client: Client,
  shift: ShiftRow,
): Promise<boolean> {
  if (!shift.publicChannelId || !shift.publicMessageId) return true;

  try {
    const channel = await client.channels.fetch(shift.publicChannelId);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return false;

    // By its id, as the staff post is: a public channel the bot can post in
    // but not read back would otherwise keep the old time.
    await channel.messages.edit(shift.publicMessageId, {
      embeds: [buildPublicEventEmbed(shift)],
      components: buildPublicEventComponents(shift),
    });
    return true;
  } catch (error) {
    console.error("[events] couldn't refresh the public announcement", error);

    const code = (error as { code?: unknown }).code;
    if (code === UNKNOWN_MESSAGE || code === UNKNOWN_CHANNEL) {
      store.updateShift(shift.id, { publicChannelId: null, publicMessageId: null });
    }
    return false;
  }
}

/**
 * Handles the Interested button.
 *
 * Pressing it again takes the mark off, the same way the sign-up buttons work
 * on the staff post: the button somebody pressed to opt in is the obvious
 * thing to press to opt back out, and a second control saying "not any more"
 * would be one more thing in a channel that is meant to be uncluttered.
 *
 * The reply says what will actually happen — a direct message — because
 * somebody who has DMs closed should find that out now rather than by not
 * being reminded.
 */
export async function handleInterest(
  interaction: ButtonInteraction,
  shiftId: number,
): Promise<void> {
  const shift = store.getShift(shiftId);

  if (!shift || shift.kind !== "event") {
    await interaction.reply({
      content: "I can't find that event any more.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (shift.state !== "scheduled") {
    await interaction.reply({
      content:
        shift.state === "cancelled"
          ? "That event has been called off, so there's nothing left to remind you about."
          : "That event has already been held.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const interested = store.toggleEventInterest(shift.id, interaction.user.id);

  await interaction.deferUpdate();
  await refreshPublicEvent(interaction.client, shift);

  await interaction
    .followUp({
      content: interested
        ? [
            `You're down as interested in **${shift.title}**, ${discordTime(publicStart(shift), "R")}.`,
            "(( I'll send you a direct message before it starts. Press the button again if you change your mind. ))",
          ].join("\n")
        : `Taken you off the reminders for **${shift.title}**.`,
      flags: MessageFlags.Ephemeral,
    })
    .catch(() => undefined);
}
