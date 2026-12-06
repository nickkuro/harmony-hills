import {
  EmbedBuilder,
  MessageFlags,
  type ChatInputCommandInteraction,
} from "discord.js";

import { utcDate, utcTime } from "../clock.js";
import * as store from "../db/store.js";
import { getUserTimezone, setUserTimezone } from "../db/timePreferenceStore.js";
import { formatDay } from "../dates.js";
import { fromLocal, fromUtc, isReadableZone, parseClock, wallAt, zoneAt, type Converted } from "../timeConvert.js";

const TIME_COLOUR = 0x1abc9c;

/** What to write when a timezone can't be read. */
const ZONE_EXAMPLES = "like `EST`, `GMT+1`, `+5:30` or `Europe/London`";
const TIME_EXAMPLES = "like `7pm`, `19:30`, `tomorrow 8am` or `06/DEC 7pm`";

/**
 * `/time` — the clock the records are kept in, and the reader's own; and,
 * with options, a converter between the two.
 *
 * Everything filed here is stamped in UTC: shift times, payment periods, the
 * log. Half the roster does not live in it, and "19:00" in a shift post is
 * only useful once you know what it is where you are.
 *
 * The bare clock costs nothing to get right: Discord renders `<t:…>` in each
 * reader's own timezone, from their own client settings. Converting a time
 * *they* type is the one thing that needs to know where they are, which
 * Discord won't tell a bot, so it asks once and remembers; somebody on our
 * books who gave a timezone when they applied isn't asked at all.
 *
 * Ephemeral, like the clock always was: it's a personal answer, and a channel
 * full of them would be noise.
 */
export async function handleTimeCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  const useNow = interaction.options.getBoolean("now") === true;
  const typed = interaction.options.getString("time")?.trim() ?? "";
  const direction = interaction.options.getString("from") === "utc" ? "utc" : "mine";
  const zoneTyped = interaction.options.getString("timezone")?.trim() ?? "";

  if (!useNow && !typed && !zoneTyped) {
    await interaction.reply({ embeds: [clockEmbed()], flags: MessageFlags.Ephemeral });
    return;
  }

  const reply = (text: string) => interaction.reply({ content: text, flags: MessageFlags.Ephemeral });

  // Where they are: what they said now, then what they said before, then
  // what they wrote on their application.
  const guildId = interaction.guildId ?? "dm";
  let zone: { raw: string; source: string } | null = null;
  if (zoneTyped) {
    if (!isReadableZone(zoneTyped)) {
      await reply(`I couldn't read **${zoneTyped}** as a timezone. Try one ${ZONE_EXAMPLES}.`);
      return;
    }
    setUserTimezone(guildId, interaction.user.id, zoneTyped);
    zone = { raw: zoneTyped, source: "Remembered for next time: you won't need `timezone:` again." };
  } else {
    zone = knownZone(guildId, interaction.user.id);
  }

  // "Yes, use my current time", or a timezone on its own.
  if (!typed) {
    await interaction.reply({ embeds: [nowEmbed(zone)], flags: MessageFlags.Ephemeral });
    return;
  }

  const clock = parseClock(typed);
  if (!clock) {
    await reply(`I couldn't read **${typed}** as a time. Try one ${TIME_EXAMPLES}.`);
    return;
  }

  if (direction === "utc") {
    await interaction.reply({ embeds: [utcToMineEmbed(fromUtc(clock, zone?.raw ?? null), zone)], flags: MessageFlags.Ephemeral });
    return;
  }

  if (!zone) {
    await reply(
      `To turn your time into UTC I need to know where you are. Run it again with \`timezone:\` ${ZONE_EXAMPLES}; I'll remember it.`,
    );
    return;
  }
  const converted = fromLocal(clock, zone.raw);
  if (!converted) {
    await reply(`I couldn't read **${zone.raw}** as a timezone any more. Run it again with \`timezone:\` ${ZONE_EXAMPLES}.`);
    return;
  }
  await interaction.reply({ embeds: [mineToUtcEmbed(converted, zone)], flags: MessageFlags.Ephemeral });
}

/** A timezone already known for somebody: one they gave `/time`, or the one on their application. */
function knownZone(guildId: string, userId: string): { raw: string; source: string } | null {
  const remembered = getUserTimezone(guildId, userId);
  if (remembered && isReadableZone(remembered)) {
    return { raw: remembered, source: `Your timezone, ${remembered}. Change it with \`timezone:\`.` };
  }
  const record = guildId === "dm" ? null : store.getPersonnelRecord(guildId, userId);
  const answered = record ? store.getAnswerMap(record.id).get("ooc_timezone")?.trim() : undefined;
  if (answered && isReadableZone(answered)) {
    return { raw: answered, source: `The timezone on your application, ${answered}. Change it with \`timezone:\`.` };
  }
  return null;
}

/** The clock, as `/time` has always shown it. */
function clockEmbed(): EmbedBuilder {
  const now = new Date();
  const seconds = Math.floor(now.getTime() / 1000);
  return new EmbedBuilder()
    .setColor(TIME_COLOUR)
    .setTitle("Time")
    .addFields(
      {
        name: "UTC",
        value: `**${utcTime(now)}**\n${utcDate(now)}`,
      },
      {
        // `T` is the long time and `D` the long date, both drawn by Discord
        // in the reader's own timezone rather than in this one. Bracketed
        // because the reader's own hour is out of character: the records know
        // about UTC and nothing else.
        name: "(( Where you are ))",
        value: `**<t:${seconds}:T>**\n<t:${seconds}:D>`,
      },
    )
    .setFooter({
      text: "Shifts, payment periods and the log are all filed in UTC. As of when you ran this. Convert a time with time:",
    });
}

/** The same instant for anybody, drawn by Discord in their own time, and how to post it. */
function everyone(at: number): { name: string; value: string } {
  const seconds = Math.floor(at / 1000);
  return {
    name: "(( In everyone's own time ))",
    value: `<t:${seconds}:F> · <t:${seconds}:R>\nPaste this in a post and everybody sees their own: \`<t:${seconds}:F>\``,
  };
}

function utcLine(at: number): string {
  const utc = wallAt(at, 0);
  return `**${utc.clock} UTC**\n${utc.day}`;
}

/** "Use my current time": theirs now, and UTC now. */
function nowEmbed(zone: { raw: string; source: string } | null): EmbedBuilder {
  const now = Date.now();
  const here = zone ? zoneAt(zone.raw, new Date(now)) : null;
  const seconds = Math.floor(now / 1000);
  const mine = here
    ? (() => {
        const wall = wallAt(now, here.offsetMinutes);
        return `**${wall.clock}**\n${wall.day} · ${here.label}`;
      })()
    : `**<t:${seconds}:T>**\n<t:${seconds}:D>`;
  return new EmbedBuilder()
    .setColor(TIME_COLOUR)
    .setTitle("Your time now, in UTC")
    .addFields({ name: "(( Where you are ))", value: mine, inline: true }, { name: "UTC", value: utcLine(now), inline: true })
    .setFooter({
      text: zone ? zone.source : "Add timezone: (EST, GMT+1, Europe/London…) to see your time in words, and to convert one you type.",
    });
}

/** Their time, typed, as UTC. */
function mineToUtcEmbed(converted: Converted, zone: { raw: string; source: string }): EmbedBuilder {
  const here = converted.zone!;
  const wall = wallAt(converted.at, here.offsetMinutes);
  return new EmbedBuilder()
    .setColor(TIME_COLOUR)
    .setTitle("Your time → UTC")
    .addFields(
      { name: "(( Where you are ))", value: `**${wall.clock}**\n${wall.day} · ${here.label}`, inline: true },
      { name: "UTC", value: utcLine(converted.at), inline: true },
      everyone(converted.at),
    )
    .setFooter({ text: zone.source });
}

/** A UTC time, typed, as theirs. */
function utcToMineEmbed(converted: Converted, zone: { raw: string; source: string } | null): EmbedBuilder {
  const seconds = Math.floor(converted.at / 1000);
  const mine = converted.zone
    ? (() => {
        const wall = wallAt(converted.at, converted.zone.offsetMinutes);
        return `**${wall.clock}**\n${wall.day} · ${converted.zone.label}`;
      })()
    : `**<t:${seconds}:t>**\n<t:${seconds}:D>`;
  return new EmbedBuilder()
    .setColor(TIME_COLOUR)
    .setTitle("UTC → your time")
    .addFields(
      { name: "UTC", value: utcLine(converted.at), inline: true },
      { name: "(( Where you are ))", value: mine, inline: true },
      everyone(converted.at),
    )
    .setFooter({ text: zone ? zone.source : `As your Discord sees it. ${formatDay(converted.at)} is the UTC date.` });
}
