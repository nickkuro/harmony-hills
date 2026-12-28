import type { FC } from "hono/jsx";
import { formatMoment } from "../../dates.js";
import { formatMoney } from "../../treasury.js";
import type { FarmProof } from "../../db/farmProofStore.js";
import type { FarmTaskRow, FarmTaskRunRow } from "../../types.js";
import { Empty, Tag } from "../layout.js";

/**
 * Paid farm jobs on the dashboard: staff looking over the proof, and
 * everybody's own jobs on their employment page.
 */

/** A proof with what the page needs to show it. */
export interface ProofCard {
  proof: FarmProof;
  title: string;
  doer: string;
  /** Helpers by name, and whether each is paid. */
  helpers: { name: string; paid: boolean }[];
  imageIds: number[];
  reviewer: string | null;
}

const when = (ms: number) => <time datetime={new Date(ms).toISOString()}>{formatMoment(ms)} UTC</time>;

/** What it comes to, said out: "$800, plus $100 each for Finn and Hal". */
function worth(card: ProofCard): string {
  const { proof } = card;
  const paidHelpers = card.helpers.filter((helper) => helper.paid).length;
  if (card.helpers.length === 0 || proof.bonus <= 0) return formatMoney(proof.pay);
  return `${formatMoney(proof.pay)}, plus a ${formatMoney(proof.bonus)} bonus to ${card.doer}${
    paidHelpers > 0 ? ` and ${paidHelpers === 1 ? "the paid helper" : `each of the ${paidHelpers} paid helpers`}` : ""
  }`;
}

const Proof: FC<{ card: ProofCard; review: { csrf: string; token: string } | null; imageBase: string }> = ({ card, review, imageBase }) => {
  const { proof } = card;
  return (
    <article class="proof-card">
      <header>
        <h3>
          {card.title} <span class="muted mono">#{proof.runId}</span>
        </h3>
        <p class="muted small">
          <strong>{card.doer}</strong> · sent {when(proof.submittedAt)}
        </p>
      </header>
      {card.imageIds.length > 0 ? (
        <div class="proof-shots">
          {card.imageIds.map((id) => (
            <a href={`${imageBase}/${id}`} target="_blank" rel="noopener">
              <img src={`${imageBase}/${id}`} alt={`Proof for ${card.title}`} loading="lazy" />
            </a>
          ))}
        </div>
      ) : null}
      {proof.note ? <p class="proof-note">“{proof.note}”</p> : null}
      <p class="small">
        {card.helpers.length > 0 ? (
          <>
            Brought along:{" "}
            {card.helpers.map((helper, i) => (
              <>
                {i > 0 ? ", " : ""}
                {helper.name}
                {helper.paid ? "" : " (not on the payroll)"}
              </>
            ))}
            .{" "}
          </>
        ) : null}
        Comes to <strong>{worth(card)}</strong>.
      </p>
      {proof.state !== "pending" ? (
        <p class="small">
          {proof.state === "approved" ? <Tag tone="ok">Approved</Tag> : <Tag tone="bad">Not approved</Tag>}{" "}
          {card.reviewer ? `by ${card.reviewer}` : ""} {proof.reviewedAt ? when(proof.reviewedAt) : null}
          {proof.reviewNote ? <span class="muted"> · “{proof.reviewNote}”</span> : null}
        </p>
      ) : review ? (
        <form method="post" action={`/farm/proof/${proof.runId}`} class="proof-review">
          <input type="hidden" name="_csrf" value={review.csrf} />
          <input type="hidden" name="_action" value={review.token} />
          <input type="text" name="note" maxlength={300} placeholder="A note for them (needed to reject)" autocomplete="off" />
          <button class="btn small" type="submit" name="decision" value="approve">
            Approve
          </button>
          <button class="btn small ghost danger" type="submit" name="decision" value="reject">
            Reject
          </button>
        </form>
      ) : null}
    </article>
  );
};

export const ProofQueue: FC<{
  pending: ProofCard[];
  decided: ProofCard[];
  review: { csrf: string; token: string } | null;
}> = ({ pending, decided, review }) => (
  <>
    <p class="desk-back">
      <a href="/farm">← Farm jobs</a>
    </p>
    <h1>Proof of paid jobs</h1>
    <p class="sub">
      Somebody did a paid job and sent proof. Approved, its pay goes on the next payroll run, with the bonus for anybody
      they brought along; rejected, they're told why. Nobody can approve their own.
    </p>
    <h2>Waiting ({pending.length})</h2>
    {pending.length === 0 ? (
      <Empty>Nothing waiting.</Empty>
    ) : (
      <div class="proof-list">
        {pending.map((card) => (
          <Proof card={card} review={review} imageBase="/farm/proof/image" />
        ))}
      </div>
    )}
    {decided.length > 0 ? (
      <>
        <h2>Decided lately</h2>
        <div class="proof-list">
          {decided.map((card) => (
            <Proof card={card} review={null} imageBase="/farm/proof/image" />
          ))}
        </div>
      </>
    ) : null}
  </>
);

/** Somebody's own farm jobs, on their employment page. */
export const YourFarmJobs: FC<{
  jobs: FarmTaskRow[];
  open: { run: FarmTaskRunRow; task: FarmTaskRow | null }[];
  sent: ProofCard[];
  people: { userId: string; name: string }[];
  csrf: string;
  bonus: number;
  maxOpen: number;
}> = ({ jobs, open, sent, people, csrf, bonus, maxOpen }) => (
  <section class="your-farm" id="farm-jobs">
    <h2>Farm jobs</h2>
    <p class="muted small">
      Pick a job, do it, and send a screenshot as proof. Once staff approve it, its pay goes on your next payroll run
      {bonus > 0 ? `, and bringing others along adds ${formatMoney(bonus)} for you and for each paid employee you brought` : ""}.
      A picked job is yours for 24 hours; up to {maxOpen} at a time.
    </p>

    {open.length > 0 ? (
      <div class="proof-list">
        {open.map(({ run, task }) => (
          <article class="proof-card">
            <header>
              <h3>
                {task?.title ?? "A job"} <span class="muted mono">#{run.id}</span>{" "}
                {task && task.pay > 0 ? <Tag tone="ok">{formatMoney(task.pay)}</Tag> : <Tag>unpaid</Tag>}
              </h3>
              <p class="muted small">Yours since {when(run.claimedAt ?? run.postedAt)}</p>
            </header>
            <form method="post" action={`/employment/farm/${run.id}/proof`} enctype="multipart/form-data" class="stacked">
              <input type="hidden" name="_csrf" value={csrf} />
              {task && task.pay > 0 ? (
                <label>
                  Screenshots <span class="muted">(up to 4; PNG, JPEG, WebP or GIF, 4 MB each)</span>
                  <input type="file" name="screenshots" accept="image/png,image/jpeg,image/webp,image/gif" multiple required />
                </label>
              ) : null}
              <label>
                What you did <span class="muted">(optional)</span>
                <input type="text" name="note" maxlength={500} autocomplete="off" />
              </label>
              {task && task.pay > 0 ? (
                <label>
                  Who came along <span class="muted">(optional; hold Ctrl or ⌘ for several)</span>
                  <select name="helpers" multiple size={Math.min(6, Math.max(3, people.length))}>
                    {people.map((person) => (
                      <option value={person.userId}>{person.name}</option>
                    ))}
                  </select>
                </label>
              ) : null}
              <div class="proof-actions">
                <button class="btn small" type="submit">
                  {task && task.pay > 0 ? "Send proof" : "Mark it done"}
                </button>
              </div>
            </form>
            {run.reason === "picked" ? (
              <form method="post" action={`/employment/farm/${run.id}/putback`}>
                <input type="hidden" name="_csrf" value={csrf} />
                <button class="btn small ghost" type="submit">
                  Put it back
                </button>
              </form>
            ) : null}
          </article>
        ))}
      </div>
    ) : null}

    {open.length < maxOpen ? (
      jobs.length === 0 ? (
        <Empty>{open.length > 0 ? "Nothing else to pick right now." : "No jobs to pick right now."}</Empty>
      ) : (
        <form method="post" action="/employment/farm/pick" class="farm-pick">
          <input type="hidden" name="_csrf" value={csrf} />
          <label>
            Pick a job
            <select name="task" required>
              {jobs.map((task) => (
                <option value={String(task.id)}>
                  {task.title} · {task.pay > 0 ? formatMoney(task.pay) : "unpaid"}
                </option>
              ))}
            </select>
          </label>
          <button class="btn" type="submit">
            Pick it
          </button>
        </form>
      )
    ) : null}

    {sent.length > 0 ? (
      <>
        <h3>Proof you've sent</h3>
        <div class="table-wrap scroll">
          <table>
            <thead>
              <tr>
                <th>Job</th>
                <th>Sent</th>
                <th>Comes to</th>
                <th>Standing</th>
              </tr>
            </thead>
            <tbody>
              {sent.map((card) => (
                <tr>
                  <td>
                    {card.title} <span class="muted mono">#{card.proof.runId}</span>
                  </td>
                  <td>{when(card.proof.submittedAt)}</td>
                  <td>{worth(card)}</td>
                  <td>
                    {card.proof.state === "approved" ? (
                      <Tag tone="ok">Approved</Tag>
                    ) : card.proof.state === "rejected" ? (
                      <Tag tone="bad">Not approved</Tag>
                    ) : (
                      <Tag tone="warn">With staff</Tag>
                    )}
                    {card.proof.reviewNote ? <div class="muted small">“{card.proof.reviewNote}”</div> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    ) : null}
  </section>
);
