import type { FC } from "hono/jsx";
import { Tag } from "../layout.js";
import type { Choice } from "../guildChoices.js";
import { FEATURES, FEATURE_META, expandGrants, permissionMeta, permissionsOf } from "../../permissions.js";
import { isSeniorPosition } from "../../positions.js";
import { POSITION_TRACK_LABEL, POWERS, POWER_META, VOLUNTEER_POSTING, type GuildConfig, type PositionDef } from "../../types.js";
import type { PositionProfile } from "../../db/positionProfileStore.js";
import { positionSlug } from "../../public/live.js";
import { PROFILE_LIMITS } from "../../ops/positionProfiles.js";

/**
 * What the website says about a position: the line on its card on the
 * positions page, and the words on its own page. The pay, whether it's hiring
 * and the apply button come from the position itself.
 */
const WebsiteWords: FC<{
  name: string;
  /** "Farmhand/Worker", or "Volunteer" for the volunteer listing. */
  keyName: string;
  slug: string;
  profile: PositionProfile | undefined;
  publicUrl: string;
  csrf: string;
}> = ({ name, keyName, slug, profile, publicUrl, csrf }) => (
  <form method="post" action="/settings/positions/website" class="stacked position-website" id={`website-${slug}`}>
    <input type="hidden" name="_csrf" value={csrf} />
    <input type="hidden" name="position" value={keyName} />
    <input type="hidden" name="anchor" value={`website-${slug}`} />
    <h3>On the website</h3>
    <p class="muted small">
      What visitors read about {name}: the line on its card on the positions page, and its own page,{" "}
      <a href={`${publicUrl}/positions/${slug}`} target="_blank" rel="noopener">
        /positions/{slug}
      </a>
      . The pay, whether it's hiring and the way to apply are added by themselves.
    </p>
    <label>
      The line on its card
      <input type="text" name="summary" maxlength={PROFILE_LIMITS.summary} value={profile?.summary ?? ""} placeholder="One sentence: who it suits, what it's like" />
    </label>
    <label>
      What the role is <span class="muted">(top of its page; the line above is used if this is empty)</span>
      <textarea name="about" rows={3} maxlength={PROFILE_LIMITS.about}>
        {profile?.about ?? ""}
      </textarea>
    </label>
    <label>
      What you'll do <span class="muted">(Markdown: **bold**, - lists)</span>
      <textarea name="duties" rows={5} maxlength={PROFILE_LIMITS.duties}>
        {profile?.duties ?? ""}
      </textarea>
    </label>
    <label>
      Requirements <span class="muted">(Markdown)</span>
      <textarea name="requirements" rows={4} maxlength={PROFILE_LIMITS.requirements}>
        {profile?.requirements ?? ""}
      </textarea>
    </label>
    <p class="muted small">
      A section with nothing written is left off the page. A photo for it, and the same words, can be set by website editors in
      the site editor's <a href={`${publicUrl}/site/positions#position-${slug}`}>Positions</a> page.
    </p>
    <button class="btn" type="submit">
      Save what the website says
    </button>
  </form>
);

/**
 * The positions page: every post the organisation has, in order of seniority,
 * and everything each one carries.
 *
 * The one place positions are made and changed. What a position opens on the
 * dashboard, the standing it gives, the Discord roles that come with it and
 * where it sits in the order are all here, side by side, because they are all
 * answers to the same question — what does it mean to hold this job.
 */

export interface PositionHolder {
  id: number;
  name: string;
  /** Held as their second job rather than their position. */
  second: boolean;
}

const Chip: FC<{ name: string; value: string; label: string; checked: boolean; note?: string }> = ({
  name,
  value,
  label,
  checked,
  note,
}) => (
  <label class="chip" title={note}>
    <input type="checkbox" name={name} value={value} checked={checked ? true : undefined} />
    <span class="mark" aria-hidden="true" />
    <span>{label}</span>
  </label>
);

const PositionCard: FC<{
  position: PositionDef;
  index: number;
  count: number;
  config: GuildConfig;
  holders: PositionHolder[];
  roles: Choice[];
  csrf: string;
  profile: PositionProfile | undefined;
  publicUrl: string;
}> = ({ position, index, count, config, holders, roles, csrf, profile, publicUrl }) => {
  const held = expandGrants(config.positionFeatures[position.name] ?? []);
  const roleIds = new Set(config.positionRoleIds[position.name] ?? []);
  const strayRoles = [...roleIds].filter((id) => !roles.some((role) => role.id === id));
  const occupied = holders.length > 0;
  // "Applications", or "Applications (2 of 3)" where only some is ticked.
  const opens = FEATURES.flatMap((feature) => {
    const all = permissionsOf(feature);
    const have = all.filter((key) => held.has(key)).length;
    if (have === 0) return [];
    const label = FEATURE_META[feature].label;
    return [have === all.length ? label : `${label} (${have} of ${all.length})`];
  });

  return (
    <details class="position-card" id={position.track === "paid" ? `position-${positionSlug(position.name)}` : undefined}>
      <summary>
        <span class="rank mono">{index + 1}</span>
        <span class="position-name">{position.name}</span>
        <Tag tone={position.track === "paid" ? undefined : position.track === "exempt" ? "warn" : "ok"}>
          {POSITION_TRACK_LABEL[position.track]}
        </Tag>
        {position.powers.map((power) => (
          <Tag>{POWER_META[power].label}</Tag>
        ))}
        {isSeniorPosition(config, position.name) ? (
          <Tag tone="bad">Senior: the board hires and moves</Tag>
        ) : null}
        <span class="muted small">
          {holders.length === 0 ? "Nobody" : `${holders.length} ${holders.length === 1 ? "person" : "people"}`}
          {opens.length > 0 ? ` · opens ${opens.join(", ")}` : ""}
        </span>
      </summary>

      <div class="position-body">
        <div class="position-order">
          <form method="post" action="/settings/positions/move">
            <input type="hidden" name="_csrf" value={csrf} />
            <input type="hidden" name="position" value={position.name} />
            <button class="btn ghost small" name="direction" value="up" disabled={index === 0 ? true : undefined}>
              ↑ More senior
            </button>{" "}
            <button
              class="btn ghost small"
              name="direction"
              value="down"
              disabled={index === count - 1 ? true : undefined}
            >
              ↓ Less senior
            </button>
          </form>
        </div>

        {position.track === "paid" ? (
          <WebsiteWords
            name={position.name}
            keyName={position.name}
            slug={positionSlug(position.name)}
            profile={profile}
            publicUrl={publicUrl}
            csrf={csrf}
          />
        ) : null}

        <form method="post" action="/settings/positions/edit" class="stacked">
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="position" value={position.name} />
          {/* The empty values let "none ticked" arrive at all. */}
          <input type="hidden" name="powers" value="" />
          <input type="hidden" name="features" value="" />
          <input type="hidden" name="roles" value="" />

          <label>
            Name
            <input type="text" name="name" value={position.name} maxlength={40} autocomplete="off" required />
            <span class="muted">
              Renaming carries the new name to everyone holding it, the pay scale and farm jobs.
            </span>
          </label>

          <fieldset>
            <legend>Track</legend>
            <label class="inline">
              <input type="radio" name="track" value="paid" checked={position.track === "paid" ? true : undefined} />{" "}
              Paid — applied for, and paid for the work
            </label>
            <label class="inline">
              <input type="radio" name="track" value="exempt" checked={position.track === "exempt" ? true : undefined} />{" "}
              Exempt — appointed, and unpaid
            </label>
            <label class="inline">
              <input type="radio" name="track" value="volunteer" checked={position.track === "volunteer" ? true : undefined} />{" "}
              Volunteer — volunteers hold it, unpaid
            </label>
            {occupied ? <p class="muted small">Can't change while somebody holds it.</p> : null}
          </fieldset>

          <fieldset>
            <legend>Standing</legend>
            <p class="muted small">
              Only a position gives these, never a Discord role, and only somebody's main
              position, not a second job. A position with Board or Management, or that opens
              Configuration, is senior: only the board accepts applicants into it, moves people
              in or out, or changes its holders' standing.
            </p>
            <div class="picks">
              {POWERS.map((power) => (
                <Chip
                  name="powers"
                  value={power}
                  label={POWER_META[power].label}
                  note={POWER_META[power].description}
                  checked={position.powers.includes(power)}
                />
              ))}
            </div>
            <ul class="muted small power-notes">
              {POWERS.map((power) => (
                <li>
                  <b>{POWER_META[power].label}:</b> {POWER_META[power].description}.
                </li>
              ))}
            </ul>
          </fieldset>

          <fieldset>
            <legend>Opens on the dashboard and in Discord</legend>
            <p class="muted small">
              The only way into these: Discord roles open nothing. Follows the character
              somebody is acting as, from their personnel record, as their position or
              second job. Any one ticked in a row lets them see that part of the dashboard;
              hover over one for what it covers.
            </p>
            <div class="perm-grid">
              {FEATURES.map((feature) => (
                <div class="perm-row">
                  <span class="perm-area">{FEATURE_META[feature].label}</span>
                  <div class="picks">
                    {permissionsOf(feature).map((key) => (
                      <Chip
                        name="features"
                        value={key}
                        label={permissionMeta(key).label}
                        note={permissionMeta(key).description}
                        checked={held.has(key)}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>Discord roles that come with it</legend>
            <p class="muted small">
              Given to whoever holds it, as their position or second job, and taken off when they
              stop.
            </p>
            {roles.length > 0 ? (
              <div class="picks">
                {roles.map((role) => (
                  <Chip name="roles" value={role.id} label={role.label} checked={roleIds.has(role.id)} />
                ))}
                {strayRoles.map((id) => (
                  <Chip name="roles" value={id} label={`Gone (${id})`} checked={true} />
                ))}
              </div>
            ) : (
              <textarea name="roles" rows={2} class="mono" placeholder="One role ID per line">
                {[...roleIds].join("\n")}
              </textarea>
            )}
          </fieldset>

          <p class="muted small">
            {position.track === "paid" ? (
              <>
                Pay is on the <a href="/treasury/rates">pay scale</a>
                {config.filledPositions.includes(position.name)
                  ? ". Marked filled, so it's taking no applications"
                  : ""}
                .
              </>
            ) : position.track === "volunteer" ? (
              "Volunteer positions aren't paid. Accepted volunteers are taken on as the first volunteer position in the order."
            ) : (
              "Exempt positions aren't paid."
            )}
          </p>

          <button class="btn" type="submit">
            Save {position.name}
          </button>
        </form>


        {occupied ? (
          <div>
            <h3>Held by</h3>
            <ul class="holders">
              {holders.map((holder) => (
                <li>
                  <a href={`/personnel/${holder.id}`}>{holder.name}</a>
                  {holder.second ? <span class="muted"> (second job)</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <form method="post" action="/settings/positions/delete" class="position-delete">
            <input type="hidden" name="_csrf" value={csrf} />
            <input type="hidden" name="position" value={position.name} />
            <label class="inline">
              <input type="checkbox" name="confirm" value="1" required /> Take {position.name} away, with
              its pay, roles and permissions
            </label>{" "}
            <button class="btn danger small" type="submit">
              Delete
            </button>
          </form>
        )}
      </div>
    </details>
  );
};

export const PositionsPage: FC<{
  config: GuildConfig;
  positions: PositionDef[];
  holders: Map<string, PositionHolder[]>;
  roles: Choice[];
  csrf: string;
  draftName?: string;
  profiles: Map<string, PositionProfile>;
  publicUrl: string;
}> = ({ config, positions, holders, roles, csrf, draftName, profiles, publicUrl }) => (
  <>
    <h1>Positions</h1>
    <p class="sub">
      Every post, most senior first. What each one opens, the standing it gives and the Discord
      roles that come with it — and the order here is the roster's order and the website's.
      Everything reads positions from this page: applications, the website, Discord's position
      lists, pay and permissions.
    </p>
    <p class="sub">
      <b>Access is by position only.</b> Discord roles open nothing on the dashboard or in the
      commands; somebody needs a personnel record holding a position that opens it. The server
      owner always has everything.
    </p>

    {/* The ranks down the left; the server-wide settings and a new position beside them. */}
    <div class="columns">
    <div class="col">
    <section class="manage positions">
      {positions.map((position, index) => (
        <PositionCard
          position={position}
          index={index}
          count={positions.length}
          config={config}
          holders={holders.get(position.name) ?? []}
          roles={roles}
          csrf={csrf}
          profile={profiles.get(position.name)}
          publicUrl={publicUrl}
        />
      ))}
    </section>
    </div>
    <div class="col">

    <section class="manage">
      <h2>Volunteering, on the website</h2>
      <p class="muted small">
        The website lists volunteering as one card, whatever volunteer positions there are. Paid positions have their words in
        their own card on the left, under <strong>On the website</strong>.
      </p>
      <WebsiteWords
        name="volunteering"
        keyName={VOLUNTEER_POSTING}
        slug="volunteer"
        profile={profiles.get(VOLUNTEER_POSTING)}
        publicUrl={publicUrl}
        csrf={csrf}
      />
    </section>

    <section class="manage">
      <h2>Server admins</h2>
      <form method="post" action="/settings/positions/strict" class="stacked">
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="strict" value="0" />
        <label class="inline">
          <input type="checkbox" name="strict" value="1" checked={config.strictPermissions === 1 ? true : undefined} />{" "}
          Manage Server alone opens nothing
        </label>
        <p class="muted small">
          Off, anyone with Discord's Manage Server permission can use every section, whatever their
          position. On, they need a position like everybody else, except for Settings, which they
          always keep so nobody can be locked out.
        </p>
        <button class="btn ghost" type="submit">
          Save
        </button>
      </form>
    </section>

    <section class="manage">
      <h2>Make a position</h2>
      <form method="post" action="/settings/positions/new" class="stacked">
        <input type="hidden" name="_csrf" value={csrf} />
        <label>
          Name
          <input type="text" name="name" maxlength={40} autocomplete="off" required value={draftName ?? ""} />
        </label>
        <fieldset>
          <legend>Track</legend>
          <label class="inline">
            <input type="radio" name="track" value="paid" checked /> Paid — people apply for it, and it
            shows on the website
          </label>
          <label class="inline">
            <input type="radio" name="track" value="exempt" /> Exempt — appointed, and unpaid
          </label>
          <label class="inline">
            <input type="radio" name="track" value="volunteer" /> Volunteer — volunteers hold it, unpaid
          </label>
        </fieldset>
        <p class="muted small">
          It starts at the bottom of the order, opening nothing. Open it above afterwards to give it
          permissions, standing and roles.
        </p>
        <button class="btn" type="submit">
          Make it
        </button>
      </form>
    </section>
    </div>
    </div>
  </>
);
