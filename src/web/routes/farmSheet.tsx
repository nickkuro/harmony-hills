import type { FC } from "hono/jsx";
import {
  FARM_TASK_TRIGGERS,
  FARM_TASK_TRIGGER_META,
  FARM_TASK_URGENCIES,
  FARM_TASK_URGENCY_META,
  type FarmTaskRow,
} from "../../types.js";
import { minuteToClock, type SheetRow } from "../../ops/farmTasks.js";
import { Empty } from "../layout.js";

/**
 * Every job in one sheet, a row each, edited in place and saved together:
 * the way a shop owner edits a page of products at once. The everyday fields
 * only; seasons, days of the week and the wording stay on each job's own page,
 * one click away from its row.
 *
 * Works as a plain form. With scripting on, changed cells are marked, the save
 * bar counts them, Enter and the arrow keys move down and up a column, columns
 * can be hidden, and leaving with unsaved changes asks first.
 *
 * Fill: tick rows, pick a column and a value, and every ticked row gets it,
 * marked as a change to save with the rest. Done in the page with scripting
 * on; without it, the Fill button sends the sheet back filled, saving nothing.
 */

export type SheetColumn = "area" | "where" | "urgency" | "pay" | "trigger" | "chance" | "at" | "every" | "cooldown" | "weight" | "takeable" | "live";

export const SHEET_COLUMNS: { key: SheetColumn; label: string; hint?: string; numeric?: boolean }[] = [
  { key: "area", label: "Area" },
  { key: "where", label: "Where" },
  { key: "urgency", label: "Urgency" },
  { key: "pay", label: "Pays ($)", numeric: true },
  { key: "trigger", label: "Comes up" },
  { key: "chance", label: "Chance %", hint: "For jobs that come up by chance: the chance in any hour", numeric: true },
  { key: "at", label: "At (UTC)", hint: "For daily, weekly and monthly jobs" },
  { key: "every", label: "Every (min)", hint: "For jobs on an interval", numeric: true },
  { key: "cooldown", label: "Cooldown (min)", numeric: true },
  { key: "weight", label: "Weight", numeric: true },
  { key: "takeable", label: "Takeable" },
  { key: "live", label: "Live" },
];

/** A row as it stands, in the same shape as one typed back. */
export function sheetRowOf(task: FarmTaskRow): SheetRow {
  return {
    id: task.id,
    rev: task.updatedAt,
    title: task.title,
    category: task.category ?? "",
    location: task.location ?? "",
    urgency: task.urgency,
    pay: String(task.pay),
    trigger: task.trigger,
    chance: String(task.chancePercent),
    at: task.dailyMinute === null ? "" : minuteToClock(task.dailyMinute),
    every: task.intervalMinutes === null ? "" : String(task.intervalMinutes),
    cooldown: String(task.cooldownMinutes),
    weight: String(task.weight),
    claimable: task.claimable === 1,
    enabled: task.enabled === 1,
  };
}

const Text: FC<{ id: number; field: string; value: string; was: string; label: string; inputmode?: "numeric" | "decimal"; list?: string; type?: string; required?: boolean }> = ({
  id,
  field,
  value,
  was,
  label,
  inputmode,
  list,
  type = "text",
  required,
}) => (
  <input
    type={type}
    name={`r${id}_${field}`}
    value={value}
    data-was={was}
    aria-label={label}
    autocomplete="off"
    inputmode={inputmode}
    list={list}
    required={required ? true : undefined}
    class={value !== was ? "changed" : undefined}
  />
);

const Pick: FC<{ id: number; field: string; value: string; was: string; label: string; options: { value: string; label: string }[] }> = ({
  id,
  field,
  value,
  was,
  label,
  options,
}) => (
  <select name={`r${id}_${field}`} data-was={was} aria-label={label} class={value !== was ? "changed" : undefined}>
    {options.map((option) => (
      <option value={option.value} selected={option.value === value ? true : undefined}>
        {option.label}
      </option>
    ))}
  </select>
);

const Tick: FC<{ id: number; field: string; value: boolean; was: boolean; label: string }> = ({ id, field, value, was, label }) => (
  <>
    <input type="hidden" name={`r${id}_${field}`} value="0" />
    <input
      type="checkbox"
      name={`r${id}_${field}`}
      value="1"
      checked={value ? true : undefined}
      data-was={was ? "1" : "0"}
      aria-label={label}
      class={value !== was ? "changed" : undefined}
    />
  </>
);

const YES_NO = [
  { value: "1", label: "Yes" },
  { value: "0", label: "No" },
];

/** What each column's fill can be, where it's a pick rather than typing. */
const FILL_CHOICES: Partial<Record<SheetColumn, { value: string; label: string }[]>> = {};

const URGENCY_OPTIONS = FARM_TASK_URGENCIES.map((key) => ({ value: key, label: FARM_TASK_URGENCY_META[key].label }));
const TRIGGER_OPTIONS = FARM_TASK_TRIGGERS.map((key) => ({ value: key, label: FARM_TASK_TRIGGER_META[key].label }));
FILL_CHOICES.urgency = URGENCY_OPTIONS;
FILL_CHOICES.trigger = TRIGGER_OPTIONS;
FILL_CHOICES.takeable = YES_NO;
FILL_CHOICES.live = YES_NO;

/** The fill tool, in the save bar: works as a button that sends the sheet back filled. */
const FillBar: FC<{ fill?: SheetFill }> = ({ fill }) => (
  <div class="sheet-fill" data-sheet-fill>
    <label for="sheet-fill-column">Fill</label>
    <select id="sheet-fill-column" name="fill_column" aria-label="The column to fill">
      {SHEET_COLUMNS.map((column) => (
        <option value={column.key} selected={fill?.column === column.key ? true : undefined}>
          {column.label}
        </option>
      ))}
    </select>
    <span>with</span>
    <input
      type="text"
      name="fill_value"
      value={fill?.value ?? ""}
      placeholder="A value"
      aria-label="The value to fill in"
      autocomplete="off"
      data-fill-text
    />
    {Object.entries(FILL_CHOICES).map(([column, options]) => (
      <select data-fill-choice={column} aria-label="The value to fill in" hidden>
        {options!.map((option) => (
          <option value={option.value}>{option.label}</option>
        ))}
      </select>
    ))}
    <button class="btn ghost small" type="submit" name="fill" value="1" formnovalidate data-fill-go>
      Fill ticked rows
    </button>
    <span class={fill?.error ? "sheet-fill-note bad" : "sheet-fill-note"} data-fill-note role="status">
      {fill?.error ?? fill?.note ?? ""}
    </span>
  </div>
);

/** The fill as last asked for, and how it went, when the sheet comes back from it. */
export interface SheetFill {
  column: string;
  value: string;
  note?: string;
  error?: string;
}

export const FarmSheet: FC<{
  tasks: FarmTaskRow[];
  areas: string[];
  filter: { area: string; query: string };
  csrf: string;
  token: string;
  /** What was typed, when a save was refused, by job. */
  typed?: Map<number, SheetRow>;
  rowErrors?: Record<number, string>;
  /** Jobs in the catalogue at all, filtered or not. */
  total: number;
  /** Rows ticked for filling, kept when the sheet comes back. */
  picked?: Set<number>;
  fill?: SheetFill;
}> = ({ tasks, areas, filter, csrf, token, typed, rowErrors = {}, total, picked, fill }) => {
  const errors = Object.keys(rowErrors).length;
  return (
    <div class="farm-sheet">
      <p class="desk-back">
        <a href="/farm">← Farm jobs</a>
      </p>
      <h1>Edit jobs in a sheet</h1>
      <p class="sub">
        Every job on one page, a row each. Change as many cells as you like and save them together; nothing is saved
        until you press Save. Seasons, days of the week and the wording are on each job's own page.
      </p>

      <form method="get" action="/farm/sheet" class="sheet-filter">
        <label>
          Area
          <select name="area">
            <option value="">Every area</option>
            {areas.map((area) => (
              <option value={area} selected={filter.area === area ? true : undefined}>
                {area}
              </option>
            ))}
          </select>
        </label>
        <label>
          Search
          <input type="search" name="q" value={filter.query} placeholder="A job's name" autocomplete="off" />
        </label>
        <button class="btn ghost small" type="submit">
          Show
        </button>
        {filter.area || filter.query ? (
          <a class="btn ghost small" href="/farm/sheet">
            Show all
          </a>
        ) : null}
        <span class="muted small">
          {tasks.length === total ? `${total} jobs` : `${tasks.length} of ${total} jobs`}
        </span>
        <details class="sheet-cols" data-sheet-cols hidden>
          <summary>Columns</summary>
          <div>
            {SHEET_COLUMNS.map((column) => (
              <label class="inline">
                <input type="checkbox" value={column.key} checked /> {column.label}
              </label>
            ))}
          </div>
        </details>
      </form>

      {errors > 0 ? (
        <div class="callout warn" role="alert">
          Nothing was saved: {errors === 1 ? "one row needs" : `${errors} rows need`} another look. They're marked below,
          with what you typed kept.
        </div>
      ) : null}

      {tasks.length === 0 ? (
        <Empty>No jobs match that.</Empty>
      ) : (
        <form method="post" action="/farm/sheet" data-sheet>
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="_action" value={token} />
          <input type="hidden" name="back" value={`/farm/sheet${filter.area || filter.query ? `?${new URLSearchParams({ ...(filter.area ? { area: filter.area } : {}), ...(filter.query ? { q: filter.query } : {}) })}` : ""}`} />
          <datalist id="sheet-areas">
            {areas.map((area) => (
              <option value={area} />
            ))}
          </datalist>
          <div class="sheet-scroll">
            <table class="sheet">
              <thead>
                <tr>
                  <th class="sheet-title">
                    <label class="sheet-all" hidden data-sheet-all>
                      <input type="checkbox" aria-label="Tick every row" />
                    </label>
                    Job
                  </th>
                  {SHEET_COLUMNS.map((column) => (
                    <th data-col={column.key} title={column.hint} class={column.numeric ? "num" : undefined}>
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tasks.map((task) => {
                  const was = sheetRowOf(task);
                  const now = typed?.get(task.id) ?? was;
                  const error = rowErrors[task.id];
                  const id = task.id;
                  return (
                    <>
                      <tr class={error ? "sheet-row has-error" : "sheet-row"} data-row={String(id)}>
                        <td class="sheet-title">
                          <input type="hidden" name="rows" value={String(id)} />
                          <input type="hidden" name={`r${id}_rev`} value={String(now.rev)} />
                          <div class="sheet-title-in">
                            <input
                              type="checkbox"
                              class="sheet-pick"
                              name="pick"
                              value={String(id)}
                              checked={picked?.has(id) ? true : undefined}
                              aria-label={`Tick job #${id} to fill`}
                            />
                            <span class="sheet-id">
                              <a href={`/farm/${id}`} title="Its own page: seasons, days and wording">
                                #{id}
                              </a>
                            </span>
                            <Text id={id} field="title" value={now.title} was={was.title} label={`Job #${id}'s name`} required />
                          </div>
                        </td>
                        <td data-col="area">
                          <Text id={id} field="category" value={now.category} was={was.category} label="Area" list="sheet-areas" />
                        </td>
                        <td data-col="where">
                          <Text id={id} field="location" value={now.location} was={was.location} label="Where" />
                        </td>
                        <td data-col="urgency">
                          <Pick id={id} field="urgency" value={now.urgency} was={was.urgency} label="Urgency" options={URGENCY_OPTIONS} />
                        </td>
                        <td data-col="pay">
                          <Text id={id} field="pay" value={now.pay} was={was.pay} label="Pays" inputmode="numeric" />
                        </td>
                        <td data-col="trigger">
                          <Pick id={id} field="trigger" value={now.trigger} was={was.trigger} label="Comes up" options={TRIGGER_OPTIONS} />
                        </td>
                        <td data-col="chance">
                          <Text id={id} field="chance" value={now.chance} was={was.chance} label="Chance %" inputmode="numeric" />
                        </td>
                        <td data-col="at">
                          <Text id={id} field="at" value={now.at} was={was.at} label="At (UTC)" type="time" />
                        </td>
                        <td data-col="every">
                          <Text id={id} field="every" value={now.every} was={was.every} label="Every (minutes)" inputmode="numeric" />
                        </td>
                        <td data-col="cooldown">
                          <Text id={id} field="cooldown" value={now.cooldown} was={was.cooldown} label="Cooldown (minutes)" inputmode="numeric" />
                        </td>
                        <td data-col="weight">
                          <Text id={id} field="weight" value={now.weight} was={was.weight} label="Weight" inputmode="numeric" />
                        </td>
                        <td data-col="takeable" class="sheet-tick">
                          <Tick id={id} field="claimable" value={now.claimable} was={was.claimable} label="Takeable" />
                        </td>
                        <td data-col="live" class="sheet-tick">
                          <Tick id={id} field="enabled" value={now.enabled} was={was.enabled} label="Live" />
                        </td>
                      </tr>
                      {error ? (
                        <tr class="sheet-error">
                          <td colspan={SHEET_COLUMNS.length + 1}>⚠️ #{id}: {error}</td>
                        </tr>
                      ) : null}
                    </>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div class="sheet-bar">
            <span class="muted small" data-sheet-count>
              Change any cell, then save.
            </span>
            <a class="btn ghost" href={`/farm/sheet${filter.area || filter.query ? `?${new URLSearchParams({ ...(filter.area ? { area: filter.area } : {}), ...(filter.query ? { q: filter.query } : {}) })}` : ""}`}>
              Discard changes
            </a>
            <button class="btn" type="submit" data-sheet-save>
              Save
            </button>
            {/* After Save, so Enter in a cell still saves; the stylesheet puts it first. */}
            <FillBar fill={fill} />
          </div>
        </form>
      )}
    </div>
  );
};
