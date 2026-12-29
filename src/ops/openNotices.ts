import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  type Client,
  type GuildTextBasedChannel,
  type MessageCreateOptions,
} from "discord.js";
import * as store from "../db/store.js";
import * as openStore from "../db/openStore.js";
import type { OpenSettings } from "../db/openStore.js";
import { logAction } from "../audit.js";
import { formatMoment } from "../dates.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * Saying the market is open.
 *
 * `tellStaff` pings the staff, from the dashboard. `tellPublic` posts the
 * public notice, from the button `postPanel` puts in a Discord channel. Who
 * may do either is the Say we're open permission, given to positions on the
 * Positions page: supervisors and up.
 */

/** The button's custom id. Two parts, as the router reads them. */
export const OPEN_NOW_PREFIX = "app:opennow";

const SNOWFLAKE = /^\d{17,20}$/;

export interface SettingsTyped {
  staffChannelId: string;
  staffRoleIds: string[];
  staffMessage: string;
  publicChannelId: string;
  publicRoleIds: string[];
  publicMessage: string;
  panelChannelId: string;
  cooldownMinutes: string;
}

export function saveSettings(client: Client, actorId: string, guildId: string, input: SettingsTyped): OpResult<OpenSettings> {
  const channel = (raw: string, what: string): string | null | { error: string } => {
    const text = raw.trim();
    if (!text) return null;
    return SNOWFLAKE.test(text) ? text : { error: `The ${what} has to be a channel.` };
  };
  const staffChannel = channel(input.staffChannelId, "staff channel");
  const publicChannel = channel(input.publicChannelId, "public channel");
  const panelChannel = channel(input.panelChannelId, "channel for the button");
  for (const picked of [staffChannel, publicChannel, panelChannel]) {
    if (picked && typeof picked === "object") return fail(picked.error);
  }
  const cooldown = input.cooldownMinutes.trim() === "" ? 30 : Number(input.cooldownMinutes);
  if (!Number.isInteger(cooldown) || cooldown < 0 || cooldown > 24 * 60) {
    return fail("How long to wait between notices has to be a whole number of minutes, up to a day.");
  }
  const roles = (list: string[]) => [...new Set(list.map((one) => one.trim()).filter((one) => SNOWFLAKE.test(one)))].slice(0, 10);
  const words = (raw: string) => raw.replace(/\r\n/g, "\n").trim().slice(0, 1500) || null;

  openStore.saveOpenSettings(
    {
      guildId,
      staffChannelId: staffChannel as string | null,
      staffRoleIds: roles(input.staffRoleIds),
      staffMessage: words(input.staffMessage),
      publicChannelId: publicChannel as string | null,
      publicRoleIds: roles(input.publicRoleIds),
      publicMessage: words(input.publicMessage),
      panelChannelId: panelChannel as string | null,
      cooldownMinutes: cooldown,
    },
    actorId,
  );
  logAction(client, { guildId, actorId, action: "open.settings", summary: "Changed where \"we're open\" is said, and who's pinged", level: "minor" });
  return ok(openStore.getOpenSettings(guildId), ["Saved."]);
}

/** Where the staff ping goes: its own channel, or the shifts channel. */
export function staffChannelOf(settings: OpenSettings): string | null {
  return settings.staffChannelId ?? store.getConfig(settings.guildId).shiftChannelId;
}

/** Who the staff ping pings: its own roles, or the roles every new hire is given. */
export function staffRolesOf(settings: OpenSettings): string[] {
  return settings.staffRoleIds.length > 0 ? settings.staffRoleIds : store.getConfig(settings.guildId).paidAcceptRoleIds;
}

async function send(client: Client, channelId: string, message: MessageCreateOptions): Promise<string | null> {
  try {
    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return "I can't find that channel, or can't post in it.";
    await (channel as GuildTextBasedChannel).send(message);
    return null;
  } catch (error) {
    console.error("[open] couldn't post", error);
    return "Discord refused the post. Check I can send messages and mention those roles there.";
  }
}

function heldBack(settings: OpenSettings, kind: "staff" | "public", now: number): string | null {
  const at = kind === "staff" ? settings.lastStaffAt : settings.lastPublicAt;
  const by = kind === "staff" ? settings.lastStaffBy : settings.lastPublicBy;
  if (at === null || now - at >= settings.cooldownMinutes * 60_000) return null;
  const minutes = Math.max(1, Math.round((now - at) / 60_000));
  return `${kind === "staff" ? "The staff were told" : "It was posted"} ${minutes === 1 ? "a minute" : `${minutes} minutes`} ago${
    by ? `, by <@${by}>` : ""
  }. It can go again ${settings.cooldownMinutes} minutes after that.`;
}

/** The dashboard's button: pings the staff that the market is open. */
export async function tellStaff(client: Client, actorId: string, guildId: string, now = Date.now()): Promise<OpResult<null>> {
  const settings = openStore.getOpenSettings(guildId);
  const channelId = staffChannelOf(settings);
  if (!channelId) return fail("There's nowhere to ping the staff yet. Pick a staff channel in the settings below.");
  const waiting = heldBack(settings, "staff", now);
  if (waiting) return fail(waiting);
  if (!openStore.claimNotice(guildId, "staff", actorId, now)) return fail("Somebody has only just told them.");

  const roles = staffRolesOf(settings);
  const config = store.getConfig(guildId);
  const words = settings.staffMessage ?? `**${config.organisationName} is open!** Head in and clock on.`;
  const failure = await send(client, channelId, {
    content: [roles.map((id) => `<@&${id}>`).join(" "), words, `-# Opened by <@${actorId}>`].filter(Boolean).join("\n"),
    allowedMentions: { roles, users: [] },
  });
  if (failure) {
    openStore.releaseNotice(guildId, "staff", { at: settings.lastStaffAt, by: settings.lastStaffBy });
    return fail(failure);
  }
  logAction(client, { guildId, actorId, action: "open.staff", summary: "Told the staff the market is open", level: "important" });
  return ok(null, [roles.length > 0 ? "The staff have been pinged: we're open." : "Posted that we're open. No roles to ping are set, so nobody was pinged."]);
}

/** The Discord button: posts the public notice that the market is open. */
export async function tellPublic(client: Client, actorId: string, guildId: string, now = Date.now()): Promise<OpResult<null>> {
  const settings = openStore.getOpenSettings(guildId);
  if (!settings.publicChannelId) return fail("No channel is set for the public notice yet. Pick one on the dashboard, under Scheduling → We're open.");
  const waiting = heldBack(settings, "public", now);
  if (waiting) return fail(waiting);
  if (!openStore.claimNotice(guildId, "public", actorId, now)) return fail("Somebody has only just posted it.");

  const config = store.getConfig(guildId);
  const embed = new EmbedBuilder()
    .setTitle(`🧺 ${config.organisationName} is open!`)
    .setDescription(settings.publicMessage ?? "We're open now. Come and see us!")
    .setColor(config.panelAccentColor)
    .setTimestamp(now);
  const failure = await send(client, settings.publicChannelId, {
    content: settings.publicRoleIds.length > 0 ? settings.publicRoleIds.map((id) => `<@&${id}>`).join(" ") : undefined,
    embeds: [embed],
    allowedMentions: { roles: settings.publicRoleIds, users: [] },
  });
  if (failure) {
    openStore.releaseNotice(guildId, "public", { at: settings.lastPublicAt, by: settings.lastPublicBy });
    return fail(failure);
  }
  logAction(client, { guildId, actorId, action: "open.public", summary: "Posted that the market is open", level: "important" });
  return ok(null, [`Posted in <#${settings.publicChannelId}>: we're open.`]);
}

/** The message with the button, as it's drawn. */
export function buildPanel(settings: OpenSettings, organisationName: string): MessageCreateOptions {
  const where = settings.publicChannelId ? `<#${settings.publicChannelId}>` : "the public channel, once one is set";
  return {
    embeds: [
      new EmbedBuilder()
        .setTitle("📣 Opening up?")
        .setDescription(
          `Supervisors: press the button when ${organisationName} opens, and it's posted in ${where}.\n-# Held back for ${settings.cooldownMinutes} minutes after, so it only goes once.`,
        )
        .setColor(0xc84e06),
    ],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(OPEN_NOW_PREFIX).setLabel("We're open").setEmoji("🧺").setStyle(ButtonStyle.Success),
      ),
    ],
    allowedMentions: { parse: [] },
  };
}

/** Posts the button in its channel, or redraws the one already there. */
export async function postPanel(client: Client, actorId: string, guildId: string): Promise<OpResult<null>> {
  const settings = openStore.getOpenSettings(guildId);
  if (!settings.panelChannelId) return fail("Pick a channel for the button first, and save.");
  const message = buildPanel(settings, store.getConfig(guildId).organisationName);
  try {
    const channel = await client.channels.fetch(settings.panelChannelId).catch(() => null);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return fail("I can't find that channel, or can't post in it.");
    const text = channel as GuildTextBasedChannel;
    if (settings.panelMessageId) {
      const existing = await text.messages.fetch(settings.panelMessageId).catch(() => null);
      if (existing) {
        await existing.edit({ embeds: message.embeds, components: message.components });
        return ok(null, ["The button's message is up to date."]);
      }
    }
    const posted = await text.send(message);
    openStore.setPanelMessage(guildId, text.id, posted.id);
    logAction(client, { guildId, actorId, action: "open.panel", summary: `Posted the "we're open" button in <#${text.id}>`, level: "minor" });
    return ok(null, [`Posted the button in <#${text.id}>.`]);
  } catch (error) {
    console.error("[open] couldn't post the button", error);
    return fail("Discord refused the post. Check I can send messages there.");
  }
}

/** "Told at 2:15 PM UTC by …", for the dashboard. */
export function lastSaid(at: number | null): string | null {
  return at === null ? null : `${formatMoment(at)} UTC`;
}
