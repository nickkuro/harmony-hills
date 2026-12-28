import { sweepRecordsDesk } from "./recordsDesk.js";
import { sweepMail } from "./mail.js";
import { sweepClosures } from "./closures.js";
import { sweepRegistrationAnnouncements } from "./ops/registrationAnnounce.js";
import { expirePicks } from "./ops/farmPay.js";
import { sweepChangelog } from "./changelog.js";
import { Client, Events, GatewayIntentBits, MessageType, Partials } from "discord.js";
import { clearThreadNotice } from "./threadNotices.js";
import { env } from "./config.js";
import { closeDatabase, openDatabase } from "./db/schema.js";
import * as store from "./db/store.js";
import * as publicStore from "./db/publicStore.js";
import { deployCommands } from "./deployCommands.js";
import { routeInteraction } from "./interactions.js";
import {
  handleAnswerMessage,
  handleEditedMessage,
  sweepStaleInterviews,
} from "./interview.js";
import { refreshLiveShiftPosts, sweepShiftReminders } from "./shifts.js";
import {
  sweepActivityChecks,
  sweepExpiredDisciplinary,
} from "./discipline.js";
import { sweepDonations } from "./donations.js";
import { sweepFarmTasks } from "./farmTaskSweep.js";
import { sweepProbation } from "./probationSweep.js";
import { sweepInterviewReminders } from "./interviewTimes.js";
import { createWebServer, type WebServerHandle } from "./web/server.js";
import { IDLE_MS, pruneMemberCache, redirectUri } from "./web/auth.js";

/** How often unfinished applications are checked for inactivity. */
const SWEEP_INTERVAL_MS = 60_000;

openDatabase(env.databasePath);

if (env.deployOnStart) {
  // Failing to register commands shouldn't stop the bot coming up — the
  // previously registered set stays live and the error is logged.
  await deployCommands().catch((error: unknown) => {
    console.error("[startup] command registration failed", error);
  });
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    /*
     * Privileged, and it must be ticked in the Developer Portal under Bot →
     * Privileged Gateway Intents before this will connect at all.
     *
     * What it buys is that the member list is known rather than guessed at.
     * Every page that names somebody reads the nickname they go by, and the
     * dashboard stops printing snowflakes at people; without it the cache
     * holds only whoever the bot has happened to see, and everybody else is a
     * number until a request goes and asks after them one at a time.
     */
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    // Applicants reply to the DM staff sent them, so those have to be received.
    GatewayIntentBits.DirectMessages,
  ],
  partials: [Partials.Channel, Partials.Message],
});

let sweepTimer: NodeJS.Timeout | null = null;
let webServer: WebServerHandle | null = null;

client.once(Events.ClientReady, (ready) => {
  console.log(`Logged in as ${ready.user.tag}`);

  // Started here rather than at module load, so a listening socket means the
  // gateway is genuinely up. That is what makes the container healthcheck
  // worth having, and it stops the first logins 500ing on an empty guild cache.
  if (env.web) {
    const web = env.web;
    webServer = createWebServer(ready, web);
    void webServer.start().then(() => {
      console.log(`[web] redirect URI must be ${redirectUri(web)}`);
      if (!ready.guilds.cache.has(web.guildId)) {
        console.warn(
          `[web] WEB_GUILD_ID ${web.guildId} is not a server this bot is in. Nobody will be able to sign in.`,
        );
      }
    });
  }

  /*
   * One run of a sweep at a time.
   *
   * The timer does not wait for the last tick to finish, and a sweep that
   * sends things is not safe to run twice over the same rows: a shift reminder
   * is marked sent only once it has gone out, so a tick still waiting on
   * Discord — a rate limit, a thread being opened, a queue of shifts each
   * awaited in turn — would let the next tick read the same shift as unsent
   * and ping everybody again. Skipping the overlap is the whole fix; a run
   * that takes longer than a minute simply gets the next minute too.
   *
   * The skip is logged rather than silent. A sweep habitually overrunning is
   * something to know about, not something to smooth over.
   */
  function guarded(label: string, run: () => Promise<void>): () => void {
    let inFlight = false;

    return () => {
      if (inFlight) {
        console.warn(`[${label}] previous sweep still running, skipping a tick`);
        return;
      }

      inFlight = true;
      void run()
        .catch((error: unknown) => {
          console.error(`[${label}] sweep failed`, error);
        })
        .finally(() => {
          inFlight = false;
        });
    };
  }

  const sweepInterviews = guarded("sweep", () => sweepStaleInterviews(ready));
  const sweepReminders = guarded("shifts", () => sweepShiftReminders(ready));
  const sweepActivity = guarded("discipline", () => sweepActivityChecks(ready));
  const sweepMoney = guarded("donations", () => sweepDonations(ready));
  const sweepJobs = guarded("farmtask", () => sweepFarmTasks(ready, SWEEP_INTERVAL_MS));
  const sweepBookings = guarded("interviews", () => sweepInterviewReminders(ready));
  const sweepProbies = guarded("probation", () => sweepProbation(ready));
  const sweepNotes = guarded("changelog", () => sweepChangelog(ready));
  const sweepDesk = guarded("records", () => sweepRecordsDesk(ready));
  const sweepLetters = guarded("mail", () => sweepMail(ready));
  const sweepShut = guarded("closures", () => sweepClosures(ready));
  const sweepContests = guarded("contests", () => sweepRegistrationAnnouncements(ready));
  // Farm jobs picked a day ago and never finished go back.
  const sweepPicks = guarded("farmpicks", async () => {
    expirePicks();
  });

  sweepInterviews();
  sweepNotes();

  // The posts already up, drawn the way this version draws them.
  void refreshLiveShiftPosts(ready)
    .then((count) => {
      if (count > 0) console.log(`[shifts] refreshed ${count} live post${count === 1 ? "" : "s"}`);
    })
    .catch((error: unknown) => console.error("[shifts] failed to refresh live posts", error));

  sweepTimer = setInterval(() => {
    sweepInterviews();
    sweepReminders();
    sweepBookings();
    sweepActivity();
    sweepExpiredDisciplinary();
    // One Fleeca call a minute, well inside the ten-per-minute limit.
    sweepMoney();
    sweepJobs();
    sweepProbies();
    sweepNotes();
    sweepDesk();
    sweepLetters();
    sweepShut();
    sweepContests();
    sweepPicks();
    if (env.web) {
      store.pruneWebSessions(IDLE_MS);
      pruneMemberCache();
      // Unredeemed /dashboard links. Short-lived, but they are still a way in
      // and shouldn't sit in the table past their expiry.
      if (env.gtaw) store.pruneGtawLinkTokens();
      // The public website: sessions gone quiet for three days, link codes
      // past their quarter of an hour, and forms abandoned for two months.
      publicStore.prunePublicSessions(3 * 24 * 60 * 60 * 1000);
      publicStore.pruneLinkCodes();
      publicStore.pruneWebDrafts(60 * 24 * 60 * 60 * 1000);
    }
  }, SWEEP_INTERVAL_MS);
});

client.on(Events.InteractionCreate, (interaction) => {
  void routeInteraction(interaction);
});

client.on(Events.MessageCreate, (message) => {
  // "Harmony Hills started a thread": gone once the thread is confirmed.
  if (message.type === MessageType.ThreadCreated) {
    void clearThreadNotice(message).catch((error: unknown) => {
      console.error("[threads] failed to tidy a thread notice", error);
    });
    return;
  }

  void handleAnswerMessage(message).catch((error: unknown) => {
      console.error("[message] failed to handle answer", error);
    });
});

/*
 * Edits, because a message is not finished the moment it is sent.
 *
 * Somebody who sends a greeting and then edits it into a letter used to have
 * the greeting carried through and nothing else. The handler was pinged about
 * a reply that said "Dear Kirsten," and the rest of it sat in a thread they
 * very likely cannot open.
 */
client.on(Events.MessageUpdate, (_old, message) => {
  void handleEditedMessage(message).catch((error: unknown) => {
    console.error("[message] failed to handle an edit", error);
  });
});

client.on(Events.Error, (error) => {
  console.error("[client] error", error);
});

process.on("unhandledRejection", (reason) => {
  console.error("[process] unhandled rejection", reason);
});

/**
 * A synchronous throw in a request handler is now far likelier than it was, and
 * dying with the gateway attached is worse than carrying on: half a payroll run
 * committed is a worse state than a logged error.
 */
process.on("uncaughtException", (error) => {
  console.error("[process] uncaught exception", error);
});

/**
 * Shuts down in order: stop taking requests, drain what's in flight, leave the
 * gateway, then close the database.
 *
 * The order matters. Closing the database while a request still holds a
 * prepared statement throws, and killing the process mid-write could leave a
 * payment recorded as pending when the money has already moved.
 */
let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[shutdown] ${signal} received, closing down`);

  if (sweepTimer) clearInterval(sweepTimer);

  try {
    if (webServer) await webServer.stop();
    await client.destroy();
  } catch (error) {
    console.error("[shutdown] failed to close cleanly", error);
  }

  closeDatabase();
  console.log("[shutdown] done");
  process.exit(0);
}

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    void shutdown(signal);
  });
}

void client.login(env.token);
