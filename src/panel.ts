import { isPositionFilled, openPaidPositions } from "./tracks.js";
import {
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  type MessageCreateOptions,
  type MessageEditOptions,
} from "discord.js";
import { VOLUNTEER_POSTING, type GuildConfig, type Track } from "./types.js";
import { paidPositions } from "./positions.js";
import { PANTRY_START } from "./pantry.js";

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

  // --- Volunteer -----------------------------------------------------------
  const volunteersFull = isPositionFilled(config, VOLUNTEER_POSTING);
  container.addSectionComponents(
    trackSection({
      heading: config.volunteerHeading,
      statusLine: statusLine(config.volunteerHeading, config.volunteerOpen === 1, volunteersFull),
      buttonLabel: config.volunteerButtonLabel,
      track: "volunteer",
      open: config.volunteerOpen === 1 && !volunteersFull,
    }),
  );

  const volunteerBody = joinSections(
    config.volunteerBody,
    config.volunteerRequirements,
  );
  if (volunteerBody) {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(volunteerBody),
    );
  }

  container.addSeparatorComponents(
    new SeparatorBuilder()
      .setDivider(true)
      .setSpacing(SeparatorSpacingSize.Large),
  );

  // --- Paid ----------------------------------------------------------------
  // Filled positions are named, so nobody presses the button for one of them;
  // with every one filled, the track reads as filled rather than open.
  const stillHiring = openPaidPositions(config);
  const filledPaid = paidPositions(config).filter((position) => isPositionFilled(config, position));
  const allFilled = stillHiring.length === 0;
  container.addSectionComponents(
    trackSection({
      heading: config.paidHeading,
      statusLine:
        statusLine("Paid Applications", config.paidOpen === 1, allFilled) +
        (config.paidOpen === 1 && !allFilled && filledPaid.length > 0
          ? `\n-# Filled for now: ${filledPaid.join(", ")}`
          : ""),
      buttonLabel: config.paidButtonLabel,
      track: "paid",
      open: config.paidOpen === 1 && !allFilled,
    }),
  );

  const paidBody = joinSections(config.paidBody, config.paidRequirements);
  if (paidBody) {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(paidBody),
    );
  }

  // --- Exempt --------------------------------------------------------------
  // Listed whether open or shut, the same as the other two — a closed track
  // still reads as closed, so nobody wastes an application on it.
  //
  // Unless hidden outright. Exempt covers the founders, and a server that
  // appoints them privately has no reason to advertise the track at all. The
  // separator goes with it, or the panel ends on a rule with nothing under it.
  if (config.exemptHidden !== 1) {
    container.addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Large),
    );

    container.addSectionComponents(
      trackSection({
        heading: config.exemptHeading,
        statusLine: statusLine("Exempt Applications", config.exemptOpen === 1),
        buttonLabel: config.exemptButtonLabel,
        track: "exempt",
        open: config.exemptOpen === 1,
      }),
    );

    const exemptBody = joinSections(config.exemptBody, config.exemptRequirements);
    if (exemptBody) {
      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(exemptBody),
      );
    }
  }

  // --- Pantry partners ----------------------------------------------------
  // Not a job, but businesses ask here too: the same button, the same thread.
  container.addSeparatorComponents(
    new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Large),
  );
  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          [
            "## Pantry Partners",
            statusLine("Pantry partnerships", config.pantryOpen === 1),
            "Run a business with steady foot traffic? Host a food pantry: **we deliver the food**, and your staff are on hand when we do.",
          ].join("\n"),
        ),
      )
      .setButtonAccessory(
        new ButtonBuilder()
          .setCustomId(PANTRY_START)
          .setLabel("Become a pantry partner")
          .setEmoji("🥫")
          .setStyle(config.pantryOpen === 1 ? ButtonStyle.Success : ButtonStyle.Secondary),
      ),
  );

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

function statusLine(subject: string, open: boolean, filled = false): string {
  return `${subject} are currently ***${!open ? "CLOSED" : filled ? "FILLED" : "OPENED"}***.`;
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
