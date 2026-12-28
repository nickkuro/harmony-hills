import type { Client } from "discord.js";
import * as store from "../db/store.js";
import { logAction } from "../audit.js";
import {
  POLICY_STATE_META,
  isPolicyState,
  type PolicyRow,
  type PolicyState,
} from "../types.js";
import { fail, ok, type OpResult } from "./types.js";

/**
 * The policy library.
 *
 * The organisation's own written rules — what a General Manager may authorise, how a
 * shift is called off, what happens to a no-show. Not the `/help` topics: those
 * explain how the bot works and ship with the code, and changing one means a
 * deploy. These are written by staff, changed by staff, and the bot has no
 * opinion about what is in them.
 *
 * Only the dashboard writes here. A policy is a page of prose, and a slash
 * command is a poor place to write or read one; the library links out of the
 * documents page instead.
 */

const MAX_BODY = 20_000;

export interface PolicyInput {
  title: string;
  category: string;
  summary: string;
  body: string;
  state: string;
}

type Parsed = store.PolicyInput;

/** Turns whatever the form collected into a row, or says what is wrong with it. */
export function parsePolicy(input: PolicyInput): OpResult<Parsed> {
  const title = input.title.trim();
  if (!title) return fail("A policy needs a title.");
  if (title.length > 120) return fail("That title is too long for a heading.");

  const body = input.body.trim();
  if (!body) return fail("There's nothing written in it yet.");
  if (body.length > MAX_BODY) {
    return fail(
      `That's ${body.length.toLocaleString()} characters, and the limit is ${MAX_BODY.toLocaleString()}. Split it into two policies.`,
    );
  }

  const summary = input.summary.trim();
  if (summary.length > 200) {
    return fail("The one-line summary has to fit on one line — 200 characters.");
  }

  const category = input.category.trim();
  if (category.length > 60) return fail("That section name is too long.");

  if (!isPolicyState(input.state)) return fail("Unknown state for a policy.");

  return ok({
    title,
    category: category || null,
    summary: summary || null,
    body,
    state: input.state,
  });
}

export async function createPolicy(
  client: Client,
  actorId: string,
  guildId: string,
  input: PolicyInput,
): Promise<OpResult<PolicyRow>> {
  const parsed = parsePolicy(input);
  if (!parsed.ok) return parsed;

  const policy = store.createPolicy({ ...parsed.value, guildId, actorId });

  logAction(client, {
    guildId,
    actorId,
    action: "policy.create",
    summary: `Wrote the policy "${policy.title}"`,
    level: "important",
    target: `Policy #${policy.id}`,
    details: [{ name: "State", value: POLICY_STATE_META[policy.state].label }],
  });

  return ok(policy, [
    `**${policy.title}** added as policy \`#${policy.id}\`.`,
    ...standing(policy),
  ]);
}

export async function updatePolicy(
  client: Client,
  actorId: string,
  policy: PolicyRow,
  input: PolicyInput,
): Promise<OpResult<PolicyRow>> {
  const parsed = parsePolicy(input);
  if (!parsed.ok) return parsed;

  const updated = store.updatePolicy(policy.id, { ...parsed.value, actorId })!;
  const rewritten = updated.revision !== policy.revision;

  logAction(client, {
    guildId: policy.guildId,
    actorId,
    action: "policy.update",
    summary: `${rewritten ? "Rewrote" : "Changed"} the policy "${updated.title}"`,
    level: "important",
    target: `Policy #${policy.id}`,
    details: [
      { name: "State", value: POLICY_STATE_META[updated.state].label },
      ...(rewritten
        ? [{ name: "Now at", value: `v${updated.revision}` }]
        : []),
      ...(updated.state !== policy.state
        ? [
            {
              name: "Was",
              value: POLICY_STATE_META[policy.state].label,
            },
          ]
        : []),
    ],
  });

  return ok(updated, [
    rewritten
      ? `**${updated.title}** saved as \`v${updated.revision}\`.`
      : `**${updated.title}** saved.`,
    ...standing(updated),
  ]);
}

/**
 * Moves a policy between states without opening the editor.
 *
 * The state is on the form as well, but publishing a finished draft or
 * retiring a superseded one is a one-click decision made from the policy
 * itself, and making somebody open an editor to press save unchanged invites
 * them to change something by accident on the way past.
 */
export async function setPolicyState(
  client: Client,
  actorId: string,
  policy: PolicyRow,
  state: PolicyState,
): Promise<OpResult<PolicyRow>> {
  if (policy.state === state) {
    return fail(`That's already ${POLICY_STATE_META[state].label.toLowerCase()}.`);
  }

  const updated = store.updatePolicy(policy.id, {
    title: policy.title,
    category: policy.category,
    summary: policy.summary,
    body: policy.body,
    state,
    actorId,
  })!;

  logAction(client, {
    guildId: policy.guildId,
    actorId,
    action: `policy.${state}`,
    summary: `${POLICY_STATE_META[state].label} — "${policy.title}"`,
    level: "important",
    target: `Policy #${policy.id}`,
    details: [
      { name: "Was", value: POLICY_STATE_META[policy.state].label },
      { name: "Now", value: POLICY_STATE_META[state].label },
    ],
  });

  return ok(updated, [
    `**${updated.title}** is now **${POLICY_STATE_META[state].label}**.`,
    ...standing(updated),
  ]);
}

/**
 * Deletes one outright.
 *
 * Kept because a policy written in the wrong place, or a duplicate, is worth
 * removing rather than retiring — retiring says "this used to be the rule",
 * which would be a lie about something that never was. Anything that really
 * was in force should be retired instead, and the confirmation asks for the
 * title so this cannot be a stray click.
 */
export async function deletePolicy(
  client: Client,
  actorId: string,
  policy: PolicyRow,
): Promise<OpResult<PolicyRow>> {
  store.deletePolicy(policy.id);

  logAction(client, {
    guildId: policy.guildId,
    actorId,
    action: "policy.delete",
    summary: `Deleted the policy "${policy.title}"`,
    level: "important",
    target: `Policy #${policy.id}`,
    danger: true,
  });

  return ok(policy, [`**${policy.title}** deleted. It isn't recoverable.`]);
}

/** The line that says what the state actually means for whoever reads it. */
function standing(policy: PolicyRow): string[] {
  const meta = POLICY_STATE_META[policy.state];
  return [`${meta.emoji} ${meta.blurb}`];
}
