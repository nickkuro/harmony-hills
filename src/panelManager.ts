import { ChannelType, type Client, type TextChannel } from "discord.js";
import * as store from "./db/store.js";
import { panelCreatePayload, panelEditPayload } from "./panel.js";
import {
  donationPanelCreatePayload,
  donationPanelEditPayload,
} from "./donationPanel.js";
import type { GuildConfig } from "./types.js";

/**
 * Posts a fresh panel and remembers its message id so later edits land in
 * place. Any previously posted panel is deleted so only one stays live.
 */
export async function postPanel(
  client: Client,
  guildId: string,
  channelId: string,
): Promise<string> {
  const config = store.getConfig(guildId);

  const channel = await client.channels.fetch(channelId);
  if (!channel || channel.type !== ChannelType.GuildText) {
    throw new Error("The panel channel must be a normal text channel.");
  }

  if (config.panelChannelId && config.panelMessageId) {
    await deletePreviousPanel(
      client,
      config.panelChannelId,
      config.panelMessageId,
    );
  }

  const message = await (channel as TextChannel).send(panelCreatePayload(config));

  store.updateConfig(guildId, {
    panelChannelId: channelId,
    panelMessageId: message.id,
  });

  return message.id;
}

/**
 * Re-renders the live panel. Returns false when there is nothing posted yet or
 * the message has since been deleted.
 */
export async function refreshPanel(
  client: Client,
  guildId: string,
): Promise<boolean> {
  const config = store.getConfig(guildId);
  if (!config.panelChannelId || !config.panelMessageId) return false;

  try {
    const channel = await client.channels.fetch(config.panelChannelId);
    if (!channel || channel.type !== ChannelType.GuildText) return false;

    const message = await (channel as TextChannel).messages.fetch(
      config.panelMessageId,
    );
    await message.edit(panelEditPayload(config));
    return true;
  } catch {
    return false;
  }
}

/**
 * Every config field the panel renders.
 *
 * Kept beside `buildPanel` rather than in each caller, because the thing that
 * kept going stale was callers deciding for themselves whether a change was
 * panel-shaped. Anything `buildPanel` reads belongs in here.
 */
export const PANEL_KEYS = [
  "panelTitle",
  "panelAccentColor",
  "panelImageUrl",
  "volunteerOpen",
  "volunteerHeading",
  "volunteerBody",
  "volunteerRequirements",
  "volunteerButtonLabel",
  "paidOpen",
  "paidHeading",
  "paidBody",
  "paidRequirements",
  "paidButtonLabel",
  "exemptOpen",
  "exemptHidden",
  "exemptHeading",
  "exemptBody",
  "exemptRequirements",
  "exemptButtonLabel",
  "oocHeading",
  "oocRequirements",
  "filledPositions",
  "pantryOpen",
] as const satisfies readonly (keyof GuildConfig)[];

const PANEL_KEY_SET: ReadonlySet<string> = new Set(PANEL_KEYS);

export function affectsPanel(keys: Iterable<string>): boolean {
  for (const key of keys) {
    if (PANEL_KEY_SET.has(key)) return true;
  }
  return false;
}

/**
 * Re-renders the panel when a change touched something it shows.
 *
 * Returns whether it was refreshed, which is not the same as whether anything
 * went wrong: a guild with no panel posted returns false and that is fine.
 */
export async function refreshPanelIfAffected(
  client: Client,
  guildId: string,
  changedKeys: Iterable<string>,
): Promise<boolean> {
  if (!affectsPanel(changedKeys)) return false;
  return refreshPanel(client, guildId);
}

async function deletePreviousPanel(
  client: Client,
  channelId: string,
  messageId: string,
): Promise<void> {
  try {
    const channel = await client.channels.fetch(channelId);
    if (!channel || channel.type !== ChannelType.GuildText) return;
    const message = await (channel as TextChannel).messages.fetch(messageId);
    await message.delete();
  } catch {
    // Already gone, or we can't see it any more — nothing to clean up.
  }
}

// ---------------------------------------------------------------------------
// The donation panel
//
// The same three moves as the application panel above — post it, re-render it,
// re-render it when a setting it shows has changed — kept here beside them
// rather than in `donationPanel.ts`, because "a live post follows the
// settings" is one idea and it should have one home.
// ---------------------------------------------------------------------------

export async function postDonationPanel(
  client: Client,
  guildId: string,
  channelId: string,
): Promise<string> {
  const config = store.getConfig(guildId);

  const channel = await client.channels.fetch(channelId);
  if (!channel || channel.type !== ChannelType.GuildText) {
    throw new Error("The donation panel channel must be a normal text channel.");
  }

  if (config.donationPanelChannelId && config.donationPanelMessageId) {
    await deletePreviousPanel(
      client,
      config.donationPanelChannelId,
      config.donationPanelMessageId,
    );
  }

  const message = await (channel as TextChannel).send(
    donationPanelCreatePayload(config),
  );

  store.updateConfig(guildId, {
    donationPanelChannelId: channelId,
    donationPanelMessageId: message.id,
  });

  return message.id;
}

export async function refreshDonationPanel(
  client: Client,
  guildId: string,
): Promise<boolean> {
  const config = store.getConfig(guildId);
  if (!config.donationPanelChannelId || !config.donationPanelMessageId) {
    return false;
  }

  try {
    const channel = await client.channels.fetch(config.donationPanelChannelId);
    if (!channel || channel.type !== ChannelType.GuildText) return false;

    const message = await (channel as TextChannel).messages.fetch(
      config.donationPanelMessageId,
    );
    await message.edit(donationPanelEditPayload(config));
    return true;
  } catch {
    return false;
  }
}

/**
 * What the donation panel renders from the config.
 *
 * A short list, because most of what the panel says is fixed prose out of
 * `donationInfo`. The organisation's name is in the heading and in the opening
 * line, so a rename would otherwise leave a panel thanking people on behalf of
 * a name nobody uses any more.
 */
export const DONATION_PANEL_KEYS = [
  "organisationName",
  "panelAccentColor",
] as const satisfies readonly (keyof GuildConfig)[];

const DONATION_PANEL_KEY_SET: ReadonlySet<string> = new Set(DONATION_PANEL_KEYS);

export async function refreshDonationPanelIfAffected(
  client: Client,
  guildId: string,
  changedKeys: Iterable<string>,
): Promise<boolean> {
  for (const key of changedKeys) {
    if (DONATION_PANEL_KEY_SET.has(key)) {
      return refreshDonationPanel(client, guildId);
    }
  }
  return false;
}
