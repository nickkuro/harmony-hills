import { randomBytes } from "node:crypto";
import {
  ChannelType,
  EmbedBuilder,
  type Client,
  type ForumChannel,
  type GuildTextBasedChannel,
} from "discord.js";
import * as store from "../db/store.js";
import * as forms from "../db/donationForms.js";
import { logAction } from "../audit.js";
import { env } from "../config.js";
import { formatMoney } from "../treasury.js";
import { sanitiseThreadName } from "../naming.js";
import type { GuildConfig } from "../types.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * The large-donation form.
 *
 * Past a set amount in a calendar year a donor's funds are verified and they
 * sign a donation form. The form is a link: a random address only the donor
 * is given, where they fill in what the form needs. Staff then reach out to
 * have it signed, and mark it signed and filed on the dashboard.
 *
 * A link is made by staff whenever they like, and by the bot on its own the
 * first time a donor's year reaches the "reach out" amount — sent to the donor
 * by DM where their Discord account is known, and to staff in the donations
 * channel either way.
 */

const COLOUR = 0xc7662a;

/** The address of a form, or null when the website isn't switched on. */
export function formUrl(form: forms.DonationFormRow): string | null {
  return env.web ? `${env.web.publicUrl}/donation-form/${form.token}` : null;
}

function dashboardUrl(form: forms.DonationFormRow): string | null {
  return env.web ? `${env.web.publicUrl}/donations/forms/${form.id}` : null;
}

/** A donor's key for a payment link, from who made it. */
export function donorKeyFor(input: {
  characterId?: number | null;
  userId?: string | null;
  gtawId?: number | null;
}): string | null {
  if (input.characterId) return `char:${input.characterId}`;
  if (input.userId) return `user:${input.userId}`;
  if (input.gtawId) return `gtaw:${input.gtawId}`;
  return null;
}

/** The donor's live form for the year, or a new one. */
export function issueForm(input: {
  guildId: string;
  year: number;
  donorKey: string | null;
  donorName: string;
  userId: string | null;
  madeBy: string | null;
}): { form: forms.DonationFormRow; created: boolean } {
  if (input.donorKey) {
    const live = forms.getLiveFormFor(input.guildId, input.donorKey, input.year);
    if (live) return { form: live, created: false };
  }
  const form = forms.createDonationForm({ ...input, token: randomBytes(24).toString("base64url") });
  return { form, created: true };
}

/** Posts to the donations channel, as a thread where it's a forum. */
async function postToDonations(
  client: Client,
  config: GuildConfig,
  title: string,
  embed: EmbedBuilder,
): Promise<void> {
  if (!config.donationChannelId) return;
  const ping =
    config.donationPingRoleIds.length > 0
      ? config.donationPingRoleIds.map((id) => `<@&${id}>`).join(" ")
      : undefined;
  try {
    const channel = await client.channels.fetch(config.donationChannelId);
    if (!channel) return;
    if (channel.type === ChannelType.GuildForum) {
      await (channel as ForumChannel).threads.create({
        name: sanitiseThreadName(title, "Donation form"),
        message: { content: ping, embeds: [embed], allowedMentions: { roles: config.donationPingRoleIds, users: [] } },
        reason: "Donation form",
      });
    } else if (channel.isTextBased() && !channel.isDMBased()) {
      await (channel as GuildTextBasedChannel).send({
        content: ping,
        embeds: [embed],
        allowedMentions: { roles: config.donationPingRoleIds, users: [] },
      });
    }
  } catch (error) {
    console.error("[donations] couldn't post about a donation form", error);
  }
}

/** Sends the donor their form link, where we know who they are on Discord. */
async function reachOut(
  client: Client,
  config: GuildConfig,
  form: forms.DonationFormRow,
  total: number,
): Promise<boolean> {
  const url = formUrl(form);
  if (!form.userId || !url) return false;
  const user = await client.users.fetch(form.userId).catch(() => null);
  if (!user) return false;
  const sent = await user
    .send({
      content: [
        `**Thank you.** Your giving to ${config.organisationName} has reached **${formatMoney(total)}** this year.`,
        "",
        `Once giving passes **${formatMoney(config.donationFormLimit)}** in a single year, we're required to verify the funds and have you complete a donation form. It's a legal obligation on us rather than a judgement of you.`,
        "",
        `Your form is here, and only you have this link: ${url}`,
        "Fill it in whenever suits, and we'll reach out to have it signed.",
      ].join("\n"),
    })
    .catch(() => null);
  return Boolean(sent);
}

/**
 * Looks at everybody's year, and reaches out to anybody who has just reached
 * the "reach out" amount, or just passed the limit. Each happens once per
 * donor per year. Run after every sweep of the bank.
 */
export async function checkDonationLimits(client: Client, config: GuildConfig): Promise<void> {
  // Zero switches a line off. Whichever comes first is where anybody is worth a look.
  const lines = [config.donationFormWarnAt, config.donationFormLimit].filter((amount) => amount > 0);
  if (lines.length === 0) return;
  const lowest = Math.min(...lines);
  const year = forms.currentYear();

  for (const donor of forms.donorYears(config.guildId, year)) {
    if (donor.total < lowest) break; // Largest first: nobody after this is near.

    if (config.donationFormWarnAt > 0 && donor.total >= config.donationFormWarnAt && forms.markLimitAlert(config.guildId, donor.donorKey, year, "approaching")) {
      const { form } = issueForm({
        guildId: config.guildId,
        year,
        donorKey: donor.donorKey,
        donorName: donor.name,
        userId: donor.userId,
        madeBy: null,
      });
      const dmed = form.status === "open" ? await reachOut(client, config, form, donor.total) : false;
      const where = dashboardUrl(form);

      await postToDonations(
        client,
        config,
        `Donation form — ${donor.name}`,
        new EmbedBuilder()
          .setTitle(`📝 ${donor.name} is nearing the donation form limit`)
          .setColor(COLOUR)
          .setDescription(
            [
              `**${formatMoney(donor.total)}** given this year across ${donor.payments} payment${donor.payments === 1 ? "" : "s"}. The form is required past **${formatMoney(config.donationFormLimit)}**.`,
              "",
              dmed
                ? "Their form link has been sent to them by DM."
                : "**Their Discord account isn't known, so the link hasn't been sent.** Copy it from the dashboard and get it to them.",
              where ? `[Their form, on the dashboard](${where})` : "",
            ].join("\n"),
          ),
      );

      logAction(client, {
        guildId: config.guildId,
        actorId: client.user?.id ?? config.guildId,
        action: "donation.form.issued",
        summary: `Donation form opened for ${donor.name}, nearing the limit`,
        level: "important",
        details: [
          { name: "Given this year", value: formatMoney(donor.total) },
          { name: "Sent to them", value: dmed ? "by DM" : "no — Discord account unknown" },
        ],
      });
    }

    if (config.donationFormLimit > 0 && donor.total > config.donationFormLimit && forms.markLimitAlert(config.guildId, donor.donorKey, year, "passed")) {
      const live = forms.getLiveFormFor(config.guildId, donor.donorKey, year);
      if (live?.status === "signed") continue;

      const where = live ? dashboardUrl(live) : null;
      await postToDonations(
        client,
        config,
        `Over the limit — ${donor.name}`,
        new EmbedBuilder()
          .setTitle(`⚠️ ${donor.name} has passed ${formatMoney(config.donationFormLimit)} this year`)
          .setColor(0xb83232)
          .setDescription(
            [
              `**${formatMoney(donor.total)}** given this year, and their donation form isn't signed yet${live ? ` (it's ${live.status === "submitted" ? "filled in and waiting to be signed" : "not filled in yet"})` : ""}.`,
              where ? `[Their form, on the dashboard](${where})` : "",
            ].join("\n"),
          ),
      );
      logAction(client, {
        guildId: config.guildId,
        actorId: client.user?.id ?? config.guildId,
        action: "donation.form.limit",
        summary: `${donor.name} passed the donation form limit without a signed form`,
        level: "important",
        danger: true,
        details: [{ name: "Given this year", value: formatMoney(donor.total) }],
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Filling it in
// ---------------------------------------------------------------------------

export interface FormCheck {
  answers: forms.FormAnswers;
  errors: Partial<Record<keyof forms.FormAnswers, string>>;
}

const tidy = (value: unknown, max: number): string =>
  (typeof value === "string" ? value : "").replace(/\s+/g, " ").trim().slice(0, max);

/** Reads and checks what was typed into the form. */
export function checkForm(raw: Record<string, unknown>): FormCheck {
  const answers: forms.FormAnswers = {
    title: tidy(raw.title, 24),
    name: tidy(raw.name, 96),
    routing: tidy(raw.routing, 32),
    address: tidy(raw.address, 160),
    forum: tidy(raw.forum, 100),
    total: tidy(raw.total, 20),
    reason: (typeof raw.reason === "string" ? raw.reason : "").trim().slice(0, 1000),
  };
  const errors: FormCheck["errors"] = {};

  if (!answers.title) errors.title = "Your title, like Mr., Ms. or Dr.";
  if (!answers.name) errors.name = "Your full name.";
  else if (!answers.name.includes(" ")) errors.name = "Your full name: first name and surname.";
  if (answers.routing.replace(/\D/g, "").length < 4) errors.routing = "That doesn't look like a routing number.";
  if (!answers.address) errors.address = "Your address.";
  const total = Number(answers.total.replace(/[$,\s]/g, ""));
  if (!Number.isInteger(total) || total <= 0) errors.total = "The total you've given this year, in whole dollars.";
  else answers.total = String(total);
  if (!answers.reason) errors.reason = "A line on why you're giving.";

  return { answers, errors };
}

/** The donor sends the form in, or changes what they sent before it's signed. */
export async function submitForm(
  client: Client,
  form: forms.DonationFormRow,
  raw: Record<string, unknown>,
): Promise<OpResult<forms.DonationFormRow> & { errors?: FormCheck["errors"]; answers?: forms.FormAnswers }> {
  if (form.status === "signed" || form.status === "closed") {
    return fail("This form has already been signed and filed, so it can't be changed here.");
  }
  const checked = checkForm(raw);
  if (Object.keys(checked.errors).length > 0) {
    return { ok: false, reason: "Some answers need another look.", errors: checked.errors, answers: checked.answers };
  }

  const first = form.status === "open";
  const saved = forms.saveFormAnswers(form.id, checked.answers);
  const config = store.getConfig(form.guildId);
  const where = dashboardUrl(saved);

  await postToDonations(
    client,
    config,
    `Donation form in — ${checked.answers.name}`,
    new EmbedBuilder()
      .setTitle(first ? `📝 Donation form filled in: ${checked.answers.name}` : `✏️ Donation form changed: ${checked.answers.name}`)
      .setColor(COLOUR)
      .setDescription(
        [
          `**${formatMoney(Number(checked.answers.total))}** declared for ${saved.year}. Reach out to have it signed, then mark it signed on the dashboard.`,
          where ? `[Read it on the dashboard](${where})` : "",
        ].join("\n"),
      ),
  );

  logAction(client, {
    guildId: form.guildId,
    actorId: form.userId ?? client.user?.id ?? form.guildId,
    action: first ? "donation.form.submitted" : "donation.form.changed",
    summary: `${first ? "Donation form filled in" : "Donation form changed"} by ${checked.answers.name}`,
    level: "important",
    details: [
      { name: "Declared", value: formatMoney(Number(checked.answers.total)) },
      { name: "Year", value: String(saved.year) },
    ],
  });

  return ok(saved, [
    first
      ? "Thank you — your form is in. We'll reach out to you to have it signed."
      : "Updated. We'll use these answers when we reach out to have it signed.",
  ]);
}

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

/** A new link for a donor, made by a member of staff. */
export function makeForm(
  client: Client,
  actorId: string,
  guildId: string,
  donorName: string,
): OpResult<forms.DonationFormRow> {
  const name = donorName.replace(/\s+/g, " ").trim().slice(0, 96);
  const { form } = issueForm({
    guildId,
    year: forms.currentYear(),
    donorKey: null,
    donorName: name,
    userId: null,
    madeBy: actorId,
  });
  logAction(client, {
    guildId,
    actorId,
    action: "donation.form.made",
    summary: `Made a donation form link${name ? ` for ${name}` : ""}`,
    level: "minor",
  });
  return ok(form, ["Form link made. Copy it below and send it to the donor — anybody with the link can fill it in."]);
}

export function markSigned(
  client: Client,
  actorId: string,
  form: forms.DonationFormRow,
): OpResult<forms.DonationFormRow> {
  if (form.status !== "submitted") {
    return fail(form.status === "open" ? "They haven't filled it in yet." : "This form is already signed or closed.");
  }
  const updated = forms.setFormStatus(form.id, "signed", actorId);
  logAction(client, {
    guildId: form.guildId,
    actorId,
    action: "donation.form.signed",
    summary: `Donation form signed: ${form.answers.name ?? form.donorName}`,
    level: "important",
    details: [{ name: "Declared", value: form.answers.total ? formatMoney(Number(form.answers.total)) : "—" }],
  });
  return ok(updated, ["Marked signed and filed."]);
}

export function closeForm(
  client: Client,
  actorId: string,
  form: forms.DonationFormRow,
): OpResult<forms.DonationFormRow> {
  if (form.status === "closed") return fail("It's already closed.");
  const updated = forms.setFormStatus(form.id, "closed", actorId);
  logAction(client, {
    guildId: form.guildId,
    actorId,
    action: "donation.form.closed",
    summary: `Donation form closed: ${form.answers.name ?? form.donorName ?? "no name"}`,
    level: "minor",
  });
  return ok(updated, ["Closed. Its link no longer takes answers."]);
}
