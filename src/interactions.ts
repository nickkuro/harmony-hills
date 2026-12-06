import { MessageFlags, type Interaction } from "discord.js";
import { handlePositionAutocomplete } from "./commands/positionAutocomplete.js";
import { isTrack } from "./types.js";
import { PANEL_START_PREFIX } from "./panel.js";
import { PANTRY_CANCEL, PANTRY_START, handlePantryCancel, startPantry } from "./pantry.js";
import {
  ANSWER_PREFIX,
  CANCEL_PREFIX,
  HELP_PREFIX,
  handleAnswerSelect,
  handleCancel,
  handleHelpRequest,
  startInterview,
} from "./interview.js";
import {
  BGC_MODAL_PREFIX,
  BGC_PREFIX,
  CLAIM_PREFIX,
  CONSENT_PREFIX,
  HOLD_MODAL_PREFIX,
  DENY_MODAL_PREFIX,
  handleDenyModal,
  RECORDING_PREFIX,
  REPLY_MODAL_PREFIX,
  REPLY_PREFIX,
  STATUS_PREFIX,
  handleBackgroundCheckModal,
  handleClaim,
  handleConsentRecord,
  handleHoldModal,
  handleRecordingLink,
  handleReplyModal,
  handleStatusSelect,
  showBackgroundCheckModal,
  showReplyModal,
} from "./review.js";
import { handleApplicationCommand } from "./commands/application.js";
import {
  CONFIG_TEXT_MODAL_PREFIX,
  PURGE_MODAL_PREFIX,
  handleAppConfigCommand,
  handleConfigTextModal,
  handlePermissionsCommand,
  handlePurgeModal,
} from "./commands/appconfig.js";
import {
  OOC_MODAL_PREFIX,
  PERSONNEL_ADD_MODAL_PREFIX,
  handleOocModal,
  handlePersonnelAddModal,
  handlePersonnelCommand,
} from "./commands/personnel.js";
import { handleAboutCommand, handleHelpCommand } from "./commands/help.js";
import { handleTimeCommand } from "./commands/time.js";
import {
  ATTENDANCE_SELECT_PREFIX,
  handleAttendanceSelect,
  handleShiftCommand,
  showAttendancePicker,
} from "./commands/shift.js";
import {
  ATTENDANCE_PREFIX,
  RSVP_AS_PREFIX,
  RSVP_PREFIX,
  handleRsvp,
  handleRsvpIdentity,
} from "./shifts.js";
import { INTEREST_PREFIX, handleInterest } from "./publicEvents.js";
import {
  INTERVIEW_MOVE_MODAL_PREFIX,
  INTERVIEW_MOVE_PREFIX,
  INTERVIEW_RSVP_PREFIX,
  handleInterviewConfirm,
  handleInterviewMoveModal,
  showInterviewMoveModal,
} from "./interviewTimes.js";
import {
  DONATE_MODAL_PREFIX,
  DONATE_PREFIX,
  handleDonateButton,
  handleDonateModal,
} from "./donationPanel.js";
import {
  FARM_CLAIM_PREFIX,
  FARM_NOTIFY_PREFIX,
  FARM_SHIFT_PREFIX,
  FARM_DONE_PREFIX,
  FARM_DROP_PREFIX,
} from "./farmTasks.js";
import {
  FARM_TASK_MODAL_PREFIX,
  handleFarmTaskCommand,
  handleNotifyButton,
  handleRunButton,
  handleShiftModal,
  showShiftModal,
  FARM_SHIFT_MODAL_PREFIX,
  handleTaskModal,
} from "./commands/farmtask.js";
import { handleLogsCommand } from "./commands/logs.js";
import {
  SEND_CANCEL_PREFIX,
  SEND_CONFIRM_PREFIX,
  handleSendCancel,
  handleSendConfirm,
  handleTreasuryCommand,
} from "./commands/treasury.js";
import { handleMeetingCommand } from "./commands/meeting.js";
import { handleEventCommand } from "./commands/event.js";
import {
  CHARACTER_SELECT_PREFIX,
  handleCharacterCommand,
  handleCharacterSelect,
} from "./commands/character.js";
import { handleLinkCommand } from "./commands/link.js";
import {
  LEAVE_MODAL_PREFIX,
  handleDashboardCommand,
  handleEmploymentCommand,
  handleLeaveDecision,
  handleLeaveDeclineModal,
  handleLeaveModal,
} from "./commands/employment.js";
import {
  LEAVE_DECIDE_PREFIX,
  LEAVE_DECLINE_MODAL_PREFIX,
} from "./ops/employment.js";
import {
  INCIDENT_MODAL_ID,
  INCIDENT_STATUS_PREFIX,
  handleIncidentCommand,
  handleIncidentModal,
  handleIncidentStatusSelect,
} from "./commands/incident.js";
import {
  ACTIVITY_ACK_PREFIX,
  ACTIVITY_BREAK_PREFIX,
  handleActivityResponse,
} from "./discipline.js";
import {
  DONATION_REVIEW_PREFIX,
  handleDonationReview,
} from "./donations.js";
import {
  AMEND_CANCEL_PREFIX,
  AMEND_PREFIX,
  handleAmendCancel,
  handleAmendStart,
} from "./amend.js";
import {
  SWEEP_CANCEL_PREFIX,
  SWEEP_CONFIRM_PREFIX,
  handleSweepCancel,
  handleSweepConfirm,
} from "./activitySweep.js";
import {
  DETAILS_MODAL_PREFIX,
  DETAILS_PREFIX,
  handleDetailsButton,
  handleDetailsModal,
} from "./detailsPrompt.js";
import {
  REBUILD_CANCEL_PREFIX,
  REBUILD_CONFIRM_PREFIX,
  handleRebuildCancel,
  handleRebuildConfirm,
} from "./personnelRebuild.js";

/**
 * Custom ids are colon-delimited: `app:<action>:<arg>[:<arg>]`. This splits one
 * into its action and arguments.
 */
function parseCustomId(customId: string): { action: string; args: string[] } {
  const parts = customId.split(":");
  return { action: parts.slice(0, 2).join(":"), args: parts.slice(2) };
}

export async function routeInteraction(interaction: Interaction): Promise<void> {
  try {
    if (interaction.isAutocomplete()) {
      await handlePositionAutocomplete(interaction);
      return;
    }

    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === "application") {
        await handleApplicationCommand(interaction);
      } else if (interaction.commandName === "appconfig") {
        await handleAppConfigCommand(interaction);
      } else if (interaction.commandName === "permissions") {
        await handlePermissionsCommand(interaction);
      } else if (interaction.commandName === "personnel") {
        await handlePersonnelCommand(interaction);
      } else if (interaction.commandName === "shift") {
        await handleShiftCommand(interaction);
      } else if (interaction.commandName === "meeting") {
        await handleMeetingCommand(interaction);
      } else if (interaction.commandName === "event") {
        await handleEventCommand(interaction);
      } else if (interaction.commandName === "incident") {
        await handleIncidentCommand(interaction);
      } else if (interaction.commandName === "treasury") {
        await handleTreasuryCommand(interaction);
      } else if (interaction.commandName === "farmtask") {
        await handleFarmTaskCommand(interaction);
      } else if (interaction.commandName === "logs") {
        await handleLogsCommand(interaction);
      } else if (interaction.commandName === "help") {
        await handleHelpCommand(interaction);
      } else if (interaction.commandName === "about") {
        await handleAboutCommand(interaction);
      } else if (interaction.commandName === "time") {
        await handleTimeCommand(interaction);
      } else if (interaction.commandName === "employment") {
        await handleEmploymentCommand(interaction);
      } else if (interaction.commandName === "dashboard") {
        await handleDashboardCommand(interaction);
      } else if (interaction.commandName === "character") {
        await handleCharacterCommand(interaction);
      } else if (interaction.commandName === "link") {
        await handleLinkCommand(interaction);
      }
      return;
    }

    if (interaction.isButton()) {
      const { action, args } = parseCustomId(interaction.customId);

      switch (action) {
        case PANEL_START_PREFIX: {
          const track = args[0] ?? "";
          if (isTrack(track)) await startInterview(interaction, track);
          return;
        }
        case PANTRY_START:
          await startPantry(interaction);
          return;
        case PANTRY_CANCEL:
          await handlePantryCancel(interaction, Number(args[0]));
          return;
        case CANCEL_PREFIX:
          await handleCancel(interaction, Number(args[0]));
          return;
        case HELP_PREFIX:
          await handleHelpRequest(interaction, Number(args[0]));
          return;
        case REPLY_PREFIX:
          await showReplyModal(interaction, Number(args[0]));
          return;
        case BGC_PREFIX:
          await showBackgroundCheckModal(interaction, Number(args[0]));
          return;
        case CONSENT_PREFIX:
          await handleConsentRecord(interaction, Number(args[0]));
          return;
        case CLAIM_PREFIX:
          await handleClaim(interaction, Number(args[0]));
          return;
        case DETAILS_PREFIX:
          await handleDetailsButton(interaction, Number(args[0]));
          return;
        case RECORDING_PREFIX:
          await handleRecordingLink(interaction, Number(args[0]));
          return;
        case FARM_NOTIFY_PREFIX:
          await handleNotifyButton(interaction);
          return;
        case FARM_CLAIM_PREFIX:
          await handleRunButton(interaction, Number(args[0]), "claim");
          return;
        case FARM_DROP_PREFIX:
          await handleRunButton(interaction, Number(args[0]), "drop");
          return;
        case FARM_DONE_PREFIX:
          await handleRunButton(interaction, Number(args[0]), "done");
          return;
        case FARM_SHIFT_PREFIX:
          await showShiftModal(interaction, Number(args[0]));
          return;
        case RSVP_PREFIX:
          await handleRsvp(interaction, Number(args[0]), args[1] ?? "");
          return;
        case ATTENDANCE_PREFIX:
          await showAttendancePicker(interaction, Number(args[0]));
          return;
        case INTEREST_PREFIX:
          await handleInterest(interaction, Number(args[0]));
          return;
        case INTERVIEW_RSVP_PREFIX:
          await handleInterviewConfirm(interaction, Number(args[0]));
          return;
        case INTERVIEW_MOVE_PREFIX:
          await showInterviewMoveModal(interaction, Number(args[0]));
          return;
        case DONATE_PREFIX:
          await handleDonateButton(interaction);
          return;
        case LEAVE_DECIDE_PREFIX:
          await handleLeaveDecision(
            interaction,
            Number(args[0]),
            args[1] === "yes",
          );
          return;
        case ACTIVITY_ACK_PREFIX:
          await handleActivityResponse(interaction, Number(args[0]), true);
          return;
        case ACTIVITY_BREAK_PREFIX:
          await handleActivityResponse(interaction, Number(args[0]), false);
          return;
        case SEND_CONFIRM_PREFIX:
          await handleSendConfirm(interaction, args[0] ?? "");
          return;
        case SEND_CANCEL_PREFIX:
          await handleSendCancel(interaction, args[0] ?? "");
          return;
        case DONATION_REVIEW_PREFIX:
          await handleDonationReview(interaction, Number(args[0]));
          return;
        case AMEND_PREFIX:
          await handleAmendStart(interaction, Number(args[0]));
          return;
        case AMEND_CANCEL_PREFIX:
          await handleAmendCancel(interaction, Number(args[0]));
          return;
        case SWEEP_CONFIRM_PREFIX:
          await handleSweepConfirm(interaction, args[0] ?? "");
          return;
        case SWEEP_CANCEL_PREFIX:
          await handleSweepCancel(interaction, args[0] ?? "");
          return;
        case REBUILD_CONFIRM_PREFIX:
          await handleRebuildConfirm(interaction, args[0] ?? "");
          return;
        case REBUILD_CANCEL_PREFIX:
          await handleRebuildCancel(interaction, args[0] ?? "");
          return;
        default:
          return;
      }
    }

    if (interaction.isStringSelectMenu()) {
      const { action, args } = parseCustomId(interaction.customId);

      switch (action) {
        case CHARACTER_SELECT_PREFIX:
          await handleCharacterSelect(interaction);
          return;
        case ANSWER_PREFIX:
          await handleAnswerSelect(interaction, Number(args[0]), args[1] ?? "");
          return;
        case STATUS_PREFIX:
          await handleStatusSelect(interaction, Number(args[0]));
          return;
        case INCIDENT_STATUS_PREFIX:
          await handleIncidentStatusSelect(interaction, Number(args[0]));
          return;
        case RSVP_AS_PREFIX:
          await handleRsvpIdentity(interaction, Number(args[0]), args[1] ?? "");
          return;
        default:
          return;
      }
    }

    if (interaction.isUserSelectMenu()) {
      const { action, args } = parseCustomId(interaction.customId);
      if (action === ATTENDANCE_SELECT_PREFIX) {
        await handleAttendanceSelect(interaction, Number(args[0]));
      }
      return;
    }

    if (interaction.isModalSubmit()) {
      const { action, args } = parseCustomId(interaction.customId);

      switch (action) {
        case REPLY_MODAL_PREFIX:
          await handleReplyModal(interaction, Number(args[0]));
          return;
        case BGC_MODAL_PREFIX:
          await handleBackgroundCheckModal(interaction, Number(args[0]));
          return;
        case HOLD_MODAL_PREFIX:
          await handleHoldModal(interaction, Number(args[0]));
          return;
        case DENY_MODAL_PREFIX:
          await handleDenyModal(interaction, Number(args[0]));
          return;
        case INTERVIEW_MOVE_MODAL_PREFIX:
          await handleInterviewMoveModal(interaction, Number(args[0]));
          return;
        case CONFIG_TEXT_MODAL_PREFIX:
          await handleConfigTextModal(interaction, args[0] ?? "");
          return;
        case PURGE_MODAL_PREFIX:
          await handlePurgeModal(interaction, args[0] ?? "");
          return;
        case FARM_TASK_MODAL_PREFIX:
          await handleTaskModal(interaction, Number(args[0]));
          return;
        case FARM_SHIFT_MODAL_PREFIX:
          await handleShiftModal(interaction, Number(args[0]));
          return;
        case INCIDENT_MODAL_ID:
          await handleIncidentModal(interaction);
          return;
        case DONATE_MODAL_PREFIX:
          await handleDonateModal(interaction);
          return;
        case LEAVE_MODAL_PREFIX:
          await handleLeaveModal(interaction, args[0] ?? "");
          return;
        case LEAVE_DECLINE_MODAL_PREFIX:
          await handleLeaveDeclineModal(interaction, Number(args[0]));
          return;
        case OOC_MODAL_PREFIX:
          await handleOocModal(interaction, Number(args[0]));
          return;
        case DETAILS_MODAL_PREFIX:
          await handleDetailsModal(interaction, Number(args[0]));
          return;
        case PERSONNEL_ADD_MODAL_PREFIX:
          // userId : track : position (position may itself contain colons)
          await handlePersonnelAddModal(
            interaction,
            args[0] ?? "",
            args[1] ?? "paid",
            args.slice(2).join(":"),
          );
          return;
        default:
          return;
      }
    }
  } catch (error) {
    console.error("[interactions] unhandled error", error);
    await reportFailure(interaction);
  }
}

/** Best-effort "something went wrong" so the user isn't left with a spinner. */
async function reportFailure(interaction: Interaction): Promise<void> {
  if (!interaction.isRepliable()) return;

  const content =
    "Something went wrong handling that. It's been logged. Please try again, or let staff know if it keeps happening.";

  try {
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
    } else {
      await interaction.reply({ content, flags: MessageFlags.Ephemeral });
    }
  } catch {
    // The interaction token has already expired; nothing more we can do.
  }
}
