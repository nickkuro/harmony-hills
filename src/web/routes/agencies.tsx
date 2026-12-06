import type { FC } from "hono/jsx";
import { Empty, Member, Tag, When } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import { text, valuesFor, type Draft } from "../drafts.js";
import type { AgencyMember, Contribution } from "../../db/agencyMemberStore.js";
import { SectionForm } from "./settings.js";

/**
 * Partner agencies: who from each is on file here, and what they've turned up
 * for. The point is the second half: how much an agency's help actually comes
 * to, counted from the attendance recorded on shifts, meetings and events.
 */

/** Which of the page's tabs this reader may open. */
export interface AgencyTabsOpen {
  /** The people on file and their turnout: personnel. */
  people: boolean;
  /** Setting the agencies up: whoever holds the configuration. */
  setup: boolean;
}

/** People and turnout, then setting the agencies up. One tab alone isn't drawn. */
const AgencyTabs: FC<{ on: "people" | "setup"; open: AgencyTabsOpen }> = ({ on, open }) =>
  open.people && open.setup ? (
    <nav class="tabs" aria-label="Agencies">
      <a href="/agencies" aria-current={on === "people" ? "page" : undefined}>
        People &amp; turnout
      </a>
      <a href="/agencies/setup" aria-current={on === "setup" ? "page" : undefined}>
        Setup
      </a>
    </nav>
  ) : null;

/** The Setup tab: which agencies there are, and the Discord roles their people hold. */
export const AgencySetupPage: FC<Parameters<typeof SectionForm>[0] & { open: AgencyTabsOpen }> = ({ open, ...form }) => (
  <>
    <h1>Partner agencies</h1>
    <AgencyTabs on="setup" open={open} />
    <p class="sub">{form.section.blurb}</p>
    <SectionForm {...form} />
  </>
);

export const AGENCY_PERIODS: { days: number; label: string }[] = [
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "A year" },
  { days: 0, label: "All time" },
];

const hours = (minutes: number): string => {
  const value = Math.round((minutes / 60) * 10) / 10;
  return `${value % 1 === 0 ? value.toFixed(0) : value.toFixed(1)}h`;
};

interface Totals {
  attended: number;
  events: number;
  noShows: number;
  minutes: number;
  people: number;
  lastAt: number | null;
}

function totalsOf(rows: Contribution[]): Totals {
  return rows.reduce<Totals>(
    (sum, row) => ({
      attended: sum.attended + row.attended,
      events: sum.events + row.events,
      noShows: sum.noShows + row.noShows,
      minutes: sum.minutes + row.minutes,
      people: sum.people + (row.attended > 0 ? 1 : 0),
      lastAt: row.lastAt !== null && (sum.lastAt === null || row.lastAt > sum.lastAt) ? row.lastAt : sum.lastAt,
    }),
    { attended: 0, events: 0, noShows: 0, minutes: 0, people: 0, lastAt: null },
  );
}

export const AgenciesPage: FC<{
  /** The agencies set up in Settings. */
  agencies: string[];
  /** Everybody on file, open files only. */
  onFile: AgencyMember[];
  contributions: Contribution[];
  days: number;
  names: MemberNames;
  /** The forms, for whoever may change files. */
  manage: { csrf: string; token: string; draft?: Draft | null } | null;
  open: AgencyTabsOpen;
}> = ({ agencies, onFile, contributions, days, names, manage, open }) => {
  // Every agency anybody's worked for, set up or not: one removed from
  // Settings still has history worth seeing.
  const shown = [...new Set([...agencies, ...contributions.map((row) => row.agency), ...onFile.map((m) => m.agency)])].sort(
    (a, b) => a.localeCompare(b),
  );
  const period = AGENCY_PERIODS.find((p) => p.days === days) ?? AGENCY_PERIODS[0]!;
  const kept = valuesFor(manage?.draft ?? null, "/agencies/new");

  // One row per person per agency: everyone on file, and anyone who turned up
  // wearing the agency's hat without being on file.
  const rows = [
    ...onFile.map((member) => ({
      agency: member.agency,
      userId: member.userId,
      member,
      work: contributions.find((row) => row.agency === member.agency && row.userId === member.userId) ?? null,
    })),
    ...contributions
      .filter((row) => !onFile.some((member) => member.agency === row.agency && member.userId === row.userId))
      .map((row) => ({ agency: row.agency, userId: row.userId, member: null, work: row })),
  ].sort((a, b) => a.agency.localeCompare(b.agency) || (b.work?.attended ?? 0) - (a.work?.attended ?? 0));

  return (
    <>
      <h1>Partner agencies</h1>
      <AgencyTabs on="people" open={open} />
      <p class="sub">
        People from the agencies we work alongside, like SANFIRE, on file here: unpaid, with no access to the
        dashboard, and only what's needed to count what they turn up for. When they sign up to a shift, meeting or
        event they're down as their agency, and the attendance recorded afterwards is counted here.
      </p>

      {shown.length === 0 ? (
        <Empty>
          No partner agencies are set up yet. Add them, with their Discord roles, on the{" "}
          <a href="/agencies/setup">Setup</a> tab.
        </Empty>
      ) : (
        <>
          <div class="filters">
            {AGENCY_PERIODS.map((p) => (
              <a href={`/agencies?days=${p.days}`} aria-current={p.days === period.days ? "page" : undefined}>
                {p.label}
              </a>
            ))}
          </div>

          <div class="agency-cards">
            {shown.map((agency) => {
              const totals = totalsOf(contributions.filter((row) => row.agency === agency));
              const count = onFile.filter((member) => member.agency === agency).length;
              return (
                <section class="agency-card">
                  <h3>
                    {agency}
                    {agencies.includes(agency) ? null : <Tag>no longer set up</Tag>}
                  </h3>
                  <div class="agency-stats">
                    <div>
                      <b>{totals.attended}</b>
                      <span>turned up</span>
                    </div>
                    <div>
                      <b>{hours(totals.minutes)}</b>
                      <span>worked</span>
                    </div>
                    <div>
                      <b>{totals.people}</b>
                      <span>{totals.people === 1 ? "person" : "people"} came</span>
                    </div>
                    <div>
                      <b>{count}</b>
                      <span>on file</span>
                    </div>
                  </div>
                  <p class="muted small">
                    {totals.events > 0 ? `${totals.events} of those at events. ` : ""}
                    {totals.noShows > 0 ? `${totals.noShows} no-show${totals.noShows === 1 ? "" : "s"}. ` : ""}
                    {totals.lastAt ? (
                      <>
                        Last turned up <When ms={totals.lastAt} dateOnly />.
                      </>
                    ) : (
                      `Nobody's turned up in ${period.days ? `the last ${period.label.toLowerCase()}` : "any recorded attendance"}.`
                    )}
                  </p>
                </section>
              );
            })}
          </div>

          <div class={manage ? "columns" : undefined}>
            <div class="col">
              <h2>People</h2>
              {rows.length === 0 ? (
                <Empty>Nobody on file yet, and nobody's turned up as an agency.</Empty>
              ) : (
                <div class="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Agency</th>
                        <th>Name</th>
                        <th>Turned up</th>
                        <th>Worked</th>
                        <th>Last</th>
                        {manage ? <th /> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr>
                          <td>{row.agency}</td>
                          <td>
                            {row.member ? <strong>{row.member.name}</strong> : <Tag tone="warn">not on file</Tag>}
                            <div class="tiny muted">
                              <Member id={row.userId} names={names} />
                            </div>
                          </td>
                          <td>
                            {row.work?.attended ?? 0}
                            {row.work && row.work.noShows > 0 ? (
                              <span class="muted small"> · {row.work.noShows} no-show{row.work.noShows === 1 ? "" : "s"}</span>
                            ) : null}
                          </td>
                          <td>{hours(row.work?.minutes ?? 0)}</td>
                          <td>{row.work?.lastAt ? <When ms={row.work.lastAt} dateOnly /> : <span class="muted">—</span>}</td>
                          {manage ? (
                            <td class="act">
                              {row.member ? (
                                <details class="row-confirm">
                                  <summary>Take off file</summary>
                                  <form method="post" action={`/agencies/${row.member.id}/remove`} class="stacked">
                                    <input type="hidden" name="_csrf" value={manage.csrf} />
                                    <label class="inline">
                                      <input type="checkbox" name="roles" value="1" checked /> Take {row.agency}'s role off too
                                    </label>
                                    <button class="btn ghost small" type="submit">
                                      Take off file
                                    </button>
                                  </form>
                                </details>
                              ) : null}
                            </td>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {manage ? (
              <div class="col">
                <section class="manage">
                  <h2>Put somebody on file</h2>
                  {agencies.length === 0 ? (
                    <p class="muted">
                      Set the agency up first, on the <a href="/agencies/setup">Setup</a> tab.
                    </p>
                  ) : (
                    <form method="post" action="/agencies/new" class="stacked">
                      <input type="hidden" name="_csrf" value={manage.csrf} />
                      <input type="hidden" name="_action" value={manage.token} />
                      <label>
                        Agency
                        <select name="agency">
                          {agencies.map((agency) => (
                            <option value={agency} selected={text(kept, "agency") === agency ? true : undefined}>
                              {agency}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Discord user ID
                        <input
                          type="text"
                          name="user_id"
                          required
                          autocomplete="off"
                          inputmode="numeric"
                          value={text(kept, "user_id") ?? ""}
                          placeholder="Right-click them in Discord, Copy User ID"
                        />
                      </label>
                      <label>
                        Character name
                        <input type="text" name="name" required maxlength={96} autocomplete="off" value={text(kept, "name") ?? ""} />
                      </label>
                      <label>
                        Note <span class="muted">(optional: their rank or station, say)</span>
                        <input type="text" name="note" maxlength={200} autocomplete="off" value={text(kept, "note") ?? ""} />
                      </label>
                      <label class="inline">
                        <input type="checkbox" name="roles" value="1" checked /> Give them the agency's Discord role
                      </label>
                      <p class="muted small">
                        Unpaid and with no access here. Nothing else is asked of them, and nobody's DMed.
                      </p>
                      <button class="btn" type="submit">
                        Put on file
                      </button>
                    </form>
                  )}
                </section>
              </div>
            ) : null}
          </div>
        </>
      )}
    </>
  );
};
