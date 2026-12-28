import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  type Client,
  type GuildTextBasedChannel,
} from "discord.js";
import * as store from "./db/store.js";
import * as proofs from "./db/farmProofStore.js";
import type { FarmProof } from "./db/farmProofStore.js";
import { env } from "./config.js";
import { formatMoney } from "./treasury.js";

/**
 * Proof of a paid farm job, posted for staff in Discord.
 *
 * Only where a proof channel is set. The post carries the screenshots, who
 * did it, who came along and what it pays, with Approve and Reject buttons;
 * Reject asks for the reason, which the worker is told. Once it's decided,
 * here or on the dashboard, the post says so and the buttons come off, so
 * nobody looks at it twice.
 *
 * The buttons are on a shared message, so anybody can press them; the
 * handler turns away whoever can't look after farm jobs, and the one who sent
 * the proof, the same as the dashboard does.
 */

export const FARM_PROOF_OK_PREFIX = "app:ftpok";
export const FARM_PROOF_NO_PREFIX = "app:ftpno";
export const FARM_PROOF_NO_MODAL_PREFIX = "app:ftpnom";

const EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

const PENDING_COLOUR = 0xd97706;
const APPROVED_COLOUR = 0x16a34a;
const REJECTED_COLOUR = 0xdc2626;

function dashboardLink(): ActionRowBuilder<ButtonBuilder> | null {
  if (!env.web) return null;
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setLabel("Open on the dashboard").setStyle(ButtonStyle.Link).setURL(`${env.web.publicUrl}/farm/proof`),
  );
}

/** The buttons for a proof still waiting, and the dashboard link either way. */
export function proofComponents(proof: FarmProof): ActionRowBuilder<ButtonBuilder>[] {
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  if (proof.state === "pending") {
    rows.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`${FARM_PROOF_OK_PREFIX}:${proof.runId}`)
          .setLabel("Approve")
          .setEmoji("✅")
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`${FARM_PROOF_NO_PREFIX}:${proof.runId}`)
          .setLabel("Reject")
          .setEmoji("✖️")
          .setStyle(ButtonStyle.Danger),
      ),
    );
  }
  const link = dashboardLink();
  if (link) rows.push(link);
  return rows;
}

/** What the decision line says, once there is one. */
function decisionField(proof: FarmProof): { name: string; value: string } | null {
  if (proof.state === "pending" || !proof.reviewedBy) return null;
  const when = proof.reviewedAt ? ` <t:${Math.floor(proof.reviewedAt / 1000)}:R>` : "";
  return proof.state === "approved"
    ? { name: "✅ Approved", value: `By <@${proof.reviewedBy}>${when}. Paid on the next payroll run.${proof.reviewNote ? `\n> ${proof.reviewNote}` : ""}` }
    : { name: "❌ Not approved", value: `By <@${proof.reviewedBy}>${when}.${proof.reviewNote ? `\n> ${proof.reviewNote}` : ""}` };
}

export function proofEmbed(
  proof: FarmProof,
  info: { title: string; value: { doer: number; each: number }; image?: string },
): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(`📸 Proof: ${info.title}`.slice(0, 256))
    .setColor(proof.state === "approved" ? APPROVED_COLOUR : proof.state === "rejected" ? REJECTED_COLOUR : PENDING_COLOUR)
    .addFields(
      { name: "Done by", value: `<@${proof.doerId}>`, inline: true },
      { name: "Pays", value: formatMoney(info.value.doer), inline: true },
      { name: "Job", value: `#${proof.runId} · sent <t:${Math.floor(proof.submittedAt / 1000)}:R>`, inline: true },
    );
  if (proof.note) embed.setDescription(`> ${proof.note.replace(/\n/g, "\n> ")}`.slice(0, 4000));
  if (proof.helpers.length > 0) {
    embed.addFields({
      name: "Brought along",
      value: `${proof.helpers.map((id) => `<@${id}>`).join(", ")}${info.value.each > 0 ? `\nA ${formatMoney(info.value.each)} bonus each for the paid employees among them.` : ""}`.slice(0, 1024),
    });
  }
  const decided = decisionField(proof);
  if (decided) embed.addFields(decided);
  if (info.image) embed.setImage(info.image);
  return embed;
}

/** Posts new proof to the proof channel, when there is one. Never throws. */
export async function postProof(
  client: Client,
  proof: FarmProof,
  info: { title: string; value: { doer: number; each: number } },
): Promise<void> {
  const channelId = store.getConfig(proof.guildId).farmProofChannelId;
  if (!channelId) return;
  try {
    const channel = await client.channels.fetch(channelId);
    if (!channel || !channel.isTextBased() || !("send" in channel)) return;
    const files = proofs.imageIdsFor(proof.runId).flatMap((id, index) => {
      const image = proofs.getImage(id);
      if (!image) return [];
      return [new AttachmentBuilder(image.data, { name: `proof-${index + 1}.${EXTENSIONS[image.contentType] ?? "png"}` })];
    });
    const message = await (channel as GuildTextBasedChannel).send({
      embeds: [proofEmbed(proof, { ...info, image: files[0] ? `attachment://${files[0].name}` : undefined })],
      files,
      components: proofComponents(proof),
      allowedMentions: { parse: [] },
    });
    proofs.setProofPost(proof.runId, message.channelId, message.id);
  } catch (error) {
    console.warn("[farm] couldn't post proof for staff", error);
  }
}

/**
 * Brings the post up to date with the decision, keeping the screenshots: the
 * embed is rebuilt from the one already there, so its picture stays put.
 */
export async function refreshProofPost(
  client: Client,
  proof: FarmProof,
  info: { title: string; value: { doer: number; each: number } },
): Promise<void> {
  if (!proof.postChannelId || !proof.postMessageId) return;
  try {
    const channel = await client.channels.fetch(proof.postChannelId);
    if (!channel || !channel.isTextBased()) return;
    const message = await (channel as GuildTextBasedChannel).messages.fetch(proof.postMessageId);
    const image = message.embeds[0]?.image?.url;
    await message.edit({
      embeds: [proofEmbed(proof, { ...info, image })],
      components: proofComponents(proof),
      allowedMentions: { parse: [] },
    });
  } catch {
    // Deleted, or out of sight. The decision stands all the same.
  }
}
