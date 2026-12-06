import { positionsForTrack } from "../positions.js";
import {
  ActionRowBuilder,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ChatInputCommandInteraction,
  type ModalSubmitInteraction,
} from "discord.js";
import * as store from "./../db/store.js";
import { trackLabel } from "../tracks.js";
import { accessName, hasFeature, mayOverrideProbation, type Access } from "../permissions.js";
import {
  describeProgress,
  describeTerms,
  probationProgress,
} from "../probation.js";

import { buildPersonnelContainer } from "../personnel.js";
import {
  handleActivityReport,
  handleActivitySweep,
} from "../activitySweep.js";
import { handleRebuildCommand } from "../personnelRebuild.js";
// Namespaced because several ops share a name with the handler that calls
// them, and a bare import would be silently shadowed by the local function.
import * as personnelOps from "../ops/personnel.js";
import * as disciplineOps from "../ops/discipline.js";
import {
  DISCIPLINARY_META,
  isDisciplinaryType,
  EMPLOYMENT_STATUSES,
  EMPLOYMENT_STATUS_META,
  isEmploymentStatus,
  isTrack,
  type ApplicationRow,
  type EmploymentStatus,
} from "../types.js";
import { outcomeReply } from "../retry.js";

export const PERSONNEL_ADD_MODAL_PREFIX = "app:personnelAdd";

/** What each subcommand needs. Anything unlisted needs Edit records. */
const PERSONNEL_ACCESS: Record<string, Access> = {
  view: "personnel.view",
  roster: "personnel.view",
  promote: "personnel.positions",
  "second-job": "personnel.positions",
  track: "personnel.positions",
  add: "personnel.positions",
  status: "personnel.standing",
  discipline: "discipline.issue",
  rescind: "discipline.issue",
  "activity-check": "discipline.issue",
  "activity-sweep": "discipline.issue",
  record: "discipline.view",
  "activity-report": "discipline.view",
};

export async function handlePersonnelCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const config = store.getConfig(interaction.guildId);

  // Ahead of the gate: probation terms are Human Resources' and management's,
  // which is a rank rather than the personnel feature. The op checks it.
  if (interaction.options.getSubcommand() === "probation") {
    await probation(interaction);
    return;
  }

  const subcommand = interaction.options.getSubcommand();
  const needs = PERSONNEL_ACCESS[subcommand] ?? "personnel.edit";
  if (!hasFeature(interaction.member, config, needs)) {
    await interaction.reply({
      content: `That needs **${accessName(needs)}**, which your position doesn't open.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  switch (subcommand) {
    case "view":
      await viewRecord(interaction);
      return;
    case "roster":
      await showRoster(interaction);
      return;
    case "promote":
      await changePosition(interaction);
      return;
    case "second-job":
      await setSecondJob(interaction);
      return;
    case "track":
      await changeTrack(interaction);
      return;
    case "status":
      await changeStatus(interaction);
      return;
    case "note":
      await addNote(interaction);
      return;
    case "edit":
      await editField(interaction);
      return;
    case "add":
      await showAddModal(interaction);
      return;
    case "discipline":
      await addDiscipline(interaction);
      return;
    case "record":
      await showRecord(interaction);
      return;
    case "rescind":
      await rescindDiscipline(interaction);
      return;
    case "ooc":
      await showOocModal(interaction);
      return;
    case "rebuild-records":
      await handleRebuildCommand(interaction);
      return;
    case "activity-check":
      await startActivityCheck(interaction);
      return;
    case "activity-sweep":
      await handleActivitySweep(interaction);
      return;
    case "activity-report":
      await handleActivityReport(interaction);
      return;
    default:
      await interaction.reply({
        content: "Unknown subcommand.",
        flags: MessageFlags.Ephemeral,
      });
  }
}

/** Resolves the record for the targeted member, replying if there isn't one. */
async function resolveRecord(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<ApplicationRow | null> {
  const user = interaction.options.getUser("user", true);
  const record = store.getPersonnelRecord(interaction.guildId, user.id);

  if (!record) {
    await interaction.reply({
      content: `<@${user.id}> has no personnel record. If they were taken on before the bot, add one with \`/personnel add\`.`,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { users: [] },
    });
    return null;
  }

  return record;
}

// ---------------------------------------------------------------------------
// Viewing
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Out-of-character details
// ---------------------------------------------------------------------------

export const OOC_MODAL_PREFIX = "app:oocinfo";

/**
 * Collects the OOC block.
 *
 * A modal rather than command options, because these are three related details
 * usually filled in together, and the Discord handle is prefilled from the
 * member so it's a confirmation rather than retyping.
 */
async function showOocModal(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const user = interaction.options.getUser("user", true);
  const record = store.getPersonnelRecord(interaction.guildId, user.id);

  if (!record) {
    await interaction.reply({
      content: `<@${user.id}> has no personnel record. Open one with \`/personnel add\`.`,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    });
    return;
  }

  const member = await interaction.guild.members.fetch(user.id).catch(() => null);
  const existing = record.oocInfo;

  await interaction.showModal(
    new ModalBuilder()
      .setCustomId(`${OOC_MODAL_PREFIX}:${record.id}`)
      .setTitle(`(( OOC )) — record #${record.sequence}`)
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("forum")
            .setLabel("GTA:W forum username")
            .setStyle(TextInputStyle.Short)
            .setMaxLength(100)
            .setRequired(false)
            .setValue(existing.forumName ?? ""),
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("discord")
            .setLabel("Discord username")
            .setStyle(TextInputStyle.Short)
            .setMaxLength(100)
            .setRequired(false)
            .setValue(existing.discordName ?? member?.user.username ?? ""),
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("timezone")
            .setLabel("Timezone, if they've said")
            .setStyle(TextInputStyle.Short)
            .setMaxLength(60)
            .setRequired(false)
            .setPlaceholder("e.g. GMT, EST, UTC+2")
            .setValue(existing.timezone ?? ""),
        ),
      ),
  );
}

export async function handleOocModal(
  interaction: ModalSubmitInteraction,
  applicationId: number,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const record = store.getApplication(applicationId);
  if (!record) {
    await interaction.reply({
      content: "That record no longer exists.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const field = (id: string): string | null =>
    interaction.fields.getTextInputValue(id).trim() || null;

  const result = await personnelOps.setOocInfo(interaction.client, interaction.user.id, record, {
    forumName: field("forum"),
    discordName: field("discord"),
    timezone: field("timezone"),
  });

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { parse: [] },
  });
}

async function viewRecord(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const record = await resolveRecord(interaction);
  if (!record) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const config = store.getConfig(interaction.guildId);
  const member = await interaction.guild.members
    .fetch(record.userId)
    .catch(() => null);

  await interaction.editReply({
    components: [
      buildPersonnelContainer(
        config,
        record,
        store.getAnswerMap(record.id),
        member,
      ),
    ],
    flags: MessageFlags.IsComponentsV2,
  });
}

async function showRoster(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const filter = interaction.options.getString("status");
  const roster = store.getRoster(
    interaction.guildId,
    filter && isEmploymentStatus(filter) ? filter : undefined,
  );

  if (roster.length === 0) {
    await interaction.reply({
      content: filter
        ? `Nobody is currently **${filter}**.`
        : "Nobody has been taken on yet.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Group by employment status so current staff read first.
  const grouped = new Map<EmploymentStatus, string[]>();
  for (const person of roster) {
    const answers = store.getAnswerMap(person.id);
    const name =
      [answers.get("first_name"), answers.get("surname")]
        .filter(Boolean)
        .join(" ") || `<@${person.userId}>`;
    const position =
      person.currentPosition ?? trackLabel(person.track);

    const list = grouped.get(person.employmentStatus) ?? [];
    list.push(`\`#${person.sequence}\` **${name}** — ${position}`);
    grouped.set(person.employmentStatus, list);
  }

  const sections: string[] = [];
  for (const status of EMPLOYMENT_STATUSES) {
    const list = grouped.get(status);
    if (!list) continue;
    const meta = EMPLOYMENT_STATUS_META[status];
    sections.push(
      `${meta.emoji} **${meta.label}** (${list.length})\n${list.join("\n")}`,
    );
  }

  const embed = new EmbedBuilder()
    .setTitle("Personnel roster")
    .setColor(EMPLOYMENT_STATUS_META.active.color)
    .setDescription(sections.join("\n\n").slice(0, 4000))
    .setFooter({ text: `${roster.length} record(s)` });

  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}

// ---------------------------------------------------------------------------
// Promotions and transfers
// ---------------------------------------------------------------------------

async function changePosition(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const record = await resolveRecord(interaction);
  if (!record) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await personnelOps.changePosition(interaction.client, interaction.user.id, record, {
    position: interaction.options.getString("position", true),
    note: interaction.options.getString("note"),
    lateral: interaction.options.getBoolean("lateral") ?? false,
    keepPrevious: interaction.options.getBoolean("keep_previous") ?? false,
  });

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

/** A job somebody still does alongside their position, or taking it away. */
async function setSecondJob(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const record = await resolveRecord(interaction);
  if (!record) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await personnelOps.setSecondJob(interaction.client, interaction.user.id, record, {
    position: interaction.options.getString("position"),
    note: interaction.options.getString("note"),
  });

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

/**
 * Moves someone between tracks.
 *
 * Not the same as a promotion: the track decides whether they are on the
 * payroll at all, so this is the difference between a founder appearing in a
 * payment run and never being seen by one. The position usually needs changing
 * with it, since the two tracks offer different lists.
 */
async function changeTrack(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const record = await resolveRecord(interaction);
  if (!record) return;

  const next = interaction.options.getString("track", true);
  if (!isTrack(next)) {
    await interaction.reply({
      content: "Unknown track.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await personnelOps.changeTrack(interaction.client, interaction.user.id, record, {
    track: next,
    position: interaction.options.getString("position"),
    note: interaction.options.getString("note"),
  });

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

// ---------------------------------------------------------------------------
// Employment status
// ---------------------------------------------------------------------------

async function changeStatus(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const record = await resolveRecord(interaction);
  if (!record) return;

  const next = interaction.options.getString("status", true);
  if (!isEmploymentStatus(next)) {
    await interaction.reply({
      content: "Unknown status.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await personnelOps.changeStanding(interaction.client, interaction.user.id, record, {
    status: next,
    note: interaction.options.getString("note"),
  });

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

/**
 * Sees or sets one person's probation.
 *
 * With nothing but a user it is a look: where they are, on whose terms, and
 * why it hasn't ended if it hasn't. Anything else is a change, which the op
 * holds to Human Resources and management.
 */
async function probation(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const config = store.getConfig(interaction.guildId);
  const allowed =
    mayOverrideProbation(interaction.member, config) ||
    hasFeature(interaction.member, config, "personnel.edit");

  if (!allowed) {
    await interaction.reply({
      content: "Probation terms are for Human Resources and management.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const record = await resolveRecord(interaction);
  if (!record) return;

  const measure = interaction.options.getString("measure");
  const length = interaction.options.getInteger("length");
  const reset = interaction.options.getBoolean("default") === true;

  if (!measure && !reset) {
    if (length !== null) {
      await interaction.reply({
        content: "Say what the length is counted in, with `measure:`.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const progress = probationProgress(record, config);
    const lines = progress
      ? [
          `🟡 <@${record.userId}> is on probation, since <t:${Math.floor(progress.startedAt / 1000)}:D>.`,
          `**Terms:** ${describeTerms(progress.terms)}${progress.terms.own ? " — their own" : " — the default"}`,
          `**So far:** ${describeProgress(progress)}`,
          progress.held
            ? `**Won't end by itself yet:** ${progress.held}`
            : progress.met
              ? "They've done enough — the sweep will pass them within the minute."
              : "",
        ]
      : [
          record.probationPassedAt !== null
            ? `<@${record.userId}> came off probation <t:${Math.floor(record.probationPassedAt / 1000)}:D>.`
            : `<@${record.userId}> isn't on probation.`,
          `The default for new hires is **${describeTerms({ measure: config.probationMeasure, target: config.probationTarget, own: false })}**.`,
        ];

    await interaction.reply({
      content: lines.filter(Boolean).join("\n"),
      flags: MessageFlags.Ephemeral,
      allowedMentions: { users: [] },
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await personnelOps.setProbationTerms(
    interaction.client,
    interaction.user.id,
    record,
    reset ? { measure: null, target: null } : { measure, target: length },
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

async function addNote(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const record = await resolveRecord(interaction);
  if (!record) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await personnelOps.addNote(
    interaction.client,
    interaction.user.id,
    record,
    interaction.options.getString("note", true),
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

async function editField(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const record = await resolveRecord(interaction);
  if (!record) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await personnelOps.editField(interaction.client, interaction.user.id, record, {
    field: interaction.options.getString("field", true),
    value: interaction.options.getString("value", true),
  });

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

// ---------------------------------------------------------------------------
// Disciplinary actions
// ---------------------------------------------------------------------------

/** Discipline sits under personnel but has its own permissions. */
async function requireDiscipline(
  interaction: ChatInputCommandInteraction<"cached">,
  access: Access = "discipline.issue",
): Promise<boolean> {
  const config = store.getConfig(interaction.guildId);
  if (hasFeature(interaction.member, config, access)) return true;

  await interaction.reply({
    content: `That needs **${accessName(access)}**, which your position doesn't open.`,
    flags: MessageFlags.Ephemeral,
  });
  return false;
}

async function addDiscipline(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  if (!(await requireDiscipline(interaction))) return;


  const type = interaction.options.getString("type", true);
  if (!isDisciplinaryType(type)) {
    await interaction.reply({
      content: "Unknown type.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await disciplineOps.fileConductRecord(
    interaction.client,
    interaction.user.id,
    interaction.guildId,
    {
      userId: interaction.options.getUser("user", true).id,
      type,
      reason: interaction.options.getString("reason", true),
      notes: interaction.options.getString("notes"),
      expiresDays: interaction.options.getInteger("expires-days"),
    },
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

async function showRecord(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  if (!(await requireDiscipline(interaction, "discipline.view"))) return;

  const user = interaction.options.getUser("user", true);
  const records = store.getDisciplinaryFor(interaction.guildId, user.id);

  if (records.length === 0) {
    await interaction.reply({
      content: `<@${user.id}> has a clean record. Nothing on file.`,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { users: [] },
    });
    return;
  }

  const active = records.filter(
    (r) => r.state === "active" && DISCIPLINARY_META[r.type].counts,
  );

  const lines = records.map((record) => {
    const meta = DISCIPLINARY_META[record.type];
    const state =
      record.state === "voided"
        ? " ~~rescinded~~"
        : record.state === "expired"
          ? " *(expired)*"
          : record.state === "pending"
            ? " *(awaiting reply)*"
            : record.state === "no_response"
              ? " *(no reply)*"
              : record.state === "acknowledged"
                ? " *(answered)*"
                : "";

    return `\`#${record.id}\` ${meta.emoji} **${meta.label}**${state} — <t:${Math.floor(record.issuedAt / 1000)}:d> by <@${record.issuedBy}>\n   ${record.reason.slice(0, 150)}`;
  });

  const embed = new EmbedBuilder()
    .setTitle(`Disciplinary record — ${user.tag}`)
    .setColor(active.length > 0 ? 0xf97316 : 0x22c55e)
    .setDescription(lines.join("\n").slice(0, 4000))
    .setFooter({
      text: `${active.length} active mark(s) · ${records.length} entr${records.length === 1 ? "y" : "ies"} total`,
    });

  await interaction.reply({
    embeds: [embed],
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });
}

async function rescindDiscipline(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  if (!(await requireDiscipline(interaction))) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await disciplineOps.rescindRecord(
    interaction.client,
    interaction.user.id,
    interaction.guildId,
    {
      id: interaction.options.getInteger("id", true),
      reason: interaction.options.getString("reason"),
    },
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

async function startActivityCheck(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  if (!(await requireDiscipline(interaction))) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await disciplineOps.startActivityCheck(
    interaction.client,
    interaction.user.id,
    interaction.guildId,
    {
      userId: interaction.options.getUser("user", true).id,
      days: interaction.options.getInteger("days"),
      note: interaction.options.getString("note"),
    },
  );

  await interaction.editReply({
    content: outcomeReply(interaction, result),
    allowedMentions: { users: [], roles: [] },
  });
}

// ---------------------------------------------------------------------------
// Adding someone who predates the bot
// ---------------------------------------------------------------------------

async function showAddModal(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const user = interaction.options.getUser("user", true);
  const existing = store.getPersonnelRecord(interaction.guildId, user.id);

  if (existing) {
    await interaction.reply({
      content: `<@${user.id}> already has a record (\`#${existing.sequence}\`). Use \`/personnel edit\` or \`/personnel promote\` instead.`,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { users: [] },
    });
    return;
  }

  const track = interaction.options.getString("track") ?? "paid";
  const position = interaction.options.getString("position", true).trim();

  // Checked before the form, not after: the position rides on the form's
  // custom id, and nobody should fill in five boxes to hear it was wrong.
  const offered = isTrack(track) ? positionsForTrack(store.getConfig(interaction.guildId), track) : [];
  if (!offered.includes(position)) {
    await interaction.reply({
      content: offered.length > 0
        ? `**${position}** isn't a ${track} position. Pick one of: ${offered.join(", ")}.`
        : "That track has no positions.",
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    });
    return;
  }

  const modal = new ModalBuilder()
    .setCustomId(`${PERSONNEL_ADD_MODAL_PREFIX}:${user.id}:${track}`)
    .setTitle(`Add ${user.username} to personnel`)
    .addComponents(
      row("full_name", "Character name (first and surname)", TextInputStyle.Short, true, 96),
      row("dob", "Date of birth (optional)", TextInputStyle.Short, false, 32),
      row("phone", "Phone number (optional)", TextInputStyle.Short, false, 24),
      row(
        "address",
        "Address: street, city, state (optional)",
        TextInputStyle.Short,
        false,
        200,
      ),
      row("routing", "Bank routing number (optional)", TextInputStyle.Short, false, 32),
    );

  // Position travels on the custom id so the modal keeps all five inputs.
  modal.setCustomId(
    `${PERSONNEL_ADD_MODAL_PREFIX}:${user.id}:${track}:${position.slice(0, 60)}`,
  );

  await interaction.showModal(modal);
}

function row(
  id: string,
  label: string,
  style: TextInputStyle,
  required: boolean,
  maxLength: number,
): ActionRowBuilder<TextInputBuilder> {
  return new ActionRowBuilder<TextInputBuilder>().addComponents(
    new TextInputBuilder()
      .setCustomId(id)
      .setLabel(label)
      .setStyle(style)
      .setRequired(required)
      .setMaxLength(maxLength),
  );
}

/** Creates a record for someone who was already working before the bot. */
export async function handlePersonnelAddModal(
  interaction: ModalSubmitInteraction,
  userId: string,
  track: string,
  position: string,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const result = await personnelOps.addToRoster(
    interaction.client,
    interaction.user.id,
    interaction.guildId,
    {
      userId,
      track,
      position,
      fullName: interaction.fields.getTextInputValue("full_name"),
      dob: interaction.fields.getTextInputValue("dob"),
      phone: interaction.fields.getTextInputValue("phone"),
      address: interaction.fields.getTextInputValue("address"),
      routingNumber: interaction.fields.getTextInputValue("routing"),
    },
  );

  await interaction.editReply({
    content: result.ok
      ? [
          ...result.notes,
          "",
          "*Fill in anything missing with `/personnel edit`, including the OOC block.*",
        ].join("\n")
      : result.reason,
    allowedMentions: { users: [] },
  });
}
