import { closureNote, trackIsOpen } from "../tracks.js";
import {
  ActionRowBuilder,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ChatInputCommandInteraction,
  type ForumChannel,
  type GuildForumTagData,
  type ModalSubmitInteraction,
} from "discord.js";
import * as store from "./../db/store.js";
import { defaultConfig } from "../defaults.js";
import { NAMING_TOKENS } from "../naming.js";
import { affectsPanel, refreshPanel } from "../panelManager.js";
import { logAction } from "../audit.js";
import { isFleecaConfigured } from "../fleeca.js";
import {
  FEATURES,
  FEATURE_META,
  permissionMeta,
  permissionsForPosition,
  permissionsOf,
  hasFeature,
} from "../permissions.js";
import { positionNames } from "../positions.js";
import { env } from "../config.js";
import { PROBATION_TARGET_MAX, describeTerms } from "../probation.js";
import {
  EMPLOYMENT_STATUS_META,
  LOG_LEVELS,
  PROBATION_MEASURE_META,
  ROUTING_COLLECTION_MODES,
  STATUSES,
  STATUS_META,
  WORKSPACE_MODES,
  isProbationMeasure,
  type GuildConfig,
  type LogLevel,
  type RoutingCollection,
  type WorkspaceMode,
} from "../types.js";

export const CONFIG_TEXT_MODAL_PREFIX = "app:cfgtext";

/**
 * `/permissions`, which used to be the `permissions` group under `/appconfig`.
 *
 * Split out because `/appconfig` had outgrown Discord's 8000-character cap and
 * would no longer register at all. Same permission check and the same handler
 * underneath — only the words somebody types have changed.
 */
export async function handlePermissionsCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const config = store.getConfig(interaction.guildId);
  if (!hasFeature(interaction.member, config, "config")) {
    await interaction.reply({
      content: "You don't have permission to change the configuration.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await handlePermissions(interaction, interaction.options.getSubcommand());
}

export async function handleAppConfigCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const config = store.getConfig(interaction.guildId);
  if (!hasFeature(interaction.member, config, "config")) {
    await interaction.reply({
      content: "You don't have permission to change the configuration.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const subcommand = interaction.options.getSubcommand();

  switch (subcommand) {
    case "channels":
      await setChannels(interaction);
      return;
    case "workspace":
      await setWorkspace(interaction);
      return;
    case "tokens":
      await showTokens(interaction);
      return;
    case "role-add":
      await changeRole(interaction, true);
      return;
    case "role-remove":
      await changeRole(interaction, false);
      return;
    case "acceptance":
      await setAcceptance(interaction);
      return;
    case "shifts":
      await setShifts(interaction);
      return;
    case "meetings":
      await setMeetings(interaction);
      return;
    case "events":
      await setEvents(interaction);
      return;
    case "discipline":
      await setDiscipline(interaction);
      return;
    case "incidents":
      await setIncidents(interaction);
      return;
    case "sales":
      await setDonations(interaction);
      return;
    case "farm":
      await setFarmTasks(interaction);
      return;
    case "agency":
      await setAgency(interaction);
      return;
    case "rules":
      await setRules(interaction);
      return;
    case "organisation":
      await setOrganisation(interaction);
      return;
    case "text":
      await showTextModal(interaction);
      return;
    case "gtaw":
      await showGtawLinks(interaction);
      return;
    case "logs":
      await setLogs(interaction);
      return;
    case "reset-text":
      await resetPanelText(interaction);
      return;
    case "setup-tags":
      await setupTags(interaction);
      return;
    case "show":
      await showConfig(interaction);
      return;
    case "purge":
      await showPurgeModal(interaction);
      return;
    case "reset":
      await resetConfig(interaction);
      return;
    default:
      await interaction.reply({
        content: "Unknown subcommand.",
        flags: MessageFlags.Ephemeral,
      });
  }
}

// ---------------------------------------------------------------------------
// Channels
// ---------------------------------------------------------------------------

async function setChannels(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const patch: Partial<GuildConfig> = {};
  const changes: string[] = [];

  const panel = interaction.options.getChannel("panel");
  if (panel) {
    patch.panelChannelId = panel.id;
    changes.push(`Panel channel → <#${panel.id}>`);
  }

  const applications = interaction.options.getChannel("applications");
  if (applications) {
    patch.applicationChannelId = applications.id;
    changes.push(`Application threads created under → <#${applications.id}>`);
  }

  const category = interaction.options.getChannel("category");
  if (category) {
    patch.workspaceCategoryId = category.id;
    changes.push(`Application channel category → **${category.name}**`);
  }

  const review = interaction.options.getChannel("review");
  if (review) {
    patch.reviewForumId = review.id;
    changes.push(`Review forum → <#${review.id}>`);
  }

  const personnel = interaction.options.getChannel("personnel");
  if (personnel) {
    patch.personnelChannelId = personnel.id;
    changes.push(
      `Personnel records → <#${personnel.id}>${
        personnel.type === ChannelType.GuildForum
          ? " (a thread per person)"
          : " (one message per person)"
      }`,
    );
  }

  const payroll = interaction.options.getChannel("payroll");
  if (payroll) {
    patch.payrollChannelId = payroll.id;
    changes.push(
      `Payroll announcements → <#${payroll.id}>${
        payroll.type === ChannelType.GuildForum ? " (a thread per run)" : ""
      }`,
    );
  }

  const changelog = interaction.options.getChannel("changelog");
  if (changelog) {
    patch.changelogChannelId = changelog.id;
    changes.push(`Changelog → <#${changelog.id}>`);
  }

  await applyPatch(interaction, patch, changes);
}

// ---------------------------------------------------------------------------
// Workspace behaviour
// ---------------------------------------------------------------------------

async function setWorkspace(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const patch: Partial<GuildConfig> = {};
  const changes: string[] = [];

  const mode = interaction.options.getString("mode");
  if (mode && (WORKSPACE_MODES as string[]).includes(mode)) {
    patch.workspaceMode = mode as WorkspaceMode;
    changes.push(`Workspace mode → \`${mode}\``);
  }

  const nameTemplate = interaction.options.getString("name-template");
  if (nameTemplate) {
    patch.threadNameTemplate = nameTemplate;
    changes.push(`Thread name template → \`${nameTemplate}\``);
  }

  const submittedTemplate = interaction.options.getString(
    "name-template-submitted",
  );
  if (submittedTemplate) {
    patch.threadNameSubmittedTemplate = submittedTemplate;
    changes.push(`Post-submission name template → \`${submittedTemplate}\``);
  }

  const renameOnSubmit = interaction.options.getBoolean("rename-on-submit");
  if (renameOnSubmit !== null) {
    patch.renameOnSubmit = renameOnSubmit ? 1 : 0;
    changes.push(`Rename on submit → **${renameOnSubmit ? "on" : "off"}**`);
  }

  const reviewTitle = interaction.options.getString("review-title-template");
  if (reviewTitle) {
    patch.reviewPostTemplate = reviewTitle;
    changes.push(`Review post title template → \`${reviewTitle}\``);
  }

  const timeout = interaction.options.getInteger("timeout-minutes");
  if (timeout !== null) {
    patch.inactivityTimeoutMinutes = timeout;
    changes.push(`Inactivity timeout → **${timeout} minutes**`);
  }

  const lockOnDecision = interaction.options.getBoolean("lock-on-decision");
  if (lockOnDecision !== null) {
    patch.lockOnDecision = lockOnDecision ? 1 : 0;
    changes.push(`Lock on decision → **${lockOnDecision ? "on" : "off"}**`);
  }

  await applyPatch(interaction, patch, changes);
}

async function showTokens(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const embed = new EmbedBuilder()
    .setTitle("Naming template tokens")
    .setColor(STATUS_META.under_review.color)
    .setDescription(
      [
        "Use these in `name-template`, `name-template-submitted` and `review-title-template`.",
        "",
        ...NAMING_TOKENS.map((token) => `\`${token}\``).join("  ").split("\n"),
        "",
        "**Note:** `{firstname}`, `{surname}`, `{fullname}`, `{title}` and `{position}` are only known *after* the applicant answers those questions, so they belong in the post-submission and review templates rather than the creation template.",
      ].join("\n"),
    );

  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}

// ---------------------------------------------------------------------------
// Roles
// ---------------------------------------------------------------------------

async function changeRole(
  interaction: ChatInputCommandInteraction<"cached">,
  adding: boolean,
): Promise<void> {
  const target = interaction.options.getString("target", true);
  const role = interaction.options.getRole("role", true);
  const config = store.getConfig(interaction.guildId);

  const targets: Record<
    string,
    { key: keyof GuildConfig & string; label: string }
  > = {
    staff: { key: "staffRoleIds", label: "Staff roles" },
    volunteer_ping: { key: "volunteerPingRoleIds", label: "Volunteer ping roles" },
    paid_ping: { key: "paidPingRoleIds", label: "Paid ping roles" },
    volunteer_accept: {
      key: "volunteerAcceptRoleIds",
      label: "Granted when a volunteer is accepted",
    },
    paid_accept: {
      key: "paidAcceptRoleIds",
      label: "Granted when a paid applicant is accepted",
    },
    exempt_ping: { key: "exemptPingRoleIds", label: "Exempt ping roles" },
    exempt_accept: {
      key: "exemptAcceptRoleIds",
      label: "Granted when an exempt applicant is accepted",
    },
    remove_on_accept: {
      key: "removeOnAcceptRoleIds",
      label: "Removed on acceptance",
    },
    shift_ping: { key: "shiftPingRoleIds", label: "Pinged for shifts" },
    meeting_ping: { key: "meetingPingRoleIds", label: "Pinged for meetings" },
    event_ping: { key: "eventPingRoleIds", label: "Pinged for events" },
    incident_ping: {
      key: "incidentPingRoleIds",
      label: "Pinged for incidents",
    },
    donation_ping: {
      key: "donationPingRoleIds",
      label: "Pinged for flagged payments",
    },
    farm_ping: {
      key: "farmTaskPingRoleIds",
      label: "Pinged for farm jobs naming no positions",
    },
  };

  const entry = targets[target];
  if (!entry) {
    await interaction.reply({
      content: "Unknown role target.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const key = entry.key as
    | "staffRoleIds"
    | "volunteerPingRoleIds"
    | "paidPingRoleIds"
    | "volunteerAcceptRoleIds"
    | "paidAcceptRoleIds"
    | "exemptPingRoleIds"
    | "exemptAcceptRoleIds"
    | "removeOnAcceptRoleIds"
    | "shiftPingRoleIds"
    | "meetingPingRoleIds"
    | "incidentPingRoleIds"
    | "donationPingRoleIds";

  const current = new Set(config[key]);
  if (adding) current.add(role.id);
  else current.delete(role.id);

  const label = entry.label;

  const updated = store.updateConfig(interaction.guildId, {
    [key]: [...current],
  });

  const list =
    updated[key].length > 0
      ? updated[key].map((id) => `<@&${id}>`).join(" ")
      : "*none*";

  await interaction.reply({
    content: `${adding ? "Added" : "Removed"} <@&${role.id}>.\n**${label}:** ${list}`,
    flags: MessageFlags.Ephemeral,
    allowedMentions: { roles: [] },
  });
}

// ---------------------------------------------------------------------------
// Acceptance actions
// ---------------------------------------------------------------------------

async function setAcceptance(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const patch: Partial<GuildConfig> = {};
  const changes: string[] = [];

  const rename = interaction.options.getBoolean("rename");
  if (rename !== null) {
    patch.renameOnAccept = rename ? 1 : 0;
    changes.push(`Rename on acceptance → **${rename ? "on" : "off"}**`);
  }

  const template = interaction.options.getString("nickname-template");
  if (template) {
    patch.nicknameTemplate = template;
    changes.push(`Nickname template → \`${template}\``);
  }

  const routing = interaction.options.getString("collect-routing");
  if (routing && (ROUTING_COLLECTION_MODES as string[]).includes(routing)) {
    patch.collectRouting = routing as RoutingCollection;
    changes.push(
      `Ask for a routing number → **${
        routing === "off"
          ? "never"
          : routing === "paid"
            ? "paid applicants only"
            : "volunteers and paid"
      }**`,
    );
  }

  const personnelTitle = interaction.options.getString(
    "personnel-title-template",
  );
  if (personnelTitle) {
    patch.personnelTitleTemplate = personnelTitle;
    changes.push(`Personnel record title → \`${personnelTitle}\``);
  }

  /*
   * The two halves of probation are read together, because a number means
   * nothing without its unit: switching from days to shifts leaves "14", and
   * the reply says so rather than letting fourteen shifts arrive unnoticed.
   */
  const measureOption = interaction.options.getString("probation-measure");
  const lengthOption = interaction.options.getInteger("probation-length");
  if (measureOption !== null || lengthOption !== null) {
    const current = store.getConfig(interaction.guildId);
    const measure =
      measureOption && isProbationMeasure(measureOption)
        ? measureOption
        : current.probationMeasure;
    const target = lengthOption ?? current.probationTarget;

    if (measure !== "manual" && target > PROBATION_TARGET_MAX[measure]) {
      await interaction.reply({
        content: `⚠️ A probation of more than ${PROBATION_TARGET_MAX[measure]} ${PROBATION_MEASURE_META[measure].many} is longer than anybody should be on one.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    patch.probationMeasure = measure;
    patch.probationTarget = target;
    const terms = describeTerms({ measure, target, own: false });
    changes.push(
      measure === "manual"
        ? "Probation → **ends when somebody passes them**"
        : `Probation → **${terms}**${lengthOption === null && measureOption !== null ? " *(the length carried over — set `probation-length` if that isn't right)*" : ""}`,
    );
    changes.push("*For new hires, and anybody on probation now who has no terms of their own.*");
  }

  if (changes.length > 0 && (patch.renameOnAccept ?? 0) === 1) {
    changes.push(
      "*I'll need **Manage Nicknames**, and my role above theirs. Discord never lets a bot rename the server owner.*",
    );
  }

  await applyPatch(interaction, patch, changes);
}

async function setShifts(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const patch: Partial<GuildConfig> = {};
  const changes: string[] = [];

  const channel = interaction.options.getChannel("channel");
  if (channel) {
    patch.shiftChannelId = channel.id;
    changes.push(`Shift channel → <#${channel.id}>`);
  }

  const reminders = interaction.options.getString("reminders");
  if (reminders !== null) {
    const offsets = reminders
      .split(",")
      .map((part) => Number(part.trim()))
      .filter((value) => Number.isInteger(value) && value >= 0 && value <= 10080);

    if (offsets.length === 0) {
      await interaction.reply({
        content:
          "⚠️ I couldn't read those offsets. Give minutes separated by commas, e.g. `60,15,0`. `0` means at the start.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const unique = [...new Set(offsets)].sort((a, b) => b - a);
    patch.shiftReminderOffsets = unique;
    changes.push(
      `Reminders → ${unique.map((o) => (o === 0 ? "at the start" : `${o} min before`)).join(", ")}`,
    );
  }

  const duration = interaction.options.getInteger("default-duration");
  if (duration !== null) {
    patch.defaultShiftMinutes = duration;
    changes.push(`Default shift length → **${duration} minutes**`);
  }

  await applyPatch(interaction, patch, changes);
}

async function setLogs(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const patch: Partial<GuildConfig> = {};
  const changes: string[] = [];

  const channel = interaction.options.getChannel("channel");
  if (channel) {
    patch.logChannelId = channel.id;
    // A new destination invalidates any thread resolved for the old one.
    patch.logThreadId = null;
    changes.push(
      `Log destination → <#${channel.id}>${
        channel.type === ChannelType.GuildForum
          ? " (I'll open a thread in it)"
          : ""
      }`,
    );
  }

  const level = interaction.options.getString("level");
  if (level && (LOG_LEVELS as string[]).includes(level)) {
    patch.logLevel = level as LogLevel;
    changes.push(
      `Logging level → **${
        level === "off"
          ? "off"
          : level === "important"
            ? "important actions only"
            : "everything"
      }**`,
    );
  }

  const threadName = interaction.options.getString("thread-name");
  if (threadName) {
    patch.logThreadName = threadName;
    patch.logThreadId = null;
    changes.push(`Log thread name → **${threadName}**`);
  }

  await applyPatch(interaction, patch, changes);
}

async function setMeetings(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const patch: Partial<GuildConfig> = {};
  const changes: string[] = [];

  const channel = interaction.options.getChannel("channel");
  if (channel) {
    patch.meetingChannelId = channel.id;
    changes.push(`Meeting channel → <#${channel.id}>`);
  }

  const minutes = interaction.options.getChannel("minutes-channel");
  if (minutes) {
    patch.meetingMinutesChannelId = minutes.id;
    changes.push(`Minutes filed in → <#${minutes.id}>`);
  }

  const duration = interaction.options.getInteger("default-duration");
  if (duration !== null) {
    patch.defaultMeetingMinutes = duration;
    changes.push(`Default meeting length → **${duration} minutes**`);
  }

  await applyPatch(interaction, patch, changes);
}

async function setEvents(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const patch: Partial<GuildConfig> = {};
  const changes: string[] = [];

  const channel = interaction.options.getChannel("channel");
  if (channel) {
    patch.eventChannelId = channel.id;
    changes.push(`Event channel → <#${channel.id}>`);
  }

  const publicChannel = interaction.options.getChannel("public-channel");
  if (publicChannel) {
    patch.eventPublicChannelId = publicChannel.id;
    changes.push(
      `Public event announcements → <#${publicChannel.id}>, with an Interested button`,
    );
  }

  const duration = interaction.options.getInteger("default-duration");
  if (duration !== null) {
    patch.defaultEventMinutes = duration;
    changes.push(`Default event length → **${duration} minutes**`);
  }

  await applyPatch(interaction, patch, changes);
}

async function setDiscipline(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const patch: Partial<GuildConfig> = {};
  const changes: string[] = [];

  const channel = interaction.options.getChannel("channel");
  if (channel) {
    patch.disciplinaryChannelId = channel.id;
    changes.push(`Disciplinary records → <#${channel.id}>`);
  }

  const days = interaction.options.getInteger("activity-check-days");
  if (days !== null) {
    patch.activityCheckDays = days;
    changes.push(`Activity check window → **${days} days**`);
  }

  await applyPatch(interaction, patch, changes);
}

/**
 * The farm-job caller.
 *
 * The jobs themselves are written with `/farmtask`; this is only the machinery
 * that decides where they go and how often anyone hears from it.
 */
async function setFarmTasks(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const patch: Partial<GuildConfig> = {};
  const changes: string[] = [];

  const channel = interaction.options.getChannel("channel");
  if (channel) {
    patch.farmTaskChannelId = channel.id;
    changes.push(`Farm jobs called out in → <#${channel.id}>`);
  }

  const enabled = interaction.options.getBoolean("enabled");
  if (enabled !== null) {
    patch.farmTaskEnabled = enabled ? 1 : 0;
    changes.push(
      enabled
        ? "Jobs will come up on their own"
        : "Jobs will only come up when called with `/farmtask fire`",
    );
  }

  const quiet = interaction.options.getInteger("quiet");
  if (quiet !== null) {
    patch.farmTaskQuietMinutes = quiet;
    changes.push(
      `Quiet for **${quiet} minutes** after a random job. Jobs set for a time ignore this.`,
    );
  }

  const cap = interaction.options.getInteger("daily-cap");
  if (cap !== null) {
    patch.farmTaskDailyCap = cap;
    changes.push(
      cap > 0 ? `At most **${cap}** jobs a day` : "No daily limit on jobs",
    );
  }

  await applyPatch(interaction, patch, changes);
}

async function setIncidents(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const patch: Partial<GuildConfig> = {};
  const changes: string[] = [];

  const channel = interaction.options.getChannel("channel");
  if (channel) {
    patch.incidentChannelId = channel.id;
    changes.push(
      `Incident reports → <#${channel.id}>${
        channel.type === ChannelType.GuildForum
          ? " (a thread per report)"
          : ""
      }`,
    );
  }

  await applyPatch(interaction, patch, changes);
}

async function setDonations(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const patch: Partial<GuildConfig> = {};
  const changes: string[] = [];

  const channel = interaction.options.getChannel("channel");
  if (channel) {
    patch.donationChannelId = channel.id;
    changes.push(
      `Payment alerts → <#${channel.id}>${
        channel.type === ChannelType.GuildForum
          ? " (a thread per payment)"
          : ""
      }`,
    );
  }

  const threshold = interaction.options.getInteger("threshold");
  if (threshold !== null) {
    patch.donationThreshold = threshold;
    changes.push(`Flag at → **$${threshold.toLocaleString("en-US")}**`);
  }

  const postAll = interaction.options.getBoolean("post-all");
  if (postAll !== null) {
    patch.donationPostAll = postAll ? 1 : 0;
    changes.push(
      `Post every payment → **${postAll ? "on" : "off, only flagged ones"}**`,
    );
  }

  const watch = interaction.options.getBoolean("watch");
  if (watch !== null) {
    patch.donationWatch = watch ? 1 : 0;
    changes.push(`Watcher → **${watch ? "on" : "off"}**`);
  }

  await applyPatch(interaction, patch, changes);

  // Worth saying plainly, because it's the difference between this working and
  // silently seeing nothing.
  if (changes.length > 0 && !isFleecaConfigured()) {
    await interaction.followUp({
      content:
        "⚠️ No `FLEECA_API_KEY` is set, so nothing is being watched yet. Saved all the same. It'll start working once the key is in place.",
      flags: MessageFlags.Ephemeral,
    });
  }
}

/**
 * Partner organisations, and the roles that mark their people.
 *
 * Shaped like `position-role` because it is the same problem: a name with a
 * list of roles behind it, edited one role at a time.
 */
async function setAgency(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const name = interaction.options.getString("name", true).trim();
  const role = interaction.options.getRole("role");
  const removing = interaction.options.getBoolean("remove") ?? false;
  const config = store.getConfig(interaction.guildId);

  const mapping = { ...config.agencyRoleIds };
  const current = mapping[name] ?? [];
  let summary: string;

  if (!role) {
    delete mapping[name];
    summary = `**${name}** is no longer a partner organisation.`;
  } else if (removing) {
    const left = current.filter((id) => id !== role.id);
    if (left.length > 0) mapping[name] = left;
    else delete mapping[name];
    summary = current.includes(role.id)
      ? `<@&${role.id}> no longer marks somebody as **${name}**.`
      : `<@&${role.id}> wasn't mapped to **${name}**, so nothing changed.`;
  } else if (current.includes(role.id)) {
    summary = `<@&${role.id}> already marks somebody as **${name}**.`;
  } else {
    mapping[name] = [...current, role.id];
    summary = `<@&${role.id}> now marks somebody as **${name}**.`;
  }

  store.updateConfig(interaction.guildId, { agencyRoleIds: mapping });

  const lines = Object.entries(mapping).map(
    ([agency, ids]) => `• **${agency}** → ${ids.map((id) => `<@&${id}>`).join(" ")}`,
  );

  await interaction.reply({
    content: [
      summary,
      "",
      lines.length > 0 ? lines.join("\n") : "*No partner organisations set.*",
      "",
      "-# Their people can be called on for a farm job, and anything they do as themselves stays off our payroll. Somebody who is both is asked which character is turning up.",
    ].join("\n"),
    flags: MessageFlags.Ephemeral,
    allowedMentions: { roles: [] },
  });
}

// ---------------------------------------------------------------------------
// Feature permissions
// ---------------------------------------------------------------------------

async function handlePermissions(
  interaction: ChatInputCommandInteraction<"cached">,
  subcommand: string,
): Promise<void> {
  switch (subcommand) {
    case "show":
      await showPermissions(interaction);
      return;
    case "strict":
      await setStrict(interaction);
      return;
    default:
      await interaction.reply({
        content: "Unknown subcommand.",
        flags: MessageFlags.Ephemeral,
      });
  }
}

async function showPermissions(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const config = store.getConfig(interaction.guildId);

  const embed = new EmbedBuilder()
    .setTitle("Who can use what")
    .setColor(STATUS_META.under_review.color)
    .setDescription(
      [
        "**By position only.** Each section is opened by the positions below, for whoever holds one as their position or second job. Discord roles open nothing. Change it on the dashboard: Administration → Positions.",
        "",
        config.strictPermissions
          ? "**Strict mode is on.** Manage Server no longer grants features on its own. Settings and the server owner stay reachable."
          : "**Strict mode is off.** Anyone with Manage Server can use every feature.",
      ].join("\n"),
    );

  // One field per area, a line per action in it, naming who holds each.
  for (const feature of FEATURES) {
    const lines = permissionsOf(feature).map((key) => {
      const holders = positionNames(config).filter((position) =>
        permissionsForPosition(config, position).has(key),
      );
      return `**${permissionMeta(key).label}:** ${holders.length > 0 ? holders.join(", ") : "*the owner and Manage Server only*"}`;
    });
    const value = lines.join("\n");
    embed.addFields({
      name: FEATURE_META[feature].label,
      value: value.length > 1024 ? `${value.slice(0, 1023)}…` : value,
    });
  }

  await interaction.reply({
    embeds: [embed],
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });
}

async function setStrict(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const enabled = interaction.options.getBoolean("enabled", true);

  store.updateConfig(interaction.guildId, {
    strictPermissions: enabled ? 1 : 0,
  });

  logAction(interaction.client, {
    guildId: interaction.guildId,
    actorId: interaction.user.id,
    action: "config.permissions",
    summary: `Strict permissions turned ${enabled ? "on" : "off"}`,
    level: "important",
    danger: enabled,
  });

  await interaction.reply({
    content: enabled
      ? [
          "**Strict mode on.** Manage Server no longer grants features by itself, only the positions that open them.",
          "",
          "`/appconfig` and the server owner stay reachable regardless, so you can't lock everyone out.",
        ].join("\n")
      : "**Strict mode off.** Anyone with Manage Server can use every feature again.",
    flags: MessageFlags.Ephemeral,
  });
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

async function setRules(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const patch: Partial<GuildConfig> = {};
  const changes: string[] = [];

  const enforceAge = interaction.options.getBoolean("enforce-age");
  if (enforceAge !== null) {
    patch.enforceAge = enforceAge ? 1 : 0;
    changes.push(`Age enforcement → **${enforceAge ? "on" : "off"}**`);
  }

  const volunteerMinAge = interaction.options.getInteger("volunteer-min-age");
  if (volunteerMinAge !== null) {
    patch.volunteerMinAge = volunteerMinAge;
    changes.push(`Volunteer minimum age → **${volunteerMinAge}**`);
  }

  const paidMinAge = interaction.options.getInteger("paid-min-age");
  if (paidMinAge !== null) {
    patch.paidMinAge = paidMinAge;
    changes.push(`Paid minimum age → **${paidMinAge}**`);
  }

  const exemptMinAge = interaction.options.getInteger("exempt-min-age");
  if (exemptMinAge !== null) {
    patch.exemptMinAge = exemptMinAge;
    changes.push(`Exempt minimum age → **${exemptMinAge}**`);
  }

  const notes: string[] = [];

  const hideExempt = interaction.options.getBoolean("hide-exempt");
  if (hideExempt !== null) {
    patch.exemptHidden = hideExempt ? 1 : 0;
    changes.push(
      `Exempt track on the panel → **${hideExempt ? "hidden" : "shown"}**`,
    );

    /*
     * Hiding an open track is a contradiction worth saying out loud: it still
     * takes applications and there is no longer a button to start one. Allowed
     * rather than corrected — closing it is a separate decision with its own
     * command, and the bot shouldn't make it on their behalf.
     */
    if (hideExempt && store.getConfig(interaction.guildId).exemptOpen === 1) {
      notes.push(
        "⚠️ Exempt is still **open**, so it accepts applications with nothing on the panel to start one. Close it with `/application close track:Exempt` if that isn't what you meant.",
      );
    }
  }

  const hideVolunteer = interaction.options.getBoolean("hide-volunteer");
  if (hideVolunteer !== null) {
    patch.volunteerHidden = hideVolunteer ? 1 : 0;
    changes.push(
      `Volunteer track on the panel → **${hideVolunteer ? "hidden" : "shown"}**`,
    );
    if (hideVolunteer && store.getConfig(interaction.guildId).volunteerOpen === 1) {
      notes.push(
        "⚠️ Volunteer is still **open**, so it accepts applications with nothing on the panel to start one. Close it with `/application close track:Volunteer` if that isn't what you meant.",
      );
    }
  }

  const allowMultiple = interaction.options.getBoolean("allow-multiple-open");
  if (allowMultiple !== null) {
    patch.allowMultipleOpen = allowMultiple ? 1 : 0;
    changes.push(`Multiple open applications → **${allowMultiple ? "allowed" : "blocked"}**`);
  }

  const allowReapply = interaction.options.getBoolean("allow-reapply");
  if (allowReapply !== null) {
    patch.allowReapply = allowReapply ? 1 : 0;
    changes.push(`Re-applying after a decision → **${allowReapply ? "allowed" : "blocked"}**`);
  }

  const cooldown = interaction.options.getInteger("reapply-cooldown-hours");
  if (cooldown !== null) {
    patch.reapplyCooldownHours = cooldown;
    changes.push(
      cooldown > 0
        ? `Re-apply cooldown → **${cooldown} hours**`
        : "Re-apply cooldown → **none**",
    );
  }

  await applyPatch(interaction, patch, changes, notes);
}

// ---------------------------------------------------------------------------
// Organisation details
// ---------------------------------------------------------------------------

async function setOrganisation(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const patch: Partial<GuildConfig> = {};
  const changes: string[] = [];

  const name = interaction.options.getString("name");
  if (name) {
    patch.organisationName = name;
    changes.push(`Organisation name → **${name}**`);
  }

  const url = interaction.options.getString("url");
  if (url) {
    patch.organisationUrl = url;
    changes.push(`Business URL → ${url}`);
  }

  const signatureTitle = interaction.options.getString("signature-title");
  if (signatureTitle) {
    patch.signatureTitle = signatureTitle;
    changes.push(`Signature title → **${signatureTitle}**`);
  }

  const consentUrl = interaction.options.getString("default-consent-url");
  if (consentUrl) {
    patch.defaultConsentUrl = consentUrl;
    changes.push(`Default consent URL → ${consentUrl}`);
  }

  await applyPatch(interaction, patch, changes);
}

// ---------------------------------------------------------------------------
// Panel wording (modal-driven, so multi-line copy works)
// ---------------------------------------------------------------------------

interface TextField {
  id: string;
  label: string;
  key: keyof GuildConfig;
  style: TextInputStyle;
  maxLength: number;
  required: boolean;
}

const TEXT_SECTIONS: Record<string, { title: string; fields: TextField[] }> = {
  header: {
    title: "Panel header",
    fields: [
      {
        id: "panel_title",
        label: "Panel title",
        key: "panelTitle",
        style: TextInputStyle.Short,
        maxLength: 200,
        required: true,
      },
      {
        id: "accent_color",
        label: "Accent colour (hex, e.g. #1ABC9C)",
        key: "panelAccentColor",
        style: TextInputStyle.Short,
        maxLength: 9,
        required: true,
      },
      {
        id: "panel_image_url",
        label: "Image URL (optional)",
        key: "panelImageUrl",
        style: TextInputStyle.Short,
        maxLength: 400,
        required: false,
      },
    ],
  },
  volunteer: {
    title: "Volunteer section",
    fields: [
      {
        id: "heading",
        label: "Heading",
        key: "volunteerHeading",
        style: TextInputStyle.Short,
        maxLength: 100,
        required: true,
      },
      {
        id: "button_label",
        label: "Button label",
        key: "volunteerButtonLabel",
        style: TextInputStyle.Short,
        maxLength: 80,
        required: true,
      },
      {
        id: "body",
        label: "Description",
        key: "volunteerBody",
        style: TextInputStyle.Paragraph,
        maxLength: 1200,
        required: false,
      },
      {
        id: "requirements",
        label: "Requirements (markdown, one per line)",
        key: "volunteerRequirements",
        style: TextInputStyle.Paragraph,
        maxLength: 1800,
        required: false,
      },
    ],
  },
  paid: {
    title: "Paid section",
    fields: [
      {
        id: "heading",
        label: "Heading",
        key: "paidHeading",
        style: TextInputStyle.Short,
        maxLength: 100,
        required: true,
      },
      {
        id: "button_label",
        label: "Button label",
        key: "paidButtonLabel",
        style: TextInputStyle.Short,
        maxLength: 80,
        required: true,
      },
      {
        id: "body",
        label: "Description",
        key: "paidBody",
        style: TextInputStyle.Paragraph,
        maxLength: 1200,
        required: false,
      },
      {
        id: "requirements",
        label: "Requirements (markdown, one per line)",
        key: "paidRequirements",
        style: TextInputStyle.Paragraph,
        maxLength: 1800,
        required: false,
      },
    ],
  },
  exempt: {
    title: "Exempt section",
    fields: [
      {
        id: "heading",
        label: "Heading",
        key: "exemptHeading",
        style: TextInputStyle.Short,
        maxLength: 100,
        required: true,
      },
      {
        id: "button_label",
        label: "Button label",
        key: "exemptButtonLabel",
        style: TextInputStyle.Short,
        maxLength: 80,
        required: true,
      },
      {
        id: "body",
        label: "Description",
        key: "exemptBody",
        style: TextInputStyle.Paragraph,
        maxLength: 1200,
        required: false,
      },
      {
        id: "requirements",
        label: "Requirements (markdown, one per line)",
        key: "exemptRequirements",
        style: TextInputStyle.Paragraph,
        maxLength: 1800,
        required: false,
      },
    ],
  },
  ooc: {
    title: "OOC requirements",
    fields: [
      {
        id: "heading",
        label: "Heading",
        key: "oocHeading",
        style: TextInputStyle.Short,
        maxLength: 100,
        required: false,
      },
      {
        id: "requirements",
        label: "OOC requirements (markdown, one per line)",
        key: "oocRequirements",
        style: TextInputStyle.Paragraph,
        maxLength: 1800,
        required: false,
      },
    ],
  },
  closed: {
    title: "Closed message",
    fields: [
      {
        id: "closed_message",
        label: "Shown when a closed track is clicked",
        key: "closedMessage",
        style: TextInputStyle.Paragraph,
        maxLength: 1200,
        required: true,
      },
    ],
  },
};

async function showTextModal(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const section = interaction.options.getString("section", true);
  const definition = TEXT_SECTIONS[section];

  if (!definition) {
    await interaction.reply({
      content: "Unknown section.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const config = store.getConfig(interaction.guildId);

  const modal = new ModalBuilder()
    .setCustomId(`${CONFIG_TEXT_MODAL_PREFIX}:${section}`)
    .setTitle(definition.title);

  for (const field of definition.fields) {
    const input = new TextInputBuilder()
      .setCustomId(field.id)
      .setLabel(field.label)
      .setStyle(field.style)
      .setMaxLength(field.maxLength)
      .setRequired(field.required);

    const current = configValueAsText(config, field.key);
    if (current) input.setValue(current.slice(0, field.maxLength));

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(input),
    );
  }

  await interaction.showModal(modal);
}

function configValueAsText(config: GuildConfig, key: keyof GuildConfig): string {
  const value = config[key];
  if (value === null || value === undefined) return "";
  if (key === "panelAccentColor" && typeof value === "number") {
    return `#${value.toString(16).padStart(6, "0").toUpperCase()}`;
  }
  return String(value);
}

/** Applies a `/appconfig text` modal submission. */
export async function handleConfigTextModal(
  interaction: ModalSubmitInteraction,
  section: string,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  const definition = TEXT_SECTIONS[section];
  if (!definition) {
    await interaction.reply({
      content: "Unknown section.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const patch: Record<string, unknown> = {};

  for (const field of definition.fields) {
    const raw = interaction.fields.getTextInputValue(field.id) ?? "";

    if (field.key === "panelAccentColor") {
      const parsed = parseHexColor(raw);
      if (parsed === null) {
        await interaction.reply({
          content: `\`${raw}\` isn't a valid hex colour. Try something like \`#1ABC9C\`.`,
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      patch.panelAccentColor = parsed;
      continue;
    }

    if (field.key === "panelImageUrl") {
      patch.panelImageUrl = raw.trim() === "" ? null : raw.trim();
      continue;
    }

    patch[field.key] = raw;
  }

  store.updateConfig(interaction.guildId, patch as Partial<GuildConfig>);

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const refreshed = await refreshPanel(interaction.client, interaction.guildId);

  await interaction.editReply({
    content: [
      `**${definition.title}** updated.`,
      refreshed
        ? "The live panel has been re-rendered."
        : "*No panel is posted yet. Run `/application panel` when you're ready.*",
    ].join("\n"),
  });
}

function parseHexColor(input: string): number | null {
  const match = input.trim().match(/^#?([0-9a-fA-F]{6})$/);
  if (!match) return null;
  return Number.parseInt(match[1]!, 16);
}

// ---------------------------------------------------------------------------
// Forum tags
// ---------------------------------------------------------------------------

async function setupTags(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const config = store.getConfig(interaction.guildId);

  if (!config.reviewForumId) {
    await interaction.reply({
      content:
        "Set the review forum first with `/appconfig channels review:#forum`.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const channel = await interaction.client.channels
    .fetch(config.reviewForumId)
    .catch(() => null);

  if (!channel || channel.type !== ChannelType.GuildForum) {
    await interaction.editReply({
      content: "The configured review channel isn't a forum channel any more.",
    });
    return;
  }

  const forum = channel as ForumChannel;
  const existing = new Set(
    forum.availableTags.map((tag) => tag.name.toLowerCase()),
  );

  const wanted: GuildForumTagData[] = [
    ...STATUSES.map((status) => ({
      name: STATUS_META[status].label,
      moderated: false,
      emoji: { id: null, name: STATUS_META[status].emoji },
    })),
    { name: "Volunteer", moderated: false, emoji: { id: null, name: "🤝" } },
    { name: "Paid", moderated: false, emoji: { id: null, name: "💼" } },
    { name: "Exempt", moderated: false, emoji: { id: null, name: "🎖️" } },
  ];

  const missing = wanted.filter((tag) => !existing.has(tag.name.toLowerCase()));

  if (missing.length === 0) {
    await interaction.editReply({
      content: "All the tags already exist. Nothing to do.",
    });
    return;
  }

  const total = forum.availableTags.length + missing.length;
  if (total > 20) {
    await interaction.editReply({
      content: `Adding these would take the forum to ${total} tags, over Discord's limit of 20. Remove some existing tags first.`,
    });
    return;
  }

  try {
    await forum.setAvailableTags([
      ...forum.availableTags.map((tag) => ({
        id: tag.id,
        name: tag.name,
        moderated: tag.moderated,
        emoji: tag.emoji,
      })),
      ...missing,
    ]);

    await interaction.editReply({
      content: `Created ${missing.length} tag(s): ${missing.map((tag) => `**${tag.name}**`).join(", ")}.\nReview posts will now be tagged automatically.`,
    });
  } catch (error) {
    console.error("[command] failed to create forum tags", error);
    await interaction.editReply({
      content:
        "I couldn't edit that forum's tags. Check I have **Manage Channels** on it.",
    });
  }
}

// ---------------------------------------------------------------------------
// Show / reset
// ---------------------------------------------------------------------------

function channelMention(id: string | null): string {
  return id ? `<#${id}>` : "*not set*";
}

function roleList(ids: string[]): string {
  return ids.length > 0 ? ids.map((id) => `<@&${id}>`).join(" ") : "*none*";
}

function onOff(value: number): string {
  return value ? "on" : "off";
}

async function showConfig(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const config = store.getConfig(interaction.guildId);

  const embed = new EmbedBuilder()
    .setTitle("Application system configuration")
    .setColor(config.panelAccentColor)
    .addFields(
      {
        name: "Locations",
        value: [
          `Panel: ${channelMention(config.panelChannelId)}`,
          `Application threads under: ${channelMention(config.applicationChannelId ?? config.panelChannelId)}`,
          `Channel-mode category: ${config.workspaceCategoryId ? `<#${config.workspaceCategoryId}>` : "*not set*"}`,
          `Review forum: ${channelMention(config.reviewForumId)}`,
          `Personnel records: ${channelMention(config.personnelChannelId)}`,
          `Payroll announcements: ${channelMention(config.payrollChannelId)}`,
        ].join("\n"),
      },
      {
        name: "Workspace",
        value: [
          `Mode: \`${config.workspaceMode}\``,
          `Name template: \`${config.threadNameTemplate}\``,
          `Rename on submit: **${onOff(config.renameOnSubmit)}** → \`${config.threadNameSubmittedTemplate}\``,
          `Review title: \`${config.reviewPostTemplate}\``,
          `Inactivity timeout: **${config.inactivityTimeoutMinutes} min**`,
          `Lock on decision: **${onOff(config.lockOnDecision)}**`,
        ].join("\n"),
      },
      {
        name: "Roles",
        value: [
          `Staff: ${roleList(config.staffRoleIds)}`,
          `Volunteer ping: ${roleList(config.volunteerPingRoleIds)}`,
          `Paid ping: ${roleList(config.paidPingRoleIds)}`,
          `Exempt ping: ${roleList(config.exemptPingRoleIds)}`,
        ].join("\n"),
      },
      {
        name: "On acceptance",
        value: [
          `Volunteer roles: ${roleList(config.volunteerAcceptRoleIds)}`,
          `Paid roles: ${roleList(config.paidAcceptRoleIds)}`,
          `Per-position: ${
            Object.keys(config.positionRoleIds).length > 0
              ? Object.entries(config.positionRoleIds)
                  .map(
                    ([name, ids]) =>
                      `${name} → ${ids.map((id) => `<@&${id}>`).join(" ")}`,
                  )
                  .join(", ")
              : "*none*"
          }`,
          `Removed: ${roleList(config.removeOnAcceptRoleIds)}`,
          `Rename: **${onOff(config.renameOnAccept)}** → \`${config.nicknameTemplate}\``,
          `Routing number: **${config.collectRouting}**`,
          `Probation: **${describeTerms({ measure: config.probationMeasure, target: config.probationTarget, own: false })}**`,
        ].join("\n"),
      },
      {
        name: "Availability",
        value: [
          // Closed on a schedule reads as closed, with what for and until when.
          `Volunteer: **${trackIsOpen(config, "volunteer") ? "OPEN" : "CLOSED"}**${closureNote(config, "volunteer")}${
            config.volunteerHidden ? " · hidden from the panel" : ""
          }`,
          `Paid: **${trackIsOpen(config, "paid") ? "OPEN" : "CLOSED"}**${closureNote(config, "paid")}`,
          `Exempt: **${trackIsOpen(config, "exempt") ? "OPEN" : "CLOSED"}**${closureNote(config, "exempt")}${
            config.exemptHidden ? " · hidden from the panel" : ""
          }`,
        ].join("\n"),
        inline: true,
      },
      {
        name: "Rules",
        value: [
          `Age enforcement: **${onOff(config.enforceAge)}** (${config.volunteerMinAge}+ volunteer / ${config.paidMinAge}+ paid / ${config.exemptMinAge}+ exempt)`,
          `Multiple open: **${config.allowMultipleOpen ? "allowed" : "blocked"}**`,
          `Re-apply: **${config.allowReapply ? "allowed" : "blocked"}**`,
          `Cooldown: **${config.reapplyCooldownHours}h**`,
        ].join("\n"),
        inline: true,
      },
      {
        name: "Sales",
        value: [
          `Alerts: ${channelMention(config.donationChannelId)}`,
          `Watcher: **${onOff(config.donationWatch)}**`,
          `Flag at: **$${config.donationThreshold.toLocaleString("en-US")}**`,
          `Post every payment: **${onOff(config.donationPostAll)}**`,
          `Ping: ${roleList(config.donationPingRoleIds)}`,
        ].join("\n"),
      },
      {
        name: "Background check",
        value: [
          `Organisation: **${config.organisationName}**`,
          `Signature title: **${config.signatureTitle}**`,
          `Business URL: ${config.organisationUrl}`,
          `Default consent URL: ${config.defaultConsentUrl ?? "*not set*"}`,
        ].join("\n"),
      },
    )
    .setFooter({ text: "Edit panel wording with /appconfig text" });

  await interaction.reply({
    embeds: [embed],
    flags: MessageFlags.Ephemeral,
    allowedMentions: { roles: [] },
  });
}

/**
 * Resets the panel wording only.
 *
 * Config is seeded into the database the first time a guild is seen, so later
 * improvements to the built-in copy never reach an existing install. This picks
 * up the current defaults without touching channels, roles or rules the way a
 * full reset would.
 */
async function resetPanelText(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  const fresh = defaultConfig(interaction.guildId);

  store.updateConfig(interaction.guildId, {
    panelTitle: fresh.panelTitle,
    panelAccentColor: fresh.panelAccentColor,
    volunteerHeading: fresh.volunteerHeading,
    volunteerBody: fresh.volunteerBody,
    volunteerRequirements: fresh.volunteerRequirements,
    volunteerButtonLabel: fresh.volunteerButtonLabel,
    paidHeading: fresh.paidHeading,
    paidBody: fresh.paidBody,
    paidRequirements: fresh.paidRequirements,
    paidButtonLabel: fresh.paidButtonLabel,
    exemptHeading: fresh.exemptHeading,
    exemptBody: fresh.exemptBody,
    exemptRequirements: fresh.exemptRequirements,
    exemptButtonLabel: fresh.exemptButtonLabel,
    oocHeading: fresh.oocHeading,
    oocRequirements: fresh.oocRequirements,
    closedMessage: fresh.closedMessage,
  });

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const refreshed = await refreshPanel(interaction.client, interaction.guildId);

  await interaction.editReply({
    content: [
      "Panel wording reset to the built-in defaults.",
      "Channels, roles, rules and track availability were left untouched.",
      refreshed
        ? "The live panel has been re-rendered."
        : "*No panel is posted yet. Run `/application panel` when you're ready.*",
    ].join("\n"),
  });
}

// ---------------------------------------------------------------------------
// Purge
// ---------------------------------------------------------------------------

export const PURGE_MODAL_PREFIX = "app:purge";

/**
 * Restricted to the server owner rather than staff or administrators: this
 * destroys records irrecoverably, so the narrowest possible gate is the right
 * one. The typed confirmation makes it impossible to trigger by misclick.
 */
async function showPurgeModal(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  if (interaction.user.id !== interaction.guild.ownerId) {
    await interaction.reply({
      content:
        "Only the server owner can purge data, not administrators and not staff.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const scope = interaction.options.getString("scope", true);
  const counts = store.countGuildData(interaction.guildId);

  if (counts.applications === 0 && counts.config === 0) {
    await interaction.reply({
      content: "There's nothing stored for this server, so there's nothing to purge.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const modal = new ModalBuilder()
    .setCustomId(`${PURGE_MODAL_PREFIX}:${scope}`)
    .setTitle("Permanently delete data")
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId("confirmation")
          .setLabel("Type DELETE to confirm")
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(20)
          .setPlaceholder("DELETE"),
      ),
    );

  await interaction.showModal(modal);
}

/** Carries out the purge once the owner has typed the confirmation. */
export async function handlePurgeModal(
  interaction: ModalSubmitInteraction,
  scope: string,
): Promise<void> {
  if (!interaction.inCachedGuild()) return;

  // Re-checked here: the modal could be submitted long after it was opened.
  if (interaction.user.id !== interaction.guild.ownerId) {
    await interaction.reply({
      content: "Only the server owner can purge data.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const typed = interaction.fields.getTextInputValue("confirmation").trim();
  if (typed !== "DELETE") {
    await interaction.reply({
      content: `Nothing was deleted. You typed \`${typed}\` rather than \`DELETE\`.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const includeConfig = scope === "everything";

  // Logged before the wipe, since the log table is part of what goes.
  logAction(interaction.client, {
    guildId: interaction.guildId,
    actorId: interaction.user.id,
    action: "config.purge",
    summary: `Purged this server's data (${scope})`,
    level: "important",
    danger: true,
    details: [{ name: "Scope", value: scope }],
  });

  const removed = store.purgeGuildData(interaction.guildId, includeConfig);

  const lines = [
    "**Purged.** This server's data has been deleted.",
    "",
    `• Applications: **${removed.applications}**`,
    `• Answers: **${removed.answers}**`,
    `• Status history: **${removed.statusHistory}**`,
    `• Replies: **${removed.replies}**`,
    `• Personnel events: **${removed.personnelEvents}**`,
  ];

  if (includeConfig) {
    lines.push(
      `• Settings: **${removed.config}** (channels, roles and panel wording are back to defaults)`,
      "",
      "Re-run `/appconfig channels`, `/appconfig role-add` and `/application panel` before reopening applications.",
    );
  } else {
    lines.push("", "Settings were kept.");
  }

  lines.push(
    "",
    "*Discord messages aren't touched. Old review posts, personnel records and application threads are still in their channels and need deleting by hand.*",
  );

  await interaction.editReply({ content: lines.join("\n") });
}

async function resetConfig(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  if (!interaction.options.getBoolean("confirm", true)) {
    await interaction.reply({
      content: "Reset cancelled. Set `confirm` to **True** to go ahead.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const current = store.getConfig(interaction.guildId);
  const fresh = defaultConfig(interaction.guildId);

  // Keep the posted panel's location so it can still be refreshed or replaced.
  const { guildId: _guildId, ...patch } = fresh;
  store.updateConfig(interaction.guildId, {
    ...patch,
    panelChannelId: current.panelChannelId,
    panelMessageId: current.panelMessageId,
  });

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await refreshPanel(interaction.client, interaction.guildId);

  await interaction.editReply({
    content:
      "Configuration reset to defaults. Channel and role settings were cleared. Re-run `/appconfig channels` and `/appconfig role-add` before reopening applications.",
  });
}

// ---------------------------------------------------------------------------
// Shared
// ---------------------------------------------------------------------------

/**
 * Writes a config change, logs it, and re-renders the panel if the change was
 * one the panel shows.
 *
 * Whether to refresh is worked out from the patch rather than passed in. Every
 * caller getting that flag right is a thing that only has to be forgotten once
 * for the live panel to sit stale.
 */
/**
 * Writes a config patch, logs it, and re-renders the panel if it showed.
 *
 * `notes` is for anything worth telling the caller that isn't a change — a
 * setting now contradicting another, say. It reaches the reply but is kept out
 * of the audit entry, where a "Changes" field listing something that did not
 * change would be a lie.
 */
async function applyPatch(
  interaction: ChatInputCommandInteraction<"cached">,
  patch: Partial<GuildConfig>,
  changes: string[],
  notes: string[] = [],
): Promise<void> {
  if (changes.length === 0) {
    await interaction.reply({
      content: "Nothing to change. Supply at least one option.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  store.updateConfig(interaction.guildId, patch);

  logAction(interaction.client, {
    guildId: interaction.guildId,
    actorId: interaction.user.id,
    action: `config.${interaction.options.getSubcommand()}`,
    summary: `Changed ${interaction.options.getSubcommand()} settings`,
    level: "important",
    details: changes.map((line, index) => ({
      name: index === 0 ? "Changes" : "\u200b",
      value: line,
    })),
  });

  const lines = [
    ...changes.map((line) => `• ${line}`),
    ...(notes.length > 0 ? ["", ...notes] : []),
  ].join("\n");

  if (!affectsPanel(Object.keys(patch))) {
    await interaction.reply({
      content: lines,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const refreshed = await refreshPanel(interaction.client, interaction.guildId);

  await interaction.editReply({
    content: refreshed ? `${lines}\n\n*The live panel has been updated.*` : lines,
  });
}

/**
 * Who has connected a GTA:W account, and who has not.
 *
 * The one thing needed to decide whether the Discord fallback can be switched
 * off: turning it off before everybody has linked locks out whoever has not,
 * and there was otherwise no way to see the answer short of reading the
 * database.
 *
 * Counts only people who are actually here. A resigned record with no link is
 * not a reason to keep a fire escape open.
 */
async function showGtawLinks(
  interaction: ChatInputCommandInteraction<"cached">,
): Promise<void> {
  if (!env.gtaw) {
    await interaction.reply({
      content:
        "GTA:W sign-in isn't switched on for this server, so nobody has an account connected. *(Staff: set `GTAW_ENABLED` once credentials are in place.)*",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const roster = store
    .getRoster(interaction.guildId)
    .filter((record) => !EMPLOYMENT_STATUS_META[record.employmentStatus].former);

  // One person can hold two files, and it is the account that links, not the
  // file, so ask once per account rather than once per record.
  const accounts = [...new Set(roster.map((record) => record.userId))];

  const unlinked = accounts.filter(
    (userId) => !store.getGtawLinkByUserId(interaction.guildId, userId),
  );

  const linked = accounts.length - unlinked.length;

  await interaction.reply({
    content: [
      `**${linked} of ${accounts.length}** people on the books have connected a GTA:W account.`,
      "",
      unlinked.length === 0
        ? "Everybody is connected. `GTAW_DISCORD_FALLBACK` can safely be turned off."
        : [
            `**Not connected yet (${unlinked.length}):**`,
            unlinked
              .slice(0, 40)
              .map((userId) => `<@${userId}>`)
              .join(", "),
            unlinked.length > 40 ? `…and ${unlinked.length - 40} more.` : "",
            "",
            "They each need to run `/dashboard` and open the link it gives them. Leave `GTAW_DISCORD_FALLBACK` on until this is empty, or they won't be able to sign in.",
          ]
            .filter(Boolean)
            .join("\n"),
    ].join("\n"),
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });
}
