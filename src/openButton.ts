import { MessageFlags, type ButtonInteraction } from "discord.js";
import * as store from "./db/store.js";
import { hasFeature } from "./permissions.js";
import { tellPublic } from "./ops/openNotices.js";

/**
 * The "We're open" button in Discord. Anybody can see it; only somebody whose
 * position has Say we're open (supervisors and up) can press it to effect.
 */
export async function handleOpenNow(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.inCachedGuild()) {
    await interaction.reply({ content: "This only works in the server.", flags: MessageFlags.Ephemeral });
    return;
  }
  const config = store.getConfig(interaction.guildId);
  if (!hasFeature(interaction.member, config, "shifts.open")) {
    await interaction.reply({
      content: "Only supervisors and up can say we're open. If that's you, ask for **Say we're open** on your position.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const result = await tellPublic(interaction.client, interaction.user.id, interaction.guildId);
  await interaction.editReply({ content: result.ok ? `✅ ${result.notes.join(" ")}` : result.reason, allowedMentions: { parse: [] } });
}
