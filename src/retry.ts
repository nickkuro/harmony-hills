import {
  ApplicationCommandOptionType,
  type ChatInputCommandInteraction,
  type CommandInteractionOption,
  type Interaction,
  type ModalSubmitInteraction,
} from "discord.js";
import type { OpResult } from "./ops/types.js";

/**
 * Handing back what somebody typed when the answer was no.
 *
 * A slash command that is refused takes its options with it, and a modal that
 * is refused takes the whole form. That is fine for "you don't have
 * permission" and cruel for "I couldn't read that time" — the second is an
 * invitation to try again, and the person is being asked to retype three
 * paragraphs of a leave request to accept it.
 *
 * Discord will not let a bot reopen a modal with the answers in it, and it
 * will not let one prefill a command. What it will do is hold text in a code
 * block that copies cleanly, so that is what this does: the command as it was
 * run, or the fields as they were filled in, under the reason it failed.
 */

/** Discord's cap on a message. The reply has to fit inside it whole. */
const MESSAGE_LIMIT = 2000;

/** One option, as it would be typed. */
function renderOption(option: CommandInteractionOption): string | null {
  switch (option.type) {
    case ApplicationCommandOptionType.User:
      return option.user ? `@${option.user.username}` : String(option.value ?? "");
    case ApplicationCommandOptionType.Channel:
      return option.channel && "name" in option.channel
        ? `#${option.channel.name}`
        : String(option.value ?? "");
    case ApplicationCommandOptionType.Role:
      return option.role ? `@${option.role.name}` : String(option.value ?? "");
    case ApplicationCommandOptionType.Attachment:
      // Nothing typed, and nothing that could be retyped.
      return null;
    default:
      return option.value === undefined ? null : String(option.value);
  }
}

/**
 * The command as it was run, ready to be copied back into the box.
 *
 * Discord does not execute a pasted command — the picker only opens for a
 * typed slash — so this is not a one-click retry and does not pretend to be.
 * It is the thing that saves the retyping: the position they gave, the reason
 * they wrote, the date they worked out.
 */
export function commandLine(interaction: ChatInputCommandInteraction): string {
  const parts = [`/${interaction.commandName}`];

  const group = interaction.options.getSubcommandGroup(false);
  if (group) parts.push(group);

  const sub = interaction.options.getSubcommand(false);
  if (sub) parts.push(sub);

  // The options sit under the subcommand when there is one, and at the top
  // otherwise. `data` mirrors that shape, so walking down is the only way to
  // reach them either way.
  let options: readonly CommandInteractionOption[] = interaction.options.data;
  while (
    options.length === 1 &&
    options[0] &&
    (options[0].type === ApplicationCommandOptionType.Subcommand ||
      options[0].type === ApplicationCommandOptionType.SubcommandGroup)
  ) {
    options = options[0].options ?? [];
  }

  for (const option of options) {
    const value = renderOption(option);
    if (value !== null && value !== "") parts.push(`${option.name}:${value}`);
  }

  return parts.join(" ");
}

/** The words that are shouted rather than capitalised. */
const INITIALISMS = new Set(["ic", "ooc", "dob", "url", "id", "ooc"]);

/** A modal's field name as a person would write it: `ic_reason` → `IC reason`. */
function fieldLabel(customId: string): string {
  const words = customId.replace(/[_-]+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length === 0) return customId;

  return words
    .map((word, index) => {
      if (INITIALISMS.has(word.toLowerCase())) return word.toUpperCase();
      return index === 0 ? word.charAt(0).toUpperCase() + word.slice(1) : word;
    })
    .join(" ");
}

/** Everything a modal was submitted with, one field per block. */
export function modalAnswers(interaction: ModalSubmitInteraction): string[] {
  const lines: string[] = [];

  for (const field of interaction.fields.fields.values()) {
    // Text inputs only. A modal can now carry pickers and tick-boxes, and
    // neither is something anybody retypes — the point of this is the prose.
    if (!("value" in field) || typeof field.value !== "string") continue;

    const value = field.value.trim();
    if (!value) continue;
    lines.push(`${fieldLabel(field.customId)}:`, value, "");
  }

  // The last field leaves a blank line behind it, which would sit inside the
  // code block as an empty row.
  while (lines.at(-1) === "") lines.pop();

  return lines;
}

/**
 * The reply to an operation, with what they typed when it failed.
 *
 * Kept inside Discord's message limit by trimming the copy rather than the
 * reason: an error message clipped in half is worse than a truncated copy of
 * something the person can still see in their own scrollback, and a reply that
 * overruns is refused outright — which would lose the reason *and* the text.
 */
export function outcomeReply(
  interaction: Interaction,
  result: OpResult<unknown>,
): string {
  if (result.ok) return result.notes.join("\n");

  const echo = interaction.isChatInputCommand()
    ? ["**What you ran**, to copy and put right:", "```", commandLine(interaction), "```"]
    : interaction.isModalSubmit()
      ? (() => {
          const answers = modalAnswers(interaction);
          return answers.length === 0
            ? []
            : ["**What you filled in**, to copy back in:", "```", ...answers, "```"];
        })()
      : [];

  if (echo.length === 0) return result.reason;

  const reason = `${result.reason}\n\n`;
  const room = MESSAGE_LIMIT - reason.length;
  const block = echo.join("\n");

  if (block.length <= room) return reason + block;

  // Too long to hand back whole. The tail is what gets cut, since the top of a
  // form is what somebody needs to see to recognise it as theirs.
  const notice = "\n…\n```\n*(too long to copy back in full)*";
  const keep = Math.max(0, room - notice.length);
  return reason + block.slice(0, keep).trimEnd() + notice;
}
