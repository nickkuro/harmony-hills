import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type Client,
  type ModalSubmitInteraction,
} from "discord.js";
import * as store from "./db/store.js";
import { env } from "./config.js";
import { EMPLOYMENT_STATUS_META, type ApplicationRow } from "./types.js";
import { editFields } from "./ops/personnel.js";

/**
 * Asking somebody to fill in their own details.
 *
 * A file opened by hand often starts with no more than a Discord account and a
 * position: whoever opened it doesn't know the character's date of birth or
 * phone number, and shouldn't have to. So the member is DMed a button that
 * opens a form for their own details, and a link to their account on the
 * dashboard, where they can change them whenever they like after.
 *
 * What they type is saved through the same checks as the account page, so a
 * date or a name lands in the same shape however it arrived.
 */

export const DETAILS_PREFIX = "app:mydetails";
export const DETAILS_MODAL_PREFIX = "app:mydetailsmodal";

/** Where somebody changes their details later, if the dashboard is set up. */
function accountUrl(): string | null {
  return env.web ? `${env.web.publicUrl}/account` : null;
}

/** DMs the member the prompt. False if it couldn't be delivered. */
export async function sendDetailsPrompt(client: Client, record: ApplicationRow): Promise<boolean> {
  const config = store.getConfig(record.guildId);
  const user = await client.users.fetch(record.userId).catch(() => null);
  if (!user) return false;

  const embed = new EmbedBuilder()
    .setTitle(`Welcome to ${config.organisationName}`)
    .setColor(0x1abc9c)
    .setDescription(
      [
        `You've been added to our personnel files${record.currentPosition ? ` as **${record.currentPosition}**` : ""}.`,
        "",
        "Please fill in your character's details: your name, date of birth, phone number and address. They go on your personnel file, where staff can see them.",
        "",
        accountUrl()
          ? "You can change them any time after by signing in to the dashboard with Discord: **Your account**, under your name."
          : "You can ask a member of staff to change them any time after.",
      ].join("\n"),
    )
    .setFooter({ text: `${config.organisationName} • Record #${record.sequence}` });

  const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${DETAILS_PREFIX}:${record.id}`)
      .setLabel("Fill in my details")
      .setEmoji("📝")
      .setStyle(ButtonStyle.Primary),
  );
  const url = accountUrl();
  if (url) {
    buttons.addComponents(new ButtonBuilder().setLabel("Your account").setURL(url).setStyle(ButtonStyle.Link));
  }

  return user
    .send({ embeds: [embed], components: [buttons] })
    .then(() => true)
    .catch(() => false);
}

/** The record behind a press, if it's still theirs to fill in. */
async function recordFor(
  interaction: ButtonInteraction | ModalSubmitInteraction,
  recordId: number,
): Promise<ApplicationRow | null> {
  const record = store.getApplication(recordId);
  const live =
    record &&
    record.status === "accepted" &&
    record.userId === interaction.user.id &&
    !EMPLOYMENT_STATUS_META[record.employmentStatus].former;
  if (live) return record;

  await interaction.reply({
    content:
      record && record.userId !== interaction.user.id
        ? "That form isn't yours."
        : "That personnel file is no longer open, so there's nothing to fill in.",
    flags: MessageFlags.Ephemeral,
  });
  return null;
}

/** The button: the form, filled in with whatever's already on the file. */
export async function handleDetailsButton(interaction: ButtonInteraction, recordId: number): Promise<void> {
  const record = await recordFor(interaction, recordId);
  if (!record) return;

  const answers = store.getAnswerMap(record.id);
  const street = [answers.get("address"), answers.get("city"), answers.get("state")].filter(Boolean).join(", ");
  const input = (id: string, label: string, value: string | undefined, required: boolean, placeholder?: string) => {
    const box = new TextInputBuilder()
      .setCustomId(id)
      .setLabel(label)
      .setStyle(TextInputStyle.Short)
      .setRequired(required)
      .setMaxLength(id === "address" ? 120 : 60);
    if (value) box.setValue(value);
    if (placeholder) box.setPlaceholder(placeholder);
    return new ActionRowBuilder<TextInputBuilder>().addComponents(box);
  };

  await interaction.showModal(
    new ModalBuilder()
      .setCustomId(`${DETAILS_MODAL_PREFIX}:${record.id}`)
      .setTitle("Your details")
      .addComponents(
        input("first_name", "First name", answers.get("first_name"), true),
        input("surname", "Surname", answers.get("surname"), true),
        input("dob", "Date of birth", answers.get("dob"), false, "04/JUN/1990"),
        input("phone", "Phone number", answers.get("phone"), false),
        input("address", "Address: street, city, state", street || undefined, false, "1 Grove Street, Los Santos, San Andreas"),
      ),
  );
}

/** The form, sent: saved as if they'd typed it on the account page. */
export async function handleDetailsModal(interaction: ModalSubmitInteraction, recordId: number): Promise<void> {
  const record = await recordFor(interaction, recordId);
  if (!record) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const value = (id: string) => interaction.fields.getTextInputValue(id).trim();
  // One line in the form, three on the file, split the same way a file
  // opened by hand splits it.
  const [street = "", city = "", state = ""] = value("address").split(",").map((part) => part.trim());

  const result = await editFields(interaction.client, interaction.user.id, record, {
    first_name: value("first_name"),
    surname: value("surname"),
    dob: value("dob"),
    phone: value("phone"),
    address: street,
    city,
    state,
  });

  const later = accountUrl() ? `\nYou can change them any time on the dashboard: ${accountUrl()}` : "";
  await interaction.editReply({
    content: result.ok
      ? `✅ Thank you, your details are on your file.${later}`
      : result.reason.startsWith("Nothing to save")
        ? `Those are already on your file.${later}`
        : `That wasn't saved: ${result.reason} Press the button again to fix it.`,
  });
}
