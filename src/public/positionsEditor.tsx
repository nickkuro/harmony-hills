import type { FC } from "hono/jsx";
import type { SiteAssetRow } from "../db/siteStore.js";
import type { PositionProfile } from "../db/positionProfileStore.js";
import type { PublicPosition } from "./live.js";
import { PROFILE_LIMITS } from "../ops/positionProfiles.js";
import { Thumbs } from "./editor.js";

/**
 * The site editor's Positions page: each position's words and photo, which
 * its page on the website and its card on the positions page are built from.
 * The same words are on the dashboard's Positions page, for Configuration.
 */
export const PositionsEditor: FC<{
  positions: { position: PublicPosition; key: string; profile: PositionProfile | undefined }[];
  assets: SiteAssetRow[];
  csrf: string;
}> = ({ positions, assets, csrf }) => (
  <div class="wrap page-head ed-admin">
    <div class="eyebrow">The website</div>
    <h1>Positions</h1>
    <p class="muted">
      What the website says about each position. Its card on the positions page shows the line; its own page shows the rest,
      with the photo beside it. The pay, whether it's hiring and the way to apply are added by themselves.
    </p>
    {positions.map(({ position, key, profile }) => (
      <section class="ed-card ed-position" id={`position-${position.slug}`}>
        <div class="ed-position-head">
          <h2>{position.name}</h2>
          <a class="ed-btn" href={`/positions/${position.slug}`}>
            View its page
          </a>
        </div>
        <form method="post" action="/site/positions/words">
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="position" value={key} />
          <input type="hidden" name="slug" value={position.slug} />
          <label>
            The line on its card
            <input type="text" name="summary" maxlength={PROFILE_LIMITS.summary} value={profile?.summary ?? ""} />
          </label>
          <label>
            What the role is
            <textarea data-markdown name="about" rows={3} maxlength={PROFILE_LIMITS.about}>
              {profile?.about ?? ""}
            </textarea>
          </label>
          <div class="ed-row">
            <label>
              What you'll do (Markdown)
              <textarea data-markdown name="duties" rows={5} maxlength={PROFILE_LIMITS.duties}>
                {profile?.duties ?? ""}
              </textarea>
            </label>
            <label>
              Requirements (Markdown)
              <textarea data-markdown name="requirements" rows={5} maxlength={PROFILE_LIMITS.requirements}>
                {profile?.requirements ?? ""}
              </textarea>
            </label>
          </div>
          <button class="ed-btn primary" type="submit">
            Save the words
          </button>
        </form>
        <details class="ed-position-photo" open={profile?.photoId ? true : undefined}>
          <summary>Photo{profile?.photoId ? "" : " (none)"}</summary>
          <form method="post" action="/site/positions/photo">
            <input type="hidden" name="_csrf" value={csrf} />
            <input type="hidden" name="position" value={key} />
            <input type="hidden" name="slug" value={position.slug} />
            <Thumbs name="photo" assets={assets} selected={profile?.photoId ? [profile.photoId] : []} multiple={false} />
            <button class="ed-btn" type="submit">
              Use this photo
            </button>
          </form>
          <form method="post" action="/site/images/upload" enctype="multipart/form-data" class="ed-upload">
            <input type="hidden" name="_csrf" value={csrf} />
            <input type="hidden" name="back" value={`/site/positions#position-${position.slug}`} />
            <label>
              Or upload a new one
              <input type="file" name="file" accept="image/png,image/jpeg,image/webp" required />
            </label>
            <input type="text" name="alt" maxlength={200} placeholder="What it shows, for screen readers" />
            <button class="ed-btn" type="submit">
              Upload
            </button>
          </form>
        </details>
      </section>
    ))}
  </div>
);
