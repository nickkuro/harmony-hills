import type { FC } from "hono/jsx";
import type { OpenSettings } from "../../db/openStore.js";
import type { Choice } from "../guildChoices.js";
import { formatMoment } from "../../dates.js";

/**
 * Scheduling → We're open. The button that pings the staff, when each notice
 * last went out, and where they go.
 */

/** The button itself, here and on the Overview. */
export const TellStaffButton: FC<{ csrf: string; back: string; compact?: boolean }> = ({ csrf, back, compact }) => (
  <form method="post" action="/open/staff" class={compact ? "open-now compact" : "open-now"}>
    <input type="hidden" name="_csrf" value={csrf} />
    <input type="hidden" name="back" value={back} />
    <button class="btn open-btn" type="submit">
      🧺 We're open: ping the staff
    </button>
  </form>
);

const said = (at: number | null, by: string | null, names: Map<string, string>): string =>
  at === null ? "Not yet" : `${formatMoment(at)} UTC${by ? ` by ${names.get(by) ?? "somebody"}` : ""}`;

const ChannelSelect: FC<{ name: string; value: string | null; choices: Choice[]; empty: string }> = ({ name, value, choices, empty }) =>
  choices.length === 0 ? (
    <input type="text" name={name} value={value ?? ""} inputmode="numeric" placeholder="Channel ID" />
  ) : (
    <select name={name}>
      <option value="" selected={value === null ? true : undefined}>
        {empty}
      </option>
      {choices.map((choice) => (
        <option value={choice.id} selected={choice.id === value ? true : undefined}>
          {choice.group ? `${choice.group} › ` : ""}#{choice.label}
        </option>
      ))}
    </select>
  );

const RolePicks: FC<{ name: string; values: string[]; choices: Choice[] }> = ({ name, values, choices }) =>
  choices.length === 0 ? (
    <textarea name={name} rows={2} class="mono" placeholder="One role ID per line">
      {values.join("\n")}
    </textarea>
  ) : (
    <div class="chips">
      {choices.map((choice) => (
        <label class="chip">
          <input type="checkbox" name={name} value={choice.id} checked={values.includes(choice.id) ? true : undefined} />
          <span class="mark" aria-hidden="true" />
          <span>@{choice.label}</span>
        </label>
      ))}
    </div>
  );

export const OpenPage: FC<{
  settings: OpenSettings;
  staffChannel: string | null;
  staffRoles: string[];
  names: Map<string, string>;
  channels: Choice[];
  roles: Choice[];
  canTell: boolean;
  canSetUp: boolean;
  csrf: string;
}> = ({ settings, staffChannel, staffRoles, names, channels, roles, canTell, canSetUp, csrf }) => {
  const channelName = (id: string | null) => (id ? `#${channels.find((one) => one.id === id)?.label ?? id}` : null);
  const roleName = (id: string) => `@${roles.find((one) => one.id === id)?.label ?? id}`;
  return (
    <>
      <h1>We're open</h1>
      <p class="sub">
        Two ways to say the market has opened. Here, ping the staff so they come in. In Discord, a button posts the public
        notice. Both are for positions with <strong>Say we're open</strong>, given on the <a href="/settings/positions">Positions</a>{" "}
        page: tick it for supervisors and everybody above them. Each is held back for {settings.cooldownMinutes} minutes after it
        goes, so a double press or two supervisors at once only send it once.
      </p>

      <section class="manage open-card">
        <h2>Ping the staff</h2>
        {staffChannel ? (
          <p class="muted">
            Posts in {channelName(staffChannel)}
            {staffRoles.length > 0 ? <>, pinging {staffRoles.map(roleName).join(", ")}</> : ", pinging nobody: no roles are set"}.
            {settings.staffChannelId ? "" : " (The shifts channel, as no staff channel is set.)"}
          </p>
        ) : (
          <p class="muted">Pick a staff channel below first.</p>
        )}
        {canTell && staffChannel ? <TellStaffButton csrf={csrf} back="/open" /> : null}
        <p class="muted small">Last told: {said(settings.lastStaffAt, settings.lastStaffBy, names)}</p>
      </section>

      <section class="manage open-card">
        <h2>The public notice, from Discord</h2>
        <p class="muted">
          {settings.panelMessageId && settings.panelChannelId
            ? <>The button is in {channelName(settings.panelChannelId)}. </>
            : "The button isn't posted yet. "}
          {settings.publicChannelId ? <>Pressing it posts in {channelName(settings.publicChannelId)}.</> : "Pick the channel it posts in below."}
        </p>
        <p class="muted small">Last posted: {said(settings.lastPublicAt, settings.lastPublicBy, names)}</p>
        {canSetUp ? (
          <form method="post" action="/open/panel" class="actions">
            <input type="hidden" name="_csrf" value={csrf} />
            <button class="btn ghost" type="submit">
              {settings.panelMessageId ? "Redraw the button in Discord" : "Post the button in Discord"}
            </button>
          </form>
        ) : null}
      </section>

      {canSetUp ? (
        <section class="manage">
          <h2>Where they go</h2>
          <form method="post" action="/open/settings" class="stacked">
            <input type="hidden" name="_csrf" value={csrf} />
            <fieldset>
              <legend>The staff ping</legend>
              <label>
                Channel
                <ChannelSelect name="staff_channel" value={settings.staffChannelId} choices={channels} empty="The shifts channel" />
              </label>
              <label>
                Roles to ping
                <RolePicks name="staff_roles" values={settings.staffRoleIds} choices={roles} />
                <span class="muted">None ticked pings the roles every new hire is given (Settings → Roles).</span>
              </label>
              <label>
                What it says
                <textarea data-markdown name="staff_message" rows={2} maxlength={1500} placeholder="Harmony Hills Farmers Market is open! Head in and clock on.">
                  {settings.staffMessage ?? ""}
                </textarea>
              </label>
            </fieldset>
            <fieldset>
              <legend>The public notice</legend>
              <label>
                Channel it posts in
                <ChannelSelect name="public_channel" value={settings.publicChannelId} choices={channels} empty="Not set" />
              </label>
              <label>
                Roles to ping
                <RolePicks name="public_roles" values={settings.publicRoleIds} choices={roles} />
                <span class="muted">Optional: a role customers take to hear when we open.</span>
              </label>
              <label>
                What it says
                <textarea data-markdown name="public_message" rows={3} maxlength={1500} placeholder="We're open now. Come and see us!">
                  {settings.publicMessage ?? ""}
                </textarea>
                <span class="muted">Discord markdown. Under a heading saying the market is open.</span>
              </label>
              <label>
                Channel the button sits in
                <ChannelSelect name="panel_channel" value={settings.panelChannelId} choices={channels} empty="Not set" />
                <span class="muted">Somewhere supervisors see it. Only those with Say we're open can press it to effect.</span>
              </label>
            </fieldset>
            <label>
              Minutes before the same notice can go again
              <input type="text" name="cooldown" inputmode="numeric" value={String(settings.cooldownMinutes)} />
            </label>
            <button class="btn" type="submit">
              Save
            </button>
          </form>
        </section>
      ) : null}
    </>
  );
};
