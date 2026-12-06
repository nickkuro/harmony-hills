import { MessageFlags, type ChatInputCommandInteraction } from "discord.js";
import { linkWithCode } from "../ops/gtawLink.js";

/**
 * `/link code:` — finishing what the website started.
 *
 * Open to everybody, and private: it only ever acts on the account running
 * it, and the people who need it most are applicants with no roles at all.
 */
export async function handleLinkCommand(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const result = await linkWithCode(
    interaction.client,
    interaction.guildId,
    interaction.user.id,
    interaction.options.getString("code", true),
  );

  await interaction.reply({
    content: result.ok
      ? result.value.already
        ? `You were already linked to **${result.value.username}** on GTA:World. Nothing to do: head back to the website.`
        : `✅ Linked. Your GTA:World account **${result.value.username}** is now tied to this Discord account. Head back to the website and press **I've done it**.`
      : result.reason,
    flags: MessageFlags.Ephemeral,
  });
}
