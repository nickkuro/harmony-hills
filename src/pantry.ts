import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  type ButtonInteraction,
  type Message,
  type TextChannel,
  type ThreadChannel,
} from "discord.js";
import * as store from "./db/store.js";
import * as pantry from "./db/pantryStore.js";
import { CLOSED, PANTRY_QUESTIONS, checkAnswer, submitFromDiscord } from "./ops/pantry.js";
import { sanitiseThreadName } from "./naming.js";
import type { PantryInterest } from "./db/pantryStore.js";

/**
 * Registering as a pantry partner on Discord.
 *
 * The same way a staff application goes: a button on the application panel
 * opens a private thread, and the questions come one at a time, answered as
 * ordinary messages. Once they're all in it goes to staff, and the thread
 * stays where the conversation carries on.
 */

export const PANTRY_START = "app:pantry";
export const PANTRY_CANCEL = "app:pantrycancel";

const COLOUR = 0x84cc16;

export async function startPantry(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.inCachedGuild()) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const config = store.getConfig(interaction.guildId);
  if (config.pantryOpen !== 1) {
    await interaction.editReply({ content: CLOSED });
    return;
  }

  // Halfway through one already: back to it, if its thread is still there.
  const going = pantry.inProgressFor(interaction.guildId, interaction.user.id);
  if (going) {
    const thread = going.workspaceId
      ? await interaction.client.channels.fetch(going.workspaceId).catch(() => null)
      : null;
    if (thread) {
      await interaction.editReply({ content: `You're already part-way through in <#${thread.id}>. Carry on there.` });
      return;
    }
    pantry.updateInterest(going.id, { state: "cancelled" });
  }

  const open = pantry.openForUser(interaction.guildId, interaction.user.id)[0];
  if (open) {
    await interaction.editReply({
      content: `We've already got ${open.business}'s details, and we're on it${open.workspaceId ? ` in <#${open.workspaceId}>` : ""}.`,
    });
    return;
  }

  const parentId = config.applicationChannelId ?? config.panelChannelId;
  const parent = parentId ? await interaction.guild.channels.fetch(parentId).catch(() => null) : null;
  if (!parent || parent.type !== ChannelType.GuildText) {
    await interaction.editReply({
      content: "(( I couldn't open a thread for you: no applications channel is set up. Please let a member of staff know. ))",
    });
    return;
  }

  const interest = pantry.createInterest({
    guildId: interaction.guildId,
    source: "discord",
    state: "in_progress",
    userId: interaction.user.id,
  });

  let thread: ThreadChannel;
  try {
    thread = await (parent as TextChannel).threads.create({
      name: sanitiseThreadName(`pantry-${interaction.member.displayName}`, `pantry-${interest.id}`),
      type: config.workspaceMode === "public_thread" ? ChannelType.PublicThread : ChannelType.PrivateThread,
      invitable: false,
      autoArchiveDuration: 10080,
      reason: `Pantry partner interest #${interest.id} from ${interaction.user.username}`,
    });
    await thread.members.add(interaction.user.id);
  } catch (error) {
    pantry.updateInterest(interest.id, { state: "cancelled" });
    console.error("[pantry] couldn't open a thread", error);
    await interaction.editReply({
      content: "(( I couldn't open your thread. This usually means the bot is missing permissions in the applications channel. Please let a member of staff know. ))",
    });
    return;
  }

  const started = pantry.updateInterest(interest.id, { workspaceId: thread.id })!;
  await interaction.editReply({ content: `We've opened a thread for you in <#${thread.id}>. Head over and we'll take your details.` });

  await thread.send({
    content: [
      "## Pantry partners",
      `Thank you for your interest in hosting a food pantry with ${config.organisationName}, <@${interaction.user.id}>.`,
      "",
      "**We deliver the food**, stocked and ready, so your customers can take what they need. All we ask is a spot for it and someone on your staff to meet us when we deliver.",
      "",
      `We'll ask you **${PANTRY_QUESTIONS.length} quick questions**.`,
      "(( Answer each one as an ordinary message in this thread. Press **Cancel** to stop at any point. ))",
    ].join("\n"),
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(`${PANTRY_CANCEL}:${started.id}`).setLabel("Cancel").setStyle(ButtonStyle.Secondary),
      ),
    ],
    allowedMentions: { users: [interaction.user.id], roles: [] },
  });
  await ask(thread, started);
}

async function ask(channel: { send: TextChannel["send"] }, interest: PantryInterest): Promise<void> {
  const question = PANTRY_QUESTIONS[interest.questionIndex];
  if (!question) return;
  await channel.send({
    embeds: [
      new EmbedBuilder()
        .setColor(COLOUR)
        .setAuthor({ name: `Question ${interest.questionIndex + 1} of ${PANTRY_QUESTIONS.length}` })
        .setTitle(question.prompt)
        .setDescription(`-# ${question.help}`),
    ],
  });
}

/**
 * An answer typed in a pantry thread. Returns whether the message belonged to
 * one, so the application handler doesn't look at it too.
 */
export async function handlePantryMessage(message: Message): Promise<boolean> {
  if (message.author.bot || !message.inGuild()) return false;
  const interest = pantry.interestByWorkspace(message.channelId);
  if (!interest) return false;
  // Staff talking in the thread, or anything once it's sent in, is just conversation.
  if (interest.userId !== message.author.id || interest.state !== "in_progress") return true;

  const question = PANTRY_QUESTIONS[interest.questionIndex];
  if (!question) return true;
  const checked = checkAnswer(question, message.content);
  if (!checked.ok) {
    await message.reply({ content: `⚠️ ${checked.reason}`, allowedMentions: { repliedUser: false } }).catch(() => undefined);
    return true;
  }

  const next = interest.questionIndex + 1;
  const updated = pantry.updateInterest(interest.id, { [question.key]: checked.value, questionIndex: next })!;
  await message.react("✅").catch(() => undefined);

  if (next < PANTRY_QUESTIONS.length) {
    await ask(message.channel as TextChannel, updated);
    return true;
  }

  const submitted = await submitFromDiscord(message.client, updated);
  await message.channel
    .send({
      embeds: [
        new EmbedBuilder()
          .setColor(COLOUR)
          .setTitle("Thank you!")
          .setDescription(
            [
              `We've got ${submitted.business}'s details. Somebody from the team will be in touch right here to talk it through.`,
              "",
              ...PANTRY_QUESTIONS.map((one) => `**${one.label}:** ${submitted[one.key]}`),
            ]
              .join("\n")
              .slice(0, 4000),
          ),
      ],
    })
    .catch(() => undefined);
  return true;
}

export async function handlePantryCancel(interaction: ButtonInteraction, id: number): Promise<void> {
  const interest = pantry.getInterest(id);
  if (!interest || interest.userId !== interaction.user.id) {
    await interaction.reply({ content: "That isn't yours to cancel.", flags: MessageFlags.Ephemeral });
    return;
  }
  if (interest.state !== "in_progress") {
    await interaction.reply({
      content: interest.state === "submitted" ? "That's already been sent to us." : "That was already cancelled.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  pantry.updateInterest(id, { state: "cancelled" });
  await interaction.reply({ content: "Cancelled. You can start again from the panel whenever you like." });
  const thread = interaction.channel;
  if (thread?.isThread()) await thread.setArchived(true).catch(() => undefined);
}
