import { recordDonationLink } from "./db/donationForms.js";
import { donorKeyFor } from "./ops/donationForms.js";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  ModalBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type MessageCreateOptions,
  type MessageEditOptions,
  type ModalSubmitInteraction,
} from "discord.js";
import * as store from "./db/store.js";
import { logAction } from "./audit.js";
import { createPaymentLink, isFleecaConfigured } from "./fleeca.js";
import { signingName } from "./characters.js";
import { formatMoney } from "./treasury.js";
import {
  WHAT_YOU_NEED,
  WORTH_KNOWING,
  howItWorks,
  opening,
} from "./donationInfo.js";
import type { GuildConfig } from "./types.js";

/**
 * Self-service donations.
 *
 * A panel anyone can see, with one button on it. Press it, say how much, and
 * the bot hands back a Fleeca payment link for exactly that amount — no
 * waiting for a member of staff to be awake, and no direct transfer arriving
 * unlabelled because somebody gave up waiting.
 *
 * The link is only ever shown to the person who asked for it. It is not
 * secret, but it is theirs: posting it in the channel would leave a link for a
 * particular amount lying around for the next reader to press.
 *
 * The wording comes from `donationInfo`, shared with `/help topic:Donating`.
 * The panel takes the short half — how it works, what you need, what to watch
 * for — and points at the help topic for the rest, because somebody standing
 * in a channel deciding whether to give does not need the tax form yet.
 */

export const DONATE_PREFIX = "app:donate";
export const DONATE_MODAL_PREFIX = "app:donamt";

/**
 * Bounds on what somebody can ask for.
 *
 * Not policy — the organisation's own rules about large gifts live in the help
 * topic. These only stop a typo becoming a link for eleven million dollars, or
 * for nothing at all.
 */
const MIN_AMOUNT = 1;
const MAX_AMOUNT = 10_000_000;

/**
 * How long one person waits between links.
 *
 * Every link is a call to Fleeca, and Fleeca allows ten requests a minute
 * across the whole bot — one of which the donation poller needs every minute
 * to notice money arriving. A public button with no cooldown is one bored
 * person away from starving the thing that records donations.
 */
const COOLDOWN_MS = 20_000;

/**
 * And a ceiling across everybody, for the same reason.
 *
 * Eight of Fleeca's ten, leaving the poller its one a minute and a little
 * room. Deliberately generous: the per-user cooldown is what stops one person
 * abusing this, so reaching eight takes eight different people, which is
 * either a fundraiser going well or a raid. Turning away the eighth donor for
 * a minute is the cheaper mistake of the two available.
 */
const GUILD_LIMIT = 8;
const GUILD_WINDOW_MS = 60_000;

const lastAsked = new Map<string, number>();
const recentAsks: number[] = [];

/**
 * Whether this person may ask for a link right now, and if not, why not.
 *
 * In memory rather than in the database on purpose: a restart clearing every
 * cooldown is the right outcome. The worst case is somebody gets a second link
 * a few seconds early, and the alternative is a table that grows forever to
 * record something that stops mattering after twenty seconds.
 */
export function rateLimit(userId: string): string | null {
  const now = Date.now();

  const last = lastAsked.get(userId);
  if (last !== undefined && now - last < COOLDOWN_MS) {
    const wait = Math.ceil((COOLDOWN_MS - (now - last)) / 1000);
    return `You've just made one. Give it ${wait} more second${wait === 1 ? "" : "s"} and press it again.`;
  }

  if (bankBusy()) {
    return "The bank is being asked for rather a lot of links at the moment. Try again in a minute.";
  }

  return null;
}

/**
 * Whether the ceiling across everybody has been reached. Shared with the
 * website's pay links, which spend the same ten requests a minute.
 */
export function bankBusy(): boolean {
  const now = Date.now();
  while (recentAsks.length > 0 && now - recentAsks[0]! > GUILD_WINDOW_MS) {
    recentAsks.shift();
  }
  return recentAsks.length >= GUILD_LIMIT;
}

/** A link asked for by something with no cooldown of its own here. */
export function noteBankCall(): void {
  recentAsks.push(Date.now());
}

/**
 * Lets somebody try again straight away after a failed attempt.
 *
 * Their personal cooldown goes; the entry in the guild window stays, because
 * the call was made and the budget was spent whatever came back. Without this,
 * a donor whose link failed through no fault of their own would be told to
 * wait twenty seconds before they could even retry.
 */
export function forgiveAsk(userId: string): void {
  lastAsked.delete(userId);
}

/** Records that a link was actually asked for, once the checks have passed. */
export function noteAsked(userId: string): void {
  const now = Date.now();
  lastAsked.set(userId, now);
  recentAsks.push(now);

  // The cooldown map is the only thing here that would grow without bound, so
  // it drops anybody whose cooldown has long since expired.
  if (lastAsked.size > 500) {
    for (const [id, at] of lastAsked) {
      if (now - at > COOLDOWN_MS) lastAsked.delete(id);
    }
  }
}

// ---------------------------------------------------------------------------
// The panel
// ---------------------------------------------------------------------------

export function buildDonationPanel(config: GuildConfig): ContainerBuilder {
  const container = new ContainerBuilder().setAccentColor(
    config.panelAccentColor,
  );

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `# Donate to ${config.organisationName}`,
    ),
  );

  // The button sits beside the opening line rather than in a row underneath,
  // the same way the application panel puts a track's button beside its
  // heading: the thing to press should be next to the reason to press it.
  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(opening(config.organisationName)),
      )
      .setButtonAccessory(
        new ButtonBuilder()
          .setCustomId(DONATE_PREFIX)
          .setLabel("Donate")
          .setEmoji("💚")
          .setStyle(ButtonStyle.Success),
      ),
  );

  container.addSeparatorComponents(
    new SeparatorBuilder()
      .setDivider(true)
      .setSpacing(SeparatorSpacingSize.Large),
  );

  // One display with the blank lines written in, rather than three. Adjacent
  // displays are spaced by whatever Discord feels like; a blank line is a
  // paragraph break wherever it renders.
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      [
        howItWorks(true).join("\n"),
        WHAT_YOU_NEED.join("\n"),
        WORTH_KNOWING.join("\n"),
      ].join("\n\n"),
    ),
  );

  container.addSeparatorComponents(
    new SeparatorBuilder().setDivider(false).setSpacing(SeparatorSpacingSize.Small),
  );

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `*The rest — giving another way, and what happens once your giving passes ${formatMoney(config.donationFormLimit)} in a year — is in* \`/help topic:Donating\`*.*`,
    ),
  );

  return container;
}

export function donationPanelCreatePayload(
  config: GuildConfig,
): MessageCreateOptions {
  return {
    components: [buildDonationPanel(config)],
    flags: MessageFlags.IsComponentsV2,
  };
}

export function donationPanelEditPayload(
  config: GuildConfig,
): MessageEditOptions {
  return {
    components: [buildDonationPanel(config)],
    flags: MessageFlags.IsComponentsV2,
  };
}

// ---------------------------------------------------------------------------
// Pressing it
// ---------------------------------------------------------------------------

/**
 * Asks how much.
 *
 * A modal rather than a row of preset amounts. Presets would be a guess at
 * what people give, and the guess would be wrong in both directions — somebody
 * with five hundred dollars should not have to press "1,000" and then ask
 * staff to fix it.
 *
 * The rate limit is checked here as well as on submit, so somebody being
 * impatient is told before they have typed a number rather than after.
 */
export async function handleDonateButton(
  interaction: ButtonInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  if (!isFleecaConfigured()) {
    await interaction.reply({
      content:
        "Donation links aren't set up yet, so I can't make you one. Speak to a member of staff and they'll sort it out.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const refused = rateLimit(interaction.user.id);
  if (refused) {
    await interaction.reply({ content: refused, flags: MessageFlags.Ephemeral });
    return;
  }

  await interaction.showModal(
    new ModalBuilder()
      .setCustomId(DONATE_MODAL_PREFIX)
      .setTitle("Donate")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("amount")
            .setLabel("How much would you like to give?")
            .setStyle(TextInputStyle.Short)
            .setMaxLength(12)
            .setRequired(true)
            .setPlaceholder("5000"),
        ),
      ),
  );
}

/**
 * Makes the link.
 *
 * The reference carries who asked, because that is what lets staff match a
 * payment to a person: Fleeca reports the paying *account*, which for a joint
 * or business account is not the donor's name.
 *
 * In character, though. `signingName` reads their personnel file first — which
 * since files are keyed per character means whichever one they are acting as —
 * and falls back to the name the server knows them by. A Discord username has
 * no business on a bank memo: the roster is character names, the donation
 * channel is read in character, and `awucard_47` matches nothing anybody here
 * would recognise.
 */
export async function handleDonateModal(
  interaction: ModalSubmitInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const amount = parseAmount(interaction.fields.getTextInputValue("amount"));

  if (typeof amount === "string") {
    await interaction.reply({ content: amount, flags: MessageFlags.Ephemeral });
    return;
  }

  // Checked again on the way through: the modal can sit open for as long as
  // somebody likes, and two of them open at once would otherwise be two links.
  const refused = rateLimit(interaction.user.id);
  if (refused) {
    await interaction.reply({ content: refused, flags: MessageFlags.Ephemeral });
    return;
  }
  noteAsked(interaction.user.id);

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const config = store.getConfig(interaction.guildId);
  const donor = signingName(
    interaction.guildId,
    interaction.user.id,
    interaction.member.displayName,
  );
  const reference = `Donation to ${config.organisationName} — ${donor}`;

  // Live, always. A sandbox link completes without moving money, which is
  // exactly what a real donor must never be handed; `/treasury donation-link`
  // keeps the sandbox option for staff testing.
  const result = await createPaymentLink(amount, reference, true);

  // Who it's for, so the payment counts towards their year once it lands.
  if (result.ok) {
    const link = store.getGtawLinkByUserId(interaction.guildId, interaction.user.id);
    recordDonationLink({
      paymentId: result.data.paymentId,
      guildId: interaction.guildId,
      donorKey: donorKeyFor({ characterId: link?.activeCharacterId, userId: interaction.user.id })!,
      donorName: donor,
      userId: interaction.user.id,
      amount,
    });
  }

  if (!result.ok) {
    forgiveAsk(interaction.user.id);
    await interaction.editReply({
      content: [
        "I couldn't reach the bank just now, so there's no link yet. Sorry.",
        "Press **Donate** and try again, or ask a member of staff to make you one by hand.",
      ].join("\n"),
    });
    console.error("[donations] self-service link failed", result.error);
    return;
  }

  logAction(interaction.client, {
    guildId: interaction.guildId,
    actorId: interaction.user.id,
    action: "donation.self-link",
    // Minor: a link is an offer, not money. The payment landing is the event
    // worth reading, and the donation watcher announces that one.
    level: "minor",
    summary: `Made themselves a ${formatMoney(amount)} donation link`,
    details: [{ name: "Amount", value: formatMoney(amount) }],
  });

  await interaction.editReply({
    content: [
      `**${formatMoney(amount)} — thank you.** Here's your link:`,
      result.data.paymentLink,
      "",
      "Open it, pick the account you'd like to give from, and confirm. Nothing is taken until you do, and you can close it and walk away.",
      "",
      // Shown rather than left implicit: this is the name that reaches our
      // books, and the donor is the only person who can tell us it is the
      // wrong character before the money has moved.
      `*It'll reach us marked **${donor}**. If that's not the name it should be under, say so before you pay.*`,
      "*(( You'll need to be signed in to your bank. This link is only visible to you, and it's for this amount — press **Donate** again for a different one. ))*",
    ].join("\n"),
  });
}

/** The amount, or the sentence explaining why it isn't one. */
export function parseAmount(raw: string): number | string {
  // People type money the way they say it, so the separators and the sign come
  // off before anything else looks at it.
  const cleaned = raw.trim().replace(/^\$/, "").replace(/[, ]/g, "");

  if (!/^\d+$/.test(cleaned)) {
    return "That doesn't look like an amount. Give me a whole number of dollars, like `5000`.";
  }

  const amount = Number(cleaned);

  if (amount < MIN_AMOUNT) {
    return "It'll have to be at least $1.";
  }
  if (amount > MAX_AMOUNT) {
    return `That's more than a link can carry. The most I can make one for is ${formatMoney(MAX_AMOUNT)} — speak to a member of staff for anything larger.`;
  }

  return amount;
}
