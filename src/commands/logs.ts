import {
  EmbedBuilder,
  MessageFlags,
  type ChatInputCommandInteraction,
} from "discord.js";
import * as store from "./../db/store.js";
import { hasFeature } from "../permissions.js";

/** Reads back the stored audit trail, which outlives the log channel itself. */
export async function handleLogsCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const config = store.getConfig(interaction.guildId);
  if (!hasFeature(interaction.member, config, "logs")) {
    await interaction.reply({
      content: "You don't have permission to read the log.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const user = interaction.options.getUser("user");
  const area = interaction.options.getString("area");
  const limit = interaction.options.getInteger("limit") ?? 15;

  const entries = store.getAuditEntries(interaction.guildId, {
    ...(user ? { actorId: user.id } : {}),
    ...(area ? { action: area } : {}),
    limit,
  });

  if (entries.length === 0) {
    await interaction.reply({
      content: "Nothing logged matching that.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const lines = entries.map((entry) => {
    const when = `<t:${Math.floor(entry.createdAt / 1000)}:R>`;
    const subject = entry.targetUserId ? ` → <@${entry.targetUserId}>` : "";
    const target = entry.target ? ` \`${entry.target}\`` : "";
    return `${when} · <@${entry.actorId}>${subject} — ${entry.summary}${target}`;
  });

  const filters = [
    user ? `by <@${user.id}>` : "",
    area ? `in \`${area}\`` : "",
  ].filter(Boolean);

  const embed = new EmbedBuilder()
    .setTitle("Recent activity")
    .setColor(0x9aa0a6)
    .setDescription(lines.join("\n").slice(0, 4000))
    .setFooter({
      text: [
        `${entries.length} entr${entries.length === 1 ? "y" : "ies"}`,
        config.logLevel === "off" ? "live logging is off" : `level: ${config.logLevel}`,
      ].join(" · "),
    });

  if (filters.length > 0) {
    embed.setAuthor({ name: `Filtered ${filters.join(" ")}`.replace(/<@!?\d+>/g, "a member") });
  }

  await interaction.reply({
    embeds: [embed],
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });
}
