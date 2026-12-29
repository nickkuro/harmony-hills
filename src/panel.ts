import { closureNote, isPositionFilled, openPaidPositions, trackIsOpen } from "./tracks.js";
import {
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SectionBuilder,
  TextDisplayBuilder,
  type MessageCreateOptions,
  type MessageEditOptions,
} from "discord.js";
import type { GuildConfig, Track } from "./types.js";
import { hireablePostings } from "./positions.js";

/** Custom id prefix for the two panel buttons. */
export const PANEL_START_PREFIX = "app:start";

export function panelButtonId(track: Track): string {
  return `${PANEL_START_PREFIX}:${track}`;
}

const TRACK_EMOJI = "🪪";

/**
 * Builds the public application panel using Components V2, which is what lets
 * each track's button sit beside its heading rather than in a row underneath.
 */
export function buildPanel(config: GuildConfig): ContainerBuilder {
  const container = new ContainerBuilder().setAccentColor(
    config.panelAccentColor,
  );

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(`# ${config.panelTitle}`),
  );

  // --- Paid ----------------------------------------------------------------
  // Filled positions are named, so nobody presses the button for one of them;
  // with every one filled, the track reads as filled rather than open.
  const stillHiring = openPaidPositions(config);
  const filledPaid = hireablePostings(config).filter((position) => isPositionFilled(config, position));
  const allFilled = stillHiring.length === 0;
  const paidOpen = trackIsOpen(config, "paid");
  container.addSectionComponents(
    trackSection({
      heading: config.paidHeading,
      statusLine:
        statusLine("Paid Applications", paidOpen, allFilled, closureNote(config, "paid")) +
        (paidOpen && !allFilled && filledPaid.length > 0
          ? `\n-# Filled for now: ${filledPaid.join(", ")}`
          : ""),
      buttonLabel: config.paidButtonLabel,
      track: "paid",
      open: paidOpen && !allFilled,
    }),
  );

  const paidBody = joinSections(config.paidBody, config.paidRequirements);
  if (paidBody) {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(paidBody),
    );
  }


  // --- OOC requirements ----------------------------------------------------
  const ooc = joinSections(
    config.oocHeading ? `**${config.oocHeading}**` : "",
    config.oocRequirements,
  );
  if (ooc) {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(ooc));
  }

  if (config.panelImageUrl) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder().setURL(config.panelImageUrl),
      ),
    );
  }

  return container;
}

function trackSection(input: {
  heading: string;
  statusLine: string;
  buttonLabel: string;
  track: Track;
  open: boolean;
}): SectionBuilder {
  return new SectionBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `## ${input.heading}\n${input.statusLine}`,
      ),
    )
    .setButtonAccessory(
      new ButtonBuilder()
        .setCustomId(panelButtonId(input.track))
        .setLabel(input.buttonLabel)
        .setEmoji(TRACK_EMOJI)
        .setStyle(input.open ? ButtonStyle.Success : ButtonStyle.Secondary),
    );
}

/** "Employment Applications are currently ***CLOSED*** for the holidays, until …". */
function statusLine(subject: string, open: boolean, filled = false, closure = ""): string {
  return `${subject} are currently ***${!open ? "CLOSED" : filled ? "FILLED" : "OPENED"}***${!open ? closure : ""}.`;
}

/** Joins non-empty blocks with a blank line between them. */
function joinSections(...blocks: string[]): string {
  return blocks
    .map((block) => block.trim())
    .filter((block) => block.length > 0)
    .join("\n\n");
}

/** Message payload for posting the panel fresh. */
export function panelCreatePayload(config: GuildConfig): MessageCreateOptions {
  return {
    components: [buildPanel(config)],
    flags: MessageFlags.IsComponentsV2,
  };
}

/** Message payload for editing an already-posted panel in place. */
export function panelEditPayload(config: GuildConfig): MessageEditOptions {
  return {
    components: [buildPanel(config)],
    flags: MessageFlags.IsComponentsV2,
  };
}
