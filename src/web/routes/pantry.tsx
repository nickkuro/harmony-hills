import type { FC } from "hono/jsx";
import { Empty, Member, Tag, When } from "../layout.js";
import type { MemberNames } from "../memberNames.js";
import {
  PANTRY_SOURCE_META,
  PANTRY_STATUSES,
  PANTRY_STATUS_META,
  REFILL_LEVEL_META,
  REFILL_STATUSES,
  REFILL_STATUS_META,
  type PantryInterest,
  type PantryRefill,
  type PantryStatus,
  type RefillStatus,
} from "../../db/pantryStore.js";
import type { Partner } from "../../db/partnerStore.js";
import { PANTRY_QUESTIONS } from "../../ops/pantry.js";
import { text, valuesFor, type Draft } from "../drafts.js";

/**
 * Pantry partners on the dashboard: businesses that have registered interest
 * in hosting a food pantry, from the website's page or a Discord thread, and
 * the refills they ask for from the website's portal.
 */

const tone = (status: PantryStatus): "ok" | "warn" | "bad" | undefined =>
  status === "new" ? "warn" : status === "accepted" ? "ok" : status === "declined" ? "bad" : undefined;

const refillTone = (status: RefillStatus): "ok" | "warn" | undefined =>
  status === "requested" ? "warn" : status === "done" ? "ok" : undefined;

const RefillStatusTag: FC<{ refill: PantryRefill }> = ({ refill }) => (
  <Tag tone={refillTone(refill.status)}>
    {REFILL_STATUS_META[refill.status].emoji} {REFILL_STATUS_META[refill.status].label}
  </Tag>
);

/** The refills still to do, across every pantry, oldest first. */
const RefillsTable: FC<{ refills: { refill: PantryRefill; business: string }[] }> = ({ refills }) => (
  <div class="scroll">
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Pantry</th>
          <th>How full</th>
          <th>Running out</th>
          <th>Status</th>
          <th>Asked</th>
        </tr>
      </thead>
      <tbody>
        {refills.map(({ refill, business }) => (
          <tr>
            <td class="mono">
              <a href={`/pantry/${refill.pantryId}#refill-${refill.id}`}>#{refill.id}</a>
            </td>
            <td>
              <a href={`/pantry/${refill.pantryId}#refill-${refill.id}`}>{business}</a>
              <div class="muted small">{refill.characterName}</div>
            </td>
            <td>
              {REFILL_LEVEL_META[refill.level].emoji} {REFILL_LEVEL_META[refill.level].label}
            </td>
            <td>{refill.needs ?? <span class="muted">—</span>}</td>
            <td>
              <RefillStatusTag refill={refill} />
            </td>
            <td>
              <When ms={refill.createdAt} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const Table: FC<{ interests: PantryInterest[] }> = ({ interests }) => (
  <div class="scroll">
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Business</th>
          <th>Foot traffic</th>
          <th>Status</th>
          <th>From</th>
          <th>Sent</th>
        </tr>
      </thead>
      <tbody>
        {interests.map((interest) => (
          <tr>
            <td class="mono">
              <a href={`/pantry/${interest.id}`}>#{interest.id}</a>
            </td>
            <td>
              <a href={`/pantry/${interest.id}`}>{interest.business}</a>
              <div class="muted small">{interest.name}</div>
            </td>
            <td>{interest.footTraffic}</td>
            <td>
              <Tag tone={tone(interest.status)}>
                {PANTRY_STATUS_META[interest.status].emoji} {PANTRY_STATUS_META[interest.status].label}
              </Tag>
            </td>
            <td>{PANTRY_SOURCE_META[interest.source].label}</td>
            <td>
              <When ms={interest.submittedAt ?? interest.createdAt} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

/**
 * Adding one by hand: a business agreed in person, say, that never filled the
 * form in. Only its name is needed. It starts as a Partner, as that's usually
 * why it's being added, which puts it on the website straight away.
 */
const AddForm: FC<{ csrf: string; token: string; draft: Draft | null }> = ({ csrf, token, draft }) => {
  const kept = valuesFor(draft, "/pantry/new");
  const was = (name: string, fallback = "") => text(kept, name) ?? fallback;
  const status = was("status", "accepted");
  return (
    <section class="manage">
      <details open={Object.keys(kept).length > 0}>
        <summary>Add a pantry partner by hand</summary>
        <form method="post" action="/pantry/new" class="stacked">
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="_action" value={token} />
          <p class="muted small">
            For a business that never filled the form in. Only its name is needed. Nobody is told, as there's nobody on
            the other end, but it's posted to the pantry channel like the others.
          </p>
          {PANTRY_QUESTIONS.map((question) => (
            <label>
              {question.label}
              {question.key === "business" ? null : <span class="muted"> (optional)</span>}
              {question.long ? (
                <textarea name={question.key} rows={3} maxlength={question.max} placeholder={question.placeholder}>
                  {was(question.key)}
                </textarea>
              ) : (
                <input
                  type="text"
                  name={question.key}
                  maxlength={question.max}
                  required={question.key === "business" ? true : undefined}
                  autocomplete="off"
                  placeholder={question.placeholder}
                  value={was(question.key)}
                />
              )}
              <span class="muted">{question.help}</span>
            </label>
          ))}
          <label>
            Status
            <select name="status">
              {PANTRY_STATUSES.map((one) => (
                <option value={one} selected={one === status}>
                  {PANTRY_STATUS_META[one].emoji} {PANTRY_STATUS_META[one].label}
                </option>
              ))}
            </select>
            <span class="muted">Marked {PANTRY_STATUS_META.accepted.label}, it's listed on the website's Pantry providers page.</span>
          </label>
          <label>
            Where to find it <span class="muted">(optional)</span>
            <input type="text" name="address" maxlength={200} autocomplete="off" value={was("address")} placeholder="24/7 Supermarket, Innocence Blvd, Strawberry" />
          </label>
          <label>
            When it's open <span class="muted">(optional)</span>
            <input type="text" name="hours" maxlength={200} autocomplete="off" value={was("hours")} placeholder="Whenever the shop is open" />
          </label>
          <button class="btn" type="submit">
            Add pantry partner
          </button>
        </form>
      </details>
    </section>
  );
};

export const PantryPage: FC<{
  interests: PantryInterest[];
  /** Refills asked for and not yet done, with the pantry's name. */
  refills: { refill: PantryRefill; business: string }[];
  channelSet: boolean;
  open: boolean;
  /** The add-by-hand form, for whoever can handle pantry partners. */
  add: { csrf: string; token: string; draft: Draft | null } | null;
}> = ({ interests, refills, channelSet, open, add }) => {
  const active = interests.filter((one) => one.status === "new" || one.status === "talking");
  const settled = interests.filter((one) => one.status === "accepted" || one.status === "declined");
  return (
    <>
      <h1>Pantry partners</h1>
      <p class="sub">
        Businesses that would host a food pantry: we deliver the food, and their staff are on hand when we do. They
        register on the website's <a href="/pantry-partners">Pantry partners</a> page, or with the button on the
        Discord application panel.
        {channelSet ? " Each is also posted to the pantry channel." : " Pick a pantry channel in Settings → Channels to have them posted to Discord too."}
        {open ? "" : " Registering is closed just now: Settings → The public website."} Every one marked Partner is
        listed as active on the website's <a href="/pantry-providers">Pantry providers</a> page.
      </p>
      {add ? <AddForm {...add} /> : null}
      {/* The two kinds of work side by side; who's settled under both. */}
      <div class="columns even">
        <div class="col">
          <h2>Refills to do</h2>
          <p class="muted small">
            Pantry partners ask for these on the website's portal when their pantry runs low. Open one to plan it, mark
            it done, or write them a note.
          </p>
          {refills.length === 0 ? <Empty>No refills waiting.</Empty> : <RefillsTable refills={refills} />}
        </div>
        <div class="col">
          <h2>To talk to</h2>
          {active.length === 0 ? <Empty>Nobody waiting.</Empty> : <Table interests={active} />}
        </div>
        <div class="col span">
          <h2>Settled</h2>
          {settled.length === 0 ? <Empty>Nothing yet.</Empty> : <Table interests={settled} />}
        </div>
      </div>
    </>
  );
};

export const PantryDetail: FC<{
  interest: PantryInterest;
  refills: PantryRefill[];
  /** Portal partners it can be tied to, for its refills. */
  partners: Partner[];
  members: MemberNames;
  csrf: string;
  canHandle: boolean;
}> = ({ interest, refills, partners, members, csrf, canHandle }) => {
  const meta = PANTRY_STATUS_META[interest.status];
  const tiedTo = partners.find((partner) => partner.id === interest.partnerId) ?? null;
  return (
    <>
      <h1>{interest.business}</h1>
      <p class="sub">
        <Tag tone={tone(interest.status)}>
          {meta.emoji} {meta.label}
        </Tag>{" "}
        · Pantry #{interest.id} · from {PANTRY_SOURCE_META[interest.source].from} ·{" "}
        <When ms={interest.submittedAt ?? interest.createdAt} />
      </p>

      <dl class="record">
        {PANTRY_QUESTIONS.map((question) => (
          <>
            <dt>{question.label}</dt>
            <dd class="prewrap">{interest[question.key] || <span class="muted">—</span>}</dd>
          </>
        ))}
        <dt>Discord</dt>
        <dd>
          {interest.userId ? <Member id={interest.userId} names={members} /> : <span class="muted">Not linked</span>}
          {interest.workspaceId ? (
            <>
              {" "}
              ·{" "}
              <a href={`https://discord.com/channels/${interest.guildId}/${interest.workspaceId}`}>Their thread</a>
            </>
          ) : null}
        </dd>
        <dt>Handled by</dt>
        <dd>
          <Member id={interest.handledBy} names={members} none="Nobody yet" />
        </dd>
        <dt>Portal partner</dt>
        <dd>
          {tiedTo ? (
            <a href={`/orders/partners#partner-${tiedTo.id}`}>{tiedTo.name}</a>
          ) : (
            <span class="muted">None</span>
          )}
        </dd>
      </dl>

      <h2 id="refills">Refills</h2>
      <p class="muted small">
        Asked for on the website's portal, while they're marked {PANTRY_STATUS_META.accepted.label}: by whoever
        registered it on the website, anybody whose GTA:World account is linked to the Discord account that did, and the
        characters who order for its portal partner. They're told of a new status or note by DM where they have Discord
        linked, and on the portal either way.
      </p>
      {refills.length === 0 ? (
        <Empty>None asked for yet.</Empty>
      ) : (
        refills.map((refill) => (
          <RefillEntry refill={refill} members={members} csrf={csrf} canHandle={canHandle} />
        ))
      )}

      {canHandle ? (
        <section class="manage">
          <h2>Move it along</h2>
          <form method="post" action={`/pantry/${interest.id}`} class="stacked">
            <input type="hidden" name="_csrf" value={csrf} />
            <label>
              Status
              <select name="status">
                {PANTRY_STATUSES.map((status) => (
                  <option value={status} selected={status === interest.status}>
                    {PANTRY_STATUS_META[status].emoji} {PANTRY_STATUS_META[status].label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              A note to them <span class="muted">(optional)</span>
              <textarea name="note" rows={3} maxlength={1000} placeholder="We'll be round on Thursday to have a look.">
                {interest.staffNote ?? ""}
              </textarea>
              <span class="muted">
                They're shown it with the status: in their Discord thread and DMs, and on the website.
              </span>
            </label>
            <button class="btn" type="submit">
              Save
            </button>
          </form>
          <h2>On the website</h2>
          <p class="muted small">
            {interest.status === "accepted" ? (
              <>
                Listed as active on the <a href="/pantry-providers">Pantry providers</a> page, which the button on the
                website's home page leads to.
              </>
            ) : (
              <>
                Listed on the <a href="/pantry-providers">Pantry providers</a> page once they're marked{" "}
                <strong>{PANTRY_STATUS_META.accepted.label}</strong>, and taken off it if they stop being one.
              </>
            )}
          </p>
          <form method="post" action={`/pantry/${interest.id}/listing`} class="stacked">
            <input type="hidden" name="_csrf" value={csrf} />
            <label>
              Where to find it
              <input
                type="text"
                name="address"
                maxlength={200}
                autocomplete="off"
                value={interest.listingAddress ?? ""}
                placeholder="24/7 Supermarket, Innocence Blvd, Strawberry"
              />
              <span class="muted">Shown to the public: the address, and where in the shop if it helps.</span>
            </label>
            <label>
              When it's open <span class="muted">(optional)</span>
              <input
                type="text"
                name="hours"
                maxlength={200}
                autocomplete="off"
                value={interest.listingHours ?? ""}
                placeholder="Whenever the shop is open"
              />
            </label>
            <button class="btn" type="submit">
              Save
            </button>
          </form>
          <h2>On the portal</h2>
          <form method="post" action={`/pantry/${interest.id}/partner`} class="stacked">
            <input type="hidden" name="_csrf" value={csrf} />
            <label>
              Portal partner
              <select name="partner">
                <option value="">None</option>
                {partners.map((partner) => (
                  <option value={String(partner.id)} selected={partner.id === interest.partnerId}>
                    {partner.name}
                  </option>
                ))}
              </select>
              <span class="muted">
                Anybody who orders for this partner on the portal can ask for this pantry's refills. Useful for one
                added by hand, with nobody's account on it. Partners are set up under{" "}
                <a href="/orders/partners">Orders → Partners</a>.
              </span>
            </label>
            <button class="btn" type="submit">
              Save
            </button>
          </form>
          <details>
            <summary>Remove {interest.business}</summary>
            <form method="post" action={`/pantry/${interest.id}/remove`} class="stacked">
              <input type="hidden" name="_csrf" value={csrf} />
              <p class="muted small">
                Takes them off the list for good. They aren't told, and they can register again. The post in the
                pantry channel is marked removed, and the audit log keeps who did it.
              </p>
              <button class="btn danger" type="submit">
                Remove pantry partner
              </button>
            </form>
          </details>
        </section>
      ) : interest.staffNote ? (
        <p>
          <strong>Our note to them:</strong> {interest.staffNote}
        </p>
      ) : null}
    </>
  );
};

const RefillEntry: FC<{ refill: PantryRefill; members: MemberNames; csrf: string; canHandle: boolean }> = ({
  refill,
  members,
  csrf,
  canHandle,
}) => {
  const level = REFILL_LEVEL_META[refill.level];
  const open = REFILL_STATUS_META[refill.status].open;
  const form = (
    <form method="post" action={`/pantry/refills/${refill.id}`} class="stacked">
      <input type="hidden" name="_csrf" value={csrf} />
      <label>
        Status
        <select name="status">
          {REFILL_STATUSES.map((status) => (
            <option value={status} selected={status === refill.status}>
              {REFILL_STATUS_META[status].emoji} {REFILL_STATUS_META[status].label}
            </option>
          ))}
        </select>
      </label>
      <label>
        A note to them <span class="muted">(optional)</span>
        <textarea name="note" rows={2} maxlength={500} placeholder="We'll be round on Saturday afternoon.">
          {refill.staffNote ?? ""}
        </textarea>
        <span class="muted">Shown on the portal with the status, and sent by DM where they have Discord linked.</span>
      </label>
      <button class="btn" type="submit">
        Save
      </button>
    </form>
  );
  return (
    // "manage" for the form's look: a label over each field, as everywhere else staff act.
    <article class={canHandle ? "message manage" : "message"} id={`refill-${refill.id}`}>
      <header>
        <strong>Refill #{refill.id}</strong>
        <span class="muted">
          {" "}
          · <When ms={refill.createdAt} /> · by {refill.characterName}
          {refill.userId ? (
            <>
              {" "}
              (<Member id={refill.userId} names={members} />)
            </>
          ) : null}
        </span>{" "}
        <RefillStatusTag refill={refill} />
      </header>
      <dl class="record">
        <dt>How full</dt>
        <dd>
          {level.emoji} {level.label}
        </dd>
        <dt>Running out</dt>
        <dd>{refill.needs ?? <span class="muted">—</span>}</dd>
        {refill.notes ? (
          <>
            <dt>Anything else</dt>
            <dd class="prewrap">{refill.notes}</dd>
          </>
        ) : null}
        {refill.staffNote ? (
          <>
            <dt>Our note to them</dt>
            <dd class="prewrap">{refill.staffNote}</dd>
          </>
        ) : null}
        {refill.handledBy ? (
          <>
            <dt>Handled by</dt>
            <dd>
              <Member id={refill.handledBy} names={members} />
            </dd>
          </>
        ) : null}
      </dl>
      {canHandle ? (
        open ? (
          <div class="refill-handle">{form}</div>
        ) : (
          <details class="refill-handle">
            <summary>Change it</summary>
            {form}
          </details>
        )
      ) : null}
    </article>
  );
};
