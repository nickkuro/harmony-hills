import {
  ActionRowBuilder,
  EmbedBuilder,
  MessageFlags,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  type ChatInputCommandInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import * as store from "../db/store.js";
import { env } from "../config.js";
import { renameForCharacter } from "../acceptance.js";
import { trackLabel } from "../tracks.js";
import type { ApplicationRow, GtawCharacterRef } from "../types.js";

/**
 * `/character` — which of your characters you are acting as.
 *
 * One player can work the market as more than one character, so a personnel file
 * belongs to a character rather than to a Discord account. Slash commands have
 * no picker to read, so the choice is stored once and every surface follows it.
 *
 * Everything here acts on the caller's own link. There is no `user:` option,
 * deliberately: acting as somebody else's character is the one thing this must
 * never allow.
 */

const CHARACTER_COLOUR = 0x9b59b6;

export const CHARACTER_SELECT_PREFIX = "app:charswitch";

/** Discord allows 25 options in a select menu. */
const MAX_OPTIONS = 25;

export function characterName(character: GtawCharacterRef): string {
  const name = `${character.firstname} ${character.lastname}`.trim();
  return name || `Character ${character.id}`;
}

/** How a file reads in a list: the position it holds, or the track it is on. */
function fileSummary(record: ApplicationRow): string {
  return record.currentPosition ?? trackLabel(record.track);
}

/**
 * The reply everyone who cannot use this gets, with the reason.
 *
 * Three different "no" answers, and telling them apart is the difference
 * between a member fixing it themselves and asking staff why it is broken.
 */
function unavailable(interaction: ChatInputCommandInteraction): string | null {
  if (!env.gtaw) {
    return "Characters aren't switched on for this server. *(Staff: set `GTAW_ENABLED` once GTA:W credentials are in place.)*";
  }

  if (!interaction.inCachedGuild()) return null;

  const link = store.getGtawLinkByUserId(interaction.guildId, interaction.user.id);
  if (!link) {
    return "You haven't connected a GTA:W account yet. Run `/dashboard` and open the link it gives you.";
  }

  if (link.characters.length === 0) {
    return "Your GTA:W account doesn't list any characters, so there's nothing to choose between.";
  }

  return null;
}

export async function handleCharacterCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const blocked = unavailable(interaction);
  if (blocked) {
    await interaction.reply({ content: blocked, flags: MessageFlags.Ephemeral });
    return;
  }

  const link = store.getGtawLinkByUserId(interaction.guildId, interaction.user.id)!;
  const records = store.getPersonnelRecordsForUser(
    interaction.guildId,
    interaction.user.id,
  );

  if (interaction.options.getSubcommand() === "switch") {
    const menu = new StringSelectMenuBuilder()
      .setCustomId(CHARACTER_SELECT_PREFIX)
      .setPlaceholder("Choose a character")
      .addOptions(
        link.characters.slice(0, MAX_OPTIONS).map((character) => {
          const file = records.find(
            (record) => record.gtawCharacterId === character.id,
          );

          const option = new StringSelectMenuOptionBuilder()
            .setLabel(characterName(character))
            .setValue(String(character.id))
            .setDefault(character.id === link.activeCharacterId);

          // Saying which file a character maps to is what makes the choice
          // meaningful. Without it this is a list of names.
          option.setDescription(
            file ? fileSummary(file) : "No personnel file for this character",
          );

          return option;
        }),
      );

    await interaction.reply({
      content: "Who are you acting as?",
      components: [
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu),
      ],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.reply({
    embeds: [showEmbed(link.characters, link.activeCharacterId, records)],
    flags: MessageFlags.Ephemeral,
  });
}

function showEmbed(
  characters: GtawCharacterRef[],
  activeId: number | null,
  records: ApplicationRow[],
): EmbedBuilder {
  const active = characters.find((character) => character.id === activeId);

  const lines = characters.map((character) => {
    const file = records.find((record) => record.gtawCharacterId === character.id);
    const marker = character.id === activeId ? "**" : "";
    const detail = file ? fileSummary(file) : "no personnel file";
    return `${marker}${characterName(character)}${marker} (${detail})`;
  });

  return new EmbedBuilder()
    .setTitle("Your characters")
    .setColor(CHARACTER_COLOUR)
    .setDescription(
      [
        active
          ? `You're acting as **${characterName(active)}**.`
          : "You haven't chosen a character, so anything you do falls back to your most recent personnel file.",
        "",
        lines.join("\n"),
        "",
        "Use `/character switch` to change.",
      ].join("\n"),
    );
}

export async function handleCharacterSelect(
  interaction: StringSelectMenuInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const chosen = Number(interaction.values[0]);
  if (!Number.isInteger(chosen)) {
    await interaction.reply({
      content: "That wasn't a character I recognise.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Checked against their own link inside the store, so a forged value cannot
  // put somebody else's character on the session.
  const changed = store.setActiveCharacter(
    interaction.guildId,
    interaction.user.id,
    chosen,
  );

  if (!changed) {
    await interaction.update({
      content: "That character isn't on your GTA:W account.",
      components: [],
    });
    return;
  }

  const link = store.getGtawLinkByUserId(interaction.guildId, interaction.user.id)!;
  const character = link.characters.find((entry) => entry.id === chosen)!;
  const record = store.getPersonnelRecord(interaction.guildId, interaction.user.id);

  // Only one name fits in a nickname, so it follows whoever is acting.
  // Best-effort: a rename problem must not fail the switch itself.
  if (record?.gtawCharacterId === chosen) {
    await renameForCharacter(interaction.client, record).catch(() => undefined);
  }

  await interaction.update({
    content: [
      `You're now acting as **${characterName(character)}**.`,
      record?.gtawCharacterId === chosen
        ? `Your personnel file for them is ${fileSummary(record)}.`
        : "They have no personnel file yet, so your employment still reads from your most recent one.",
    ].join("\n"),
    components: [],
  });
}
