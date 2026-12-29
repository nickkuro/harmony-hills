import { getDatabase } from "./schema.js";

/**
 * Saying the market is open.
 *
 * Two notices. From the dashboard, the staff are pinged: we're open, come in.
 * From a button posted in Discord, the public are told in a channel of their
 * own. Each is held back for a while after it's sent, so a double press or two
 * supervisors at once don't post it twice.
 */

export interface OpenSettings {
  guildId: string;
  /** Where the staff ping goes, and who it pings. */
  staffChannelId: string | null;
  staffRoleIds: string[];
  /** The staff ping's words. Null for the standard ones. */
  staffMessage: string | null;
  /** Where the public notice goes, and anybody it pings. */
  publicChannelId: string | null;
  publicRoleIds: string[];
  publicMessage: string | null;
  /** The message with the button, once posted. */
  panelChannelId: string | null;
  panelMessageId: string | null;
  /** How long after one notice the same one is held back. */
  cooldownMinutes: number;
  lastStaffAt: number | null;
  lastStaffBy: string | null;
  lastPublicAt: number | null;
  lastPublicBy: string | null;
}

interface Row {
  staff_channel_id: string | null;
  staff_role_ids: string;
  staff_message: string | null;
  public_channel_id: string | null;
  public_role_ids: string;
  public_message: string | null;
  panel_channel_id: string | null;
  panel_message_id: string | null;
  cooldown_minutes: number;
  last_staff_at: number | null;
  last_staff_by: string | null;
  last_public_at: number | null;
  last_public_by: string | null;
}

const ids = (raw: string): string[] => {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((one): one is string => typeof one === "string" && /^\d{17,20}$/.test(one)) : [];
  } catch {
    return [];
  }
};

export function getOpenSettings(guildId: string): OpenSettings {
  const row = getDatabase().prepare("SELECT * FROM open_notice_settings WHERE guild_id = ?").get(guildId) as Row | undefined;
  return {
    guildId,
    staffChannelId: row?.staff_channel_id ?? null,
    staffRoleIds: row ? ids(row.staff_role_ids) : [],
    staffMessage: row?.staff_message ?? null,
    publicChannelId: row?.public_channel_id ?? null,
    publicRoleIds: row ? ids(row.public_role_ids) : [],
    publicMessage: row?.public_message ?? null,
    panelChannelId: row?.panel_channel_id ?? null,
    panelMessageId: row?.panel_message_id ?? null,
    cooldownMinutes: row?.cooldown_minutes ?? 30,
    lastStaffAt: row?.last_staff_at ?? null,
    lastStaffBy: row?.last_staff_by ?? null,
    lastPublicAt: row?.last_public_at ?? null,
    lastPublicBy: row?.last_public_by ?? null,
  };
}

function ensure(guildId: string): void {
  getDatabase().prepare("INSERT INTO open_notice_settings (guild_id) VALUES (?) ON CONFLICT (guild_id) DO NOTHING").run(guildId);
}

export function saveOpenSettings(
  settings: Pick<
    OpenSettings,
    "guildId" | "staffChannelId" | "staffRoleIds" | "staffMessage" | "publicChannelId" | "publicRoleIds" | "publicMessage" | "panelChannelId" | "cooldownMinutes"
  >,
  actorId: string,
): void {
  ensure(settings.guildId);
  getDatabase()
    .prepare(
      `UPDATE open_notice_settings SET staff_channel_id = @staffChannelId, staff_role_ids = @staffRoleIds, staff_message = @staffMessage,
              public_channel_id = @publicChannelId, public_role_ids = @publicRoleIds, public_message = @publicMessage,
              panel_channel_id = @panelChannelId, cooldown_minutes = @cooldownMinutes, updated_by = @actorId, updated_at = @now
        WHERE guild_id = @guildId`,
    )
    .run({
      ...settings,
      staffRoleIds: JSON.stringify(settings.staffRoleIds),
      publicRoleIds: JSON.stringify(settings.publicRoleIds),
      actorId,
      now: Date.now(),
    });
}

export function setPanelMessage(guildId: string, channelId: string | null, messageId: string | null): void {
  ensure(guildId);
  getDatabase()
    .prepare("UPDATE open_notice_settings SET panel_channel_id = ?, panel_message_id = ? WHERE guild_id = ?")
    .run(channelId, messageId, guildId);
}

/**
 * Claims a notice for sending: true, and stamped, if the last of its kind was
 * longer ago than the cooldown; false otherwise. One statement, so two
 * presses at once can't both get through.
 */
export function claimNotice(guildId: string, kind: "staff" | "public", actorId: string, now = Date.now()): boolean {
  ensure(guildId);
  const result = getDatabase()
    .prepare(
      `UPDATE open_notice_settings SET last_${kind}_at = ?, last_${kind}_by = ?
        WHERE guild_id = ? AND (last_${kind}_at IS NULL OR last_${kind}_at <= ? - cooldown_minutes * 60000)`,
    )
    .run(now, actorId, guildId, now);
  return result.changes === 1;
}

/** Gives a claim back when the notice couldn't be posted after all. */
export function releaseNotice(guildId: string, kind: "staff" | "public", previous: { at: number | null; by: string | null }): void {
  getDatabase()
    .prepare(`UPDATE open_notice_settings SET last_${kind}_at = ?, last_${kind}_by = ? WHERE guild_id = ?`)
    .run(previous.at, previous.by, guildId);
}
