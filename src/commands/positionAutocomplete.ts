import type { AutocompleteInteraction } from "discord.js";
import * as store from "../db/store.js";
import {
  hireablePostings,
  paidPositions,
  positionNames,
  positionsForTrack,
} from "../positions.js";
import { isTrack } from "../types.js";
import { categorySuggestions } from "../ops/budget.js";
import { payLabel, pickableFor } from "../ops/farmPay.js";
import { openJobsFor } from "../db/farmProofStore.js";

/**
 * Suggestions for any `position:` option.
 *
 * The positions are made on the dashboard and can change any day, so the
 * commands carry no fixed list: Discord asks as somebody types, and is told
 * the server's positions as they stand. Each command still checks the answer,
 * since autocomplete only suggests.
 */
export async function handlePositionAutocomplete(
  interaction: AutocompleteInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) {
    await interaction.respond([]);
    return;
  }

  const focused = interaction.options.getFocused(true);
  const config = store.getConfig(interaction.guildId);

  // A farm job: from the catalogue to pick, or one of their own on the go.
  if (interaction.commandName === "farmtask" && focused.name === "job") {
    const typed = String(focused.value).trim().toLowerCase();
    if (interaction.options.getSubcommand() === "pick") {
      const jobs = pickableFor(interaction.guildId, interaction.user.id).filter((task) => task.title.toLowerCase().includes(typed));
      await interaction.respond(
        jobs.slice(0, 25).map((task) => ({ name: `${task.title} · ${payLabel(task.pay)}`.slice(0, 100), value: String(task.id) })),
      );
    } else {
      const open = openJobsFor(interaction.guildId, interaction.user.id).filter((run) =>
        (store.getFarmTask(run.taskId)?.title ?? "").toLowerCase().includes(typed),
      );
      await interaction.respond(
        open.slice(0, 25).map((run) => {
          const task = store.getFarmTask(run.taskId);
          return { name: `#${run.id} ${task?.title ?? "A job"} · ${payLabel(task?.pay ?? 0)}`.slice(0, 100), value: run.id };
        }),
      );
    }
    return;
  }

  // A spending category, for /treasury expense and /employment reimburse.
  if (focused.name === "category") {
    const typed = String(focused.value).trim();
    const partial = typed.toLowerCase();
    const known = categorySuggestions(interaction.guildId);
    const matches = known.filter((name) => name.toLowerCase().includes(partial));
    // Whatever they've typed is a fine category too, so offer it first.
    if (typed && !known.some((name) => name.toLowerCase() === partial)) matches.unshift(typed.slice(0, 60));
    await interaction.respond(matches.slice(0, 25).map((name) => ({ name, value: name })));
    return;
  }

  // A comma-separated list, as /meeting's for: takes: suggest finishing the
  // last name, keeping what's already been typed in front of it.
  if (focused.name === "for") {
    const typed = String(focused.value);
    const cut = typed.lastIndexOf(",");
    const done = cut >= 0 ? typed.slice(0, cut + 1) : "";
    const chosen = done.split(",").map((part) => part.trim()).filter(Boolean);
    const partial = typed.slice(cut + 1).trim().toLowerCase();
    await interaction.respond(
      positionNames(config)
        .filter((name) => !chosen.includes(name) && name.toLowerCase().includes(partial))
        .map((name) => `${done}${done ? " " : ""}${name}`)
        .filter((value) => value.length <= 100)
        .slice(0, 25)
        .map((value) => ({ name: value, value })),
    );
    return;
  }

  if (focused.name !== "position") {
    await interaction.respond([]);
    return;
  }

  const sub = interaction.options.getSubcommand(false);
  const track = interaction.options.getString("track");

  let names: string[];
  if (interaction.commandName === "application") {
    names = hireablePostings(config);
  } else if (interaction.commandName === "personnel" && sub === "second-job") {
    names = paidPositions(config);
  } else if (interaction.commandName === "personnel" && track && isTrack(track)) {
    names = positionsForTrack(config, track);
  } else if (interaction.commandName === "treasury") {
    // Anything already on the scale too, so an old entry can still be found.
    names = [...new Set([...positionNames(config), ...Object.keys(config.positionPay)])];
  } else {
    names = positionNames(config);
  }

  const typed = String(focused.value).trim().toLowerCase();
  await interaction.respond(
    names
      .filter((name) => !typed || name.toLowerCase().includes(typed))
      .slice(0, 25)
      .map((name) => ({ name, value: name })),
  );
}
