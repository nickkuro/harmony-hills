import { PermissionFlagsBits, type GuildMember } from "discord.js";
import * as store from "./db/store.js";
import { EMPLOYMENT_STATUS_META, type GuildConfig, type Power } from "./types.js";
import { positionHas } from "./positions.js";

/**
 * Who can do what.
 *
 * Access is granted per feature, and only by position: what the position on
 * the file of the character somebody is acting as opens, set on the
 * dashboard's Positions page. Discord roles open nothing. The server owner
 * always has everything, and Manage Server does too unless strict mode is on.
 */

export type Feature =
  | "applications"
  | "personnel"
  | "shifts"
  | "treasury"
  | "discipline"
  | "incidents"
  | "meetings"
  | "events"
  | "farmtasks"
  | "orders"
  | "pantry"
  | "policies"
  | "logs"
  | "website"
  | "config";

export const FEATURES: Feature[] = [
  "applications",
  "personnel",
  "shifts",
  "treasury",
  "discipline",
  "incidents",
  "meetings",
  "events",
  "farmtasks",
  "orders",
  "pantry",
  "policies",
  "logs",
  "website",
  "config",
];

export interface FeatureMeta {
  label: string;
  description: string;
}

export const FEATURE_META: Record<Feature, FeatureMeta> = {
  applications: {
    label: "Applications",
    description: "Review posts, statuses, replies, background checks",
  },
  personnel: {
    label: "Personnel",
    description: "Records, promotions, standing, the roster",
  },
  shifts: {
    label: "Shifts",
    description: "Scheduling, cancelling, recording attendance",
  },
  treasury: {
    label: "Payroll",
    description: "Salaries, payment runs, sending money",
  },
  discipline: {
    label: "Discipline",
    description: "Warnings, suspensions and OOC activity checks",
  },
  incidents: {
    label: "Incidents",
    description: "Handling reports. Anyone may submit one",
  },
  meetings: {
    label: "Meetings",
    description:
      "Scheduling and minuting management meetings",
  },
  events: {
    label: "Events",
    description: "Scheduling and running charity events, and recording who worked them",
  },
  farmtasks: {
    label: "Farm jobs",
    description: "The job catalogue, and calling one out by hand",
  },
  orders: {
    label: "Partner orders",
    description: "Partners, the catalogue, and the bulk orders they place on the website",
  },
  pantry: {
    label: "Pantry partners",
    description: "Businesses hosting a food pantry, and the refills they ask for",
  },
  policies: {
    label: "Policies",
    description:
      "Writing and editing the policy library. Everybody can read what is in force",
  },
  logs: { label: "Audit log", description: "Reading the activity log" },
  website: {
    label: "Website",
    description:
      "Editing the public website: its pages, words and photos",
  },
  config: {
    label: "Configuration",
    description: "Every /appconfig setting. Always reachable by Manage Server",
  },
};

export function isFeature(value: string): value is Feature {
  return (FEATURES as string[]).includes(value);
}

// ---------------------------------------------------------------------------
// Permissions: what a feature lets somebody do, one action at a time
// ---------------------------------------------------------------------------

/**
 * A single thing a position may do inside a feature, such as
 * `applications.decide`.
 *
 * A feature on its own (`applications`) still works wherever access is
 * checked, and means "anything in it": that is how somebody is let into a
 * page. An action is checked where something is done. Every action implies
 * seeing the feature, so ticking **Accept and deny** without **See
 * applications** still lets somebody open the application they're deciding.
 *
 * Positions saved before these existed hold bare features, which mean every
 * action in them, so nobody lost access when they arrived.
 */
export type Permission = `${Feature}.${string}`;

/** A feature (anything in it) or one action in it. */
export type Access = Feature | Permission;

export interface PermissionMeta {
  key: Permission;
  feature: Feature;
  label: string;
  description: string;
}

const ACTIONS: Record<Feature, [action: string, label: string, description: string][]> = {
  applications: [
    ["view", "See applications", "The queue, every application and its review post"],
    ["work", "Work on applications", "Claim, reply, interviews, holds, background checks, interview logs, and Pending, Under Review or Interview"],
    ["decide", "Accept and deny", "The final decision"],
    ["manage", "Open and close hiring", "Open and close tracks, mark positions filled, and the application panel"],
  ],
  personnel: [
    ["view", "See records", "Personnel files and the activity page"],
    ["edit", "Edit records", "Notes, corrections, OOC details, routing numbers, leave requests"],
    ["positions", "Change positions", "Promote, demote, move track, second jobs, and adding somebody by hand"],
    ["standing", "Change standing", "Suspend, terminate, put on leave or bring somebody back"],
  ],
  shifts: [
    ["view", "See shifts", "The schedule and who signed up"],
    ["schedule", "Schedule shifts", "Post, edit, announce and cancel them"],
    ["attendance", "Record shift attendance", "Close sign-ups and record who came"],
  ],
  treasury: [
    ["view", "See payroll", "Payroll runs, rates, the budget and donation forms"],
    ["manage", "Rates, budget and donations", "Pay rates and salaries, budget lines, donation forms and links, and reviewing donations"],
    ["pay", "Run payroll and send money", "Start and settle payroll runs, and send money through Fleeca"],
  ],
  discipline: [
    ["view", "See conduct records", "Warnings, suspensions and activity check answers"],
    ["issue", "File conduct records", "File and withdraw marks, and run activity checks"],
    ["delete", "Delete conduct records", "Delete a mark or activity check for good, current or archived"],
  ],
  incidents: [
    ["view", "See incident reports", "Every report filed. Anyone may file one"],
    ["handle", "Handle incident reports", "Change a report's status and write it up"],
    ["delete", "Delete incident reports", "Delete a report for good, with its Discord post"],
  ],
  meetings: [
    ["view", "See meetings", "Meetings, their agendas and minutes"],
    ["schedule", "Schedule meetings", "Post, edit, announce and cancel them"],
    ["attendance", "Record meetings", "Close sign-ups, record who came, write the minutes"],
  ],
  events: [
    ["view", "See events", "Events and who signed up, and who's entered a paid registration"],
    ["schedule", "Schedule events", "Post, edit, announce and cancel them, and run paid registrations"],
    ["attendance", "Record event attendance", "Close sign-ups and record who worked them"],
  ],
  farmtasks: [
    ["view", "See farm jobs", "The job catalogue and what's running"],
    ["manage", "Manage farm jobs", "Edit the catalogue and call jobs out by hand"],
  ],
  orders: [
    ["view", "See partner orders", "Orders, partners and the catalogue"],
    ["handle", "Handle orders", "Accept, quote, ready and deliver orders, and notes to partners"],
    ["payments", "Order payment links", "Charge an order through Fleeca"],
    ["setup", "Partners and the catalogue", "Add partners, their characters, and what they can order"],
  ],
  pantry: [
    ["view", "See pantry partners", "Businesses who've registered interest, from the website and Discord, and their refills"],
    ["handle", "Handle pantry partners", "Move them and their refills along, and write them a note, which they're shown"],
  ],
  policies: [["edit", "Write policies", "Writing and editing the policy library. Everybody can read what's in force"]],
  logs: [["view", "Read the audit log", "Everything done on the dashboard and in Discord"]],
  website: [
    ["edit", "Edit the website", "Its pages, words and photos"],
    ["news", "Write news", "Write, publish and take down news articles on the website"],
    ["social", "Facebrowser", "Post, edit and delete on the charity's Facebrowser page, and answer comments"],
  ],
  config: [["manage", "Configuration", "Every setting, and the Positions page. Always reachable by Manage Server"]],
};

export const PERMISSION_META: PermissionMeta[] = FEATURES.flatMap((feature) =>
  ACTIONS[feature].map(([action, label, description]) => ({
    key: `${feature}.${action}` as Permission,
    feature,
    label,
    description,
  })),
);

export const PERMISSIONS: Permission[] = PERMISSION_META.map((meta) => meta.key);

const META_BY_KEY = new Map(PERMISSION_META.map((meta) => [meta.key, meta]));

export function isPermission(value: string): value is Permission {
  return META_BY_KEY.has(value as Permission);
}

export function isAccess(value: string): value is Access {
  return isFeature(value) || isPermission(value);
}

export function permissionMeta(key: Permission): PermissionMeta {
  return META_BY_KEY.get(key)!;
}

/** Every action in a feature, in order. */
export function permissionsOf(feature: Feature): Permission[] {
  return PERMISSION_META.filter((meta) => meta.feature === feature).map((meta) => meta.key);
}

/** How an access reads to people: "Accept and deny", or "Applications". */
export function accessName(access: Access): string {
  return isPermission(access) ? permissionMeta(access).label : FEATURE_META[featureOf(access)].label;
}

/** The feature an access belongs to. */
export function featureOf(access: Access): Feature {
  return (access.includes(".") ? access.slice(0, access.indexOf(".")) : access) as Feature;
}

/** What a stored list grants: a bare feature is every action in it. */
export function expandGrants(grants: readonly string[]): Set<Permission> {
  const out = new Set<Permission>();
  for (const grant of grants) {
    if (isFeature(grant)) for (const key of permissionsOf(grant)) out.add(key);
    else if (isPermission(grant)) out.add(grant);
  }
  return out;
}

/** The single permissions a position carries, with bare features expanded. */
export function permissionsForPosition(
  config: GuildConfig,
  position: string | null,
): Set<Permission> {
  if (!position) return new Set();
  return expandGrants(config.positionFeatures[position] ?? []);
}

/** Whether a set of permissions answers an access check. */
export function grants(held: ReadonlySet<Permission> | readonly Permission[], access: Access): boolean {
  const list = [...held];
  return access.includes(".")
    ? list.includes(access as Permission)
    : list.some((key) => featureOf(key) === access);
}

/**
 * The features a position carries, if any have been configured for it.
 *
 * Pure: the caller works out which position is acting. Kept separate so the
 * dashboard's settings page can show what a position grants without having to
 * invent a member to ask about.
 */
export function featuresForPosition(
  config: GuildConfig,
  position: string | null,
): Feature[] {
  const held = permissionsForPosition(config, position);
  return FEATURES.filter((feature) => grants(held, feature));
}

/**
 * The position held by the character this member is acting as.
 *
 * Looked up here rather than threaded through the twenty-odd call sites,
 * deliberately. Every one of them already holds a live `GuildMember`, and
 * passing it everywhere would mean each caller deciding for itself how to find
 * the record — which is exactly the drift between surfaces that keeping one
 * `hasFeature` exists to prevent.
 */
function actingPosition(member: GuildMember): string | null {
  return actingPositions(member)[0] ?? null;
}

/**
 * Both jobs on the acting character's file: the position, then any second job
 * kept alongside it. Features come from both; rank — board, management, HR's
 * own powers — from the position alone, so a second job never makes anybody
 * more senior.
 */
function actingPositions(member: GuildMember): (string | null)[] {
  const record = store.getPersonnelRecord(member.guild.id, member.id);
  if (!record) return [];
  if (EMPLOYMENT_STATUS_META[record.employmentStatus].former) return [];
  return record.alsoPosition ? [record.currentPosition, record.alsoPosition] : [record.currentPosition];
}

/**
 * Whether the position this member is acting in carries a power.
 *
 * Their position alone, never a second job and never a role: powers are
 * standing, and standing comes with the job they hold.
 */
export function hasPower(member: GuildMember, config: GuildConfig, power: Power): boolean {
  return positionHas(config, actingPosition(member), power);
}

/**
 * Whether this member may use a feature.
 *
 * Two ways in:
 *
 *   - the position (or second job) on the file of the character they are
 *     acting as, and what the Positions page says it opens
 *   - owner, and Manage Server unless strict mode is on
 *
 * Discord roles open nothing. **The owner and Manage Server escape hatch
 * survives strict mode** for Configuration, because a permission model nobody
 * can climb out of is one bad config away from a server nobody can fix.
 */
export function hasFeature(
  member: GuildMember,
  config: GuildConfig,
  access: Access,
): boolean {
  return decide(member, config, access, actingPositions(member));
}

/** The shared decision, once the acting position is known. */
function decide(
  member: GuildMember,
  config: GuildConfig,
  access: Access,
  positions: (string | null)[],
): boolean {
  if (member.id === member.guild.ownerId) return true;

  if (positions.some((position) => grants(permissionsForPosition(config, position), access))) {
    return true;
  }
  const feature = featureOf(access);

  if (member.permissions.has(PermissionFlagsBits.ManageGuild)) {
    if (!config.strictPermissions) return true;
    if (feature === "config") return true;
  }

  return false;
}

/**
 * Whether this member sits on the board.
 *
 * Deliberately not a feature. Features are jobs — reviewing applications,
 * running payroll — and they are handed out by role so a server can arrange
 * itself however it likes. This is not a job; it is a rank, and the two things
 * it guards are the ones where the answer has to be "the people who run the
 * place" rather than "whoever holds the HR role this month".
 *
 * Read from the position on the record of the character they are acting as, so
 * it follows the same rules as everything else: a Founder's Farmhand alt is a
 * Farmhand. The owner is always in, and Manage Server is in unless strict
 * permissions have been turned on — the same escape hatch the features use,
 * for the same reason. A permission nobody can climb out of is one bad config
 * away from a server nobody can fix.
 */
export function isBoard(member: GuildMember, config: GuildConfig): boolean {
  if (member.id === member.guild.ownerId) return true;
  if (positionHas(config, actingPosition(member), "board")) return true;
  if (
    member.permissions.has(PermissionFlagsBits.ManageGuild) &&
    !config.strictPermissions
  ) {
    return true;
  }
  return false;
}

/**
 * Whether this member is management.
 *
 * A wider ring than the board and the same kind of thing: a rank, read off the
 * position on the record of the character they are acting as, rather than a
 * feature handed out by role. It guards the powers that are about *other
 * people's work* rather than about the work itself — putting somebody's name
 * on an application is the first of them.
 *
 * The board is management by definition. Which positions are management is
 * set per position on the dashboard's Positions page.
 */
export function isManagement(member: GuildMember, config: GuildConfig): boolean {
  if (member.id === member.guild.ownerId) return true;
  if (positionHas(config, actingPosition(member), "management")) return true;
  if (
    member.permissions.has(PermissionFlagsBits.ManageGuild) &&
    !config.strictPermissions
  ) {
    return true;
  }
  return false;
}

/**
 * Whether this member may edit the public website.
 *
 * The Website feature, handed out like any other — and any position with the
 * mass-editing power (the Founder and Co-Founder to start with) and anybody
 * with Config on top, whether or not they hold it. A site nobody can edit
 * because the feature was never given to anyone is a site stuck saying
 * "Placeholder".
 */
export function mayEditSite(member: GuildMember, config: GuildConfig): boolean {
  if (hasPower(member, config, "massedit")) return true;
  return hasFeature(member, config, "website.edit") || hasFeature(member, config, "config");
}

/**
 * Whether this member may write news for the website: Write news, or anybody
 * who may edit the site itself.
 */
export function mayWriteNews(member: GuildMember, config: GuildConfig): boolean {
  return hasFeature(member, config, "website.news") || mayEditSite(member, config);
}

/**
 * Whether this member may change many records at once.
 *
 * Positions with the mass-editing power (the Founder and Co-Founder to start
 * with), and anybody trusted with the server's configuration by feature. Narrower than the board on purpose: one form that
 * can mark forty people Terminated is a bigger lever than anything on a single
 * record, and it belongs with the people who own the place or already hold
 * the keys to it. The owner is in either way, through the feature.
 */
export function mayMassEdit(member: GuildMember, config: GuildConfig): boolean {
  if (hasPower(member, config, "massedit")) return true;
  return hasFeature(member, config, "config");
}

/**
 * Whether this member may set somebody's probation terms.
 *
 * Positions with the probation power — Human Resources and management to
 * start with — and management. HR because they took the person on and will
 * be the ones asked how it is going; management because it is their rota the
 * probation is being served on. Nobody else — a Foreman extending a
 * Farmhand's probation is the kind of thing that should be a conversation.
 */
export function mayOverrideProbation(
  member: GuildMember,
  config: GuildConfig,
): boolean {
  if (isManagement(member, config)) return true;
  return hasPower(member, config, "probation");
}

/**
 * Everything this member may do, resolved in one pass.
 *
 * The dashboard asks about every feature on every request, so this resolves
 * the acting position once instead of once per feature.
 */
export function featuresFor(
  member: GuildMember,
  config: GuildConfig,
): Feature[] {
  const positions = actingPositions(member);
  return FEATURES.filter((feature) => decide(member, config, feature, positions));
}

/** Every single permission this member holds, resolved in one pass. */
export function permissionsFor(
  member: GuildMember,
  config: GuildConfig,
): Permission[] {
  const positions = actingPositions(member);
  return PERMISSIONS.filter((key) => decide(member, config, key, positions));
}

/**
 * Whether the member can use anything at all. Used to decide how much `/help`
 * to show, not to gate an action — always check the specific feature for that.
 */
export function isStaff(member: GuildMember, config: GuildConfig): boolean {
  return featuresFor(member, config).length > 0;
}

/** Formats role ids as mentions for ping messages. */
export function mentionRoles(roleIds: string[]): string {
  return roleIds.map((id) => `<@&${id}>`).join(" ");
}
