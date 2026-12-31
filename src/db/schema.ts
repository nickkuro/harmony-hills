import Database from "better-sqlite3";
import { dirname } from "node:path";
import { mkdirSync } from "node:fs";
import { DEFAULT_AGENCY_ROLE_IDS, DEFAULT_POSITION_PAY } from "../defaults.js";

export type DB = Database.Database;

let db: DB | null = null;

/**
 * Opens (and on first call creates) the SQLite database. WAL mode keeps reads
 * from blocking while an application is being written.
 */
export function openDatabase(path: string): DB {
  if (db) return db;

  mkdirSync(dirname(path), { recursive: true });

  db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  const added = ensureColumns(db);
  // Until events had a public description, the one description was what the
  // public saw, so existing events keep showing exactly that.
  if (added.has("shifts.public_description")) {
    db.exec("UPDATE shifts SET public_description = description WHERE kind = 'event'");
  }
  reshapeRegistrationEntries(db);
  // Registrations that predate their own questions asked a phone number and
  // anything else, so those become their first two questions, answers and all.
  if (added.has("registrations.max_entries")) seedRegistrationQuestions(db);
  dropStoredAddresses(db);
  dropVolunteerColumns(db);
  dropFarmJobs(db);
  dropExemptTrack(db);
  moveItemCategories(db);
  backfillLeaveRequests(db);
  backfillProbation(db);
  seedPositionPay(db);
  seedAgencyRoles(db);
  return db;
}

/**
 * Fills in the pay scale for servers that predate it.
 *
 * The flat `position_salaries` figure it replaces cannot be converted — a wage
 * per period says nothing about a rate per shift — so a server upgrading would
 * otherwise read an empty scale and pay nobody. This writes the agreed scale
 * once, and only where the column is still untouched: a server that has since
 * edited its own rates, or deliberately cleared them, is left alone.
 */
function seedPositionPay(database: DB): void {
  const columns = database
    .prepare("PRAGMA table_info(guild_config)")
    .all() as { name: string }[];
  if (!columns.some((column) => column.name === "position_pay")) return;

  const stale = database
    .prepare(
      "SELECT COUNT(*) AS n FROM guild_config WHERE position_pay IS NULL OR position_pay IN ('', '{}')",
    )
    .get() as { n: number };
  if (stale.n === 0) return;

  console.log(`[db] migrating: seeding the pay scale for ${stale.n} server(s)`);
  database
    .prepare(
      "UPDATE guild_config SET position_pay = ? WHERE position_pay IS NULL OR position_pay IN ('', '{}')",
    )
    .run(JSON.stringify(DEFAULT_POSITION_PAY));
}

/**
 * Fills in the partner agencies for servers that predate them.
 *
 * Same shape as the pay scale above, and for the same reason: a server that
 * upgrades would otherwise have no agency configured, so a SanFire hand would
 * read as one of ours and their attendance would go onto our payroll. Only an
 * untouched column is written, so a server that has set up its own partners is
 * left exactly as it is.
 */
function seedAgencyRoles(database: DB): void {
  // Nothing to seed: Harmony Hills starts with no partner agencies.
  if (Object.keys(DEFAULT_AGENCY_ROLE_IDS).length === 0) return;
  const columns = database
    .prepare("PRAGMA table_info(guild_config)")
    .all() as { name: string }[];
  if (!columns.some((column) => column.name === "agency_role_ids")) return;

  const stale = database
    .prepare(
      "SELECT COUNT(*) AS n FROM guild_config WHERE agency_role_ids IS NULL OR agency_role_ids IN ('', '{}')",
    )
    .get() as { n: number };
  if (stale.n === 0) return;

  console.log(`[db] migrating: seeding partner agencies for ${stale.n} server(s)`);
  database
    .prepare(
      "UPDATE guild_config SET agency_role_ids = ? WHERE agency_role_ids IS NULL OR agency_role_ids IN ('', '{}')",
    )
    .run(JSON.stringify(DEFAULT_AGENCY_ROLE_IDS));
}

/**
 * Takes the address column off an older database, and what it held with it.
 *
 * Sessions used to record the address a sign-in came from. Nothing ever read
 * it — it was written and never shown — and GTA:W's rules are reason enough
 * not to be holding it at all, so it goes rather than sitting there unused.
 *
 * Dropped rather than blanked: a NULL column is still a column, and the next
 * person along would reasonably wonder whether to start filling it in. The
 * VACUUM afterwards is the point of the exercise — SQLite frees the old pages
 * but leaves what was written on them in the file until the file is rewritten,
 * so without it the addresses would still be in there to read.
 *
 * Runs once. After the column is gone the check finds nothing to do.
 */
function dropStoredAddresses(database: DB): void {
  const columns = database
    .prepare("PRAGMA table_info(web_sessions)")
    .all() as { name: string }[];

  if (!columns.some((column) => column.name === "ip")) return;

  console.log("[db] migrating: dropping stored sign-in addresses");
  database.exec("ALTER TABLE web_sessions DROP COLUMN ip");
  // Outside any transaction, which VACUUM requires. It is a small table on a
  // small database, and this is the only start-up that pays for it.
  database.exec("VACUUM");
}

/**
 * The volunteer track's settings, from before the market removed it.
 *
 * Its ping and acceptance roles, panel wording, minimum age and switches
 * lived on `guild_config`. Nothing reads them any more, so they're dropped
 * rather than left for somebody to wonder about. The panel's copy is the
 * only thing in them that isn't a setting, and it's wording the market
 * wrote for a track it doesn't have.
 *
 * Runs once. After the columns are gone the check finds nothing to do, and a
 * new database never had them.
 */
export const VOLUNTEER_COLUMNS = [
  "volunteer_ping_role_ids",
  "volunteer_accept_role_ids",
  "volunteer_hidden",
  "volunteer_open",
  "volunteer_heading",
  "volunteer_body",
  "volunteer_requirements",
  "volunteer_button_label",
  "volunteer_min_age",
] as const;

function dropVolunteerColumns(database: DB): void {
  const present = new Set(
    (database.prepare("PRAGMA table_info(guild_config)").all() as { name: string }[]).map((column) => column.name),
  );
  const stale = VOLUNTEER_COLUMNS.filter((column) => present.has(column));
  if (stale.length === 0) return;

  console.log(`[db] migrating: dropping the volunteer track's ${stale.length} setting column(s)`);
  database.transaction(() => {
    // Names from the list above, never user input.
    for (const column of stale) database.exec(`ALTER TABLE guild_config DROP COLUMN ${column}`);
  })();
}

/**
 * Farm jobs, from before the market removed them: the job catalogue, every
 * time one was called out, proof sent for paid ones with its screenshots, and
 * the caller's settings on `guild_config`.
 *
 * Dropped whole. Anything already paid for a farm job is on its payroll run,
 * which keeps its own lines, so nothing owed or settled goes with them. The
 * VACUUM afterwards gives back the space the screenshots took.
 *
 * Runs once. After that there's nothing to find, and a new database never had
 * any of it.
 */
export const FARM_TABLES = ["farm_proof_images", "farm_job_proofs", "farm_task_runs", "farm_tasks"] as const;
export const FARM_COLUMNS = [
  "farm_task_channel_id",
  "farm_task_enabled",
  "farm_task_quiet_minutes",
  "farm_task_daily_cap",
  "farm_helper_bonus",
  "farm_proof_channel_id",
  "farm_task_ping_role_ids",
] as const;

function dropFarmJobs(database: DB): void {
  const tables = new Set(
    (database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((row) => row.name),
  );
  const present = new Set(
    (database.prepare("PRAGMA table_info(guild_config)").all() as { name: string }[]).map((column) => column.name),
  );
  const staleTables = FARM_TABLES.filter((table) => tables.has(table));
  const staleColumns = FARM_COLUMNS.filter((column) => present.has(column));
  if (staleTables.length === 0 && staleColumns.length === 0) return;

  console.log(`[db] migrating: dropping farm jobs (${staleTables.length} table(s), ${staleColumns.length} setting column(s))`);
  database.transaction(() => {
    // Names from the lists above, never user input; children before the
    // table they point at.
    for (const table of staleTables) database.exec(`DROP TABLE ${table}`);
    for (const column of staleColumns) database.exec(`ALTER TABLE guild_config DROP COLUMN ${column}`);
  })();
  // Outside any transaction, which VACUUM requires. Only where there were
  // tables to give back: a settings column or two isn't worth rewriting the file.
  if (staleTables.length > 0) database.exec("VACUUM");
}

/**
 * The exempt track, from before the market made every position a paid one.
 *
 * It held Owner and Co-Owner: appointed, and off the payroll. They're paid
 * positions now (not applied for, being the board's), so their records and
 * the stored positions move to the paid track, and the track's nine settings
 * on `guild_config` (switches, roles, panel wording, minimum age) go.
 *
 * Runs once; afterwards nothing is marked exempt and the columns are gone.
 */
export const EXEMPT_COLUMNS = [
  "exempt_open",
  "exempt_hidden",
  "exempt_ping_role_ids",
  "exempt_accept_role_ids",
  "exempt_min_age",
  "exempt_heading",
  "exempt_body",
  "exempt_requirements",
  "exempt_button_label",
] as const;

function dropExemptTrack(database: DB): void {
  const present = new Set(
    (database.prepare("PRAGMA table_info(guild_config)").all() as { name: string }[]).map((column) => column.name),
  );
  const stale = EXEMPT_COLUMNS.filter((column) => present.has(column));
  const records = (database.prepare("SELECT COUNT(*) AS n FROM applications WHERE track = 'exempt'").get() as { n: number }).n;
  const positions = (
    database.prepare("SELECT COUNT(*) AS n FROM guild_config WHERE positions LIKE '%\"track\":\"exempt\"%'").get() as { n: number }
  ).n;
  if (stale.length === 0 && records === 0 && positions === 0) return;

  console.log(
    `[db] migrating: removing the exempt track (${records} record(s) and ${positions} server(s) positions to paid, ${stale.length} setting column(s))`,
  );
  database.transaction(() => {
    database.prepare("UPDATE applications SET track = 'paid' WHERE track = 'exempt'").run();
    database
      .prepare(`UPDATE guild_config SET positions = REPLACE(positions, '"track":"exempt"', '"track":"paid"') WHERE positions LIKE '%"track":"exempt"%'`)
      .run();
    // Names from the list above, never user input.
    for (const column of stale) database.exec(`ALTER TABLE guild_config DROP COLUMN ${column}`);
  })();
}

/**
 * A product was in one category, held on the item itself; it can be in any
 * number now, held in product_category_items. Each item's one category moves
 * across and the old column goes. Runs once: afterwards there's no column.
 */
function moveItemCategories(database: DB): void {
  const tables = [
    ["shop_items", "shop"],
    ["catalogue_items", "wholesale"],
  ] as const;
  const pending = tables.filter(([table]) =>
    (database.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some((column) => column.name === "category_id"),
  );
  if (pending.length === 0) return;
  console.log(`[db] migrating: moving product categories to product_category_items (${pending.map(([table]) => table).join(", ")})`);
  database.transaction(() => {
    // Table names from the list above, never user input.
    for (const [table, catalogue] of pending) {
      database
        .prepare(
          `INSERT OR IGNORE INTO product_category_items (category_id, catalogue, item_id)
           SELECT category_id, ?, id FROM ${table}
            WHERE category_id IS NOT NULL AND category_id IN (SELECT id FROM product_categories)`,
        )
        .run(catalogue);
      database.exec(`ALTER TABLE ${table} DROP COLUMN category_id`);
    }
  })();
}

/**
 * Starts the probation clock for anybody already marked Probation.
 *
 * Probation used to be nothing but a standing, with no start date to count
 * from. Everybody on it gets the date they most recently went onto it — the
 * status change that put them there, or failing that the day they were hired,
 * or failing that the day their record was opened — so the sweep can measure
 * them like anybody hired since.
 *
 * Runs once. After it, the check finds nothing to do.
 */
function backfillProbation(database: DB): void {
  const stale = database
    .prepare(
      `SELECT id, submitted_at, updated_at FROM applications
        WHERE status = 'accepted'
          AND employment_status = 'probation'
          AND probation_started_at IS NULL`,
    )
    .all() as { id: number; submitted_at: number | null; updated_at: number }[];
  if (stale.length === 0) return;

  console.log(`[db] migrating: starting the probation clock for ${stale.length} record(s)`);

  const since = database.prepare(
    `SELECT MAX(created_at) AS at FROM personnel_events
      WHERE application_id = ?
        AND ((type = 'status' AND to_value = 'Probation') OR type = 'hired')`,
  );
  const write = database.prepare(
    "UPDATE applications SET probation_started_at = ? WHERE id = ?",
  );

  database.transaction(() => {
    for (const row of stale) {
      const found = since.get(row.id) as { at: number | null };
      write.run(found.at ?? row.submitted_at ?? row.updated_at, row.id);
    }
  })();
}

/**
 * Gives anybody already on leave the request row the new code expects.
 *
 * Leave used to be nothing but a standing on the record. It is now a request
 * with reasons, a state and dates, and the two have to agree: without this,
 * somebody who was on leave when the bot updated would have a standing saying
 * they are away and no request saying so — which means the dashboard offers
 * them the form to file a *new* one, and `returnFromLeave` cannot find
 * anything to end. They would be stuck away permanently.
 *
 * Everything filled in is marked as what it is. The reasons say the record
 * predates the change rather than inventing words nobody said, and the start
 * is the record's last-updated stamp, which is the closest thing to a date the
 * old shape ever held.
 *
 * Runs once. After it, the check finds nothing to do.
 */
function backfillLeaveRequests(database: DB): void {
  const stale = database
    .prepare(
      `SELECT id, guild_id, user_id, employment_status, updated_at
         FROM applications
        WHERE employment_status IN ('on_leave', 'long_leave', 'reduced')
          AND id NOT IN (
            SELECT application_id FROM leave_requests
             WHERE state IN ('pending', 'active')
          )`,
    )
    .all() as {
    id: number;
    guild_id: string;
    user_id: string;
    employment_status: string;
    updated_at: number;
  }[];

  if (stale.length === 0) return;

  console.log(
    `[db] migrating: opening leave records for ${stale.length} member(s) already away`,
  );

  const insert = database.prepare(
    `INSERT INTO leave_requests
       (guild_id, application_id, user_id, kind, ic_reason, ooc_reason,
        state, requested_at, started_at)
     VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
  );

  const kinds: Record<string, string> = {
    on_leave: "loa",
    long_leave: "lt_loa",
    reduced: "reduced",
  };

  for (const row of stale) {
    insert.run(
      row.guild_id,
      row.id,
      row.user_id,
      kinds[row.employment_status] ?? "loa",
      "Filed before reasons were recorded.",
      "(( Predates this — no reason was asked for at the time. ))",
      row.updated_at,
      row.updated_at,
    );
  }
}

/**
 * Columns added to a table after it first shipped.
 *
 * `CREATE TABLE IF NOT EXISTS` does nothing to a table that already exists, so
 * a database created by an older build keeps its original columns and any new
 * query against them fails at runtime. Every column added after release must be
 * listed here as well as in the CREATE TABLE above.
 *
 * SQLite can only ADD COLUMN with a nullable type or an explicit default, so
 * keep additions nullable.
 */
interface ColumnAddition {
  table: string;
  column: string;
  definition: string;
}

const COLUMN_ADDITIONS: ColumnAddition[] = [
  // The seasons a shop item is in, for the website's In season section ("[]"
  // for all year), and whether it's shown there at all.
  { table: "shop_items", column: "seasons", definition: "TEXT NOT NULL DEFAULT '[]'" },
  { table: "shop_items", column: "showcase", definition: "INTEGER NOT NULL DEFAULT 1" },
  // A second job somebody keeps doing alongside their position: an HR hire
  // who still works the tills. Null for nearly everybody.
  { table: "applications", column: "also_position", definition: "TEXT" },
  // The public website: where an application came from, whether the site
  // takes them, and the invite it sends people to for Discord.
  {
    table: "applications",
    column: "source",
    definition: "TEXT NOT NULL DEFAULT 'discord'",
  },
  {
    table: "guild_config",
    column: "web_applications_open",
    definition: "INTEGER NOT NULL DEFAULT 1",
  },
  { table: "guild_config", column: "discord_invite_url", definition: "TEXT" },
  {
    table: "guild_config",
    column: "facebrowser_url",
    definition: "TEXT NOT NULL DEFAULT ''",
  },
  // The donation form: when a donor's year is worth a word, and the line
  // past which the form is required.
  {
    table: "guild_config",
    column: "donation_form_warn_at",
    definition: "INTEGER NOT NULL DEFAULT 40000",
  },
  {
    table: "guild_config",
    column: "donation_form_limit",
    definition: "INTEGER NOT NULL DEFAULT 50000",
  },
  // Website photos kept on the Zipline CDN: where, Zipline's id for deleting
  // it, and its size, since the bytes are no longer here to measure.
  { table: "site_assets", column: "url", definition: "TEXT" },
  { table: "site_assets", column: "cdn_id", definition: "TEXT" },
  { table: "site_assets", column: "byte_size", definition: "INTEGER" },
  {
    table: "guild_config",
    column: "filled_positions",
    definition: "TEXT NOT NULL DEFAULT '[]'",
  },
  { table: "guild_config", column: "positions", definition: "TEXT NOT NULL DEFAULT ''" },
  {
    table: "guild_config",
    column: "site_images_cdn",
    definition: "INTEGER NOT NULL DEFAULT 0",
  },
  {
    table: "guild_config",
    column: "site_season",
    definition: "TEXT NOT NULL DEFAULT 'none'",
  },
  // Probation: when it began and ended, and a person's own terms where Human
  // Resources or management have set them. See `probation.ts`.
  { table: "applications", column: "probation_started_at", definition: "INTEGER" },
  { table: "applications", column: "probation_passed_at", definition: "INTEGER" },
  { table: "applications", column: "probation_measure", definition: "TEXT" },
  { table: "applications", column: "probation_target", definition: "INTEGER" },
  {
    table: "guild_config",
    column: "probation_measure",
    definition: "TEXT NOT NULL DEFAULT 'days'",
  },
  {
    table: "guild_config",
    column: "probation_target",
    definition: "INTEGER NOT NULL DEFAULT 14",
  },
  {
    table: "shifts",
    column: "cap_exempt",
    definition: "INTEGER NOT NULL DEFAULT 0",
  },
  { table: "shifts", column: "public_description", definition: "TEXT" },
  { table: "shifts", column: "positions", definition: "TEXT NOT NULL DEFAULT '[]'" },
  { table: "shifts", column: "ping_role_ids", definition: "TEXT NOT NULL DEFAULT '[]'" },
  { table: "guild_config", column: "payroll_channel_id", definition: "TEXT" },
  { table: "guild_config", column: "changelog_channel_id", definition: "TEXT" },
  { table: "guild_config", column: "orders_channel_id", definition: "TEXT" },
  { table: "guild_config", column: "pantry_channel_id", definition: "TEXT" },
  { table: "partners", column: "removed_at", definition: "INTEGER" },
  // A business's own portal: its logo, a welcome line and an accent, and the
  // delivery details its orders start from.
  { table: "partners", column: "welcome", definition: "TEXT" },
  { table: "partners", column: "accent", definition: "TEXT" },
  { table: "partners", column: "logo_asset_id", definition: "INTEGER" },
  { table: "partners", column: "default_delivery", definition: "TEXT" },
  { table: "partners", column: "default_notes", definition: "TEXT" },
  // Where an accepted pantry partner is, and when, for the website's Pantry
  // providers page. Staff fill these in; the form doesn't ask.
  { table: "pantry_interests", column: "listing_address", definition: "TEXT" },
  { table: "pantry_interests", column: "listing_hours", definition: "TEXT" },
  // The portal partner whose characters may ask for this pantry's refills.
  { table: "pantry_interests", column: "partner_id", definition: "INTEGER" },
  // An event's public arrival, where workers come first, and its reminders.
  { table: "shifts", column: "public_starts_at", definition: "INTEGER" },
  { table: "shifts", column: "public_reminders_sent", definition: "TEXT NOT NULL DEFAULT '[]'" },
  // Sponsors for a registration: whether it takes them, the least a sponsor
  // gives, and how many booths there are to go round.
  { table: "registrations", column: "sponsors_open", definition: "INTEGER NOT NULL DEFAULT 1" },
  { table: "registrations", column: "sponsor_min", definition: "INTEGER" },
  { table: "registrations", column: "booths", definition: "INTEGER" },
  // How a news article's photo sits in its frame, as JSON: { x, y, zoom }.
  { table: "news_articles", column: "image_frame", definition: "TEXT" },
  // Where an applicant's reply came from, and for a Discord one, which message.
  { table: "applicant_messages", column: "source", definition: "TEXT NOT NULL DEFAULT 'web'" },
  { table: "applicant_messages", column: "message_id", definition: "TEXT" },
  { table: "applicant_messages", column: "jump_url", definition: "TEXT" },
  { table: "applicant_messages", column: "attachments", definition: "TEXT NOT NULL DEFAULT '[]'" },
  { table: "applicant_messages", column: "edited_at", definition: "INTEGER" },
  // The post sharing an article made on the market's Facebrowser page.
  { table: "news_articles", column: "facebrowser_post_id", definition: "TEXT" },
  { table: "news_articles", column: "facebrowser_posted_at", definition: "INTEGER" },
  { table: "guild_config", column: "pantry_open", definition: "INTEGER NOT NULL DEFAULT 1" },
  // The Facebrowser page the dashboard posts as, chosen from those the API
  // key can manage. Its name and handle are kept for showing and linking.
  { table: "guild_config", column: "facebrowser_page_id", definition: "INTEGER" },
  { table: "guild_config", column: "facebrowser_page_name", definition: "TEXT" },
  { table: "guild_config", column: "facebrowser_page_username", definition: "TEXT" },
  { table: "guild_config", column: "donation_panel_channel_id", definition: "TEXT" },
  { table: "guild_config", column: "donation_panel_message_id", definition: "TEXT" },
  { table: "shifts", column: "public_channel_id", definition: "TEXT" },
  { table: "shifts", column: "public_message_id", definition: "TEXT" },
  { table: "guild_config", column: "event_public_channel_id", definition: "TEXT" },
  { table: "payroll_payments", column: "reason", definition: "TEXT" },
  { table: "applications", column: "last_question_message_id", definition: "TEXT" },
  { table: "applications", column: "consent_url", definition: "TEXT" },
  { table: "applications", column: "last_replied_by", definition: "TEXT" },
  { table: "applications", column: "editing_question", definition: "TEXT" },
  { table: "applications", column: "ooc_info", definition: "TEXT" },
  { table: "applications", column: "consent_hash", definition: "TEXT" },
  {
    table: "guild_config",
    column: "paid_accept_role_ids",
    definition: "TEXT NOT NULL DEFAULT '[]'",
  },
  {
    table: "guild_config",
    column: "position_role_ids",
    definition: "TEXT NOT NULL DEFAULT '{}'",
  },
  {
    table: "guild_config",
    column: "remove_on_accept_role_ids",
    definition: "TEXT NOT NULL DEFAULT '[]'",
  },
  {
    table: "guild_config",
    column: "rename_on_accept",
    definition: "INTEGER NOT NULL DEFAULT 0",
  },
  {
    table: "guild_config",
    column: "nickname_template",
    definition: "TEXT NOT NULL DEFAULT '{fullname}'",
  },
  {
    table: "applications",
    column: "employment_status",
    definition: "TEXT NOT NULL DEFAULT 'active'",
  },
  { table: "applications", column: "current_position", definition: "TEXT" },
  {
    table: "applications",
    column: "employment_ended_at",
    definition: "INTEGER",
  },
  { table: "applications", column: "routing_number", definition: "TEXT" },
  {
    table: "applications",
    column: "awaiting_routing",
    definition: "INTEGER NOT NULL DEFAULT 0",
  },
  { table: "applications", column: "personnel_thread_id", definition: "TEXT" },
  { table: "applications", column: "personnel_message_id", definition: "TEXT" },
  { table: "guild_config", column: "personnel_channel_id", definition: "TEXT" },
  {
    table: "guild_config",
    column: "personnel_title_template",
    definition: "TEXT NOT NULL DEFAULT '{fullname} — {positionortrack}'",
  },
  {
    table: "guild_config",
    column: "collect_routing",
    definition: "TEXT NOT NULL DEFAULT 'paid'",
  },
  { table: "guild_config", column: "shift_channel_id", definition: "TEXT" },
  {
    table: "guild_config",
    column: "shift_ping_role_ids",
    definition: "TEXT NOT NULL DEFAULT '[]'",
  },
  {
    table: "guild_config",
    column: "shift_reminder_offsets",
    definition: "TEXT NOT NULL DEFAULT '[60,15,0]'",
  },
  {
    table: "guild_config",
    column: "default_shift_minutes",
    definition: "INTEGER NOT NULL DEFAULT 120",
  },
  { table: "guild_config", column: "log_channel_id", definition: "TEXT" },
  { table: "guild_config", column: "log_thread_id", definition: "TEXT" },
  {
    table: "guild_config",
    column: "log_thread_name",
    definition: "TEXT NOT NULL DEFAULT 'Audit log'",
  },
  {
    table: "guild_config",
    column: "log_level",
    definition: "TEXT NOT NULL DEFAULT 'important'",
  },
  {
    table: "guild_config",
    column: "treasury_period",
    definition: "TEXT NOT NULL DEFAULT 'monthly'",
  },
  {
    table: "guild_config",
    column: "position_salaries",
    definition: "TEXT NOT NULL DEFAULT '{}'",
  },
  // Superseded `position_salaries`, which held one flat figure per position.
  // The old column is left in place rather than dropped: SQLite makes that
  // awkward, and a flat wage cannot be converted into per-shift rates without
  // inventing a shift count nobody agreed.
  {
    table: "guild_config",
    column: "position_pay",
    definition: "TEXT NOT NULL DEFAULT '{}'",
  },
  {
    table: "guild_config",
    column: "treasury_min_minutes",
    definition: "INTEGER NOT NULL DEFAULT 1",
  },
  {
    table: "guild_config",
    column: "treasury_comment_template",
    definition: "TEXT NOT NULL DEFAULT 'Salary - {fullname}'",
  },
  { table: "applications", column: "salary_override", definition: "INTEGER" },
  {
    table: "guild_config",
    column: "feature_role_ids",
    definition: "TEXT NOT NULL DEFAULT '{}'",
  },
  {
    table: "guild_config",
    column: "strict_permissions",
    definition: "INTEGER NOT NULL DEFAULT 0",
  },
  { table: "shifts", column: "kind", definition: "TEXT NOT NULL DEFAULT 'shift'" },
  { table: "guild_config", column: "meeting_channel_id", definition: "TEXT" },
  {
    table: "guild_config",
    column: "meeting_ping_role_ids",
    definition: "TEXT NOT NULL DEFAULT '[]'",
  },
  {
    table: "guild_config",
    column: "default_meeting_minutes",
    definition: "INTEGER NOT NULL DEFAULT 60",
  },
  { table: "guild_config", column: "meeting_minutes_channel_id", definition: "TEXT" },
  { table: "shifts", column: "reminder_thread_id", definition: "TEXT" },
  { table: "guild_config", column: "event_channel_id", definition: "TEXT" },
  {
    table: "guild_config",
    column: "event_ping_role_ids",
    definition: "TEXT NOT NULL DEFAULT '[]'",
  },
  {
    table: "guild_config",
    column: "default_event_minutes",
    definition: "INTEGER NOT NULL DEFAULT 180",
  },
  { table: "guild_config", column: "disciplinary_channel_id", definition: "TEXT" },
  {
    table: "guild_config",
    column: "activity_check_days",
    definition: "INTEGER NOT NULL DEFAULT 7",
  },
  { table: "guild_config", column: "incident_channel_id", definition: "TEXT" },
  { table: "incidents", column: "proof", definition: "TEXT" },
  { table: "guild_config", column: "donation_channel_id", definition: "TEXT" },
  {
    table: "guild_config",
    column: "donation_ping_role_ids",
    definition: "TEXT NOT NULL DEFAULT '[]'",
  },
  {
    table: "guild_config",
    column: "donation_threshold",
    definition: "INTEGER NOT NULL DEFAULT 10000",
  },
  {
    table: "guild_config",
    column: "donation_post_all",
    definition: "INTEGER NOT NULL DEFAULT 0",
  },
  {
    table: "guild_config",
    column: "donation_watch",
    definition: "INTEGER NOT NULL DEFAULT 1",
  },
  { table: "guild_config", column: "donation_synced_at", definition: "INTEGER" },
  { table: "incidents", column: "outcome", definition: "TEXT" },
  { table: "incidents", column: "thread_id", definition: "TEXT" },
  {
    table: "guild_config",
    column: "incident_ping_role_ids",
    definition: "TEXT NOT NULL DEFAULT '[]'",
  },
  {
    table: "guild_config",
    column: "agency_role_ids",
    definition: "TEXT NOT NULL DEFAULT '{}'",
  },
  { table: "shift_rsvps", column: "as_agency", definition: "TEXT" },
  { table: "shift_attendance", column: "as_agency", definition: "TEXT" },
  // Which GTA:W character a personnel file belongs to.
  //
  // Null on every row that predates the link, and on anyone who has not
  // connected an account, so every lookup has to keep working without it.
  { table: "applications", column: "gtaw_character_id", definition: "INTEGER" },
  // The interview, once one is booked. Held on the application rather than in
  // a table of its own: there is at most one arranged at a time, and a second
  // table would mean every read of a record joining to find out whether it had
  // one.
  { table: "applications", column: "interview_at", definition: "INTEGER" },
  { table: "applications", column: "interview_with", definition: "TEXT" },
  { table: "applications", column: "interview_location", definition: "TEXT" },
  { table: "applications", column: "interview_note", definition: "TEXT" },
  {
    table: "applications",
    column: "interview_reminders_sent",
    definition: "TEXT NOT NULL DEFAULT '[]'",
  },
  // What the applicant said back. Both cleared whenever a new time is set:
  // they are answers to a question that has changed.
  { table: "applications", column: "interview_confirmed_at", definition: "INTEGER" },
  { table: "applications", column: "interview_move_note", definition: "TEXT" },
  {
    table: "guild_config",
    column: "interview_reminder_offsets",
    definition: "TEXT NOT NULL DEFAULT '[1440,60]'",
  },
  // Who actually worked a shift.
  //
  // A column rather than part of the key: one player is one body and cannot
  // work the same shift twice, so (shift_id, user_id) is still right. This
  // records which of their characters turned up, exactly as `as_agency`
  // records which hat they wore.
  { table: "shift_attendance", column: "character_id", definition: "INTEGER" },
  // The character a member is currently acting as.
  //
  // Slash commands have no character picker, so this is where "who am I right
  // now" lives for every surface at once.
  { table: "gtaw_links", column: "active_character_id", definition: "INTEGER" },
  // Both default to "behave exactly as before": no position grants, and
  // roles still decide on their own.
  {
    table: "guild_config",
    column: "position_features",
    definition: "TEXT NOT NULL DEFAULT '{}'",
  },
  {
    table: "guild_config",
    column: "strict_character_permissions",
    definition: "INTEGER NOT NULL DEFAULT 0",
  },
  // Where a conduct record was posted in the disciplinary channel, so
  // deleting the record can take the post with it. Unknown for older ones.
  { table: "disciplinary_actions", column: "channel_id", definition: "TEXT" },
  { table: "disciplinary_actions", column: "message_id", definition: "TEXT" },
  // The phone number in the website's footer. Empty for none.
  { table: "guild_config", column: "hotline", definition: "TEXT NOT NULL DEFAULT ''" },
  // In-character mail: the domain after staff addresses (empty: from the
  // organisation's website), and the one after everybody else's.
  { table: "guild_config", column: "mail_domain", definition: "TEXT NOT NULL DEFAULT ''" },
  { table: "guild_config", column: "mail_guest_domain", definition: "TEXT NOT NULL DEFAULT 'mail.sa'" },
  // Registrations for any event: how many entries a character may send, how
  // winners are chosen, the voting window and when results went out; and on
  // entries, hidden from the public by staff, and the place judged.
  { table: "registrations", column: "max_entries", definition: "INTEGER NOT NULL DEFAULT 1" },
  { table: "registrations", column: "judging", definition: "TEXT NOT NULL DEFAULT 'none'" },
  { table: "registrations", column: "vote_opens_at", definition: "INTEGER" },
  { table: "registrations", column: "vote_closes_at", definition: "INTEGER" },
  { table: "registrations", column: "results_at", definition: "INTEGER" },
  // A vote can cost money: buy as many as you like.
  { table: "registrations", column: "vote_fee", definition: "INTEGER NOT NULL DEFAULT 0" },
  // A photo beside a position's words on its page.
  { table: "position_profiles", column: "photo_id", definition: "INTEGER" },
  // Entries checked by staff before they're shown, and contests announced in Discord.
  { table: "registrations", column: "approve_entries", definition: "INTEGER NOT NULL DEFAULT 0" },
  { table: "registrations", column: "announce", definition: "INTEGER NOT NULL DEFAULT 0" },
  { table: "registrations", column: "announced_open_at", definition: "INTEGER" },
  { table: "registrations", column: "announced_closing_at", definition: "INTEGER" },
  { table: "registrations", column: "announced_results_at", definition: "INTEGER" },
  { table: "registration_entries", column: "needs_approval", definition: "INTEGER NOT NULL DEFAULT 0" },
  { table: "registration_entries", column: "approved_at", definition: "INTEGER" },
  { table: "registration_entries", column: "approved_by", definition: "TEXT" },
  // A donation given back: it no longer counts to the totals or the donor's year.
  { table: "donations", column: "refunded_at", definition: "INTEGER" },
  { table: "registration_entries", column: "hidden_at", definition: "INTEGER" },
  { table: "registration_entries", column: "hidden_by", definition: "TEXT" },
  { table: "registration_entries", column: "place", definition: "INTEGER" },
];

/**
 * An entry's table, under whatever name: the same in the CREATE and in the
 * rebuild that takes an older table to this shape.
 */
function entriesTableSql(name: string): string {
  return `CREATE TABLE IF NOT EXISTS ${name} (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER NOT NULL REFERENCES registrations (id),
      guild_id        TEXT    NOT NULL,
      gtaw_id         INTEGER NOT NULL,
      character_id    INTEGER NOT NULL,
      name            TEXT    NOT NULL,
      user_id         TEXT,
      phone           TEXT,
      notes           TEXT,
      status          TEXT    NOT NULL DEFAULT 'unpaid',
      number          INTEGER,
      paid_at         INTEGER,
      paid_amount     INTEGER,
      paid_how        TEXT,
      payer_name      TEXT,
      marked_by       TEXT,
      hidden_at       INTEGER,
      hidden_by       TEXT,
      place           INTEGER,
      needs_approval  INTEGER NOT NULL DEFAULT 0,
      approved_at     INTEGER,
      approved_by     TEXT,
      created_at      INTEGER NOT NULL,
      updated_at      INTEGER NOT NULL
    );`;
}

/**
 * Entries used to be one per character, held by a UNIQUE that SQLite can't
 * drop in place, so a table still carrying it is rebuilt without it: copied
 * across row for row, ids and all, so the payment links that point at them
 * still do. Done once; a table already in shape is left alone.
 */
function reshapeRegistrationEntries(database: DB): void {
  const row = database
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'registration_entries'")
    .get() as { sql: string } | undefined;
  if (!row || !/UNIQUE\s*\(\s*registration_id\s*,\s*character_id\s*\)/i.test(row.sql)) return;

  console.log("[db] migrating: letting a character hold more than one registration entry");
  const old = (database.prepare("PRAGMA table_info(registration_entries)").all() as { name: string }[]).map((c) => c.name);
  database.pragma("foreign_keys = OFF");
  try {
    database.transaction(() => {
      database.exec("DROP TABLE IF EXISTS registration_entries_reshape");
      database.exec(entriesTableSql("registration_entries_reshape"));
      const fresh = new Set(
        (database.prepare("PRAGMA table_info(registration_entries_reshape)").all() as { name: string }[]).map((c) => c.name),
      );
      const shared = old.filter((name) => fresh.has(name)).join(", ");
      database.exec(`INSERT INTO registration_entries_reshape (${shared}) SELECT ${shared} FROM registration_entries`);
      database.exec("DROP TABLE registration_entries");
      database.exec("ALTER TABLE registration_entries_reshape RENAME TO registration_entries");
      database.exec(`
        CREATE INDEX IF NOT EXISTS idx_registration_entries ON registration_entries (registration_id, status);
        CREATE INDEX IF NOT EXISTS idx_registration_entries_character ON registration_entries (registration_id, character_id);
      `);
      const broken = database.pragma("foreign_key_check") as unknown[];
      if (broken.length > 0) throw new Error(`registration entries rebuild left ${broken.length} broken references`);
    })();
  } finally {
    database.pragma("foreign_keys = ON");
  }
}

/**
 * Gives every registration made before forms were built its old two
 * questions, a phone number and anything else, and copies what each entry
 * said into them as answers.
 */
function seedRegistrationQuestions(database: DB): void {
  const now = Date.now();
  const ask = database.prepare(
    `INSERT INTO registration_questions (registration_id, position, kind, label, help, required, options, public, max, created_at)
     VALUES (?, ?, ?, ?, NULL, 0, '[]', 0, ?, ?)`,
  );
  const answer = database.prepare("INSERT OR IGNORE INTO registration_answers (entry_id, question_id, value) VALUES (?, ?, ?)");
  database.transaction(() => {
    const regs = database.prepare("SELECT id FROM registrations").all() as { id: number }[];
    for (const { id } of regs) {
      const has = database.prepare("SELECT 1 FROM registration_questions WHERE registration_id = ? LIMIT 1").get(id);
      if (has) continue;
      const phone = Number(ask.run(id, 1, "text", "Phone number", 30, now).lastInsertRowid);
      const notes = Number(ask.run(id, 2, "long", "Anything else", 500, now).lastInsertRowid);
      const entries = database
        .prepare("SELECT id, phone, notes FROM registration_entries WHERE registration_id = ?")
        .all(id) as { id: number; phone: string | null; notes: string | null }[];
      for (const entry of entries) {
        if (entry.phone) answer.run(entry.id, phone, entry.phone);
        if (entry.notes) answer.run(entry.id, notes, entry.notes);
      }
    }
  })();
}

/** Adds any missing columns. Idempotent, and safe to run on every start-up. */
/** Adds any missing columns, and says which it added, as `table.column`. */
function ensureColumns(database: DB): Set<string> {
  const added = new Set<string>();
  for (const { table, column, definition } of COLUMN_ADDITIONS) {
    // Table names here are module constants, never user input.
    const columns = database
      .prepare(`PRAGMA table_info(${table})`)
      .all() as { name: string }[];

    if (columns.length === 0) continue; // Table not created yet.
    if (columns.some((existing) => existing.name === column)) continue;

    console.log(`[db] migrating: adding missing column ${table}.${column}`);
    database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    added.add(`${table}.${column}`);
  }
  return added;
}

export function getDatabase(): DB {
  if (!db) {
    throw new Error("Database accessed before openDatabase() was called.");
  }
  return db;
}

/**
 * Closes the connection, checkpointing the WAL on the way out.
 *
 * Only worth calling on a deliberate shutdown. SQLite recovers a hot WAL by
 * itself, but closing cleanly means the next start has nothing to replay and a
 * backup taken straight after a stop is a single file.
 */
export function closeDatabase(): void {
  if (!db) return;
  try {
    db.close();
  } catch (error) {
    console.error("[db] failed to close cleanly", error);
  }
  db = null;
}

function migrate(database: DB): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS guild_config (
      guild_id                       TEXT PRIMARY KEY,

      panel_channel_id               TEXT,
      panel_message_id               TEXT,
      application_channel_id         TEXT,
      workspace_category_id          TEXT,
      review_forum_id                TEXT,

      workspace_mode                 TEXT    NOT NULL DEFAULT 'private_thread',
      thread_name_template           TEXT    NOT NULL,
      rename_on_submit               INTEGER NOT NULL DEFAULT 1,
      thread_name_submitted_template TEXT    NOT NULL,
      review_post_template           TEXT    NOT NULL,
      inactivity_timeout_minutes     INTEGER NOT NULL DEFAULT 30,
      lock_on_decision               INTEGER NOT NULL DEFAULT 1,

      staff_role_ids                 TEXT    NOT NULL DEFAULT '[]',
      paid_ping_role_ids             TEXT    NOT NULL DEFAULT '[]',
      -- No longer read. An application thread used to ping the roles the
      -- moment it opened; it now pings only when the applicant presses
      -- **Get help**, so there is nothing left for this to switch. Kept so an
      -- existing database needs no migration.
      ping_in_workspace              INTEGER NOT NULL DEFAULT 0,
      feature_role_ids               TEXT    NOT NULL DEFAULT '{}',
      -- Features granted by the position on your personnel file, keyed by
      -- position. Empty means roles alone decide, as they always did.
      position_features              TEXT    NOT NULL DEFAULT '{}',
      -- When on, the acting character's position replaces role grants
      -- rather than adding to them.
      strict_character_permissions   INTEGER NOT NULL DEFAULT 0,
      strict_permissions             INTEGER NOT NULL DEFAULT 0,

      paid_accept_role_ids           TEXT    NOT NULL DEFAULT '[]',
      position_role_ids              TEXT    NOT NULL DEFAULT '{}',
      remove_on_accept_role_ids      TEXT    NOT NULL DEFAULT '[]',
      rename_on_accept               INTEGER NOT NULL DEFAULT 0,
      nickname_template              TEXT    NOT NULL DEFAULT '{fullname}',
      personnel_channel_id           TEXT,
      personnel_title_template       TEXT    NOT NULL DEFAULT '{fullname} — {positionortrack}',
      collect_routing                TEXT    NOT NULL DEFAULT 'paid',
      probation_measure              TEXT    NOT NULL DEFAULT 'days',
      probation_target               INTEGER NOT NULL DEFAULT 14,
      web_applications_open          INTEGER NOT NULL DEFAULT 1,
      discord_invite_url             TEXT,
      facebrowser_url                TEXT    NOT NULL DEFAULT '',
      hotline                        TEXT    NOT NULL DEFAULT '',
      mail_domain                    TEXT    NOT NULL DEFAULT '',
      mail_guest_domain              TEXT    NOT NULL DEFAULT 'mail.sa',
      site_season                    TEXT NOT NULL DEFAULT 'none',
      site_images_cdn                INTEGER NOT NULL DEFAULT 0,
      filled_positions               TEXT    NOT NULL DEFAULT '[]',
      -- Every position, most senior first, with its track and powers. Empty
      -- until somebody changes them: empty reads as the starting list.
      positions                      TEXT    NOT NULL DEFAULT '',
      donation_form_warn_at          INTEGER NOT NULL DEFAULT 40000,
      donation_form_limit            INTEGER NOT NULL DEFAULT 50000,
      shift_channel_id               TEXT,
      shift_ping_role_ids            TEXT    NOT NULL DEFAULT '[]',
      shift_reminder_offsets         TEXT    NOT NULL DEFAULT '[60,15,0]',
      interview_reminder_offsets     TEXT    NOT NULL DEFAULT '[1440,60]',
      default_shift_minutes          INTEGER NOT NULL DEFAULT 120,
      meeting_channel_id             TEXT,
      meeting_ping_role_ids          TEXT    NOT NULL DEFAULT '[]',
      default_meeting_minutes        INTEGER NOT NULL DEFAULT 60,
      meeting_minutes_channel_id     TEXT,
      event_channel_id               TEXT,
      event_public_channel_id        TEXT,
      event_ping_role_ids            TEXT    NOT NULL DEFAULT '[]',
      default_event_minutes          INTEGER NOT NULL DEFAULT 180,
      disciplinary_channel_id        TEXT,
      activity_check_days            INTEGER NOT NULL DEFAULT 7,
      incident_channel_id            TEXT,
      incident_ping_role_ids         TEXT    NOT NULL DEFAULT '[]',
      log_channel_id                 TEXT,
      log_thread_id                  TEXT,
      log_thread_name                TEXT    NOT NULL DEFAULT 'Audit log',
      log_level                      TEXT    NOT NULL DEFAULT 'important',
      treasury_period                TEXT    NOT NULL DEFAULT 'monthly',
      position_salaries              TEXT    NOT NULL DEFAULT '{}',
      position_pay                   TEXT    NOT NULL DEFAULT '{}',
      treasury_min_minutes           INTEGER NOT NULL DEFAULT 1,
      treasury_comment_template      TEXT    NOT NULL DEFAULT 'Salary - {fullname}',
      -- Where a settled payment run is announced to staff. Null posts nowhere.
      payroll_channel_id             TEXT,
      changelog_channel_id           TEXT,
      orders_channel_id              TEXT,
      pantry_channel_id              TEXT,
      pantry_open                    INTEGER NOT NULL DEFAULT 1,
      facebrowser_page_id            INTEGER,
      facebrowser_page_name          TEXT,
      facebrowser_page_username      TEXT,
      donation_channel_id            TEXT,
      donation_ping_role_ids         TEXT    NOT NULL DEFAULT '[]',
      donation_threshold             INTEGER NOT NULL DEFAULT 10000,
      donation_post_all              INTEGER NOT NULL DEFAULT 0,
      donation_watch                 INTEGER NOT NULL DEFAULT 1,
      donation_panel_channel_id      TEXT,
      donation_panel_message_id      TEXT,
      donation_synced_at             INTEGER,

      paid_open                      INTEGER NOT NULL DEFAULT 1,
      closed_message                 TEXT    NOT NULL,

      panel_title                    TEXT    NOT NULL,
      panel_accent_color             INTEGER NOT NULL,
      paid_heading                   TEXT    NOT NULL,
      paid_body                      TEXT    NOT NULL,
      paid_requirements              TEXT    NOT NULL,
      paid_button_label              TEXT    NOT NULL,
      ooc_heading                    TEXT    NOT NULL,
      ooc_requirements               TEXT    NOT NULL,
      panel_image_url                TEXT,

      enforce_age                    INTEGER NOT NULL DEFAULT 1,
      paid_min_age                   INTEGER NOT NULL DEFAULT 18,
      allow_multiple_open            INTEGER NOT NULL DEFAULT 0,
      allow_reapply                  INTEGER NOT NULL DEFAULT 1,
      reapply_cooldown_hours         INTEGER NOT NULL DEFAULT 0,

      default_consent_url            TEXT,
      organisation_name              TEXT    NOT NULL,
      organisation_url               TEXT    NOT NULL,
      signature_title                TEXT    NOT NULL,

      agency_role_ids                TEXT    NOT NULL DEFAULT '{}'
    );

    CREATE TABLE IF NOT EXISTS applications (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id          TEXT    NOT NULL,
      user_id           TEXT    NOT NULL,
      track             TEXT    NOT NULL,
      state             TEXT    NOT NULL DEFAULT 'in_progress',
      status            TEXT    NOT NULL DEFAULT 'pending',
      workspace_id      TEXT,
      workspace_mode    TEXT    NOT NULL,
      staff_thread_id   TEXT,
      staff_message_id  TEXT,
      question_index    INTEGER NOT NULL DEFAULT 0,
      last_question_message_id TEXT,
      consent_url       TEXT,
      consent_hash      TEXT,
      employment_status TEXT    NOT NULL DEFAULT 'active',
      current_position  TEXT,
      employment_ended_at INTEGER,
      probation_started_at INTEGER,
      probation_passed_at  INTEGER,
      probation_measure    TEXT,
      probation_target     INTEGER,
      source               TEXT NOT NULL DEFAULT 'discord',
      also_position        TEXT,
      routing_number    TEXT,
      salary_override   INTEGER,
      awaiting_routing  INTEGER NOT NULL DEFAULT 0,
      personnel_thread_id  TEXT,
      personnel_message_id TEXT,
      claimed_by        TEXT,
      last_replied_by   TEXT,
      editing_question  TEXT,
      ooc_info          TEXT,
      interview_at      INTEGER,
      interview_with    TEXT,
      interview_location TEXT,
      interview_note    TEXT,
      interview_reminders_sent TEXT NOT NULL DEFAULT '[]',
      interview_confirmed_at INTEGER,
      interview_move_note TEXT,
      created_at        INTEGER NOT NULL,
      updated_at        INTEGER NOT NULL,
      submitted_at      INTEGER,
      sequence          INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_applications_guild_user
      ON applications (guild_id, user_id);
    CREATE INDEX IF NOT EXISTS idx_applications_workspace
      ON applications (workspace_id);
    CREATE INDEX IF NOT EXISTS idx_applications_staff_thread
      ON applications (staff_thread_id);
    CREATE INDEX IF NOT EXISTS idx_applications_state
      ON applications (guild_id, state);

    CREATE TABLE IF NOT EXISTS answers (
      application_id INTEGER NOT NULL
        REFERENCES applications (id) ON DELETE CASCADE,
      question_id    TEXT    NOT NULL,
      raw_value      TEXT    NOT NULL,
      value          TEXT    NOT NULL,
      answered_at    INTEGER NOT NULL,
      PRIMARY KEY (application_id, question_id)
    );

    CREATE TABLE IF NOT EXISTS status_history (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      application_id INTEGER NOT NULL
        REFERENCES applications (id) ON DELETE CASCADE,
      from_status    TEXT,
      to_status      TEXT    NOT NULL,
      actor_id       TEXT    NOT NULL,
      note           TEXT,
      created_at     INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_status_history_application
      ON status_history (application_id);

    -- Staff's own notes on an application: never shown to the applicant.
    CREATE TABLE IF NOT EXISTS application_notes (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      application_id INTEGER NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
      guild_id       TEXT    NOT NULL,
      author_id      TEXT    NOT NULL,
      author_name    TEXT    NOT NULL,
      body           TEXT    NOT NULL,
      created_at     INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_application_notes_app ON application_notes (application_id, created_at);

    CREATE TABLE IF NOT EXISTS replies (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      application_id      INTEGER NOT NULL
        REFERENCES applications (id) ON DELETE CASCADE,
      actor_id            TEXT    NOT NULL,
      body                TEXT    NOT NULL,
      delivered_to_thread INTEGER NOT NULL DEFAULT 0,
      delivered_to_dm     INTEGER NOT NULL DEFAULT 0,
      created_at          INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS disciplinary_actions (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id        TEXT    NOT NULL,
      user_id         TEXT    NOT NULL,
      application_id  INTEGER,
      type            TEXT    NOT NULL,
      reason          TEXT    NOT NULL,
      notes           TEXT,
      issued_by       TEXT    NOT NULL,
      issued_at       INTEGER NOT NULL,
      expires_at      INTEGER,
      deadline_at     INTEGER,
      state           TEXT    NOT NULL DEFAULT 'active',
      acknowledged_at INTEGER,
      voided_by       TEXT,
      voided_at       INTEGER,
      void_reason     TEXT,
      channel_id      TEXT,
      message_id      TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_disciplinary_user
      ON disciplinary_actions (guild_id, user_id);
    CREATE INDEX IF NOT EXISTS idx_disciplinary_state
      ON disciplinary_actions (state, deadline_at);

    CREATE TABLE IF NOT EXISTS incidents (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id      TEXT    NOT NULL,
      sequence      INTEGER NOT NULL,
      reporter_id   TEXT    NOT NULL,
      title         TEXT    NOT NULL,
      occurred_at   TEXT    NOT NULL,
      location      TEXT,
      involved      TEXT,
      description   TEXT    NOT NULL,
      proof         TEXT,
      action_taken  TEXT,
      outcome       TEXT,
      thread_id     TEXT,
      status        TEXT    NOT NULL DEFAULT 'open',
      channel_id    TEXT,
      message_id    TEXT,
      handled_by    TEXT,
      created_at    INTEGER NOT NULL,
      updated_at    INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_incidents_guild
      ON incidents (guild_id, status);
    CREATE INDEX IF NOT EXISTS idx_incidents_message
      ON incidents (message_id);

    CREATE TABLE IF NOT EXISTS donations (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id      TEXT    NOT NULL,
      payment_id    TEXT    NOT NULL,
      amount        INTEGER NOT NULL,
      description   TEXT,
      payer_routing TEXT,
      payer_name    TEXT,
      status        TEXT    NOT NULL,
      mode          TEXT    NOT NULL,
      paid_at       INTEGER,
      flagged       INTEGER NOT NULL DEFAULT 0,
      reviewed_by   TEXT,
      reviewed_at   INTEGER,
      channel_id    TEXT,
      message_id    TEXT,
      seen_at       INTEGER NOT NULL,
      UNIQUE (guild_id, payment_id)
    );

    CREATE INDEX IF NOT EXISTS idx_donations_guild
      ON donations (guild_id, paid_at DESC);

    CREATE TABLE IF NOT EXISTS payroll_runs (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id      TEXT    NOT NULL,
      period        TEXT    NOT NULL,
      period_key    TEXT    NOT NULL,
      period_start  INTEGER NOT NULL,
      period_end    INTEGER NOT NULL,
      total_amount  INTEGER NOT NULL DEFAULT 0,
      headcount     INTEGER NOT NULL DEFAULT 0,
      state         TEXT    NOT NULL DEFAULT 'draft',
      created_by    TEXT    NOT NULL,
      created_at    INTEGER NOT NULL,
      paid_at       INTEGER,
      paid_by       TEXT,
      method        TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_payroll_runs_guild
      ON payroll_runs (guild_id, period_key);

    CREATE TABLE IF NOT EXISTS payroll_payments (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id         INTEGER NOT NULL
        REFERENCES payroll_runs (id) ON DELETE CASCADE,
      guild_id       TEXT    NOT NULL,
      user_id        TEXT    NOT NULL,
      application_id INTEGER NOT NULL,
      name           TEXT    NOT NULL,
      routing_number TEXT,
      amount         INTEGER NOT NULL,
      -- What the bank statement says this was for. Decided when the run is
      -- drafted so the CSV and Fleeca cannot describe it differently.
      reason         TEXT,
      status         TEXT    NOT NULL DEFAULT 'pending',
      transfer_id    TEXT,
      failure_reason TEXT,
      created_at     INTEGER NOT NULL,
      paid_at        INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_payroll_payments_run
      ON payroll_payments (run_id);
    CREATE INDEX IF NOT EXISTS idx_payroll_payments_user
      ON payroll_payments (guild_id, user_id, status);

    -- Money out that payroll doesn't cover: feed, fuel, kit, venue hire.
    --
    -- Payroll answers "what did we pay people". Nothing answered "what did we
    -- spend", which is most of what a small market's month is actually made
    -- of. Its own table rather than a donation with a minus sign: a donation
    -- is something the bank saw happen, and these are typed in by a person
    -- holding a receipt.
    CREATE TABLE IF NOT EXISTS expenses (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id    TEXT    NOT NULL,
      amount      INTEGER NOT NULL,
      category    TEXT    NOT NULL,
      description TEXT,
      paid_to     TEXT,
      receipt_url TEXT,
      -- The day the money left, which is rarely the day it was written down.
      spent_at    INTEGER NOT NULL,
      recorded_by TEXT    NOT NULL,
      recorded_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_expenses_guild
      ON expenses (guild_id, spent_at DESC);

    -- What a category is meant to cost in a period.
    --
    -- One standing figure per category rather than one per period: a plan
    -- somebody has to retype every month is a plan that stops being written
    -- after the second month. A period that wants a different number gets it
    -- by somebody looking at the page, not by budgeting it separately.
    CREATE TABLE IF NOT EXISTS budget_targets (
      guild_id TEXT    NOT NULL,
      category TEXT    NOT NULL,
      amount   INTEGER NOT NULL,
      set_by   TEXT    NOT NULL,
      set_at   INTEGER NOT NULL,
      PRIMARY KEY (guild_id, category)
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id       TEXT    NOT NULL,
      actor_id       TEXT    NOT NULL,
      action         TEXT    NOT NULL,
      summary        TEXT    NOT NULL,
      level          TEXT    NOT NULL,
      target         TEXT,
      target_user_id TEXT,
      details        TEXT,
      created_at     INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_audit_guild
      ON audit_log (guild_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_actor
      ON audit_log (guild_id, actor_id, created_at DESC);

    -- Dashboard logins. Server-side rather than a signed cookie so a session
    -- can be revoked the moment someone loses a role or leaves the server.
    CREATE TABLE IF NOT EXISTS web_sessions (
      id           TEXT    PRIMARY KEY,
      user_id      TEXT    NOT NULL,
      guild_id     TEXT    NOT NULL,
      csrf_token   TEXT    NOT NULL,
      created_at   INTEGER NOT NULL,
      last_seen_at INTEGER NOT NULL,
      expires_at   INTEGER NOT NULL,
      -- No address column, deliberately. See dropStoredAddresses below.
      user_agent   TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_web_sessions_user
      ON web_sessions (guild_id, user_id);
    CREATE INDEX IF NOT EXISTS idx_web_sessions_expiry
      ON web_sessions (expires_at);

    -- A GTA:W forum account tied to a Discord account.
    --
    -- Unique in both directions: one forum account is one Discord account and
    -- back again. Breaking a link is a deliberate admin act, not something a
    -- second sign-in does quietly.
    --
    -- No access token is stored. The user lookup is made once during the
    -- exchange and the token dropped, so there is nothing here worth stealing
    -- beyond what the roster already says.
    CREATE TABLE IF NOT EXISTS gtaw_links (
      gtaw_id      INTEGER PRIMARY KEY,
      guild_id     TEXT    NOT NULL,
      user_id      TEXT    NOT NULL,
      username     TEXT    NOT NULL,
      -- JSON array of {id, firstname, lastname}. Unused until personnel are
      -- keyed per character, but stored now so that step needs no re-auth.
      characters   TEXT    NOT NULL DEFAULT '[]',
      -- Which of those characters they are acting as. Null until chosen.
      active_character_id INTEGER,
      linked_at    INTEGER NOT NULL,
      refreshed_at INTEGER NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_gtaw_links_user
      ON gtaw_links (guild_id, user_id);

    -- Single-use tokens handed out by /dashboard.
    --
    -- These are what let a GTA:W account be tied to a Discord one without the
    -- website ever running a Discord OAuth flow, which the rules forbid. The
    -- command runs inside Discord, where identity is already proven, so the
    -- token carries that proof out to the browser and no further.
    CREATE TABLE IF NOT EXISTS gtaw_link_tokens (
      token      TEXT    PRIMARY KEY,
      guild_id   TEXT    NOT NULL,
      user_id    TEXT    NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_gtaw_link_tokens_expiry
      ON gtaw_link_tokens (expires_at);

    CREATE TABLE IF NOT EXISTS shifts (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id         TEXT    NOT NULL,
      kind             TEXT    NOT NULL DEFAULT 'shift',
      title            TEXT    NOT NULL,
      description      TEXT,
      -- What the public sees: the website and the public announcement. Events
      -- only. The description above is for staff.
      public_description TEXT,
      -- Who it's for: positions whose holders may sign up. Empty is everybody.
      positions        TEXT    NOT NULL DEFAULT '[]',
      -- Roles pinged instead of the kind's usual ones. Empty is the usual.
      ping_role_ids    TEXT    NOT NULL DEFAULT '[]',
      location         TEXT,
      starts_at        INTEGER NOT NULL,
      duration_minutes INTEGER NOT NULL,
      channel_id       TEXT,
      message_id       TEXT,
      -- The public announcement, where one was made. Events only.
      public_channel_id TEXT,
      public_message_id TEXT,
      created_by       TEXT    NOT NULL,
      state            TEXT    NOT NULL DEFAULT 'scheduled',
      -- Paid outside the position's ceiling, by a decision of the board.
      -- Attendance here earns its full rate and neither counts towards the cap
      -- nor is limited by it.
      cap_exempt       INTEGER NOT NULL DEFAULT 0,
      reminders_sent   TEXT    NOT NULL DEFAULT '[]',
      -- When the public arrive, for an event whose workers come first. Null
      -- where they arrive together; starts_at is then everybody's.
      public_starts_at INTEGER,
      public_reminders_sent TEXT NOT NULL DEFAULT '[]',
      -- Thread opened on the post, where reminders go. Resolved on first use.
      reminder_thread_id TEXT,
      created_at       INTEGER NOT NULL,
      updated_at       INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_shifts_guild_start
      ON shifts (guild_id, starts_at);
    CREATE INDEX IF NOT EXISTS idx_shifts_message ON shifts (message_id);
    CREATE INDEX IF NOT EXISTS idx_shifts_state ON shifts (state, starts_at);

    CREATE TABLE IF NOT EXISTS shift_rsvps (
      shift_id     INTEGER NOT NULL
        REFERENCES shifts (id) ON DELETE CASCADE,
      user_id      TEXT    NOT NULL,
      response     TEXT    NOT NULL,
      responded_at INTEGER NOT NULL,
      as_agency    TEXT,
      PRIMARY KEY (shift_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS shift_attendance (
      shift_id    INTEGER NOT NULL
        REFERENCES shifts (id) ON DELETE CASCADE,
      user_id     TEXT    NOT NULL,
      status      TEXT    NOT NULL,
      minutes     INTEGER NOT NULL DEFAULT 0,
      recorded_by TEXT    NOT NULL,
      recorded_at INTEGER NOT NULL,
      note        TEXT,
      as_agency   TEXT,
      PRIMARY KEY (shift_id, user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_shift_attendance_user
      ON shift_attendance (user_id);

    CREATE TABLE IF NOT EXISTS personnel_events (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      application_id INTEGER NOT NULL
        REFERENCES applications (id) ON DELETE CASCADE,
      type           TEXT    NOT NULL,
      from_value     TEXT,
      to_value       TEXT,
      actor_id       TEXT    NOT NULL,
      note           TEXT,
      created_at     INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_personnel_events_application
      ON personnel_events (application_id);

    CREATE INDEX IF NOT EXISTS idx_replies_application
      ON replies (application_id);

    -- Interviews, written down in full.
    --
    -- An interview is played out, and what it leaves behind is a log: a scene
    -- that runs to tens of thousands of characters. Discord will not hold that
    -- anywhere — a modal field stops at 4,000 and a message at 2,000 — so it
    -- is pasted into the dashboard and kept here, and the staff post carries a
    -- link to it rather than an unreadable fraction of it.
    --
    -- More than one per application on purpose. A second sitting is a real
    -- thing, and filing it over the first would destroy the record of the
    -- first, which is the one thing a record is for.
    CREATE TABLE IF NOT EXISTS interview_recordings (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id       TEXT    NOT NULL,
      application_id INTEGER NOT NULL
        REFERENCES applications (id) ON DELETE CASCADE,
      -- What sitting this was, in whatever words suit.
      title          TEXT,
      body           TEXT    NOT NULL,
      -- Who held it, where that is not the person who typed it up.
      held_by        TEXT,
      held_at        INTEGER,
      filed_by       TEXT    NOT NULL,
      filed_at       INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_interview_recordings_app
      ON interview_recordings (application_id, filed_at DESC);

    -- The finished background check, as LSPD sent it back: a PDF or a
    -- screenshot, kept here on the server rather than on Discord or a CDN,
    -- since it's somebody's criminal record. Goes with its application.
    CREATE TABLE IF NOT EXISTS background_check_files (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id       TEXT    NOT NULL,
      application_id INTEGER NOT NULL
        REFERENCES applications (id) ON DELETE CASCADE,
      name           TEXT    NOT NULL,
      mime           TEXT    NOT NULL,
      size           INTEGER NOT NULL,
      bytes          BLOB    NOT NULL,
      uploaded_by    TEXT    NOT NULL,
      uploaded_at    INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_background_check_files_app
      ON background_check_files (application_id, uploaded_at);

    -- Interest in a public event post. Not an RSVP: see EventInterestRow.
    CREATE TABLE IF NOT EXISTS event_interest (
      shift_id  INTEGER NOT NULL
        REFERENCES shifts (id) ON DELETE CASCADE,
      user_id   TEXT    NOT NULL,
      marked_at INTEGER NOT NULL,
      PRIMARY KEY (shift_id, user_id)
    );

    -- The organisation's own written rules, edited on the dashboard.
    CREATE TABLE IF NOT EXISTS policies (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id   TEXT    NOT NULL,
      title      TEXT    NOT NULL,
      category   TEXT,
      summary    TEXT,
      body       TEXT    NOT NULL,
      state      TEXT    NOT NULL DEFAULT 'draft',
      created_by TEXT    NOT NULL,
      created_at INTEGER NOT NULL,
      updated_by TEXT    NOT NULL,
      updated_at INTEGER NOT NULL,
      revision   INTEGER NOT NULL DEFAULT 1
    );

    CREATE INDEX IF NOT EXISTS idx_policies_guild
      ON policies (guild_id, state, title);

    -- Requests to step back: LOA, long-term LOA, or reduced activity.
    CREATE TABLE IF NOT EXISTS leave_requests (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id       TEXT    NOT NULL,
      application_id INTEGER NOT NULL
        REFERENCES applications (id) ON DELETE CASCADE,
      user_id        TEXT    NOT NULL,
      kind           TEXT    NOT NULL,
      ic_reason      TEXT    NOT NULL,
      ooc_reason     TEXT    NOT NULL,
      state          TEXT    NOT NULL DEFAULT 'pending',
      requested_at   INTEGER NOT NULL,
      started_at     INTEGER,
      ended_at       INTEGER,
      decided_by     TEXT,
      decided_at     INTEGER,
      decision_note  TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_leave_requests_record
      ON leave_requests (application_id, requested_at);
    CREATE INDEX IF NOT EXISTS idx_leave_requests_open
      ON leave_requests (guild_id, state, requested_at);

    -- The public website: a page is an ordered list of blocks, as JSON. What
    -- visitors see is "published"; what an editor is working on is "draft",
    -- null when there is nothing unpublished. "version" moves on every write,
    -- so a save built on an older copy can be told it has been overtaken.
    CREATE TABLE IF NOT EXISTS site_pages (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id     TEXT    NOT NULL,
      slug         TEXT    NOT NULL,
      title        TEXT    NOT NULL,
      summary      TEXT    NOT NULL DEFAULT '',
      in_nav       INTEGER NOT NULL DEFAULT 0,
      nav_order    INTEGER NOT NULL DEFAULT 0,
      published    TEXT,
      draft        TEXT,
      version      INTEGER NOT NULL DEFAULT 1,
      draft_by     TEXT,
      draft_at     INTEGER,
      published_by TEXT,
      published_at INTEGER,
      created_at   INTEGER NOT NULL,
      updated_at   INTEGER NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_site_pages_slug
      ON site_pages (guild_id, slug);

    -- Every publish, kept so any of them can be brought back.
    CREATE TABLE IF NOT EXISTS site_revisions (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      page_id    INTEGER NOT NULL
        REFERENCES site_pages (id) ON DELETE CASCADE,
      blocks     TEXT    NOT NULL,
      author     TEXT    NOT NULL,
      note       TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_site_revisions_page
      ON site_revisions (page_id, created_at);

    -- Images uploaded for the website, kept in the database beside everything
    -- else so a backup of the file is a backup of the site.
    CREATE TABLE IF NOT EXISTS site_assets (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id    TEXT    NOT NULL,
      hash        TEXT    NOT NULL,
      mime        TEXT    NOT NULL,
      bytes       BLOB    NOT NULL,
      width       INTEGER,
      height      INTEGER,
      alt         TEXT    NOT NULL DEFAULT '',
      name        TEXT    NOT NULL DEFAULT '',
      uploaded_by TEXT    NOT NULL,
      created_at  INTEGER NOT NULL,
      url         TEXT,
      cdn_id      TEXT,
      byte_size   INTEGER
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_site_assets_hash
      ON site_assets (guild_id, hash);

    -- Somebody signed in to the public website with GTA:World. Separate from
    -- web_sessions on purpose: this proves a GTA:World account and nothing
    -- else, and no staff page ever reads it. "characters" is what GTA:World
    -- listed at sign-in, as JSON; "character_id" is the one they chose.
    -- Every GTA:World character that has signed in to the website, so staff
    -- can pick one by name rather than by a number they'd have to look up.
    CREATE TABLE IF NOT EXISTS seen_characters (
      guild_id     TEXT    NOT NULL,
      character_id INTEGER NOT NULL,
      gtaw_id      INTEGER NOT NULL,
      username     TEXT    NOT NULL,
      name         TEXT    NOT NULL,
      last_seen_at INTEGER NOT NULL,
      PRIMARY KEY (guild_id, character_id)
    );

    -- Partners: organisations and locals who order from us in bulk through
    -- the website's portal.
    CREATE TABLE IF NOT EXISTS partners (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id   TEXT    NOT NULL,
      name       TEXT    NOT NULL,
      kind       TEXT    NOT NULL DEFAULT 'partner',
      notes      TEXT,
      active     INTEGER NOT NULL DEFAULT 1,
      created_by TEXT    NOT NULL,
      created_at INTEGER NOT NULL,
      -- Removed from the Partners list. Kept so their past orders still name them.
      removed_at INTEGER
    );

    -- The characters who order for a partner. One partner per character.
    CREATE TABLE IF NOT EXISTS partner_members (
      guild_id     TEXT    NOT NULL,
      character_id INTEGER NOT NULL,
      partner_id   INTEGER NOT NULL REFERENCES partners (id) ON DELETE CASCADE,
      name         TEXT    NOT NULL,
      added_by     TEXT    NOT NULL,
      added_at     INTEGER NOT NULL,
      PRIMARY KEY (guild_id, character_id)
    );

    -- What partners can order.
    CREATE TABLE IF NOT EXISTS catalogue_items (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id   TEXT    NOT NULL,
      name       TEXT    NOT NULL,
      unit       TEXT    NOT NULL,
      price      INTEGER,
      min_qty    INTEGER NOT NULL DEFAULT 1,
      active     INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS partner_orders (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id       TEXT    NOT NULL,
      partner_id     INTEGER NOT NULL REFERENCES partners (id),
      character_id   INTEGER NOT NULL,
      character_name TEXT    NOT NULL,
      status         TEXT    NOT NULL DEFAULT 'submitted',
      needed_by      TEXT,
      delivery       TEXT,
      notes          TEXT,
      quote_total    INTEGER,
      staff_note     TEXT,
      handled_by     TEXT,
      channel_id     TEXT,
      message_id     TEXT,
      created_at     INTEGER NOT NULL,
      updated_at     INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_partner_orders_guild ON partner_orders (guild_id, status, created_at DESC);

    -- Payment links made for an order. Every one is kept: an old link can
    -- still be paid after a new one is made, and either settles the order.
    -- A payment that matches one is the order's, never a donation.
    CREATE TABLE IF NOT EXISTS partner_order_payments (
      payment_id TEXT    PRIMARY KEY,
      order_id   INTEGER NOT NULL REFERENCES partner_orders (id) ON DELETE CASCADE,
      guild_id   TEXT    NOT NULL,
      link       TEXT    NOT NULL,
      amount     INTEGER NOT NULL,
      made_by    TEXT    NOT NULL,
      created_at INTEGER NOT NULL,
      paid_at    INTEGER
    );

    CREATE TABLE IF NOT EXISTS partner_order_lines (
      order_id   INTEGER NOT NULL REFERENCES partner_orders (id) ON DELETE CASCADE,
      item_id    INTEGER,
      name       TEXT    NOT NULL,
      unit       TEXT    NOT NULL,
      quantity   INTEGER NOT NULL,
      price_each INTEGER
    );

    -- A business's own price for a catalogue item, where it isn't the standard one.
    CREATE TABLE IF NOT EXISTS partner_prices (
      partner_id INTEGER NOT NULL REFERENCES partners (id) ON DELETE CASCADE,
      item_id    INTEGER NOT NULL REFERENCES catalogue_items (id) ON DELETE CASCADE,
      price      INTEGER NOT NULL,
      set_by     TEXT    NOT NULL,
      set_at     INTEGER NOT NULL,
      PRIMARY KEY (partner_id, item_id)
    );

    -- Something a business asked for that isn't on the catalogue. Staff
    -- answer it, and can turn it into an order ("order_id").
    CREATE TABLE IF NOT EXISTS partner_inquiries (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id       TEXT    NOT NULL,
      partner_id     INTEGER NOT NULL REFERENCES partners (id),
      character_id   INTEGER NOT NULL,
      character_name TEXT    NOT NULL,
      item           TEXT    NOT NULL,
      quantity       TEXT,
      needed_by      TEXT,
      notes          TEXT,
      status         TEXT    NOT NULL DEFAULT 'new',
      staff_reply    TEXT,
      handled_by     TEXT,
      order_id       INTEGER,
      channel_id     TEXT,
      message_id     TEXT,
      created_at     INTEGER NOT NULL,
      updated_at     INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_partner_inquiries_guild ON partner_inquiries (guild_id, status, created_at DESC);

    -- Saying the market is open: who's pinged and where, from the dashboard
    -- (staff) and from a button in Discord (the public). One row a server.
    CREATE TABLE IF NOT EXISTS open_notice_settings (
      guild_id          TEXT    PRIMARY KEY,
      staff_channel_id  TEXT,
      staff_role_ids    TEXT    NOT NULL DEFAULT '[]',
      staff_message     TEXT,
      public_channel_id TEXT,
      public_role_ids   TEXT    NOT NULL DEFAULT '[]',
      public_message    TEXT,
      panel_channel_id  TEXT,
      panel_message_id  TEXT,
      cooldown_minutes  INTEGER NOT NULL DEFAULT 30,
      last_staff_at     INTEGER,
      last_staff_by     TEXT,
      last_public_at    INTEGER,
      last_public_by    TEXT,
      updated_by        TEXT,
      updated_at        INTEGER
    );

    -- What the market's products are filed under: Fruit, Vegetables, Dairy.
    -- One list for the shop and the wholesale catalogue, in the order set.
    CREATE TABLE IF NOT EXISTS product_categories (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id    TEXT    NOT NULL,
      name        TEXT    NOT NULL,
      blurb       TEXT,
      sort_order  INTEGER NOT NULL DEFAULT 0,
      created_at  INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_product_categories_guild ON product_categories (guild_id, sort_order);

    -- Which categories each product is in, as many as it likes. "catalogue"
    -- says which list the item is from: the shop's or the wholesale one.
    CREATE TABLE IF NOT EXISTS product_category_items (
      category_id INTEGER NOT NULL REFERENCES product_categories (id) ON DELETE CASCADE,
      catalogue   TEXT    NOT NULL CHECK (catalogue IN ('shop', 'wholesale')),
      item_id     INTEGER NOT NULL,
      PRIMARY KEY (category_id, catalogue, item_id)
    );

    CREATE INDEX IF NOT EXISTS idx_product_category_items_item ON product_category_items (catalogue, item_id);

    -- How the sales bonus is worked out, and whether payroll runs itself.
    -- One row a server; the share each position gets is on the pay scale.
    CREATE TABLE IF NOT EXISTS sales_bonus_settings (
      guild_id           TEXT    PRIMARY KEY,
      kinds              TEXT    NOT NULL DEFAULT '["shift"]',
      sources            TEXT    NOT NULL DEFAULT '["donation","paylink-sale","shop","order"]',
      split              INTEGER NOT NULL DEFAULT 1,
      auto               TEXT    NOT NULL DEFAULT 'off',
      auto_delay_hours   INTEGER NOT NULL DEFAULT 24,
      auto_last_period   TEXT,
      updated_by         TEXT,
      updated_at         INTEGER
    );

    -- An opening's takings: the bank balance when it started and when it
    -- ended, read by the bot, and the figure staff counted from the till,
    -- with a screenshot of it. The sales bonus is paid on the counted figure.
    CREATE TABLE IF NOT EXISTS opening_takings (
      shift_id       INTEGER PRIMARY KEY REFERENCES shifts (id) ON DELETE CASCADE,
      guild_id       TEXT    NOT NULL,
      start_balance  INTEGER,
      start_at       INTEGER,
      end_balance    INTEGER,
      end_at         INTEGER,
      counted        INTEGER,
      counted_by     TEXT,
      counted_at     INTEGER,
      note           TEXT,
      till_mime      TEXT,
      till_bytes     BLOB,
      ended_posted   INTEGER NOT NULL DEFAULT 0
    );

    -- Somebody asking to hold their event at the market's venue. Staff
    -- answer it; approving it can put it on the events calendar ("shift_id").
    CREATE TABLE IF NOT EXISTS venue_requests (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id       TEXT    NOT NULL,
      gtaw_id        INTEGER NOT NULL,
      character_id   INTEGER NOT NULL,
      character_name TEXT    NOT NULL,
      organiser      TEXT,
      event_name     TEXT    NOT NULL,
      kind           TEXT,
      starts_at      INTEGER NOT NULL,
      duration_min   INTEGER NOT NULL,
      guests         INTEGER NOT NULL,
      needs          TEXT,
      notes          TEXT,
      phone          TEXT,
      status         TEXT    NOT NULL DEFAULT 'new',
      staff_reply    TEXT,
      fee            INTEGER,
      shift_id       INTEGER,
      handled_by     TEXT,
      channel_id     TEXT,
      message_id     TEXT,
      created_at     INTEGER NOT NULL,
      updated_at     INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_venue_requests_guild ON venue_requests (guild_id, status, starts_at);
    CREATE INDEX IF NOT EXISTS idx_venue_requests_character ON venue_requests (guild_id, character_id, created_at DESC);

    -- One row a server: whether the venue takes requests, and what it is.
    CREATE TABLE IF NOT EXISTS venue_settings (
      guild_id      TEXT    PRIMARY KEY,
      open          INTEGER NOT NULL DEFAULT 1,
      name          TEXT,
      intro         TEXT,
      capacity      INTEGER NOT NULL DEFAULT 0,
      max_days      INTEGER NOT NULL DEFAULT 90,
      updated_by    TEXT,
      updated_at    INTEGER
    );

    -- The shop: what anybody signed in can order from the website, apart
    -- from the wholesale catalogue.
    CREATE TABLE IF NOT EXISTS shop_items (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id    TEXT    NOT NULL,
      name        TEXT    NOT NULL,
      description TEXT,
      unit        TEXT    NOT NULL DEFAULT 'each',
      price       INTEGER NOT NULL,
      max_qty     INTEGER NOT NULL DEFAULT 50,
      active      INTEGER NOT NULL DEFAULT 1,
      sort_order  INTEGER NOT NULL DEFAULT 0,
      created_at  INTEGER NOT NULL
    );

    -- One row a server: whether the shop takes orders, and how.
    CREATE TABLE IF NOT EXISTS shop_settings (
      guild_id      TEXT    PRIMARY KEY,
      open          INTEGER NOT NULL DEFAULT 1,
      collect_open  INTEGER NOT NULL DEFAULT 1,
      delivery_open INTEGER NOT NULL DEFAULT 1,
      delivery_fee  INTEGER NOT NULL DEFAULT 0,
      intro         TEXT,
      collect_note  TEXT,
      updated_by    TEXT,
      updated_at    INTEGER
    );

    -- An order from the shop. "fulfilment" is collect or delivery; "total" is
    -- what staff confirmed, delivery included.
    CREATE TABLE IF NOT EXISTS shop_orders (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id       TEXT    NOT NULL,
      gtaw_id        INTEGER NOT NULL,
      character_id   INTEGER NOT NULL,
      character_name TEXT    NOT NULL,
      status         TEXT    NOT NULL DEFAULT 'submitted',
      fulfilment     TEXT    NOT NULL DEFAULT 'collect',
      when_text      TEXT,
      address        TEXT,
      phone          TEXT,
      notes          TEXT,
      delivery_fee   INTEGER NOT NULL DEFAULT 0,
      total          INTEGER,
      staff_note     TEXT,
      handled_by     TEXT,
      channel_id     TEXT,
      message_id     TEXT,
      created_at     INTEGER NOT NULL,
      updated_at     INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_shop_orders_guild ON shop_orders (guild_id, status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_shop_orders_character ON shop_orders (guild_id, character_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS shop_order_lines (
      order_id   INTEGER NOT NULL REFERENCES shop_orders (id) ON DELETE CASCADE,
      item_id    INTEGER,
      name       TEXT    NOT NULL,
      unit       TEXT    NOT NULL,
      quantity   INTEGER NOT NULL,
      price_each INTEGER NOT NULL
    );

    -- Payment links made for a shop order. Every one is kept, as for
    -- wholesale orders: an old link paid late still settles it.
    CREATE TABLE IF NOT EXISTS shop_order_payments (
      payment_id TEXT    PRIMARY KEY,
      order_id   INTEGER NOT NULL REFERENCES shop_orders (id) ON DELETE CASCADE,
      guild_id   TEXT    NOT NULL,
      link       TEXT    NOT NULL,
      amount     INTEGER NOT NULL,
      made_by    TEXT    NOT NULL,
      created_at INTEGER NOT NULL,
      paid_at    INTEGER
    );

    -- The character each GTA:World account last chose on the website, so a
    -- fresh sign-in (including the one the dashboard does) picks it again.
    CREATE TABLE IF NOT EXISTS public_character_choices (
      guild_id     TEXT    NOT NULL,
      gtaw_id      INTEGER NOT NULL,
      character_id INTEGER NOT NULL,
      chosen_at    INTEGER NOT NULL,
      PRIMARY KEY (guild_id, gtaw_id)
    );

    CREATE TABLE IF NOT EXISTS public_sessions (
      id           TEXT    PRIMARY KEY,
      guild_id     TEXT    NOT NULL,
      gtaw_id      INTEGER NOT NULL,
      username     TEXT    NOT NULL,
      characters   TEXT    NOT NULL DEFAULT '[]',
      character_id INTEGER,
      csrf_token   TEXT    NOT NULL,
      created_at   INTEGER NOT NULL,
      last_seen_at INTEGER NOT NULL,
      expires_at   INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_public_sessions_account
      ON public_sessions (guild_id, gtaw_id);
    CREATE INDEX IF NOT EXISTS idx_public_sessions_expiry
      ON public_sessions (expires_at);

    -- A short code the website shows, run as /link in Discord to tie the
    -- GTA:World account to whoever ran it. One live code per account.
    CREATE TABLE IF NOT EXISTS gtaw_link_codes (
      code        TEXT    PRIMARY KEY,
      guild_id    TEXT    NOT NULL,
      gtaw_id     INTEGER NOT NULL,
      username    TEXT    NOT NULL,
      characters  TEXT    NOT NULL DEFAULT '[]',
      created_at  INTEGER NOT NULL,
      expires_at  INTEGER NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_gtaw_link_codes_account
      ON gtaw_link_codes (guild_id, gtaw_id);

    -- An application being written on the website, before it is sent. Kept
    -- apart from "applications" so a half-written form never counts as an
    -- open interview, times out, or needs a Discord account to exist.
    CREATE TABLE IF NOT EXISTS web_drafts (
      guild_id     TEXT    NOT NULL,
      gtaw_id      INTEGER NOT NULL,
      character_id INTEGER NOT NULL,
      position     TEXT    NOT NULL,
      answers      TEXT    NOT NULL DEFAULT '{}',
      updated_at   INTEGER NOT NULL,
      PRIMARY KEY (guild_id, gtaw_id, character_id, position)
    );

    -- What an applicant wrote back, from the website, their Discord thread
    -- or a DM, so their side of the conversation shows beside Human
    -- Resources' replies. "source" is web, thread or dm; a Discord one keeps
    -- its message id, so an edit to it updates it here too.
    CREATE TABLE IF NOT EXISTS applicant_messages (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      application_id INTEGER NOT NULL
        REFERENCES applications (id) ON DELETE CASCADE,
      body           TEXT    NOT NULL,
      source         TEXT    NOT NULL DEFAULT 'web',
      message_id     TEXT,
      jump_url       TEXT,
      attachments    TEXT    NOT NULL DEFAULT '[]',
      edited_at      INTEGER,
      created_at     INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_applicant_messages_app
      ON applicant_messages (application_id, id);

    -- Who each payment link was made for. The bank reports the paying
    -- account; this is what ties a payment to a donor, so a donor's year can
    -- be added up. "donor_key" is "char:<id>" for a GTA:World character or
    -- "user:<id>" for a Discord account with no character chosen.
    CREATE TABLE IF NOT EXISTS donation_links (
      payment_id   TEXT    PRIMARY KEY,
      guild_id     TEXT    NOT NULL,
      donor_key    TEXT    NOT NULL,
      donor_name   TEXT    NOT NULL,
      user_id      TEXT,
      amount       INTEGER NOT NULL,
      created_at   INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_donation_links_donor
      ON donation_links (guild_id, donor_key);

    -- The large-donation form, as a link only the donor is given. "token" is
    -- the secret in the address. "status" runs open, submitted, signed, then
    -- closed; "answers" is what they filled in, as JSON.
    -- Businesses that would host a food pantry, from the website's form or a
    -- thread on Discord. "state" is how far through the form they are
    -- (in_progress, submitted, cancelled); "status" is where staff have got to
    -- with it (new, talking, accepted, declined).
    CREATE TABLE IF NOT EXISTS pantry_interests (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id           TEXT    NOT NULL,
      source             TEXT    NOT NULL,
      state              TEXT    NOT NULL DEFAULT 'in_progress',
      status             TEXT    NOT NULL DEFAULT 'new',
      user_id            TEXT,
      gtaw_id            INTEGER,
      character_id       INTEGER,
      name               TEXT    NOT NULL DEFAULT '',
      business           TEXT    NOT NULL DEFAULT '',
      foot_traffic       TEXT    NOT NULL DEFAULT '',
      contacts           TEXT    NOT NULL DEFAULT '',
      question_index     INTEGER NOT NULL DEFAULT 0,
      workspace_id       TEXT,
      review_channel_id  TEXT,
      review_message_id  TEXT,
      staff_note         TEXT,
      handled_by         TEXT,
      listing_address    TEXT,
      listing_hours      TEXT,
      partner_id         INTEGER,
      created_at         INTEGER NOT NULL,
      submitted_at       INTEGER,
      updated_at         INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_pantry_guild ON pantry_interests (guild_id, state, status);
    CREATE INDEX IF NOT EXISTS idx_pantry_workspace ON pantry_interests (workspace_id);

    -- A pantry partner asking for their pantry to be refilled, from the
    -- website's portal. "level" is low or empty; "status" is requested,
    -- planned, done or cancelled. Posted to the pantry channel for staff.
    CREATE TABLE IF NOT EXISTS pantry_refills (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id       TEXT    NOT NULL,
      pantry_id      INTEGER NOT NULL
        REFERENCES pantry_interests (id) ON DELETE CASCADE,
      character_id   INTEGER NOT NULL,
      character_name TEXT    NOT NULL,
      user_id        TEXT,
      level          TEXT    NOT NULL,
      needs          TEXT,
      notes          TEXT,
      status         TEXT    NOT NULL DEFAULT 'requested',
      staff_note     TEXT,
      handled_by     TEXT,
      channel_id     TEXT,
      message_id     TEXT,
      created_at     INTEGER NOT NULL,
      updated_at     INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_pantry_refills ON pantry_refills (guild_id, status, created_at DESC);

    -- Named public payment links: /pay/<name> on the website makes a fresh
    -- Fleeca link for "amount" on every visit and sends the visitor to it.
    -- "shift_id" ties one to an event, for tickets or entry. "donation" is
    -- whether what's paid through it counts as giving; off, it's a sale and
    -- is kept out of the donations like a partner order's payment.
    CREATE TABLE IF NOT EXISTS pay_links (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id    TEXT    NOT NULL,
      name        TEXT    NOT NULL,
      label       TEXT,
      amount      INTEGER NOT NULL,
      shift_id    INTEGER REFERENCES shifts (id) ON DELETE SET NULL,
      donation    INTEGER NOT NULL DEFAULT 0,
      enabled     INTEGER NOT NULL DEFAULT 1,
      visits      INTEGER NOT NULL DEFAULT 0,
      created_by  TEXT    NOT NULL,
      created_at  INTEGER NOT NULL,
      updated_at  INTEGER NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_pay_links_name ON pay_links (guild_id, name);
    CREATE INDEX IF NOT EXISTS idx_pay_links_shift ON pay_links (shift_id);

    -- Every Fleeca link a visit made. Kept when its pay link is deleted, with
    -- the "donation" it was made under, so a ticket paid later still stays out
    -- of the donations.
    CREATE TABLE IF NOT EXISTS pay_link_payments (
      payment_id  TEXT    PRIMARY KEY,
      link_id     INTEGER NOT NULL,
      guild_id    TEXT    NOT NULL,
      amount      INTEGER NOT NULL,
      donation    INTEGER NOT NULL,
      created_at  INTEGER NOT NULL,
      paid_at     INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_pay_link_payments_link ON pay_link_payments (link_id, paid_at);
    CREATE INDEX IF NOT EXISTS idx_pay_link_payments_unpaid ON pay_link_payments (paid_at, created_at);

    -- How somebody likes times shown on the dashboard, per character ("owner"
    -- is character:<id>, or user:<discord id> for somebody acting as none).
    CREATE TABLE IF NOT EXISTS time_preferences (
      guild_id   TEXT    NOT NULL,
      owner      TEXT    NOT NULL,
      hours      INTEGER NOT NULL DEFAULT 12,
      show_local INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (guild_id, owner)
    );

    -- Applications closed for a while on a schedule: the holidays, say. A
    -- closure only ever closes the tracks it names, for its window; each
    -- track's own open switch is left alone. state is what the sweep last
    -- saw, so it notices a closure starting and ending once each.
    CREATE TABLE IF NOT EXISTS application_closures (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id     TEXT    NOT NULL,
      tracks       TEXT    NOT NULL,
      starts_at    INTEGER NOT NULL,
      ends_at      INTEGER NOT NULL,
      reason       TEXT    NOT NULL,
      yearly       INTEGER NOT NULL DEFAULT 0,
      state        TEXT    NOT NULL DEFAULT 'upcoming',
      created_by   TEXT    NOT NULL,
      created_at   INTEGER NOT NULL,
      cancelled_by TEXT,
      cancelled_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_application_closures_guild ON application_closures (guild_id, ends_at);

    -- The timezone somebody gave /time, as they wrote it, so converting a
    -- time needs asking once. Discord can't tell the bot where anybody is.
    CREATE TABLE IF NOT EXISTS user_timezones (
      guild_id   TEXT    NOT NULL,
      user_id    TEXT    NOT NULL,
      zone       TEXT    NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (guild_id, user_id)
    );

    -- The Records Desk: a formal notice for each personnel action, written at
    -- the time with the names and positions as they stood, so a later rename
    -- or promotion doesn't rewrite what was issued. Filed from the personnel
    -- history (event_id) or by hand (null). Hidden rather than deleted.
    CREATE TABLE IF NOT EXISTS records_desk (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id          TEXT    NOT NULL,
      sequence          INTEGER NOT NULL,
      kind              TEXT    NOT NULL,
      event_id          INTEGER UNIQUE,
      application_id    INTEGER,
      employee_name     TEXT    NOT NULL,
      employee_position TEXT,
      previous_position TEXT,
      employee_track    TEXT,
      issuer_id         TEXT    NOT NULL,
      issuer_name       TEXT    NOT NULL,
      issuer_position   TEXT,
      reason            TEXT,
      details           TEXT,
      action_at         INTEGER NOT NULL,
      created_at        INTEGER NOT NULL,
      hidden            INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_records_desk_guild ON records_desk (guild_id, action_at);

    -- In-character mail. Nothing here leaves the site: it's letters between
    -- characters, kept the way Outlook keeps them. A mailbox is a person's
    -- (a staff file, or a character from outside) or shared by a team.
    CREATE TABLE IF NOT EXISTS mailboxes (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id         TEXT    NOT NULL,
      kind             TEXT    NOT NULL,
      address          TEXT    NOT NULL,
      display_name     TEXT    NOT NULL,
      application_id   INTEGER,
      character_id     INTEGER,
      agency_member_id INTEGER,
      user_id          TEXT,
      notify           INTEGER NOT NULL DEFAULT 1,
      signature        TEXT,
      alert_channel_id TEXT,
      created_at       INTEGER NOT NULL,
      closed_at        INTEGER
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_mailboxes_address ON mailboxes (guild_id, address);
    CREATE INDEX IF NOT EXISTS idx_mailboxes_application ON mailboxes (application_id);
    CREATE INDEX IF NOT EXISTS idx_mailboxes_character ON mailboxes (guild_id, character_id);

    -- The positions that open a shared mailbox.
    CREATE TABLE IF NOT EXISTS mailbox_positions (
      mailbox_id INTEGER NOT NULL REFERENCES mailboxes (id) ON DELETE CASCADE,
      position   TEXT    NOT NULL,
      PRIMARY KEY (mailbox_id, position)
    );

    -- A distribution group's rules: whose mailboxes it delivers to ("member")
    -- and who may write to it ("sender"), by position; "*" for everybody.
    CREATE TABLE IF NOT EXISTS mail_group_rules (
      mailbox_id INTEGER NOT NULL REFERENCES mailboxes (id) ON DELETE CASCADE,
      role       TEXT    NOT NULL CHECK (role IN ('member', 'sender')),
      position   TEXT    NOT NULL,
      PRIMARY KEY (mailbox_id, role, position)
    );

    -- A mailbox's own folders, beside the standard ones.
    CREATE TABLE IF NOT EXISTS mail_folders (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      mailbox_id INTEGER NOT NULL REFERENCES mailboxes (id) ON DELETE CASCADE,
      name       TEXT    NOT NULL,
      created_at INTEGER NOT NULL
    );

    -- A message, once. Names and addresses as they stood when it was written.
    -- A draft has no sent_at.
    CREATE TABLE IF NOT EXISTS mail_messages (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id           TEXT    NOT NULL,
      thread_key         TEXT    NOT NULL,
      in_reply_to        INTEGER,
      from_mailbox_id    INTEGER NOT NULL,
      from_name          TEXT    NOT NULL,
      from_address       TEXT    NOT NULL,
      recipients         TEXT    NOT NULL DEFAULT '[]',
      subject            TEXT    NOT NULL,
      body               TEXT    NOT NULL,
      importance         TEXT    NOT NULL DEFAULT 'normal',
      written_by_user_id TEXT,
      created_at         INTEGER NOT NULL,
      sent_at            INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_mail_messages_thread ON mail_messages (guild_id, thread_key);

    -- Each mailbox's copy of a message: where it's filed, read or not,
    -- flagged or not. Moving or deleting only ever touches one copy.
    CREATE TABLE IF NOT EXISTS mail_items (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      mailbox_id INTEGER NOT NULL REFERENCES mailboxes (id) ON DELETE CASCADE,
      message_id INTEGER NOT NULL REFERENCES mail_messages (id) ON DELETE CASCADE,
      folder     TEXT    NOT NULL,
      read_at    INTEGER,
      flagged    INTEGER NOT NULL DEFAULT 0,
      moved_at   INTEGER NOT NULL,
      alerted_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_mail_items_box ON mail_items (mailbox_id, folder);
    CREATE INDEX IF NOT EXISTS idx_mail_items_message ON mail_items (message_id);

    -- People from a partner agency, like SANFIRE, on file here: unpaid, with no
    -- access, and only what's needed to count what they turn up for. Kept
    -- apart from the roster so payroll, activity checks, probation and
    -- permissions never see them. Removed rather than deleted, so their
    -- history still adds up.
    CREATE TABLE IF NOT EXISTS agency_members (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id   TEXT    NOT NULL,
      agency     TEXT    NOT NULL,
      user_id    TEXT    NOT NULL,
      name       TEXT    NOT NULL,
      note       TEXT,
      added_by   TEXT    NOT NULL,
      added_at   INTEGER NOT NULL,
      removed_by TEXT,
      removed_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_agency_members_user ON agency_members (guild_id, user_id);

    -- The highest number ever handed out of a numbered kind, like incidents,
    -- whose numbers are found as one more than the highest still on file.
    -- Kept when one is deleted, so the newest being deleted doesn't make its
    -- number come round again on the next one.
    CREATE TABLE IF NOT EXISTS retired_sequences (
      guild_id TEXT    NOT NULL,
      kind     TEXT    NOT NULL,
      highest  INTEGER NOT NULL,
      PRIMARY KEY (guild_id, kind)
    );

    -- Paid sign-ups on the website, like a 5K run: an entry fee, paid online.
    -- "slug" is what a page's Registration section names it by. Taken off
    -- the list rather than deleted, so its entries and money stay on record.
    CREATE TABLE IF NOT EXISTS registrations (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id   TEXT    NOT NULL,
      slug       TEXT    NOT NULL,
      title      TEXT    NOT NULL,
      fee        INTEGER NOT NULL,
      capacity   INTEGER,
      shift_id   INTEGER,
      open       INTEGER NOT NULL DEFAULT 1,
      sponsors_open INTEGER NOT NULL DEFAULT 1,
      sponsor_min   INTEGER,
      booths        INTEGER,
      max_entries   INTEGER NOT NULL DEFAULT 1,
      judging       TEXT    NOT NULL DEFAULT 'none',
      vote_opens_at INTEGER,
      vote_closes_at INTEGER,
      results_at    INTEGER,
      vote_fee      INTEGER NOT NULL DEFAULT 0,
      approve_entries INTEGER NOT NULL DEFAULT 0,
      announce      INTEGER NOT NULL DEFAULT 0,
      announced_open_at    INTEGER,
      announced_closing_at INTEGER,
      announced_results_at INTEGER,
      created_by TEXT    NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      removed_at INTEGER
    );

    -- One entry. "status" is unpaid, paid or cancelled; "number" is given in
    -- the order entries are paid (or sent, when free), like a runner's bib. A
    -- character may hold as many as the registration allows.
    ${entriesTableSql("registration_entries")}

    CREATE INDEX IF NOT EXISTS idx_registration_entries_character
      ON registration_entries (registration_id, character_id);
    CREATE INDEX IF NOT EXISTS idx_registration_entries ON registration_entries (registration_id, status);

    -- Every Fleeca link made for an entry: its own, so a payment is known to
    -- be that entry's. An older one paid after a newer was made still counts.
    CREATE TABLE IF NOT EXISTS registration_payments (
      payment_id TEXT    PRIMARY KEY,
      entry_id   INTEGER NOT NULL REFERENCES registration_entries (id),
      guild_id   TEXT    NOT NULL,
      link       TEXT    NOT NULL,
      amount     INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      paid_at    INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_registration_payments_entry ON registration_payments (entry_id, created_at);

    -- Money owed back: paid twice, paid too late to count, for something taken
    -- away. Noted when the bot spots it; staff send it back through Fleeca,
    -- mark it refunded by hand, or keep it. "kind" and "ref_id" say what it was
    -- for (entry, votes, sponsor); "cause" why it's owed.
    CREATE TABLE IF NOT EXISTS refunds (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id      TEXT    NOT NULL,
      kind          TEXT    NOT NULL,
      ref_id        INTEGER NOT NULL,
      cause         TEXT    NOT NULL,
      payment_id    TEXT,
      amount        INTEGER NOT NULL,
      payer_name    TEXT,
      payer_routing TEXT,
      user_id       TEXT,
      reason        TEXT    NOT NULL,
      status        TEXT    NOT NULL DEFAULT 'owed',
      how           TEXT,
      transfer_id   TEXT,
      note          TEXT,
      settled_by    TEXT,
      settled_at    INTEGER,
      created_at    INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_refunds_guild ON refunds (guild_id, status);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_refunds_payment ON refunds (kind, ref_id, cause, COALESCE(payment_id, ''));

    -- What the website says about a position: the line on its card, and its own
    -- page's words. Written on the dashboard's Positions page; the pay, whether
    -- it's hiring and the rest come live from the position itself.
    CREATE TABLE IF NOT EXISTS position_profiles (
      guild_id     TEXT    NOT NULL,
      position     TEXT    NOT NULL,
      summary      TEXT    NOT NULL DEFAULT '',
      about        TEXT    NOT NULL DEFAULT '',
      duties       TEXT    NOT NULL DEFAULT '',
      requirements TEXT    NOT NULL DEFAULT '',
      photo_id     INTEGER,
      updated_at   INTEGER NOT NULL,
      updated_by   TEXT,
      PRIMARY KEY (guild_id, position)
    );

    -- The questions a registration's form asks, in order. "kind" is text,
    -- long, choice, multi, number, yesno or image; "options" is a JSON list for
    -- the pick kinds. A removed question keeps its answers on record.
    CREATE TABLE IF NOT EXISTS registration_questions (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER NOT NULL REFERENCES registrations (id),
      position        INTEGER NOT NULL,
      kind            TEXT    NOT NULL,
      label           TEXT    NOT NULL,
      help            TEXT,
      required        INTEGER NOT NULL DEFAULT 0,
      options         TEXT    NOT NULL DEFAULT '[]',
      public          INTEGER NOT NULL DEFAULT 0,
      max             INTEGER,
      created_at      INTEGER NOT NULL,
      removed_at      INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_registration_questions ON registration_questions (registration_id, position);

    -- An entry's answer to one question: text, or a JSON list for pick several.
    CREATE TABLE IF NOT EXISTS registration_answers (
      entry_id    INTEGER NOT NULL REFERENCES registration_entries (id),
      question_id INTEGER NOT NULL REFERENCES registration_questions (id),
      value       TEXT    NOT NULL,
      PRIMARY KEY (entry_id, question_id)
    );

    -- A picture sent in answer to an image question.
    CREATE TABLE IF NOT EXISTS registration_images (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      entry_id     INTEGER NOT NULL REFERENCES registration_entries (id),
      question_id  INTEGER NOT NULL REFERENCES registration_questions (id),
      content_type TEXT    NOT NULL,
      data         BLOB    NOT NULL,
      created_at   INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_registration_images_entry ON registration_images (entry_id, question_id);

    -- A vote in a registration's public vote: one per GTA:World account, so a
    -- player's several characters count once. Changeable until voting closes.
    CREATE TABLE IF NOT EXISTS registration_votes (
      registration_id INTEGER NOT NULL REFERENCES registrations (id),
      gtaw_id         INTEGER NOT NULL,
      character_id    INTEGER NOT NULL,
      entry_id        INTEGER NOT NULL REFERENCES registration_entries (id),
      voted_at        INTEGER NOT NULL,
      PRIMARY KEY (registration_id, gtaw_id)
    );

    CREATE INDEX IF NOT EXISTS idx_registration_votes_entry ON registration_votes (entry_id);

    -- Votes bought, where voting costs money: as many as somebody likes, each
    -- lot paid through a Fleeca link of its own. The money is a sale, so it's
    -- left on the Sales list. "status" is
    -- unpaid, paid (counted), or late (paid after voting closed: not counted).
    CREATE TABLE IF NOT EXISTS registration_vote_buys (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER NOT NULL REFERENCES registrations (id),
      guild_id        TEXT    NOT NULL,
      entry_id        INTEGER NOT NULL REFERENCES registration_entries (id),
      gtaw_id         INTEGER NOT NULL,
      character_id    INTEGER NOT NULL,
      name            TEXT    NOT NULL,
      user_id         TEXT,
      votes           INTEGER NOT NULL,
      amount          INTEGER NOT NULL,
      status          TEXT    NOT NULL DEFAULT 'unpaid',
      paid_at         INTEGER,
      paid_amount     INTEGER,
      payer_name      TEXT,
      created_at      INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_registration_vote_buys ON registration_vote_buys (registration_id, status);

    CREATE TABLE IF NOT EXISTS registration_vote_payments (
      payment_id TEXT    PRIMARY KEY,
      buy_id     INTEGER NOT NULL REFERENCES registration_vote_buys (id),
      guild_id   TEXT    NOT NULL,
      link       TEXT    NOT NULL,
      amount     INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      paid_at    INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_registration_vote_payments_buy ON registration_vote_payments (buy_id, created_at);

    -- A business asking to sponsor a registration: it gives money and gets a
    -- booth at the event. "status" is pending, approved, paid, declined or
    -- withdrawn; once approved it pays through a Fleeca link of its own.
    CREATE TABLE IF NOT EXISTS sponsors (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER NOT NULL REFERENCES registrations (id),
      guild_id        TEXT    NOT NULL,
      gtaw_id         INTEGER NOT NULL,
      character_id    INTEGER NOT NULL,
      contact_name    TEXT    NOT NULL,
      user_id         TEXT,
      business        TEXT    NOT NULL,
      phone           TEXT,
      amount          INTEGER NOT NULL,
      booth           TEXT,
      notes           TEXT,
      status          TEXT    NOT NULL DEFAULT 'pending',
      staff_note      TEXT,
      handled_by      TEXT,
      paid_at         INTEGER,
      paid_amount     INTEGER,
      paid_how        TEXT,
      payer_name      TEXT,
      created_at      INTEGER NOT NULL,
      updated_at      INTEGER NOT NULL,
      UNIQUE (registration_id, character_id)
    );

    -- Every Fleeca link made for a sponsor, as with entries.
    CREATE TABLE IF NOT EXISTS sponsor_payments (
      payment_id TEXT    PRIMARY KEY,
      sponsor_id INTEGER NOT NULL REFERENCES sponsors (id),
      guild_id   TEXT    NOT NULL,
      link       TEXT    NOT NULL,
      amount     INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      paid_at    INTEGER
    );

    -- News articles for the public website, written on the dashboard. A draft
    -- has no published_at; publishing sets it, unpublishing clears it.
    CREATE TABLE IF NOT EXISTS news_articles (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id      TEXT    NOT NULL,
      slug          TEXT    NOT NULL,
      title         TEXT    NOT NULL,
      summary       TEXT    NOT NULL DEFAULT '',
      body          TEXT    NOT NULL DEFAULT '',
      image_id      INTEGER,
      image_frame   TEXT,
      facebrowser_post_id   TEXT,
      facebrowser_posted_at INTEGER,
      byline        TEXT    NOT NULL DEFAULT '',
      author_id     TEXT    NOT NULL,
      published_at  INTEGER,
      created_at    INTEGER NOT NULL,
      updated_at    INTEGER NOT NULL,
      UNIQUE (guild_id, slug)
    );

    CREATE INDEX IF NOT EXISTS idx_news_published ON news_articles (guild_id, published_at DESC);

    -- Money an employee spent for the market and wants back. "status" runs
    -- pending, then approved or denied, then paid. Paying records an expense,
    -- whose id is kept so the budget and the request point at each other.
    CREATE TABLE IF NOT EXISTS reimbursements (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id      TEXT    NOT NULL,
      user_id       TEXT    NOT NULL,
      record_id     INTEGER,
      name          TEXT    NOT NULL DEFAULT '',
      amount        INTEGER NOT NULL,
      category      TEXT    NOT NULL,
      description   TEXT    NOT NULL,
      receipt_url   TEXT,
      spent_at      INTEGER NOT NULL,
      status        TEXT    NOT NULL DEFAULT 'pending',
      decided_by    TEXT,
      decided_at    INTEGER,
      decision_note TEXT,
      paid_by       TEXT,
      paid_at       INTEGER,
      paid_how      TEXT,
      expense_id    INTEGER,
      created_at    INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_reimbursements_guild ON reimbursements (guild_id, status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_reimbursements_user ON reimbursements (guild_id, user_id, created_at DESC);

    -- Who can't be hired. "kind" is blacklist (a character, usually marked
    -- from their personnel file) or ooc (a Discord account, whoever plays it).
    -- A blacklist entry matches on the file, the GTA:W character or the name;
    -- an OOC ban on the Discord account. Lifting keeps the row as history.
    CREATE TABLE IF NOT EXISTS hiring_blocks (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id     TEXT    NOT NULL,
      kind         TEXT    NOT NULL,
      user_id      TEXT,
      record_id    INTEGER,
      character_id INTEGER,
      name         TEXT    NOT NULL DEFAULT '',
      reason       TEXT    NOT NULL,
      added_by     TEXT    NOT NULL,
      added_at     INTEGER NOT NULL,
      lifted_by    TEXT,
      lifted_at    INTEGER,
      lift_note    TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_hiring_blocks_guild ON hiring_blocks (guild_id, kind, lifted_at);

    -- What's changed: the bot's own release notes (release_key set) and notes
    -- staff write on the dashboard. Each is posted once to the changelog
    -- channel, where one is set.
    CREATE TABLE IF NOT EXISTS changelog_entries (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id    TEXT    NOT NULL,
      release_key TEXT,
      title       TEXT    NOT NULL,
      body        TEXT    NOT NULL,
      author_id   TEXT,
      created_at  INTEGER NOT NULL,
      -- pending, posted, skipped (never to be posted) or failed (gave up).
      post_state  TEXT    NOT NULL DEFAULT 'pending',
      attempts    INTEGER NOT NULL DEFAULT 0,
      channel_id  TEXT,
      message_id  TEXT,
      UNIQUE (guild_id, release_key)
    );

    CREATE INDEX IF NOT EXISTS idx_changelog_guild ON changelog_entries (guild_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS donation_forms (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id     TEXT    NOT NULL,
      token        TEXT    NOT NULL UNIQUE,
      year         INTEGER NOT NULL,
      donor_key    TEXT,
      donor_name   TEXT    NOT NULL DEFAULT '',
      user_id      TEXT,
      status       TEXT    NOT NULL DEFAULT 'open',
      answers      TEXT    NOT NULL DEFAULT '{}',
      made_by      TEXT,
      created_at   INTEGER NOT NULL,
      submitted_at INTEGER,
      signed_at    INTEGER,
      signed_by    TEXT,
      closed_at    INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_donation_forms_donor
      ON donation_forms (guild_id, donor_key, year);

    -- Which donors have already been flagged as nearing or past the limit,
    -- each year, so a donor is reached out to once rather than every minute.
    CREATE TABLE IF NOT EXISTS donation_limit_alerts (
      guild_id   TEXT    NOT NULL,
      donor_key  TEXT    NOT NULL,
      year       INTEGER NOT NULL,
      level      TEXT    NOT NULL,
      alerted_at INTEGER NOT NULL,
      PRIMARY KEY (guild_id, donor_key, year, level)
    );
  `);
}
