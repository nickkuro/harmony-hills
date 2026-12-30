import type { FC, PropsWithChildren } from "hono/jsx";
import {
  formatValue,
  SECTIONS,
  SECTION_GROUPS,
  type Field,
  type Section,
} from "../configFields.js";
import type { Choice } from "../guildChoices.js";
import { valuesFor, type Draft } from "../drafts.js";
import { FEATURES, FEATURE_META } from "../../permissions.js";
import { hireablePostings } from "../../positions.js";
import type { GuildConfig } from "../../types.js";

/** The settings pages, behind the `config` feature. */

/**
 * Every section, as a menu down the side of the page, under its group.
 *
 * On every settings page, so setting one thing up and then the next is a click
 * down the list rather than a trip back to an index. Positions sits first, on
 * its own: it's the dashboard's alone, and the one most visited.
 */
const SettingsSide: FC<{ current: string }> = ({ current }) => (
  <nav class="settings-side" aria-label="Settings">
    <p class="settings-side-head">Settings</p>
    <a href="/settings/positions" aria-current={current === "positions" ? "page" : undefined}>
      Positions
    </a>
    {SECTION_GROUPS.map((group) => {
      // A section with a home of its own is reached from there instead.
      const sections = SECTIONS.filter((section) => section.group === group && !section.home);
      if (sections.length === 0) return null;
      return (
        <div class="settings-group">
          <p class="settings-group-head">{group}</p>
          {sections.map((section) => (
            <a
              href={`/settings/${section.slug}`}
              title={section.blurb}
              aria-current={section.slug === current ? "page" : undefined}
            >
              {section.title}
            </a>
          ))}
        </div>
      );
    })}
    <p class="settings-side-note muted">
      Purging the server's data isn't here and won't be: it stays behind <span class="mono">/appconfig purge</span>,
      with a typed confirmation in Discord.
    </p>
  </nav>
);

/** A settings page: the menu down the side, and the page itself beside it. */
export const SettingsLayout: FC<PropsWithChildren<{ current: string }>> = ({ current, children }) => (
  <div class="settings-layout">
    <SettingsSide current={current} />
    <div class="settings-main">{children}</div>
  </div>
);

/**
 * A channel or role picked from the server, rather than typed as a number.
 *
 * The value already stored is always an option even when it is not in the
 * list: a channel the bot has lost sight of would otherwise be silently
 * dropped by the act of saving anything else on the page. It is marked as
 * unknown rather than shown as a name it no longer has.
 */
const Picker: FC<{ field: Field; value: string; choices: Choice[] }> = ({
  field,
  value,
  choices,
}) => {
  const groups = [...new Set(choices.map((choice) => choice.group ?? ""))];
  const missing = value && !choices.some((choice) => choice.id === value);

  return (
    <select name={field.key}>
      <option value="">— none —</option>
      {missing ? (
        <option value={value} selected>
          Not in this server any more ({value})
        </option>
      ) : null}
      {groups.map((group) => {
        const within = choices.filter((choice) => (choice.group ?? "") === group);
        const options = within.map((choice) => (
          <option value={choice.id} selected={choice.id === value}>
            {choice.label}
          </option>
        ));

        return group ? <optgroup label={group}>{options}</optgroup> : <>{options}</>;
      })}
    </select>
  );
};

/**
 * The roles for a list field, as tick boxes.
 *
 * The empty hidden value is what lets the last tick be taken off: an unticked
 * box sends nothing at all, so a list emptied entirely would otherwise read as
 * "leave it alone" and the roles would come straight back.
 */
const RolePicks: FC<{ field: Field; value: string; choices: Choice[] }> = ({
  field,
  value,
  choices,
}) => {
  const held = new Set(value.split(/\s+/).filter(Boolean));
  const unknown = [...held].filter((id) => !choices.some((c) => c.id === id));

  return (
    <div class="picks">
      <input type="hidden" name={field.key} value="" />
      {choices.map((choice) => (
        <label class="chip">
          <input
            type="checkbox"
            name={field.key}
            value={choice.id}
            checked={held.has(choice.id)}
          />
          <span class="mark" aria-hidden="true" />
          <span>{choice.label}</span>
        </label>
      ))}
      {/* Kept rather than quietly dropped, same as the single picker above. */}
      {unknown.map((id) => (
        <label class="chip">
          <input type="checkbox" name={field.key} value={id} checked />
          <span class="mark" aria-hidden="true" />
          <span class="muted">Gone ({id})</span>
        </label>
      ))}
    </div>
  );
};

/** Reads a stored map back out of the text the formatter wrote. */
function readMap(value: string): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();

  for (const line of value.split(/\r?\n/)) {
    const at = line.indexOf(":");
    if (at < 0) continue;

    const name = line.slice(0, at).trim();
    if (!name) continue;

    map.set(
      name,
      new Set(line.slice(at + 1).split(/[\s,]+/).map((one) => one.trim()).filter(Boolean)),
    );
  }

  return map;
}

/**
 * A map, as a row per name with the answers to tick.
 *
 * The thing this replaced asked for `personnel: 123, 456` in a text box, which
 * is a config file with a label on it: you had to know the section's internal
 * name, know the role's number, and get the punctuation right, and nothing
 * told you when you hadn't. Everything on this page is a known list — the
 * sections of the dashboard, the jobs on the roster, the roles in the server —
 * so none of it should ever have needed typing.
 *
 * Every row is always shown, ticked or not, so the page reads as the whole
 * question rather than as the part of it somebody has answered so far.
 */
const Grid: FC<{
  field: Field;
  value: string;
  rows: { key: string; label: string; note?: string }[];
  options: Choice[];
}> = ({ field, value, rows, options }) => {
  const held = readMap(value);

  return (
    <div class="grid-rows">
      {/* Lets the last tick in the whole grid come off, exactly as it does for
          a list of roles: with none ticked, nothing else would be sent. */}
      <input type="hidden" name={field.key} value="" />

      {rows.map((row) => {
        const ticked = held.get(row.key) ?? new Set<string>();
        const strays = [...ticked].filter(
          (id) => !options.some((option) => option.id === id),
        );

        return (
          <div class="grid-row">
            <div class="grid-name">
              {row.label}
              {row.note ? <span class="muted tiny">{row.note}</span> : null}
            </div>

            <div class="picks">
              {options.map((option) => (
                <label class="chip">
                  <input
                    type="checkbox"
                    name={field.key}
                    value={`${row.key}: ${option.id}`}
                    checked={ticked.has(option.id)}
                  />
                  <span class="mark" aria-hidden="true" />
                  <span>{option.label}</span>
                </label>
              ))}

              {/* Something set before that no longer matches anything here.
                  Kept so saving the page cannot quietly throw it away. */}
              {strays.map((id) => (
                <label class="chip">
                  <input
                    type="checkbox"
                    name={field.key}
                    value={`${row.key}: ${id}`}
                    checked
                  />
                  <span class="mark" aria-hidden="true" />
                  <span class="muted">Gone ({id})</span>
                </label>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
};

/** The rows a grid draws: the sections of the dashboard. */
function rowsFor(
  field: Field,
): { key: string; label: string; note?: string }[] {
  if (field.rows === "features") {
    return FEATURES.map((feature) => ({
      key: feature,
      label: FEATURE_META[feature].label,
      note: FEATURE_META[feature].description,
    }));
  }

  return [];
}

/**
 * The partner organisations, which are the one list nobody can hand us.
 *
 * The rows here are names the organisation invents, so unlike the sections and
 * the jobs there is nothing to draw until somebody says so. That is the only
 * reason this is its own thing: a row carries a hidden marker so it survives
 * having no roles yet, a tick removes it, and the box at the bottom adds one.
 *
 * Adding is deliberately two steps — name it, save, then say who its people
 * are. A name that does not exist yet has nothing to tick roles against, and
 * inventing a way to do both at once would cost more in confusion than the
 * second click is worth.
 */
const Agencies: FC<{ field: Field; value: string; choices: Choice[] }> = ({
  field,
  value,
  choices,
}) => {
  const held = readMap(value);

  return (
    <div class="grid-rows">
      <input type="hidden" name={field.key} value="" />

      {held.size === 0 ? (
        <p class="muted">
          None yet. Name one below, save, and its roles can be ticked here.
        </p>
      ) : null}

      {[...held.entries()].map(([name, ticked]) => {
        const strays = [...ticked].filter(
          (id) => !choices.some((choice) => choice.id === id),
        );

        return (
          <div class="grid-row">
            <div class="grid-name">
              {name}
              {/* Keeps the row alive across a save while it holds no roles. */}
              <input type="hidden" name={field.key} value={name} />
              <label class="chip remove">
                <input type="checkbox" name={field.key} value={`-${name}`} />
                <span class="mark" aria-hidden="true" />
                <span>Remove</span>
              </label>
            </div>

            <div class="picks">
              {choices.map((choice) => (
                <label class="chip">
                  <input
                    type="checkbox"
                    name={field.key}
                    value={`${name}: ${choice.id}`}
                    checked={ticked.has(choice.id)}
                  />
                  <span class="mark" aria-hidden="true" />
                  <span>{choice.label}</span>
                </label>
              ))}
              {strays.map((id) => (
                <label class="chip">
                  <input type="checkbox" name={field.key} value={`${name}: ${id}`} checked />
                  <span class="mark" aria-hidden="true" />
                  <span class="muted">Gone ({id})</span>
                </label>
              ))}
            </div>
          </div>
        );
      })}

      <div class="grid-row add">
        <div class="grid-name">Add an organisation</div>
        <div>
          <input
            type="text"
            name={field.key}
            value=""
            autocomplete="off"
            placeholder="SANFIRE"
            maxlength={60}
          />
          <span class="muted tiny">
            Its name as you want it written on a job. Save, then tick the roles
            its people hold.
          </span>
        </div>
      </div>
    </div>
  );
};

const Input: FC<{ field: Field; value: string; choices: Choice[]; postings: string[] }> = ({
  field,
  value,
  choices,
  postings,
}) => {
  if (field.kind === "agencygrid" && choices.length > 0) {
    return <Agencies field={field} value={value} choices={choices} />;
  }

  if (field.kind === "rolegrid" && choices.length > 0) {
    return (
      <Grid field={field} value={value} rows={rowsFor(field)} options={choices} />
    );
  }

  if (field.kind === "featuregrid") {
    return (
      <Grid
        field={field}
        value={value}
        rows={rowsFor(field)}
        options={FEATURES.map((feature) => ({
          id: feature,
          label: FEATURE_META[feature].label,
        }))}
      />
    );
  }

  // Only where the server actually had something to offer. A bot still
  // connecting, or one that cannot see the guild, leaves the box it replaced.
  if (field.picks && choices.length > 0) {
    if (field.kind === "snowflake") {
      return <Picker field={field} value={value} choices={choices} />;
    }
    if (field.kind === "snowflakes") {
      return <RolePicks field={field} value={value} choices={choices} />;
    }
  }

  switch (field.kind) {
    case "positionlist": {
      const filled = new Set(value.split("\n"));
      return (
        <div class="picks">
          {/* The empty value is what lets "none filled" arrive at all. */}
          <input type="hidden" name={field.key} value="" />
          {postings.map((position) => (
            <label class="chip">
              <input type="checkbox" name={field.key} value={position} checked={filled.has(position)} />
              <span class="mark" aria-hidden="true" />
              <span>{position}</span>
            </label>
          ))}
        </div>
      );
    }

    case "toggle":
      // A hidden 0 before the checkbox, because an unticked box sends nothing
      // at all and the field would otherwise read as "leave it alone".
      return (
        <>
          <input type="hidden" name={field.key} value="0" />
          <input
            type="checkbox"
            name={field.key}
            value="1"
            checked={value === "1"}
          />
        </>
      );

    case "choice":
      return (
        <select name={field.key}>
          {field.options?.map((option) => (
            <option value={option} selected={option === value}>
              {field.optionLabels?.[option] ?? option}
            </option>
          ))}
        </select>
      );

    case "longtext":
      return (
        <textarea data-markdown name={field.key} rows={4} autocomplete="off">
          {value}
        </textarea>
      );

    case "rolemap":
    case "snowflakes":
    case "numbers":
      return (
        <textarea name={field.key} rows={3} autocomplete="off">
          {value}
        </textarea>
      );

    case "number":
      return (
        <input
          type="text"
          name={field.key}
          value={value}
          autocomplete="off"
          inputmode="numeric"
        />
      );

    default:
      return (
        <input type="text" name={field.key} value={value} autocomplete="off" />
      );
  }
};

/**
 * Whether a field's boxes post one value each, the way the save route reads
 * them. Kept beside the reader rather than inferred, so the two cannot drift.
 */
function isMulti(field: Field): boolean {
  return (
    field.kind === "rolegrid" ||
    field.kind === "featuregrid" ||
    field.kind === "agencygrid" ||
    (field.kind === "snowflakes" && Boolean(field.picks))
  );
}

type SectionProps = {
  section: Section;
  config: GuildConfig;
  csrf: string;
  /** The server's own channels and roles, per field. Empty falls back to text. */
  choices: Map<string, Choice[]>;
  /** What was set last time, when the last time was refused. */
  draft?: Draft | null;
};

/** A settings page in Settings itself: the menu beside, the form. */
export const SettingsSection: FC<SectionProps> = (props) => (
  <SettingsLayout current={props.section.slug}>
    <h1>{props.section.title}</h1>
    <p class="sub">{props.section.blurb}</p>
    <SectionForm {...props} />
  </SettingsLayout>
);

/**
 * A section's form on its own, for Settings or for the page that's its home.
 * It always saves through `/settings/<slug>`, which sends you back to wherever
 * the section lives.
 */
export const SectionForm: FC<SectionProps> = ({ section, config, csrf, choices, draft }) => {
  /*
   * A page here saves a dozen settings at once and refuses all of them if one
   * is wrong, so a bad channel id used to cost every other change on the page.
   * The boxes now come back as they were left.
   */
  const kept = valuesFor(draft, section.home ?? `/settings/${section.slug}`);
  const was = (field: Field): string | undefined => {
    const raw = kept[field.key];
    if (raw === undefined) return undefined;
    if (!Array.isArray(raw)) return raw;
    // A grid holds every ticked value; everything else keeps the last, which
    // is how the save route reads a hidden default followed by a real one.
    return isMulti(field) ? raw.join("\n") : raw.at(-1);
  };

  return (
    <section class="manage">
      {/* Stacked, not the wrapping flex row the small action forms use: a
          field here is a full-width grid, and beside one of those the Save
          button ends up floating in the middle of the page. */}
      <form class="stacked" method="post" action={`/settings/${section.slug}`}>
        <input type="hidden" name="_csrf" value={csrf} />
        {section.fields.map((field) => {
          // A grid is tall enough that a note under it is a note nobody reads
          // until after they have guessed. It goes above the rows instead.
          const early =
            field.kind === "rolegrid" ||
            field.kind === "featuregrid" ||
            field.kind === "agencygrid";
          const hint = field.hint ? <span class="muted">{field.hint}</span> : null;

          return (
            <label>
              {field.label}
              {early ? hint : null}
              <Input
                field={field}
                value={was(field) ?? formatValue(field, config[field.key])}
                choices={choices.get(field.key) ?? []}
                postings={hireablePostings(config)}
              />
              {early ? null : hint}
            </label>
          );
        })}
        <button class="btn" type="submit">
          Save
        </button>
      </form>
    </section>
  );
};
