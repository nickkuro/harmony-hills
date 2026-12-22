import { formatMoney } from "../../treasury.js";
import type { FC } from "hono/jsx";
import { Empty, Tag, When } from "../layout.js";
import {
  describeMinutes,
  describeSeason,
  describeTrigger,
  describeWindow,
  isDormant,
  WEEKDAY_NAMES,
} from "../../farmTasks.js";
import {
  CLEAR_AGES,
  BULK_TRIGGERS,
  BULK_TRIGGER_META,
} from "../../ops/farmTasks.js";
import { isDraft, list, text, valuesFor, type Draft } from "../drafts.js";
import {
  FARM_TASK_TRIGGERS,
  FARM_TASK_TRIGGER_META,
  FARM_TASK_URGENCIES,
  FARM_TASK_URGENCY_META,
  formatMinuteOfDay,
  formatSeasonBound,
  matchSeasonPreset,
  SEASON_PRESETS,
  type FarmTaskRow,
  type SeasonRange,
  type FarmTaskRunRow,
  type GuildConfig,
} from "../../types.js";

/** The farm job catalogue, and what has been called out. */

/** Groups jobs by their area, with the unfiled ones last. */
function byCategory(tasks: FarmTaskRow[]): [string, FarmTaskRow[]][] {
  const groups = new Map<string, FarmTaskRow[]>();

  for (const task of tasks) {
    const key = task.category ?? "";
    const group = groups.get(key);
    if (group) group.push(task);
    else groups.set(key, [task]);
  }

  return [...groups.entries()].sort(([a], [b]) => {
    if (a === "") return 1;
    if (b === "") return -1;
    return a.localeCompare(b);
  });
}

const JobRow: FC<{
  task: FarmTaskRow;
  /** The ticked ids from a refused bulk change, or null where there are no ticks. */
  ticks: string[] | null;
}> = ({ task, ticks }) => (
  <tr>
    {ticks === null ? null : (
      <td class="pick">
        {/* Only a live job can be ticked: a paused one was put away on
            purpose, and a bulk change has no business rewriting it. */}
        {task.enabled === 1 ? (
          <input
            type="checkbox"
            name="ids"
            value={String(task.id)}
            aria-label={`Tick ${task.title}`}
            checked={ticks.includes(String(task.id)) ? true : undefined}
          />
        ) : null}
      </td>
    )}
    <td class="mono">
      <a href={`/farm/${task.id}`}>#{task.id}</a>
    </td>
    <td>
      {FARM_TASK_URGENCY_META[task.urgency].emoji} {task.title}
      {task.pay > 0 ? (
        <>
          {" "}
          <Tag tone="ok">{formatMoney(task.pay)}</Tag>
        </>
      ) : null}
      {task.enabled === 1 ? null : (
        <>
          {" "}
          <Tag>paused</Tag>
        </>
      )}
      {task.enabled === 1 && isDormant(task) ? (
        <>
          {" "}
          <Tag tone="warn">out of season</Tag>
        </>
      ) : null}
    </td>
    <td>{describeTrigger(task)}</td>
    <td class="muted">{describeSeason(task)}</td>
    <td>{task.fireCount}</td>
    <td>
      <When ms={task.lastFiredAt} />
    </td>
  </tr>
);

export const JobList: FC<{
  tasks: FarmTaskRow[];
  config: GuildConfig;
  csrf: string;
  /** Single-use, because applying this twice by refresh is a real change. */
  bulkToken: string;
  /** Changing several live jobs at once: owners and Config, as on the records. */
  pick?: { csrf: string; draft?: Draft | null } | null;
  /** Whether they may change jobs, or only read them. */
  canManage?: boolean;
  /** Proof of paid jobs waiting on staff. */
  proofsWaiting?: number;
}> = ({ tasks, config, csrf, bulkToken, pick, canManage = true, proofsWaiting = 0 }) => (
  <>
    <h1>Farm jobs</h1>
    <p class="sub">
      Things that need doing around the place, called out to whoever is on.
      They're roleplay prompts, so nothing here is binding: a job nobody takes
      simply passes.
    </p>

    {canManage && pick ? (
      <p class="farm-sheet-link">
        <a class="btn ghost small" href="/farm/sheet">
          ▦ Edit jobs in a sheet
        </a>{" "}
        <span class="muted small">Every job a row: pay, area, timing and more, changed in place and saved together.</span>
      </p>
    ) : null}

    {proofsWaiting > 0 ? (
      <div class="callout">
        📸 <strong>{proofsWaiting === 1 ? "1 job's proof is" : `${proofsWaiting} jobs' proof is`}</strong> waiting to be
        looked over. <a href="/farm/proof">Review proof</a>
      </div>
    ) : (
      <p class="muted small">
        <a href="/farm/proof">Proof of paid jobs</a>: nothing waiting.
      </p>
    )}

    <div class={config.farmTaskEnabled === 1 ? "callout" : "callout warn"}>
      {config.farmTaskEnabled === 1 ? (
        <>
          <strong>The caller is on.</strong> Jobs come up on their own, at most{" "}
          {config.farmTaskDailyCap > 0
            ? `${config.farmTaskDailyCap} a day`
            : "as often as they like"}
          , with {describeMinutes(config.farmTaskQuietMinutes)} of quiet after
          each random one.
        </>
      ) : (
        <>
          <strong>The caller is off.</strong> Nothing comes up on its own. You
          can still call a job out by hand from its page.
        </>
      )}{" "}
      {config.farmTaskChannelId ? null : (
        <>No jobs channel is set, so nothing can be posted at all. </>
      )}
      <a href="/settings/farm">Settings</a>
    </div>

    {canManage ? (
      <p>
        <a class="btn" href="/farm/new">
          Write a new job
        </a>
      </p>
    ) : null}

    {/*
      Shut by default. It is the one control on this page that touches every
      job at once, and a panel sitting open above the catalogue would be an
      invitation to flatten a schedule somebody spent an evening building.
    */}
    {tasks.length === 0 || !canManage ? null : (
      <details class="manage bulk">
        <summary>Set every job at once</summary>
        {/* Stacked, so the fields sit in rows: a .manage form is a wrapping
            flex line by default, which would put a select, a text box and the
            button side by side. */}
        <form
          class="stacked"
          method="post"
          action="/farm/all"
          data-trigger-form
        >
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="_action" value={bulkToken} />

          <label>
            What all {tasks.length} of them should do
            <select name="mode">
              {BULK_TRIGGERS.map((mode) => (
                <option value={mode}>
                  {BULK_TRIGGER_META[mode].label} — {BULK_TRIGGER_META[mode].summary}
                </option>
              ))}
            </select>
          </label>

          {/* Hidden by the served script unless "By chance" is picked, and
              simply visible where that script never ran — the note says when
              it is read, so an unused field can't mislead anybody. */}
          <div data-triggers="chance">
            <label>
              Chance of each one coming up in any given hour
              <input
                type="text"
                name="chance_percent"
                autocomplete="off"
                inputmode="numeric"
                placeholder="1 to 100"
              />
            </label>
            <p class="muted tiny">
              Only read when you pick <strong>By chance</strong>. It replaces
              whatever each job had.
            </p>
          </div>

          <p class="muted tiny">
            <strong>By chance</strong> and <strong>Only when called</strong>
            {" "}also switch every job back on. <strong>Off</strong> leaves each
            one set up as it is, so switching back on later brings back what
            they were.
          </p>

          <button class="btn danger" type="submit">
            Set every job
          </button>
        </form>
      </details>
    )}

    {tasks.length === 0 ? (
      <Empty>Nothing set up yet.</Empty>
    ) : (
      <form
        method={pick ? "post" : undefined}
        action={pick ? "/farm/bulk" : undefined}
        class="roster-form"
      >
      {pick ? <input type="hidden" name="_csrf" value={pick.csrf} /> : null}
      {byCategory(tasks).map(([category, group]) => (
        <>
          <h2>{category === "" ? "Everything else" : category}</h2>
          <div class="scroll">
            <table>
              <thead>
                <tr>
                  {pick ? (
                    <th class="pick">
                      <input
                        type="checkbox"
                        data-check-all="ids"
                        title="Tick every live job"
                        aria-label="Tick every live job"
                      />
                    </th>
                  ) : null}
                  <th>#</th>
                  <th>Job</th>
                  <th>Comes up</th>
                  <th>Time of year</th>
                  <th>Called</th>
                  <th>Last</th>
                </tr>
              </thead>
              <tbody>
                {group.map((task) => (
                  <JobRow
                    task={task}
                    ticks={pick ? list(valuesFor(pick.draft, "/farm/bulk"), "ids") : null}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </>
      ))}
      {pick ? (
        <JobBulkPanel
          live={tasks.filter((task) => task.enabled === 1).length}
          categories={[...new Set(tasks.map((task) => task.category).filter((c): c is string => Boolean(c)))]}
          draft={pick.draft ?? null}
        />
      ) : null}
      </form>
    )}
  </>
);

/**
 * What to do to the ticked jobs.
 *
 * The finer tool beside "Set every job at once": that one is the switch for
 * the whole farm, this is for a handful. Every choice shows at once with a
 * radio to say which is meant, as on the records, so it reads the same with
 * or without the script.
 */
const JobBulkPanel: FC<{
  live: number;
  categories: string[];
  draft: Draft | null;
}> = ({ live, categories, draft }) => {
  const kept = valuesFor(draft, "/farm/bulk");
  const was = (name: string) => text(kept, name) ?? "";
  const kind = was("kind") || "urgency";
  const radio = (value: string, label: string) => (
    <legend>
      <label class="inline">
        <input type="radio" name="kind" value={value} checked={kind === value ? true : undefined} />{" "}
        {label}
      </label>
    </legend>
  );

  return (
    <section class="manage bulk-edit">
      <details open={isDraft(kept) ? true : undefined}>
        <summary>Change several at once</summary>
        <p class="muted">
          Tick live jobs above — {live} of them can be — pick one change, and
          check it on the next page before anything happens. Paused jobs can't
          be ticked; resume one from its own page first.
        </p>

        <fieldset>
          {radio("urgency", "How urgent")}
          <label>
            Set to
            <select name="urgency">
              {FARM_TASK_URGENCIES.map((urgency) => (
                <option value={urgency} selected={was("urgency") === urgency ? true : undefined}>
                  {FARM_TASK_URGENCY_META[urgency].emoji} {FARM_TASK_URGENCY_META[urgency].label}
                </option>
              ))}
            </select>
          </label>
        </fieldset>

        <fieldset>
          {radio("trigger", "How they come up")}
          <label>
            Set to
            <select name="mode">
              <option value="manual" selected={was("mode") === "manual" ? true : undefined}>
                Only when called
              </option>
              <option value="chance" selected={was("mode") === "chance" ? true : undefined}>
                By chance
              </option>
            </select>
          </label>
          <label>
            Chance each hour, for by chance
            <input type="text" name="chance" inputmode="numeric" autocomplete="off" placeholder="1 to 100" value={was("chance")} />
          </label>
        </fieldset>

        <fieldset>
          {radio("category", "Area")}
          <label>
            File them under — empty takes them out of one
            <input type="text" name="category" list="bulk-categories" autocomplete="off" maxlength={40} value={was("category")} />
          </label>
          <datalist id="bulk-categories">
            {categories.map((category) => (
              <option value={category} />
            ))}
          </datalist>
        </fieldset>

        <fieldset>
          {radio("cooldown", "Cooldown")}
          <label>
            Hours before each can come up again
            <input type="text" name="cooldownHours" inputmode="numeric" autocomplete="off" placeholder="0 to 336" value={was("cooldownHours")} />
          </label>
        </fieldset>

        <fieldset>
          {radio("weight", "Weight")}
          <label>
            How likely each is picked against the rest, 1 to 100
            <input type="text" name="weight" inputmode="numeric" autocomplete="off" value={was("weight")} />
          </label>
        </fieldset>

        <fieldset>
          {radio("claimable", "The button to take it on")}
          <label>
            Set to
            <select name="claimable">
              <option value="1" selected={was("claimable") === "1" ? true : undefined}>Carry it</option>
              <option value="0" selected={was("claimable") === "0" ? true : undefined}>No button</option>
            </select>
          </label>
        </fieldset>

        <fieldset>
          {radio("pause", "Pause them")}
          <p class="muted">They stop coming up, keeping how they're set up.</p>
        </fieldset>

        <button class="btn" type="submit">
          Check it first
        </button>
      </details>
    </section>
  );
};

/** How the clearing form is offered: how many are waiting, and the form's tokens. */
export interface ClearUntaken {
  /** Untaken jobs still on the board, of any age. */
  waiting: number;
  csrf: string;
  token: string;
}

export const JobRunList: FC<{
  runs: FarmTaskRunRow[];
  titles: Map<number, string>;
  /** The form to clear away jobs nobody took, for whoever manages the jobs. */
  clear?: ClearUntaken | null;
}> = ({ runs, titles, clear }) => (
  <>
    {clear ? (
      <section class="manage">
        <h2>Clear jobs nobody took</h2>
        <p class="muted small">
          {clear.waiting === 0
            ? "Every job on the board has been taken or done."
            : `${clear.waiting} ${clear.waiting === 1 ? "job is" : "jobs are"} on the board with nobody's name on ${clear.waiting === 1 ? "it" : "them"}.`}{" "}
          Clearing takes the old ones' posts down from the jobs channel. They stay below, marked cleared. Jobs somebody
          has taken are left alone.
        </p>
        <form method="post" action="/farm/clear-untaken" class="stacked">
          <input type="hidden" name="_csrf" value={clear.csrf} />
          <input type="hidden" name="_action" value={clear.token} />
          <label>
            Called out more than
            <select name="hours">
              {CLEAR_AGES.map((age) => (
                <option value={String(age.hours)} selected={age.hours === 24}>
                  {age.label} ago
                </option>
              ))}
            </select>
          </label>
          <button class="btn ghost" type="submit" disabled={clear.waiting === 0 ? true : undefined}>
            Clear them
          </button>
        </form>
      </section>
    ) : null}
    <h2>Called out lately</h2>
    {runs.length === 0 ? (
      <Empty>Nothing yet.</Empty>
    ) : (
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Job</th>
              <th>Why</th>
              <th>When</th>
              <th>What happened</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => (
              <tr>
                <td class="mono">#{run.id}</td>
                <td>
                  {titles.get(run.taskId) ?? (
                    <span class="muted">a removed job</span>
                  )}
                </td>
                <td class="muted">{run.reason}</td>
                <td>
                  <When ms={run.postedAt} />
                </td>
                <td>
                  {run.doneAt ? (
                    <Tag tone="ok">done</Tag>
                  ) : run.clearedAt ? (
                    <span class="muted">nobody took it · cleared</span>
                  ) : run.claimedBy ? (
                    <Tag tone="warn">taken</Tag>
                  ) : (
                    <span class="muted">nobody took it</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </>
);

/**
 * Which triggers read a given group of fields, as a `data-triggers` value.
 *
 * The served script hides any group whose list doesn't name the chosen
 * trigger, so this table and the one in `types.ts` can't drift: both come from
 * the same `fields` declaration.
 */
function triggersUsing(field: string): string {
  return FARM_TASK_TRIGGERS.filter((trigger) =>
    (FARM_TASK_TRIGGER_META[trigger].fields as readonly string[]).includes(field),
  ).join(" ");
}

/**
 * One choice in a pick-list, as a chip.
 *
 * The tickbox itself is moved out of sight rather than replaced, so the whole
 * thing stays a real checkbox: reachable by tab, toggled by space, and posted
 * by the form exactly as before. Only its appearance is ours.
 *
 * `hiddenZero` writes the companion zero an unticked box needs — a checkbox
 * that isn't ticked sends nothing at all, which the parser would otherwise read
 * as "leave it alone" rather than "off".
 */
const Chip: FC<{
  name: string;
  value: string;
  checked: boolean;
  label?: string;
  solo?: boolean;
  hiddenZero?: boolean;
}> = ({ name, value, checked, label, solo, hiddenZero }) => (
  <>
    {hiddenZero ? <input type="hidden" name={name} value="0" /> : null}
    <label class={solo ? "chip solo" : "chip"}>
      <input type="checkbox" name={name} value={value} checked={checked} />
      <span class="mark" aria-hidden="true" />
      <span>{label ?? value}</span>
    </label>
  </>
);

export const JobForm: FC<{
  task: FarmTaskRow | null;
  positions: readonly string[];
  agencies: string[];
  categories: string[];
  csrf: string;
  token: string;
  /** What was typed last time, when the last time was a refusal. */
  draft?: Draft | null;
}> = ({ task, positions, agencies, categories, csrf, token, draft }) => {
  const action = task ? `/farm/${task.id}` : "/farm/new";

  /*
   * A refused save fills the form from what was typed rather than from the
   * job. Tick-boxes need the same treatment and one extra thought: a row of
   * them that posts nothing means every box was cleared, which is an answer
   * rather than a silence — so once there is a draft at all, the boxes follow
   * it even where the row is missing.
   */
  const kept = valuesFor(draft, action);
  const refused = isDraft(kept);
  const was = (field: string, fallback: string) => text(kept, field) ?? fallback;
  const ticked = (field: string, value: string, fallback: boolean) =>
    refused ? list(kept, field).includes(value) : fallback;

  const trigger = was("trigger", task?.trigger ?? "chance");

  // Named seasons tick their own box; anything else fills the date pair. Only
  // the first odd range survives, which is all the two boxes can hold.
  const chosenSeasons: string[] = [];
  let custom: SeasonRange | null = null;

  for (const range of task?.seasons ?? []) {
    const preset = matchSeasonPreset(range);
    if (preset) chosenSeasons.push(preset);
    else custom ??= range;
  }

  return (
    <section class="manage">
      <h2>{task ? "Edit this job" : "Write a new job"}</h2>
      <form method="post" action={action} id="job-form" class="stacked" data-trigger-form>
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={token} />

        <fieldset>
          <legend>The job</legend>

          <label>
            Title
            <input
              type="text"
              name="title"
              required
              autocomplete="off"
              maxlength={120}
              value={was("title", task?.title ?? "")}
              placeholder="The east polytunnel needs watering"
            />
          </label>

          <label>
            What needs doing
            <textarea name="body" rows={5} maxlength={3000} required autocomplete="off">
              {was("body", task?.body ?? "")}
            </textarea>
            <span class="muted">
              Write it as a prompt somebody can roleplay, not as a ticket.
            </span>
          </label>

          <label>
            Area of the farm
            <input
              type="text"
              name="category"
              autocomplete="off"
              maxlength={60}
              list="job-categories"
              value={was("category", task?.category ?? "")}
              placeholder="Apple Field"
            />
            <span class="muted">Groups the list. Invent whatever areas suit.</span>
          </label>
          <datalist id="job-categories">
            {categories.map((category) => (
              <option value={category} />
            ))}
          </datalist>

          <label>
            Where
            <input
              type="text"
              name="location"
              autocomplete="off"
              maxlength={100}
              value={was("location", task?.location ?? "")}
            />
          </label>

          <label>
            Pays ($) <span class="muted">(once proof is approved; 0 is unpaid, and marked done with a press)</span>
            <input
              type="text"
              name="pay"
              autocomplete="off"
              inputmode="numeric"
              value={was("pay", String(task?.pay ?? 0))}
            />
          </label>

          <label>
            Urgency
            <select name="urgency">
              {FARM_TASK_URGENCIES.map((urgency) => (
                <option
                  value={urgency}
                  selected={urgency === was("urgency", task?.urgency ?? "routine")}
                >
                  {FARM_TASK_URGENCY_META[urgency].emoji}{" "}
                  {FARM_TASK_URGENCY_META[urgency].label}
                </option>
              ))}
            </select>
          </label>
        </fieldset>

        <fieldset>
          <legend>Who it's put to</legend>

          <div class="ticks">
            {positions.map((position) => (
              <Chip
                name="positions"
                value={position}
                checked={ticked(
                  "positions",
                  position,
                  task?.positions.includes(position) ?? false,
                )}
              />
            ))}
          </div>
          <span class="muted">
            Resolved through the position mapping, the same one that grants
            these roles on acceptance. Tick nothing to fall back to the default
            ping roles.
          </span>

          {agencies.length === 0 ? null : (
            <>
              <div class="ticks">
                {agencies.map((agency) => (
                  <Chip
                    name="agencies"
                    value={agency}
                    checked={ticked(
                      "agencies",
                      agency,
                      task?.agencies.includes(agency) ?? false,
                    )}
                  />
                ))}
              </div>
              <span class="muted">
                Partner organisations. They can be called on for a job, but
                anything they do for it is theirs to pay for, not ours.
              </span>
            </>
          )}

          <label>
            As
            <select name="assignment">
              <option
                value="anyone"
                selected={was("assignment", task?.assignment ?? "anyone") === "anyone"}
              >
                An open call to everyone named
              </option>
              <option
                value="random"
                selected={was("assignment", task?.assignment ?? "anyone") === "random"}
              >
                One person, picked at random from the roster
              </option>
            </select>
          </label>
        </fieldset>

        <fieldset>
          <legend>When it comes up</legend>

          <label>
            What brings it up
            <select name="trigger">
              {FARM_TASK_TRIGGERS.map((option) => (
                <option value={option} selected={option === trigger}>
                  {FARM_TASK_TRIGGER_META[option].label} —{" "}
                  {FARM_TASK_TRIGGER_META[option].summary}
                </option>
              ))}
            </select>
          </label>

          <div data-triggers={triggersUsing("chance")}>
            <label>
              Chance of it coming up in any given hour
              <input
                type="text"
                name="chance_percent"
                autocomplete="off"
                inputmode="numeric"
                value={was("chance_percent", String(task?.chancePercent ?? 15))}
              />
            </label>
          </div>

          <div data-triggers={triggersUsing("time")}>
            <label>
              Time of day, as HH:MM in UTC
              <input
                type="text"
                name="daily_at"
                autocomplete="off"
                placeholder="09:00"
                value={was(
                  "daily_at",
                  task?.dailyMinute === null || task?.dailyMinute === undefined
                    ? ""
                    : formatMinuteOfDay(task.dailyMinute),
                )}
              />
            </label>
          </div>

          <div data-triggers={triggersUsing("monthDay")}>
            <label>
              Day of the month, 1 to 28
              <input
                type="text"
                name="month_day"
                autocomplete="off"
                inputmode="numeric"
                placeholder="1"
                value={was(
                  "month_day",
                  task?.monthDay === null || task?.monthDay === undefined
                    ? ""
                    : String(task.monthDay),
                )}
              />
              <span class="muted">
                Capped at 28 so no month skips it.
              </span>
            </label>
          </div>

          <div data-triggers={triggersUsing("interval")}>
            <label>
              Minutes between one and the next
              <input
                type="text"
                name="interval_minutes"
                autocomplete="off"
                inputmode="numeric"
                placeholder="360"
                value={was(
                  "interval_minutes",
                  task?.intervalMinutes === null || task?.intervalMinutes === undefined
                    ? ""
                    : String(task.intervalMinutes),
                )}
              />
            </label>
          </div>

          <div data-triggers={triggersUsing("weekdays")}>
            <fieldset>
              <legend>Days</legend>
              <div class="ticks">
                {WEEKDAY_NAMES.map((name, day) => (
                  <Chip
                    name="weekdays"
                    value={String(day)}
                    label={name}
                    checked={ticked(
                      "weekdays",
                      String(day),
                      task ? task.weekdays.includes(day) : true,
                    )}
                  />
                ))}
              </div>
            </fieldset>
          </div>

          <div data-triggers={triggersUsing("window")}>
            <label>
              Earliest it may come up, HH:MM UTC
              <input
                type="text"
                name="active_from"
                autocomplete="off"
                placeholder="00:00"
                value={was("active_from", formatMinuteOfDay(task?.activeFrom ?? 0))}
              />
            </label>

            <label>
              Latest, HH:MM UTC. The same as the earliest means any time
              <input
                type="text"
                name="active_until"
                autocomplete="off"
                placeholder="00:00"
                value={was("active_until", formatMinuteOfDay(task?.activeUntil ?? 0))}
              />
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend>Time of year</legend>

          <div class="ticks">
            {Object.entries(SEASON_PRESETS).map(([key, preset]) => (
              <Chip
                name="seasons"
                value={key}
                label={preset.label}
                checked={ticked("seasons", key, chosenSeasons.includes(key))}
              />
            ))}
            <Chip
              name="seasons"
              value="custom"
              label="Between two dates"
              checked={ticked("seasons", "custom", custom !== null)}
            />
          </div>
          <span class="muted">
            Tick as many as apply — pruning is spring and summer. Tick nothing
            for all year. Checked before anything else, so a harvest job set to
            run daily stays quiet the rest of the year without being paused by
            hand.
          </span>

          <div data-season="custom">
            <label>
              From, as DD/MMM — or MM/DD
              <input
                type="text"
                name="season_from"
                autocomplete="off"
                placeholder="20/AUG"
                value={was("season_from", custom ? formatSeasonBound(custom.from) : "")}
              />
            </label>
            <label>
              To, the same way. Running backwards wraps the year end
              <input
                type="text"
                name="season_until"
                autocomplete="off"
                placeholder="31/OCT"
                value={was("season_until", custom ? formatSeasonBound(custom.until) : "")}
              />
            </label>
          </div>
        </fieldset>

        <details>
          <summary>Finer control</summary>

          <label>
            Not again for, in minutes
            <input
              type="text"
              name="cooldown_minutes"
              autocomplete="off"
              inputmode="numeric"
              value={was("cooldown_minutes", String(task?.cooldownMinutes ?? 720))}
            />
          </label>

          <label>
            Weight, against other chance jobs
            <input
              type="text"
              name="weight"
              autocomplete="off"
              inputmode="numeric"
              value={was("weight", String(task?.weight ?? 1))}
            />
          </label>

          <Chip
            name="claimable"
            value="1"
            label="Carry a button to take it on"
            checked={ticked("claimable", "1", task ? task.claimable === 1 : true)}
            solo
            hiddenZero
          />

          <Chip
            name="enabled"
            value="1"
            label="Live. Untick to pause it without deleting it"
            checked={ticked("enabled", "1", task ? task.enabled === 1 : true)}
            solo
            hiddenZero
          />
        </details>

        <button class="btn" type="submit">
          {task ? "Save" : "Add it"}
        </button>{" "}
        <a class="btn ghost" href={task ? `/farm/${task.id}` : "/farm"}>
          Cancel
        </a>
      </form>
    </section>
  );
};

/** Calling one out by hand, and getting rid of it. */
export const JobActions: FC<{
  task: FarmTaskRow;
  csrf: string;
  fireToken: string;
  removeToken: string;
  channelSet: boolean;
}> = ({ task, csrf, fireToken, removeToken, channelSet }) => (
  <section class="manage">
    <h2>Call it out</h2>

    {channelSet ? (
      <form method="post" action={`/farm/${task.id}/fire`}>
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={fireToken} />
        <p class="muted">
          Posts it now, whatever its trigger says. The season, the window, the
          cooldown and the daily limit are all ignored — you asked for it.
        </p>
        <button class="btn" type="submit">
          Post it now
        </button>{" "}
        <a class="btn ghost" href={`/farm/${task.id}/edit`}>
          Edit
        </a>
      </form>
    ) : (
      <p class="muted">
        No jobs channel is set, so there's nowhere to post it.{" "}
        <a href="/settings/farm">Set one</a>.
      </p>
    )}

    <details>
      <summary>Delete this job</summary>
      <form method="post" action={`/farm/${task.id}/remove`}>
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="_action" value={removeToken} />
        <p class="muted">
          Gone for good. Jobs already called out stay where they are; only the
          template goes.
        </p>
        <label>
          Type the title to confirm: {task.title}
          <input type="text" name="confirm" required autocomplete="off" />
        </label>
        <button class="btn ghost" type="submit">
          Delete it
        </button>
      </form>
    </details>
  </section>
);

export const JobDetail: FC<{
  task: FarmTaskRow;
  runs: FarmTaskRunRow[];
}> = ({ task, runs }) => {
  const meta = FARM_TASK_URGENCY_META[task.urgency];
  const taken = runs.filter((run) => run.claimedBy !== null).length;
  const done = runs.filter((run) => run.doneAt !== null).length;
  const window = describeWindow(task);

  return (
    <>
      <h1>
        {meta.emoji} {task.title}
      </h1>
      <p class="sub">
        <Tag tone={task.enabled === 1 ? "ok" : undefined}>
          {task.enabled === 1 ? "live" : "paused"}
        </Tag>{" "}
        {task.enabled === 1 && isDormant(task) ? (
          <>
            <Tag tone="warn">out of season</Tag>{" "}
          </>
        ) : null}
        · {describeTrigger(task)} · {describeSeason(task)}
        {window ? ` · ${window}` : ""} · called out {task.fireCount}×, taken{" "}
        {taken}×, finished {done}×
      </p>

      {task.category ? (
        <p class="sub">
          {task.category}
          {task.location ? ` · ${task.location}` : ""}
        </p>
      ) : null}

      <p class="prewrap">{task.body}</p>
    </>
  );
};
