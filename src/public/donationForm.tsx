import type { Context, Hono } from "hono";
import * as store from "../db/store.js";
import * as forms from "../db/donationForms.js";
import { setFlash } from "../web/forms.js";
import { formatDay } from "../dates.js";
import { formatMoney } from "../treasury.js";
import { submitForm, type FormCheck } from "../ops/donationForms.js";
import type { SiteDeps, SiteKit } from "./site.js";

/**
 * The large-donation form, at a random address only the donor is given.
 *
 * Nobody signs in for it: the address is the key. Filling it in sends it to
 * staff, who reach out to have it signed. It can be changed until then, and
 * once it's signed the page just says so.
 */

type Field = { key: keyof forms.FormAnswers; label: string; hint?: string; long?: boolean; mono?: boolean };

const FIELDS: Field[] = [
  { key: "title", label: "Title", hint: "Mr., Ms., Dr. and so on." },
  { key: "name", label: "Applicant's name", hint: "Your full name, as it should appear on the form." },
  { key: "routing", label: "Routing", hint: "The routing number you give from.", mono: true },
  { key: "address", label: "Address" },
  { key: "forum", label: "(( GTAW Forums ))", hint: "(( Your forum username. Leave it empty if you don't have one. ))" },
  { key: "total", label: "Total donation amount", hint: "Everything you've given us this year, in dollars.", mono: true },
  { key: "reason", label: "Reason for donation(s)", long: true },
];

const STATUS_LINE: Record<forms.FormStatus, string> = {
  open: "",
  submitted: "We have your answers. We'll reach out to you to have the form signed. You can still change them below until then.",
  signed: "This form has been signed and filed. Thank you.",
  closed: "This form has been closed. If you still need one, speak to a member of staff.",
};

export function registerDonationForm(app: Hono<any>, deps: SiteDeps, kit: SiteKit): void {
  const { web, client } = deps;
  const guildId = web.guildId;

  const page = (
    c: Context,
    form: forms.DonationFormRow,
    values: Partial<forms.FormAnswers>,
    errors: FormCheck["errors"],
  ) => {
    const organisation = store.getConfig(guildId).organisationName;
    const editable = form.status === "open" || form.status === "submitted";
    const problems = Object.keys(errors).length;
    const path = `/donation-form/${form.token}`;

    return kit.frame(
      c,
      { title: "Donation form", path: "/donate", noindex: true },
      <section class="wrap page-head narrow">
        <p class="eyebrow">Donation form · {form.year}</p>
        <h1>Donation form</h1>
        <p class="lead muted">
          Once giving passes a set amount in a single year, we're required to verify the funds and have you complete
          this form. It's a legal obligation on us rather than a judgement of you.
        </p>

        {STATUS_LINE[form.status] ? <div class={`callout${form.status === "signed" ? " ok" : ""}`}>{STATUS_LINE[form.status]}</div> : null}
        {problems > 0 ? (
          <div class="flash bad inline-flash" role="alert">
            {problems === 1 ? "One answer needs" : `${problems} answers need`} another look. They're marked below.
          </div>
        ) : null}

        {editable ? (
          <form method="post" action={path} class="form-layout single" novalidate>
            <fieldset>
              <legend>The form</legend>
              {FIELDS.map((field) => {
                const id = `f-${field.key}`;
                const error = errors[field.key];
                const value = values[field.key] ?? "";
                const common = {
                  id,
                  name: field.key,
                  class: [error ? "err" : "", field.mono ? "mono" : ""].filter(Boolean).join(" ") || undefined,
                  "aria-invalid": error ? "true" : undefined,
                  "aria-describedby": error ? `${id}-err` : field.hint ? `${id}-hint` : undefined,
                };
                return (
                  <div class="field">
                    <label for={id}>{field.label}</label>
                    {field.hint ? (
                      <p class="hint" id={`${id}-hint`}>
                        {field.hint}
                      </p>
                    ) : null}
                    {field.long ? (
                      <textarea {...common} rows={4} maxlength={1000}>
                        {value}
                      </textarea>
                    ) : (
                      <input {...common} type="text" value={value} autocomplete="off" />
                    )}
                    {error ? (
                      <p class="bad small" id={`${id}-err`}>
                        {error}
                      </p>
                    ) : null}
                  </div>
                );
              })}
              <div class="field">
                <label for="f-recipient">Recipient</label>
                <input id="f-recipient" type="text" value={organisation} readonly />
              </div>
            </fieldset>
            <div class="actions">
              <button class="btn primary" type="submit">
                {form.status === "submitted" ? "Save changes" : "Send the form"}
              </button>
            </div>
            <p class="muted small">
              Only people with this link can open this form, so keep it to yourself. If anything looks wrong after
              you've given, speak to a member of staff: we can look up any payment.
            </p>
          </form>
        ) : (
          <div class="card">
            <dl class="answers">
              {FIELDS.map((field) => (
                <>
                  <dt>{field.label}</dt>
                  <dd>
                    {field.key === "total" && values.total
                      ? formatMoney(Number(values.total))
                      : values[field.key] || <span class="muted">—</span>}
                  </dd>
                </>
              ))}
              <dt>Recipient</dt>
              <dd>{organisation}</dd>
              {form.signedAt ? (
                <>
                  <dt>Signed</dt>
                  <dd>{formatDay(form.signedAt)}</dd>
                </>
              ) : null}
            </dl>
          </div>
        )}
      </section>,
    );
  };

  const find = (c: Context): forms.DonationFormRow | null => {
    const token = c.req.param("token") ?? "";
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
    return forms.getDonationFormByToken(guildId, token);
  };

  app.get("/donation-form/:token", async (c) => {
    const form = find(c);
    if (!form) return kit.notFound(c);

    // A first visit starts with what's already known: the donor's name, and
    // what they've given this year.
    const values: Partial<forms.FormAnswers> = { ...form.answers };
    if (form.status === "open") {
      if (!values.name && form.donorName) values.name = form.donorName;
      if (!values.total && form.donorKey) {
        const year = forms.donorYear(guildId, form.year, form.donorKey);
        if (year) values.total = String(year.total);
      }
    }
    return page(c, form, values, {});
  });

  app.post("/donation-form/:token", async (c) => {
    const form = find(c);
    if (!form) return kit.notFound(c);

    // No session to hold a token in: the secret address is the key, and the
    // request has to come from this site.
    const origin = c.req.header("origin");
    const referer = c.req.header("referer");
    const sameSite = origin ? origin === web.publicUrl : Boolean(referer?.startsWith(`${web.publicUrl}/`));
    if (!sameSite) {
      c.status(403);
      return c.text("That request came from somewhere else.");
    }

    const body = await c.req.parseBody();
    const result = await submitForm(client, form, body);
    if (!result.ok) {
      if (result.errors && result.answers) {
        c.status(422);
        return page(c, form, result.answers, result.errors);
      }
      setFlash(c, web, { tone: "bad", lines: [result.reason] });
      return c.redirect(`/donation-form/${form.token}`);
    }
    setFlash(c, web, { tone: "ok", lines: result.notes });
    return c.redirect(`/donation-form/${form.token}`);
  });
}
