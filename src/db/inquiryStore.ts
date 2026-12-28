import { getDatabase } from "./schema.js";

/**
 * Requests from businesses for something the catalogue doesn't carry.
 *
 * A business asks on its portal; staff look into it, answer, and either turn
 * it into an order at a price they set or say it can't be had. The business
 * follows each request on the portal, and can withdraw one until it's
 * settled.
 */

export const INQUIRY_STATUSES = ["new", "looking", "quoted", "ordered", "unavailable", "withdrawn"] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];

export const INQUIRY_STATUS_META: Record<
  InquiryStatus,
  { label: string; emoji: string; colour: number; open: boolean; partnerNote: string }
> = {
  new: { label: "New", emoji: "❓", colour: 0xe5ad45, open: true, partnerNote: "We've got it, and we'll look into it." },
  looking: { label: "Looking into it", emoji: "🔎", colour: 0x6b7447, open: true, partnerNote: "We're seeing what we can find." },
  quoted: { label: "Answered", emoji: "💬", colour: 0xc84e06, open: true, partnerNote: "We've answered: see below." },
  ordered: { label: "Ordered", emoji: "📦", colour: 0x2f8a4c, open: false, partnerNote: "It's an order now." },
  unavailable: { label: "Can't get it", emoji: "⛔", colour: 0x9c3b25, open: false, partnerNote: "Sorry, we can't get this one." },
  withdrawn: { label: "Withdrawn", emoji: "🚪", colour: 0x6b6e5c, open: false, partnerNote: "Withdrawn." },
};

export function isInquiryStatus(value: string): value is InquiryStatus {
  return (INQUIRY_STATUSES as readonly string[]).includes(value);
}

export interface Inquiry {
  id: number;
  guildId: string;
  partnerId: number;
  characterId: number;
  characterName: string;
  /** What they're after, in their words. */
  item: string;
  /** How much, in their words: "20 crates a week". */
  quantity: string | null;
  neededBy: string | null;
  notes: string | null;
  status: InquiryStatus;
  /** Our answer, shown on their portal. */
  staffReply: string | null;
  handledBy: string | null;
  /** The order it became, if it did. */
  orderId: number | null;
  channelId: string | null;
  messageId: string | null;
  createdAt: number;
  updatedAt: number;
}

interface Row {
  id: number;
  guild_id: string;
  partner_id: number;
  character_id: number;
  character_name: string;
  item: string;
  quantity: string | null;
  needed_by: string | null;
  notes: string | null;
  status: string;
  staff_reply: string | null;
  handled_by: string | null;
  order_id: number | null;
  channel_id: string | null;
  message_id: string | null;
  created_at: number;
  updated_at: number;
}

const toInquiry = (row: Row): Inquiry => ({
  id: row.id,
  guildId: row.guild_id,
  partnerId: row.partner_id,
  characterId: row.character_id,
  characterName: row.character_name,
  item: row.item,
  quantity: row.quantity,
  neededBy: row.needed_by,
  notes: row.notes,
  status: isInquiryStatus(row.status) ? row.status : "new",
  staffReply: row.staff_reply,
  handledBy: row.handled_by,
  orderId: row.order_id,
  channelId: row.channel_id,
  messageId: row.message_id,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export function createInquiry(input: {
  guildId: string;
  partnerId: number;
  characterId: number;
  characterName: string;
  item: string;
  quantity: string | null;
  neededBy: string | null;
  notes: string | null;
}): Inquiry {
  const now = Date.now();
  const result = getDatabase()
    .prepare(
      `INSERT INTO partner_inquiries (guild_id, partner_id, character_id, character_name, item, quantity, needed_by, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(input.guildId, input.partnerId, input.characterId, input.characterName, input.item, input.quantity, input.neededBy, input.notes, now, now);
  return getInquiry(Number(result.lastInsertRowid))!;
}

export function getInquiry(id: number): Inquiry | null {
  const row = getDatabase().prepare("SELECT * FROM partner_inquiries WHERE id = ?").get(id) as Row | undefined;
  return row ? toInquiry(row) : null;
}

export function listInquiries(guildId: string, filter: { open?: boolean; partnerId?: number }, limit = 200): Inquiry[] {
  const clauses = ["guild_id = ?"];
  const args: (string | number)[] = [guildId];
  if (filter.partnerId !== undefined) {
    clauses.push("partner_id = ?");
    args.push(filter.partnerId);
  }
  if (filter.open !== undefined) {
    const open = INQUIRY_STATUSES.filter((status) => INQUIRY_STATUS_META[status].open);
    clauses.push(`status ${filter.open ? "IN" : "NOT IN"} (${open.map(() => "?").join(", ")})`);
    args.push(...open);
  }
  return (
    getDatabase()
      .prepare(`SELECT * FROM partner_inquiries WHERE ${clauses.join(" AND ")} ORDER BY created_at DESC LIMIT ?`)
      .all(...args, limit) as Row[]
  ).map(toInquiry);
}

/** Requests nobody has answered yet, for the dashboard's badge. */
export function countNewInquiries(guildId: string): number {
  return (
    getDatabase().prepare("SELECT COUNT(*) AS n FROM partner_inquiries WHERE guild_id = ? AND status = 'new'").get(guildId) as {
      n: number;
    }
  ).n;
}

export function updateInquiry(
  id: number,
  patch: Partial<Pick<Inquiry, "status" | "staffReply" | "handledBy" | "orderId" | "channelId" | "messageId">>,
): Inquiry | null {
  const columns: Record<string, string> = {
    status: "status",
    staffReply: "staff_reply",
    handledBy: "handled_by",
    orderId: "order_id",
    channelId: "channel_id",
    messageId: "message_id",
  };
  const sets: string[] = [];
  const args: (string | number | null)[] = [];
  for (const [key, column] of Object.entries(columns)) {
    if (key in patch) {
      sets.push(`${column} = ?`);
      args.push((patch as Record<string, string | number | null>)[key] ?? null);
    }
  }
  if (sets.length > 0) {
    sets.push("updated_at = ?");
    args.push(Date.now());
    getDatabase().prepare(`UPDATE partner_inquiries SET ${sets.join(", ")} WHERE id = ?`).run(...args, id);
  }
  return getInquiry(id);
}
