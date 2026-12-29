import { EmbedBuilder, type Client, type GuildTextBasedChannel } from "discord.js";
import * as store from "../db/store.js";
import * as venue from "../db/venueStore.js";
import { VENUE_STATUS_META, venueName, type VenueRequest, type VenueSettings, type VenueStatus } from "../db/venueStore.js";
import { logAction } from "../audit.js";
import { formatMoney } from "../treasury.js";
import { formatMoment } from "../dates.js";
import { env } from "../config.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Asking to hold an event at the venue.
 *
 * Anybody signed in on the website asks as one of their characters. Staff
 * answer on the dashboard: looking into it, approved or declined, with a
 * reply and a hire fee where there is one, and approving it can put the event
 * on the calendar. Every request is posted to the events channel, and the
 * post follows it.
 */

/** How many unsettled requests one character can have at once. */
export const MAX_OPEN_PER_CHARACTER = 3;
/** The shortest and longest booking, in minutes. */
export const MIN_MINUTES = 30;
export const MAX_MINUTES = 12 * 60;
/** How soon a request can be for: not less than a day's notice. */
export const NOTICE_MS = 24 * 60 * 60 * 1000;

const clean = (value: string | null | undefined, max: number): string | null => {
  const text = (value ?? "").replace(/\r\n/g, "\n").trim();
  return text ? text.slice(0, max) : null;
};

const wholeNumber = (raw: string): number | null => {
  const text = raw.replace(/[$,\s]/g, "");
  if (text === "") return null;
  const value = Number(text);
  return Number.isInteger(value) && value >= 0 ? value : NaN;
};

/** "2027-03-14" and "18:30", in UTC, to a moment; null if either doesn't read. */
export function readMoment(date: string, time: string): number | null {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const clock = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!day || !clock) return null;
  const [y, m, d] = [Number(day[1]), Number(day[2]), Number(day[3])];
  const [h, mi] = [Number(clock[1]), Number(clock[2])];
  if (h > 23 || mi > 59) return null;
  const at = Date.UTC(y, m - 1, d, h, mi);
  const back = new Date(at);
  // 31 February and the like roll over; refuse them rather than guess.
  return back.getUTCFullYear() === y && back.getUTCMonth() === m - 1 && back.getUTCDate() === d ? at : null;
}

// --- Settings ------------------------------------------------------------------------

export function saveSettings(
  client: Client,
  actorId: string,
  guildId: string,
  input: { open: boolean; name: string; intro: string; capacity: string; maxDays: string },
): OpResult<VenueSettings> {
  const capacity = wholeNumber(input.capacity);
  if (Number.isNaN(capacity) || (capacity !== null && capacity > 100_000)) return fail("The capacity has to be a whole number, or blank for no limit.");
  const maxDays = wholeNumber(input.maxDays);
  if (Number.isNaN(maxDays) || (maxDays !== null && (maxDays < 1 || maxDays > 730))) {
    return fail("How far ahead has to be a whole number of days, from 1 to 730.");
  }
  const settings: VenueSettings = {
    guildId,
    open: input.open,
    name: clean(input.name, 60),
    intro: clean(input.intro, 1500),
    capacity: capacity ?? 0,
    maxDays: maxDays ?? 90,
  };
  venue.saveVenueSettings(settings, actorId);
  logAction(client, {
    guildId,
    actorId,
    action: "venue.settings",
    summary: `Changed the event venue's settings${settings.open ? "" : " (closed to requests)"}`,
    level: "minor",
  });
  return ok(settings, [settings.open ? "Saved the venue's settings." : "Saved. The venue page shows, but takes no requests."]);
}

// --- Asking --------------------------------------------------------------------------

export interface Requester {
  gtawId: number;
  characterId: number;
  name: string;
}

export interface RequestTyped {
  eventName: string;
  kind: string;
  organiser: string;
  date: string;
  time: string;
  hours: string;
  guests: string;
  needs: string;
  notes: string;
  phone: string;
}

export async function ask(client: Client, guildId: string, requester: Requester, input: RequestTyped, now = Date.now()): Promise<OpResult<VenueRequest>> {
  const settings = venue.getVenueSettings(guildId);
  if (!settings.open) return fail(`${capitalise(venueName(settings))} isn't taking requests just now. Do check back.`);

  const eventName = clean(input.eventName, 80);
  if (!eventName) return fail("Give your event a name.");
  const startsAt = readMoment(input.date, input.time);
  if (startsAt === null) return fail("Pick the day and the time it starts.");
  if (startsAt < now + NOTICE_MS) return fail("We need at least a day's notice. Pick a later date.");
  if (startsAt > now + settings.maxDays * 24 * 60 * 60 * 1000) {
    return fail(`We take requests up to ${settings.maxDays} days ahead. Pick an earlier date, or ask again nearer the time.`);
  }
  const minutes = Math.round(Number(input.hours) * 60);
  if (!Number.isFinite(minutes) || minutes < MIN_MINUTES || minutes > MAX_MINUTES) return fail("Say how long you'll need it, from half an hour to twelve hours.");
  const guests = Number(input.guests.trim());
  if (!Number.isInteger(guests) || guests < 1 || guests > 100_000) return fail("Say roughly how many guests, as a whole number.");
  if (settings.capacity > 0 && guests > settings.capacity) {
    return fail(`${capitalise(venueName(settings))} holds ${settings.capacity} at most. If you'll have more, say so in the notes and ask with ${settings.capacity}.`);
  }

  const open = venue.listVenueRequests(guildId, { characterId: requester.characterId, open: true }, MAX_OPEN_PER_CHARACTER + 1);
  if (open.length >= MAX_OPEN_PER_CHARACTER) {
    return fail(`You've ${open.length} requests waiting already. Once we've answered one you can ask again.`);
  }

  const request = venue.createVenueRequest({
    guildId,
    gtawId: requester.gtawId,
    characterId: requester.characterId,
    characterName: requester.name,
    organiser: clean(input.organiser, 80),
    eventName,
    kind: clean(input.kind, 60),
    startsAt,
    durationMinutes: minutes,
    guests,
    needs: clean(input.needs, 1000),
    notes: clean(input.notes, 1000),
    phone: clean(input.phone, 30),
  });
  const clash = venue.approvedOverlapping(guildId, startsAt, startsAt + minutes * 60_000).length > 0;
  logAction(client, {
    guildId,
    actorId: client.user?.id ?? "website",
    action: "venue.requested",
    summary: `${requester.name} asked for the venue: "${eventName}", ${formatMoment(startsAt)} UTC, ${guests} guests (request #${request.id})${clash ? ", clashing with a booking" : ""}`,
    level: "important",
  });
  await postVenueRequest(client, request);
  return ok(request, [`Request #${request.id} is in. We'll look at the date and be in touch here.`]);
}

/** The requester's own withdrawal, until it's settled. */
export async function withdraw(client: Client, guildId: string, characterId: number, requestId: number): Promise<OpResult<VenueRequest>> {
  const request = venue.getVenueRequest(requestId);
  if (!request || request.guildId !== guildId || request.characterId !== characterId) return fail("That request isn't one of yours.");
  if (!VENUE_STATUS_META[request.status].open) return fail("That request is settled already. Get in touch with us to change it.");
  const updated = venue.updateVenueRequest(request.id, { status: "withdrawn" })!;
  logAction(client, {
    guildId,
    actorId: client.user?.id ?? "website",
    action: "venue.withdrawn",
    summary: `${request.characterName} withdrew venue request #${request.id}`,
    level: "minor",
  });
  await postVenueRequest(client, updated);
  return ok(updated, [`Request #${request.id} is withdrawn.`]);
}

// --- Staff ---------------------------------------------------------------------------

/**
 * Staff answering: a status, a reply the requester reads, a hire fee. Approving
 * with `calendar` puts it on the events calendar, once, so staff can announce
 * it and take sign-ups from its page like any other event.
 */
export async function answer(
  client: Client,
  actorId: string,
  guildId: string,
  requestId: number,
  input: { status: VenueStatus; reply: string; fee: string; calendar: boolean },
): Promise<OpResult<VenueRequest>> {
  const request = venue.getVenueRequest(requestId);
  if (!request || request.guildId !== guildId) return fail("That request doesn't exist any more.");
  if (request.status === "withdrawn") return fail("They withdrew that request.");
  if (input.status === "withdrawn") return fail("Only whoever asked can withdraw a request.");
  const fee = wholeNumber(input.fee);
  if (Number.isNaN(fee) || (fee !== null && fee > 100_000_000)) return fail("The fee has to be a whole number of dollars, or blank for none.");
  const reply = clean(input.reply, 1000);

  const changes: string[] = [];
  if (input.status !== request.status) changes.push(`Status → ${VENUE_STATUS_META[input.status].label}`);
  if (reply !== request.staffReply) changes.push(reply ? "Reply updated" : "Reply cleared");
  if (fee !== request.fee) changes.push(fee === null ? "Fee cleared" : `Fee → ${formatMoney(fee)}`);
  const toCalendar = input.calendar && input.status === "approved" && request.shiftId === null;
  if (changes.length === 0 && !toCalendar) return fail("Nothing there was any different, so nothing was changed.");

  let shiftId = request.shiftId;
  if (toCalendar) {
    const settings = venue.getVenueSettings(guildId);
    const shift = store.createShift({
      guildId,
      kind: "event",
      title: request.eventName,
      description: `Venue booking #${request.id} for ${request.organiser ?? request.characterName}: ${request.guests} guests.${request.needs ? ` Needs: ${request.needs}` : ""}`.slice(0, 1000),
      publicDescription: request.kind ? `${request.kind}, at ${venueName(settings)}.` : null,
      location: settings.name?.trim() || null,
      startsAt: request.startsAt,
      publicStartsAt: request.startsAt,
      durationMinutes: request.durationMinutes,
      createdBy: actorId,
    });
    shiftId = shift.id;
    changes.push(`Added to the events calendar as event #${shift.id}`);
  }

  const updated = venue.updateVenueRequest(request.id, { status: input.status, staffReply: reply, fee, shiftId, handledBy: actorId })!;
  logAction(client, {
    guildId,
    actorId,
    action: "venue.answer",
    summary: `Venue request #${request.id}: ${changes.join(", ")}`,
    level: input.status !== request.status ? "important" : "minor",
  });
  await postVenueRequest(client, updated);
  return ok(updated, changes);
}

// --- The Discord post ----------------------------------------------------------------

const capitalise = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function buildVenueEmbed(request: VenueRequest, settings: VenueSettings): EmbedBuilder {
  const meta = VENUE_STATUS_META[request.status];
  const at = Math.floor(request.startsAt / 1000);
  const hours = request.durationMinutes / 60;
  const embed = new EmbedBuilder()
    .setTitle(`${meta.emoji} Venue request #${request.id} — ${request.eventName}`.slice(0, 256))
    .setColor(meta.colour)
    .setDescription(`<t:${at}:F> (<t:${at}:R>), for ${hours === 1 ? "an hour" : `${hours} hours`} at ${venueName(settings)}.`)
    .addFields(
      { name: "Status", value: meta.label, inline: true },
      { name: "Asked by", value: request.organiser ? `${request.characterName} for ${request.organiser}` : request.characterName, inline: true },
      { name: "Guests", value: String(request.guests), inline: true },
    )
    .setTimestamp(request.createdAt);
  if (request.kind) embed.addFields({ name: "What it is", value: request.kind, inline: true });
  if (request.phone) embed.addFields({ name: "Phone", value: request.phone, inline: true });
  if (request.fee !== null) embed.addFields({ name: "Hire fee", value: formatMoney(request.fee), inline: true });
  if (request.needs) embed.addFields({ name: "They'll need", value: request.needs.slice(0, 1000) });
  if (request.notes) embed.addFields({ name: "Their notes", value: request.notes.slice(0, 1000) });
  if (request.staffReply) embed.addFields({ name: "Our answer", value: request.staffReply.slice(0, 1000) });
  if (request.shiftId !== null) embed.addFields({ name: "On the calendar", value: `Event #${request.shiftId}`, inline: true });
  if (env.web) embed.setURL(`${env.web.publicUrl}/venue-requests/${request.id}`);
  return embed;
}

/** Posts a new request to the events channel, or brings its post up to date. Never throws. */
export async function postVenueRequest(client: Client, request: VenueRequest): Promise<void> {
  try {
    const embed = buildVenueEmbed(request, venue.getVenueSettings(request.guildId));
    if (request.channelId && request.messageId) {
      const channel = await client.channels.fetch(request.channelId).catch(() => null);
      if (channel && channel.isTextBased()) {
        const message = await channel.messages.fetch(request.messageId).catch(() => null);
        if (message) {
          await message.edit({ embeds: [embed], allowedMentions: { parse: [] } });
          return;
        }
      }
    }
    const channelId = store.getConfig(request.guildId).eventChannelId;
    if (!channelId) return;
    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return;
    const message = await (channel as GuildTextBasedChannel).send({ embeds: [embed], allowedMentions: { parse: [] } });
    venue.updateVenueRequest(request.id, { channelId: channel.id, messageId: message.id });
  } catch (error) {
    console.error("[venue] couldn't post a request", error);
  }
}
