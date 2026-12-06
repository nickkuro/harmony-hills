import type { FC } from "hono/jsx";
import { Empty, Member, Tag, When } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import { formatMoney } from "../../treasury.js";
import type { DonationFormRow, DonorYear, FormStatus } from "../../db/donationForms.js";

/** Donation forms, on the dashboard. Behind the `treasury` feature, like donations. */

const STATUS: Record<FormStatus, { label: string; tone?: "ok" | "warn" | "bad" }> = {
  open: { label: "Sent, not filled in" },
  submitted: { label: "Filled in — reach out to sign", tone: "warn" },
  signed: { label: "Signed", tone: "ok" },
  closed: { label: "Closed" },
};

export const DonationTabs: FC<{ at: "all" | "flagged" | "forms" }> = ({ at }) => (
  <div class="filters">
    <a href="/donations" aria-current={at === "all" ? "page" : undefined}>
      All
    </a>
    <a href="/donations/flagged" aria-current={at === "flagged" ? "page" : undefined}>
      🚩 Flagged
    </a>
    <a href="/donations/forms" aria-current={at === "forms" ? "page" : undefined}>
      📝 Donation forms
    </a>
  </div>
);

export const DonationFormList: FC<{
  forms: DonationFormRow[];
  donors: DonorYear[];
  year: number;
  warnAt: number;
  limit: number;
  csrf: string;
  formFor: Map<string, DonationFormRow>;
}> = ({ forms, donors, year, warnAt, limit, csrf, formFor }) => (
  <>
    <h1>Donation forms</h1>
    <p class="sub">
      Past {formatMoney(limit)} in a calendar year a donor's funds are verified and they sign a donation form. Each
      form is a link only the donor is given. Donors are sent theirs automatically at {formatMoney(warnAt)}, where
      their Discord account is known.
    </p>
    <DonationTabs at="forms" />

    <h2>Donors near the line in {year}</h2>
    {donors.length === 0 ? (
      <Empty>Nobody has given {formatMoney(warnAt)} or more this year.</Empty>
    ) : (
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>Donor</th>
              <th>Given this year</th>
              <th>Form</th>
            </tr>
          </thead>
          <tbody>
            {donors.map((donor) => {
              const form = formFor.get(donor.donorKey);
              return (
                <tr>
                  <td>
                    {donor.name}
                    {donor.donorKey.startsWith("payer:") ? (
                      <div class="tiny muted">by the paying account's name: no link was made for them</div>
                    ) : null}
                  </td>
                  <td>
                    <strong>{formatMoney(donor.total)}</strong>
                    {donor.total > limit ? (
                      <>
                        {" "}
                        <Tag tone="bad">over the limit</Tag>
                      </>
                    ) : null}
                  </td>
                  <td>
                    {form ? (
                      <a href={`/donations/forms/${form.id}`}>
                        <Tag tone={STATUS[form.status].tone}>{STATUS[form.status].label}</Tag>
                      </a>
                    ) : (
                      <span class="muted">none yet</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    )}

    <h2>Make a form link</h2>
    <section class="manage">
      <form method="post" action="/donations/forms/new">
        <input type="hidden" name="_csrf" value={csrf} />
        <label>
          Who it's for (optional; it fills in their name on the form)
          <input type="text" name="donor" maxlength={96} autocomplete="off" />
        </label>
        <button class="btn" type="submit">
          Make the link
        </button>
      </form>
    </section>

    <h2>Every form</h2>
    {forms.length === 0 ? (
      <Empty>No donation forms yet.</Empty>
    ) : (
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>Donor</th>
              <th>Year</th>
              <th>Declared</th>
              <th>State</th>
              <th>Made</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {forms.map((form) => (
              <tr>
                <td>{form.answers.name || form.donorName || <span class="muted">not filled in</span>}</td>
                <td>{form.year}</td>
                <td>{form.answers.total ? formatMoney(Number(form.answers.total)) : <span class="muted">—</span>}</td>
                <td>
                  <Tag tone={STATUS[form.status].tone}>{STATUS[form.status].label}</Tag>
                </td>
                <td>
                  <When ms={form.createdAt} dateOnly />
                  <div class="tiny muted">{form.madeBy ? "by hand" : "automatically"}</div>
                </td>
                <td class="act">
                  <a class="btn small" href={`/donations/forms/${form.id}`}>
                    Open
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </>
);

const ANSWER_LABELS: [keyof DonationFormRow["answers"], string][] = [
  ["title", "Title"],
  ["name", "Applicant's name"],
  ["routing", "Routing"],
  ["address", "Address"],
  ["forum", "(( GTAW Forums ))"],
  ["total", "Total donation amount"],
  ["reason", "Reason for donation(s)"],
];

export const DonationFormDetail: FC<{
  form: DonationFormRow;
  url: string | null;
  given: number | null;
  organisation: string;
  csrf: string;
  names: MemberNames;
}> = ({ form, url, given, organisation, csrf, names }) => (
  <>
    <p class="sub">
      <a href="/donations/forms">← Donation forms</a>
    </p>
    <h1>Donation form{form.answers.name || form.donorName ? ` — ${form.answers.name || form.donorName}` : ""}</h1>
    <p class="sub">
      <Tag tone={STATUS[form.status].tone}>{STATUS[form.status].label}</Tag> · {form.year}
      {given !== null ? ` · ${formatMoney(given)} given this year by our records` : ""}
    </p>

    {url && form.status !== "closed" ? (
      <section class="manage">
        <label>
          The donor's link. Anybody with it can fill the form in, so send it to them alone.
          <input type="text" value={url} readonly class="mono" />
        </label>
      </section>
    ) : null}

    <h2>What they filled in</h2>
    {form.status === "open" ? (
      <Empty>Not filled in yet.</Empty>
    ) : (
      <dl class="record">
        {ANSWER_LABELS.map(([key, label]) => (
          <>
            <dt>{label}</dt>
            <dd class={key === "forum" ? "ooc" : key === "routing" ? "mono" : undefined}>
              {key === "total" && form.answers.total
                ? formatMoney(Number(form.answers.total))
                : form.answers[key] || <span class="muted">—</span>}
            </dd>
          </>
        ))}
        <dt>Recipient</dt>
        <dd>{organisation}</dd>
      </dl>
    )}

    <h2>Record</h2>
    <dl class="record">
      <dt>Made</dt>
      <dd>
        <When ms={form.createdAt} /> {form.madeBy ? <>by <Member id={form.madeBy} names={names} /></> : "automatically, as they neared the limit"}
      </dd>
      <dt>Filled in</dt>
      <dd>{form.submittedAt ? <When ms={form.submittedAt} /> : <span class="muted">—</span>}</dd>
      <dt>Signed</dt>
      <dd>
        {form.signedAt ? (
          <>
            <When ms={form.signedAt} /> · marked by <Member id={form.signedBy} names={names} />
          </>
        ) : (
          <span class="muted">—</span>
        )}
      </dd>
    </dl>

    {form.status !== "closed" ? (
      <section class="manage">
        {form.status === "submitted" ? (
          <form method="post" action={`/donations/forms/${form.id}/signed`}>
            <input type="hidden" name="_csrf" value={csrf} />
            <p class="muted">Once you've met them and the form is signed, mark it here.</p>
            <button class="btn" type="submit">
              Mark signed and filed
            </button>
          </form>
        ) : null}
        <form method="post" action={`/donations/forms/${form.id}/close`}>
          <input type="hidden" name="_csrf" value={csrf} />
          <button class="btn ghost" type="submit">
            Close this form
          </button>
        </form>
      </section>
    ) : null}
  </>
);
