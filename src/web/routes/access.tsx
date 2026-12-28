import type { FC } from "hono/jsx";
import { FEATURE_META, type Feature, type PermissionMeta } from "../../permissions.js";

/**
 * Who can do what: every permission, which positions hold it and the people
 * in them; and every person, with what they can do. Read only: the
 * Positions page is where it's changed.
 */

export interface AccessPerson {
  recordId: number;
  name: string;
  positions: string[];
}

export interface AccessRow {
  key: string;
  label: string;
  description: string;
  positions: string[];
  people: AccessPerson[];
}

export interface AccessSection {
  key: string;
  label: string;
  description: string;
  rows: AccessRow[];
}

export interface PersonAccess {
  person: AccessPerson;
  /** What they can do, by feature, as labels. */
  features: { feature: Feature; actions: string[] }[];
  powers: string[];
  /** Where each came from, when a second job opened something the position didn't. */
  viaSecond: string[];
}

const People: FC<{ people: AccessPerson[] }> = ({ people }) => {
  if (people.length === 0) return <span class="muted">Nobody yet</span>;
  const shown = people.slice(0, 6);
  const names = shown.map((person, index) => (
    <>
      {index > 0 ? ", " : ""}
      <a href={`/access?person=${person.recordId}`}>{person.name}</a>
    </>
  ));
  return people.length > shown.length ? (
    <details class="access-people">
      <summary>
        {names} and {people.length - shown.length} more
      </summary>
      <p>
        {people.slice(shown.length).map((person, index) => (
          <>
            {index > 0 ? ", " : ""}
            <a href={`/access?person=${person.recordId}`}>{person.name}</a>
          </>
        ))}
      </p>
    </details>
  ) : (
    <span>{names}</span>
  );
};

const Chips: FC<{ names: string[]; empty: string }> = ({ names, empty }) =>
  names.length === 0 ? (
    <span class="muted">{empty}</span>
  ) : (
    <span class="access-chips">
      {names.map((name) => (
        <span class="chip">{name}</span>
      ))}
    </span>
  );

export const AccessPage: FC<{
  sections: AccessSection[];
  people: AccessPerson[];
  chosen: PersonAccess | null;
  /** Feature to show alone, from the filter. */
  only: string;
  strict: boolean;
  canEdit: boolean;
  features: { key: Feature; label: string }[];
}> = ({ sections, people, chosen, only, strict, canEdit, features }) => (
  <div class="access-page">
    <h1>Who can do what</h1>
    <p class="sub">
      What each position opens, and who's in it. A person gets what their position opens, and what a second job opens
      too; rank (the board, management, probation terms, mass editing) comes from the position alone.{" "}
      {canEdit ? (
        <>
          It's changed on the <a href="/settings/positions">Positions</a> page.
        </>
      ) : (
        "It's changed on the Positions page, by whoever holds Configuration."
      )}
    </p>
    <p class="callout small">
      Besides positions: the Discord server's owner can always do everything
      {strict
        ? ". Strict permissions are on, so Manage Server opens only Configuration."
        : ", and so can anybody with Manage Server, as strict permissions are off."}{" "}
      Discord roles open nothing.
    </p>

    <form method="get" action="/access" class="access-filter">
      <label>
        A person
        <select name="person">
          <option value="">Everybody</option>
          {people.map((person) => (
            <option value={String(person.recordId)} selected={chosen?.person.recordId === person.recordId ? true : undefined}>
              {person.name}
              {person.positions.length ? ` (${person.positions.join(", ")})` : ""}
            </option>
          ))}
        </select>
      </label>
      <label>
        Or one area
        <select name="only">
          <option value="">Every area</option>
          {features.map((feature) => (
            <option value={feature.key} selected={only === feature.key ? true : undefined}>
              {feature.label}
            </option>
          ))}
        </select>
      </label>
      <button class="btn ghost small" type="submit">
        Show
      </button>
      {chosen || only ? (
        <a class="btn ghost small" href="/access">
          Show all
        </a>
      ) : null}
    </form>

    {chosen ? (
      <section class="access-person card">
        <h2>
          <a href={`/personnel/${chosen.person.recordId}`}>{chosen.person.name}</a>
        </h2>
        <p class="muted">{chosen.person.positions.join(" and also ") || "No position"}</p>
        {chosen.features.length === 0 && chosen.powers.length === 0 ? (
          <p>Their position doesn't open anything on the dashboard beyond what everybody has.</p>
        ) : (
          <dl class="access-list">
            {chosen.powers.length > 0 ? (
              <>
                <dt>Rank</dt>
                <dd>
                  <Chips names={chosen.powers} empty="" />
                </dd>
              </>
            ) : null}
            {chosen.features.map((entry) => (
              <>
                <dt>{FEATURE_META[entry.feature].label}</dt>
                <dd>
                  <Chips names={entry.actions} empty="" />
                </dd>
              </>
            ))}
          </dl>
        )}
        {chosen.viaSecond.length > 0 ? (
          <p class="muted small">From their second job: {chosen.viaSecond.join(", ")}.</p>
        ) : null}
      </section>
    ) : (
      sections.map((section) => (
        <section class="access-section" id={`access-${section.key}`}>
          <h2>{section.label}</h2>
          <p class="muted small">{section.description}</p>
          <div class="access-scroll">
            <table class="access-table">
              <thead>
                <tr>
                  <th>What</th>
                  <th>Positions</th>
                  <th>People</th>
                </tr>
              </thead>
              <tbody>
                {section.rows.map((row) => (
                  <tr id={`access-${row.key}`}>
                    <td>
                      <strong>{row.label}</strong>
                      <span class="muted small access-desc">{row.description}</span>
                    </td>
                    <td>
                      <Chips names={row.positions} empty="No position" />
                    </td>
                    <td>
                      <People people={row.people} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))
    )}
  </div>
);

export type { PermissionMeta };
