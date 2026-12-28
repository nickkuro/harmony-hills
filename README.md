# Harmony Hills Farmers Market — Staff & Application System

**Local · Organic · Fresh.** The Discord bot, staff dashboard and public website
for Harmony Hills Farmers Market (GTA:W), open every weekend in Harmony on Bay
Tree Canyon Road.

Applicants press a button on a public panel, answer the questions one at a time
in their own private thread, and the finished application lands in a staff
forum channel where it can be replied to, tracked through a status pipeline, and
turned into a filled-in LSPD criminal history request with one click. Around
that sit personnel files, shifts and payroll, market events, farm jobs, sales
and wholesale orders, in-character mail and the market's website.

Built with discord.js v14 (Components V2), TypeScript and SQLite. Adapted from
the Sustainable Horizons application system, with the charity's donations, food
pantry and sponsorship features taken out.

---

## What it does

**For applicants**

- One panel with three independently openable tracks: **Volunteer**, **Paid** and
  **Exempt**. All three are listed; a closed one says so and its button greys out.
- Pressing a track's button opens a private thread just for them.
- The bot asks each question in turn. Constrained answers (title, gender, race,
  position) use a dropdown; everything else is typed. Answers are validated and
  normalised as they go — dates become `DD/MMM/YYYY`, ages are checked against
  the track's minimum, names are tidied without mangling `McAllister`.
- Progress saves after every answer, so a disconnect doesn't lose anything.
- **Get help** calls Human Resources into the thread when a question isn't
  making sense. Nothing else in there pings anybody.
- **Cancel Application** stops at any point; going quiet for the configured
  window closes the thread automatically.

**For staff**

- Every submission opens a forum post carrying the full application, with the
  configured roles pinged.
- The signed consent statement is rendered to an image and posted alongside it.
- Buttons on that post: **Reply to Applicant**, **Generate Background Check**,
  **Consent Record**, **Interview Log**, **Claim**, and a status dropdown.
- Replies go to the applicant's thread *and* by DM, with delivery confirmed back
  to you (DMs closed? you'll be told).
- When the applicant answers, the person handling it is pinged on the review
  post. Canned replies like `[interview]` expand as you send.
- Status changes notify the applicant, recolour the post, apply the matching
  forum tag, and lock the thread on a final decision.
- **Interviews go in the diary.** Set a time and both sides are told, reminded a
  day and an hour before, and the applicant answers with a button: *I'll be
  there*, or *Ask to move it* with the times that suit them.
- **The interview itself is written down.** A button on the review post hands out
  a dashboard link for pasting the whole log — Discord has nowhere that will hold
  one — and it stays on the record in full.
- **An edited reply is relayed again.** Somebody who sends a greeting and then
  edits it into a letter no longer has staff seeing only the greeting.
- `/application open` and `/application close` toggle either track; the live
  panel updates itself. **Closures can be scheduled ahead**, for the holidays,
  and close and reopen applications on their own.
- **Shifts, meetings and events** carry sign-ups, reminders and attendance, and
  attendance is what payroll pays on: rates are per shift, event, meeting and
  application closed, each with its own weekly ceiling.
- **Payroll says when it has gone out.** Settling a run posts the period, the
  headcount and the total to a channel you choose — never who got what.
- **An activity page** reads across everything the records already hold —
  shifts, events, farm jobs, applications worked — and says who has gone quiet.
  People who have left live in an **Archive** of their own, so a leaver never
  reads as somebody who has stopped turning up.
- **Farm jobs** get called out to the crew as things come up — by chance, at a
  set time, or on a cycle — with a button to take one on. Roleplay prompts, not
  orders.
- **The budget** puts the month on one page: sales in, wages and receipts
  out, and a bar per category against what it was planned to cost.

---

## Setup

### 1. Create the bot

At <https://discord.com/developers/applications>, create an application and a
bot. Under **Bot → Privileged Gateway Intents**, enable:

- **Server Members Intent** — required; the bot asks for it on start-up and
  Discord refuses the connection without it. It is what lets every page show
  the names people go by rather than their IDs.
- **Message Content Intent** — required; without it the bot cannot read typed
  answers.

Invite it with the `bot` and `applications.commands` scopes and these
permissions: *View Channels, Send Messages, Send Messages in Threads, Create
Private Threads, Manage Threads, Manage Messages, Embed Links, Read Message
History*. Add **Manage Channels** if you want `/appconfig setup-tags` or the
dedicated-channel workspace mode.

### 2. Configure and run

```bash
npm install
cp .env.example .env   # then fill in DISCORD_TOKEN and CLIENT_ID
npm run build
npm run deploy         # registers the slash commands
npm start
```

Set `DEV_GUILD_ID` in `.env` while setting up — guild commands appear instantly,
whereas global ones can take up to an hour.

### 2b. Or run it in Docker

A `Dockerfile` and `docker-compose.yml` are included. The image is multi-stage —
`better-sqlite3` is compiled in the build stage, so the runtime image carries no
compiler — and runs as the unprivileged `node` user.

```bash
DISCORD_TOKEN=… CLIENT_ID=… docker compose up -d --build
```

Or put the values in a `.env` beside `docker-compose.yml`; Compose picks it up
automatically.

**Portainer:** *Stacks → Add stack → Repository*, point it at this repo with
`docker-compose.yml` as the compose path, then add the variables under
**Environment variables**:

| Variable | Required | Notes |
|----------|----------|-------|
| `DISCORD_TOKEN` | yes | Stack refuses to deploy without it |
| `CLIENT_ID` | yes | Same |
| `DEV_GUILD_ID` | no | Register commands to one guild, instantly |
| `DEPLOY_COMMANDS` | no | Defaults to `true` |
| `TZ` | no | Log timestamps only; defaults to `UTC` |

`DEPLOY_COMMANDS=true` registers the slash commands at start-up, which replaces
running `npm run deploy` — awkward in a container. Registration is an idempotent
overwrite, so leaving it on is harmless; if it fails, the error is logged and the
bot still starts on the previously registered command set.

The database lives on the named volume `harmony-hills-market-data`
at `/app/data`. Don't move `DATABASE_PATH` outside that directory or the data
won't survive a rebuild. To back it up:

```bash
docker run --rm -v harmony-hills-market-data:/data -v "$PWD":/backup alpine \
  tar czf /backup/applications-backup.tar.gz -C /data .
```

### 3. Point it at your channels

```
/appconfig channels panel:#applications review:#application-review
/appconfig role-add target:Staff role:@HR
/appconfig role-add target:Ping on paid application role:@Management
/appconfig setup-tags
/application panel
```

`review:` must be a **forum** channel. `/appconfig setup-tags` creates a forum
tag per status so posts get tagged as their status changes — skip it and
everything still works, just without tags.

---

## Tracks

| Track | Positions | Payroll | Open by default |
|-------|-----------|---------|-----------------|
| **Paid** | General Manager, Human Resources, Store Clerk, Part Time Clerk | paid per shift, event, meeting or application | yes |
| **Exempt** | Owner, Co-Owner | **never** | no |
| **Volunteer** | none, set afterwards | never | no, and hidden |

**Volunteer** ships **closed and hidden** from the panel: the market hires paid
staff. A server that wants volunteers too can bring it back:

```
/appconfig rules hide-volunteer:False
/application open track:Volunteer
```

**Exempt** covers the owners. They hold a position, a personnel record and a
background check like anyone else, but draw no salary, so `/treasury generate`
never sees them: a payroll run only considers the Paid track.

Someone already on the books can be moved across with `/personnel track`,
which swaps the on-acceptance roles over (keeping anything both tracks share),
records the move in their service history, and tells you outright whether they
have just come **on** or **off** the payroll. Pass `position:` at the same time,
since the two tracks offer different lists.

It ships **closed**, and appears on the panel as a closed track, the same way
Volunteer and Paid do when they're shut. A server that appoints its owners
privately can leave it off the panel altogether:

```
/appconfig rules hide-exempt:True
```

That removes the section and its separator, and re-renders the live panel. It is
**presentational only** — hiding does not close the track, and existing exempt
staff, `/personnel track` and payroll are all unaffected. Hiding it while it is
still open is allowed but pointed out, since the track would go on accepting
applications with nothing on the panel to start one.

These are appointments rather than openings, so the usual shape is to open it
for one, then close it again:

```
/application open track:Exempt
/application close track:Exempt
```

Each track has its own ping roles, on-acceptance roles, minimum age, panel
wording and forum tag. Per-track behaviour lives in
[`src/tracks.ts`](src/tracks.ts) as a set of small lookups rather than
`track === "paid" ? … : …` scattered through the codebase, so adding a fourth
track is a line in each table. Questions default to **every** track and only
name `tracks:` when deliberately limited, so a new track gets the whole form
instead of silently inheriting an empty one.

## The questions

Asked in this order. Volunteer applications skip the position question, so
they're 16 questions to Paid's and Exempt's 17.

| # | Question | Type | Notes |
|---|----------|------|-------|
| 1 | Position applied for | dropdown | **Paid and Exempt only.** Paid: General Manager, Human Resources, Store Clerk, Part Time Clerk. Exempt: Owner, Co-Owner |
| 2 | Your Title | dropdown + typed | Mr. Ms. Mrs. Miss Mx. Dr. Prof. Rev., or type your own |
| 3 | First name | text | |
| 4 | Surname | text | |
| 5 | Date of Birth | text | Asks for `DD/MMM/YYYY`; American `MM/DD/YYYY` works too. Stored as `DD/MMM/YYYY` |
| 6 | Address | text | |
| 7 | City | text | |
| 8 | State | text | |
| 9 | Phone Number | text | |
| 10 | Gender | dropdown + typed | Male / Female / Other |
| 11 | Race | dropdown + typed | Caucasian / Black / Asian / Hispanic / American Indian / Other |
| 12 | Background Consent Signature | text | Shows the consent statement, then takes their full legal name as the signature |
| 13 | Today's Date ((Server Time)) | text | Send `today` to auto-fill |
| 14 | Felony charges ((OOC)) | paragraph | Long-form; posted in full in the review thread if it overflows the embed |
| 15 | GTA:W Forums ((OOC)) | text | Their forum username. `none` stores a blank |
| 16 | Discord ((OOC)) | text | Their handle. `same` uses the account they applied from |
| 17 | Timezone ((OOC)) | text | Optional. `skip` stores a blank |

The consent wording adapts per track: "as a condition of my volunteer
employment" for Volunteer, "of my employment" for Paid, "of my appointment" for
Exempt. It uses whatever organisation name is configured.

The last three are an **out-of-character section**, asked together at the end so
the in-character interview isn't interrupted by questions about the player. They
answer the same three fields `/personnel ooc` collects, so an accepted applicant
arrives with their OOC block already filled in.

All three may be declined: `none`, `skip`, `n/a` and similar store a blank
rather than the literal word, since the interview only moves on when something
is sent. Answering `same` to the Discord question uses the account they applied
from. Seeding never overwrites a value staff set by hand while the application
was open.

To change the questions, edit [`src/questions.ts`](src/questions.ts). Each entry
carries its own prompt, help text, input type and validator.

### Voice

Everything the applicant reads is written **in character**, as their Human
Resources contact at the market would say it — including validation errors:

> We're only able to take on applicants aged 18 or over for our paid positions,
> and that date puts you at 14. (( If you mistyped, just send the correct date.
> Otherwise press **Cancel Application** above. ))

Anything that is really an instruction to the *player* — accepted date formats,
which button to press, character limits — goes inside `(( double parentheses ))`.
The felony question is marked OOC in full, as it asks about the character's
backstory rather than the character.

Both the consent question and the felony question state plainly that **a
criminal record does not disqualify an applicant**, and point at the market's
expungement work — a felon reading either one should not come away thinking
they're wasting their time.

Staff-facing surfaces (the review post, `/appconfig`, `/application`) are
deliberately left plain — they're tools, not roleplay.

---

## Background check generation

**Generate Background Check** on a review post opens a modal asking for the
consent link and **your own name**. It returns, privately, the LSPD's
**Criminal History Record Request** filled in from the application. The same
form is on the dashboard under **Generate background check**.

LSPD take these on their Community Portal,
<https://lspd.gta.world/portal/records/criminal-history>, as a web form with no
API yet, so staff fill it in by hand, signed in as themselves. Everything comes
out laid out for that: the portal's own sections, labels and order, with each
value already in the shape the portal takes. On the dashboard every value to
type has its own **Copy** button, and a click on the value selects it for
copying by hand. In Discord each one is in its own code span, so one tap copies
it on a phone. A choice is named as the portal words it, to pick from its list.

| Portal field | What goes in |
|---|---|
| You are asking as | *A company without an authorisation contract*: the market asks with the applicant's signed consent, having no contract with the division yet |
| Company or firm | The organisation name |
| Link to the signed authorisation | The consent link, to the applicant's signed consent record. The portal rejects the request without it, and refuses Imgur links, so one is flagged |
| Your name | **Yours**, as the employee filing it |
| Title | Their title as Mr, Ms or Mx, the portal's only three. Mrs and Miss become Ms; anything else is left blank, which the portal allows |
| Forename, Surname | Their answers |
| Date of birth | Written out as the portal shows it, `4 Jun 1990`. Its box reads numbers day first, the other way round from ours |
| Address, City, State, Phone number | Their answers |
| Gender, Race | Their answer as one of the portal's options. A typed answer with no match is *Other*, with a note of what they wrote |
| Declaration | Tick the box |
| Signature | **Yours** again |
| Record overview | Left blank, for the records desk |

**Once the market is authorised.** With an authorisation contract the market
is on the division's authorised list, and the portal stops needing a signed
authorisation with each request. Setting `AUTHORISED_COMPANY` in
[`src/backgroundCheck.ts`](src/backgroundCheck.ts) switches it over: the request
says *An authorised company*, and the consent link becomes optional on the
dashboard and in the modal.

**Your name, not the applicant's.** The portal asks who is filing the request
and has them sign the declaration, and that is you, on the market's behalf.
The applicant's own signature is on the consent record the link points at.

Your name is pre-filled from **your own personnel file**, so it is the character
you are acting as rather than whatever your Discord nickname happens to say
today. On a paperwork trail that ends up with LSPD, the name on the file is the
one that means something. A Discord display name is only the fallback, for
somebody with no personnel file of their own.

Anything the application doesn't have is marked as missing, and flagged where
the portal won't take the form without it.

The mapping lives in one place, `buildRecordRequest` in
[`src/backgroundCheck.ts`](src/backgroundCheck.ts), which returns the fields in
order, keyed by the portal's own field names. If LSPD add an API, that list is
what it would send.

The organisation name and a default consent link are set with
`/appconfig organisation`.

### The finished background check

When LSPD send the check back, it's uploaded on the application's dashboard
page, under **Background check**: the PDF, or screenshots of it as PNG, JPEG,
WebP or GIF, up to 10 MB each and 25 MB in one go. What a file is gets read
from its own bytes, not its name, so a renamed text file, a Word document or an
SVG is refused, and an upload with one bad file in it keeps none of them.

It's somebody's criminal record, so it stays on this server: kept in the
database, never posted to Discord or the CDN, and given only to signed-in
staff. The staff thread is told one has been uploaded, with a link, and the
review post says **Background check: on file**. It shows on the personnel file
the application became too.

| | Who |
|---|---|
| Read it, or download it | Anybody who can open the application or the personnel file. Each opening is noted in the audit log |
| Upload | **Work on applications** |
| Remove | Whoever uploaded it, or management |

Deleting the application takes its files with it.

### The consent record image

When an application is submitted, the signed consent statement is rendered to a
PNG and posted in the review thread — the applicant's typed signature, the date
they gave, and a footer tying it to the application number, their Discord
account and the submission time. The wording matches what they were actually
shown, including the volunteer/paid difference. **Consent Record** on the review
post regenerates it on demand.

This is the artefact the request's "Link to the signed authorisation" is meant
to point at. **Discord attachment URLs are signed and expire**, so a Discord link
can't be given to LSPD for a request that needs to stay readable — which is what
the Zipline integration below solves.

Rendering is done with `@resvg/resvg-js`, which needs fonts present. The
Dockerfile installs `fonts-dejavu-core` for this; on a bare host, any system
sans-serif is picked up automatically. If the image ever comes out with blank
text, missing fonts is the reason.

### Hosting consent records on Zipline

Set `ZIPLINE_URL` and `ZIPLINE_TOKEN` and each consent record is uploaded to your
own [Zipline](https://github.com/diced/zipline) instance on submission. The
returned URL is permanent, stored against the application, and **pre-filled into
the Generate Background Check modal** — so the request's signed-authorisation
link points straight at the consent image with nothing to copy by hand.

| Variable | Notes |
|----------|-------|
| `ZIPLINE_URL` | Instance root, e.g. `https://i.example.com`. Trailing slashes are fine |
| `ZIPLINE_TOKEN` | Raw token from Zipline's user settings — **no `Bearer ` prefix** |
| `ZIPLINE_FOLDER` | Optional. A folder **ID**, not a name — leave blank for the root |

Both URL and token must be set; providing only one logs a warning and leaves
uploading off. Uploads use `POST /api/upload` and both the v3 (`files: [url]`)
and v4 (`files: [{ url }]`) response shapes are accepted.

The integration is entirely fail-soft. If Zipline is unreachable, returns an
error, or is not configured at all, the consent image is still attached to the
review post and staff are told in that message that the link needs re-hosting.
**Consent Record** retries the upload, so an application submitted while Zipline
was down — or before you configured it — can be given a permanent link later
without redoing anything. A failed re-upload leaves any existing link intact.

The image is re-rendered from current code every time, so a hash of the bytes is
stored alongside the URL. Pressing **Consent Record** re-uploads only when the
render has actually changed — after a layout fix, say — which keeps the hosted
copy in step with the attachment without filling the instance with duplicates of
an unchanged image.

---

## Statuses

| Status | Effect |
|--------|--------|
| 🕓 Pending | Set automatically on submission |
| 🔎 Under Review | |
| 🗣️ Interview | |
| ⏸️ On Hold | Asks why, tells the applicant, and lets them amend their answers |
| ✅ Accepted | Final — locks and archives the applicant's thread |
| ⛔ Denied | Asks why and tells the applicant. Final — locks and archives the applicant's thread |
| 🚪 Withdrawn | Final — also set when an applicant cancels or times out |

Every change is recorded with who made it and when, notifies the applicant in
their thread and by DM, and updates the forum tag.

### On Hold, and letting them fix it

**On Hold** is the one status that asks a question back. Picking it opens a box
asking what needs fixing, **one reason per line**:

```
Date of birth doesn't match the age on your forum profile
Address is missing a street name
```

Those become a bulleted list inside a proper hold letter, written in the same
voice as the reply templates and signed the same way, because from the
applicant's side there's no difference between a letter a person typed and one
the status flow produced. It's posted to their thread with an **Amend my
application** button and copied to their DMs, and the reasons are kept on the
status history.

Bullets you add yourself are stripped, so pasting a list that already reads
`- thing` doesn't come out as `• - thing`. Blank lines are dropped, and the
heading reads "requires" or "require" to match the count. There is no `[onhold]`
tag for the reply box: the letter needs the reasons, and only this modal
collects them.

A hold usually means something needs correcting rather than that the applicant
has failed, so the correction is handed back to the person who actually knows
the answer, instead of staff retyping it out of a DM.

**How the applicant amends**

1. Press **Amend my application**. They get their answers back as a numbered
   list with each current value.
2. Send the number of the one to change.
3. Send the new answer.

It runs in their thread rather than a modal, because a modal caps out at five
fields and would need rebuilding per question. New answers go through **the same
validation as the interview** — a bad date is refused and a good one is
normalised identically, so an amended record can't be shaped differently from
one typed first time. `cancel` stops at any point, and they can change as many
answers as they like in a row.

**What updates**

| Where | How |
|---|---|
| Review post | Rebuilt from the stored answers |
| Personnel record | Rebuilt, if one exists |
| Staff thread | A before-and-after notice pinging the handler |
| Audit log | Recorded as `application.amended` |

An answer resubmitted unchanged is a no-op: no notice, no log entry, no false
trail of activity.

**The consent record is deliberately not regenerated.** It's an image of a
statement the applicant signed at a point in time, and quietly redrawing it
behind everyone's back would be forging a signed document. When an amended field
appears on it, the staff notice says so and points at the **Consent Record**
button to reissue it before a background check goes out.

Leaving On Hold cancels any amendment in progress, so a half-finished edit can't
swallow the applicant's next message as though it were a question number.

## When an applicant gets stuck

Every question carries a **Get help** button beside **Cancel Application**, and
pressing it is the *only* thing in an application thread that pings Human
Resources. It posts in the thread naming the applicant, the application number
and the question they're sitting on, so whoever arrives knows what they're
arriving at without reading the thread back.

Opening a thread used to ping the roles by itself. That spent people's attention
on applications nobody had written a word into — most panel presses are somebody
having a look — and by the time a ping mattered, everybody had learned to skim
past it. The submission still pings on the review post, which is the first
moment there is actually something to read.

A press holds off the next for **ten minutes**, so a nervous double-press is one
call rather than three; a person still stuck half an hour later can ask again.
Staff pressing it are told it's the applicant's button — they're already in the
thread. If no ping roles are set for that track, the request still goes in the
thread and into the audit log, marked as having reached nobody.

## Talking to an applicant

**Reply to Applicant** posts to their thread with a ping and DMs them, both
clearly labelled as a reply from the organisation rather than an anonymous
embed. Delivery is confirmed back to you either way.

**When they answer, the person handling it gets pinged on the review post** —
whoever claimed it, falling back to whoever replied last, falling back to the
track's ping roles when nobody has touched it yet. Attachments come through as
links and there's a jump link to the original.

This works from either direction they might reply:

| They answer | What happens |
|---|---|
| In their application thread | Relayed to the review post with a ping |
| By replying to the DM | Same, plus a short acknowledgement so they know it landed |
| By editing either afterwards | Relayed again, marked as an edit |

The DM path needs the `DirectMessages` intent, which is not privileged and is
enabled in code. Without the relay a DM reply went nowhere at all: the applicant
got no error, assumed they'd been heard, and waited on an answer nobody knew to
write.

### When they edit what they sent

A message is not finished the moment it is sent. Somebody who typed
`Dear Kirsten,`, pressed enter, and then edited that same message into a full
letter used to have exactly `Dear Kirsten,` carried through — the bot heard a
message once, when it arrived, and never again. The staff post sat frozen on a
greeting, the letter sat in a thread most staff cannot open, and the handler was
pinged about a reply with nothing in it.

So an edit is now relayed like a reply, titled **✏️ They've edited their reply**
and opening with a line saying plainly that what they read earlier has been
changed. The earlier post stays where it is: the thread is a record, and *they
first said this, then made it say that* is worth more to whoever reads it back
than a post quietly rewritten under them.

Every edit posts, but the handler is pinged for **at most one in ten minutes**.
Somebody writing a letter in three passes, or fixing their own spelling twice,
would otherwise ping them for each — and a handler who learns this ping means
"they changed a comma" is a handler who stops reading it.

The rest is guard rails, each for something that would otherwise be noise:

- **Only real edits.** Discord fires the same event when a link unfurls or a
  message is pinned. Those leave the edit timestamp alone, which is how they are
  told apart, and the words last carried through are remembered so the same text
  is never relayed twice however the event arrived.
- **Only within 24 hours** of the message being sent. An edit to something from
  a fortnight ago pinging the handler reads as a fault rather than as news.
- **Only once it is with staff.** While an application is still being filled in,
  answers are sealed into the question as they are given; editing the message
  that answered question four does not change the answer on file, and saying so
  would be a lie.
- **Uncached messages are fetched first.** An edit to something sent hours ago,
  or before the last restart, arrives hollow — which is the ordinary case here,
  not the odd one.

**Staff talking in the review post does nothing and reaches nobody.** That
thread is the staff workspace; relaying it would leak internal discussion to the
applicant. Only the applicant's own messages, in their own thread or by DM, are
carried across.

**Only an application that is actually open gets relayed.** The bot's DMs are
open to the whole server and most of what lands there is not for it — a thanks,
a test, somebody who clicked the wrong name in a member list. Three kinds of
person send one, and they get three different things:

| Who | What comes back |
|---|---|
| An open application | Relayed to whoever is handling it, as above |
| Somebody who works here | A hello, a note that nobody reads that inbox, and the dashboard link |
| Anybody else | Where to start an application, with a jump link to the panel post |

The last two are sent **once per person per twelve hours**. One helpful line is
worth sending; a running commentary on every message afterwards is how people
learn to talk to a bot. A **decided** application counts as closed: relaying a
hired member's DM into the archived thread of the application that hired them
pinged whoever handled it, weeks later, in a place nobody was reading.

### Canned replies

Type a tag anywhere in the reply box and it expands on send. Text either side is
kept, so a template can be topped and tailed without being rewritten.

| Tag | What it sends | Status it sets |
|-----|---------------|----------------|
| `[interview]` | Preliminary background application accepted, asking for availability within 48 hours | 🗣️ Interview |
| `[accepted]` | Successful after interview, being taken on | ✅ Accepted |
| `[denied]` | Not progressing, invited to apply again, with the reason you give | ⛔ Denied |

**`[denied]` needs a reason.** The reply box has a **Reason** field beside the
message; the letter gives it under **Reason:**, and it's kept on the
application's history. Send `[denied]` without one and nothing goes out: Discord
offers **Add the reason**, which reopens the box with your message still in it.
Picking **Denied** from the status menu asks for a reason the same way, in its own
box, and the applicant is told it with the decision. On the dashboard, **Deny**
has its own form beside **Put on hold**. An applicant who applied on the website
sees the reason under My applications too.

**A template moves the application itself**, so there's no need to touch the
dropdown as well. The letter you send *is* the notification, so the generic
status message is **not** sent on top of it — otherwise the bot would repeat, in
its own wording, what a person just wrote properly.

Everything else about a status change still happens: history, the forum tag, the
post recolour, and on `[accepted]` the roles, nickname and personnel record. Any
problem with those is reported back to you. The status change runs **after** the
reply is delivered, because a final decision locks the applicant's thread and
locking first would leave the letter undeliverable.

If the application is already at that status it's left alone rather than being
re-stamped. If two templates in one message disagree about the outcome, the
first wins and you're told, rather than a silent coin toss deciding whether
somebody was hired.

Each one signs off with the sender's own display name and the job title from
their personnel record, falling back to the configured signature title when they
haven't got a record of their own. A tag that matches no template is left exactly
as typed rather than being stripped, since `[sic]` and `[redacted]` are things a
person might legitimately write.

One message does still follow `[accepted]` on the paid track: the request for a
bank routing number, which is how payroll gets set up. That's a separate ask
rather than a duplicate announcement, and without it nobody would ever be
prompted for their banking details.

Templates live in [`src/cannedReplies.ts`](src/cannedReplies.ts); adding one is a
single entry in `CANNED_REPLIES` and it appears in the modal hint, the help topic
and the table above.

---

## Command reference

### Everyone

| Command | Purpose |
|---------|---------|
| `/help [topic:] [public:]` | How to use the system. Topics: Applying, Your employment, Shifts, Farm jobs, Incident reports, Discipline, Meetings, Events, Reviewing applications, Personnel records, Payroll, Setting it up |
| `/about` | Version, uptime and credits |
| `/time [now:] [time:] [from:] [timezone:]` | The time in UTC and where you are, or a time converted either way. See [Converting a time](#converting-a-time) |
| `/dashboard [public:]` | The link to the staff dashboard |
| `/link code:` | Links the GTA:World account you signed in to the website with to your Discord account |
| `/employment view \| leave \| return \| resign \| reimburse` | Your own record: earnings, leave, resigning, [reimbursements](#reimbursements) |

`/help` with no topic adapts to who ran it — members get the applying and shift
guides, staff also get pointers to the staff topics. Replies are private unless
a staff member passes `public:True`.

**Applying** and **Shifts** are open to everyone, since members need both.
Shifts shows sign-ups, reminders and what to expect; for staff it also covers
scheduling, cancelling and recording attendance. The remaining topics are
staff-only and are refused for everyone else.

### `/application` — day-to-day (staff)

| Command | Purpose |
|---------|---------|
| `/application open track:` | Open Volunteer, Paid, or both. Refreshes the panel |
| `/application close track:` | Close Volunteer, Paid, or both |
| `/application closure schedule track: from: until: reason: [yearly:]` | Close applications for a while on a schedule. See [Scheduled closures](#scheduled-closures) |
| `/application closure list` | Closures running now and still to come, with their numbers |
| `/application closure cancel id:` | Call one off; a running one reopens applications now |
| `/application filled position: [filled:]` | Mark one position filled, or `filled:False` to take applications for it again. The rest of its track stays open |
| `/application panel [channel:]` | Post the panel (removes any previous one) |
| `/application refresh` | Re-render the live panel |
| `/application view id:` | Show one application. Every `id:` here is the application's number, the # on its review post and thread |
| `/application lookup user:` | List a member's applications |
| `/application stats` | Counts by status |
| `/application routing id: number:` | Record a routing number by hand |
| `/application interview id: when: [with:] [where:] [note:]` | Arrange or move an interview. Times are UTC, as for shifts |
| `/application interview-cancel id:` | Call one off and tell both sides |
| `/application recording id:` | Get the link for filing the interview log on the dashboard |
| `/application handler id: [user:]` | **Management** — put somebody on an application, or take them off when `user:` is left empty |

### Scheduled closures

For the holidays, a quiet week or a move, applications can be closed ahead of
time, from one moment to another, and open again on their own. On the
dashboard it's the **Closures** tab of **Applications**; in Discord,
`/application closure schedule`. Both need **Open and close hiring**; anybody
who can see applications can see what's scheduled.

- **Pick the tracks, the times (UTC) and what it's for.** Applicants read
  "Applications are closed for *the holidays* until 02/JAN/2027 00:00 UTC", on
  the panel, on the website and when they press a button to apply. In Discord,
  `from:` and `until:` take the same times as shifts (`24/DEC/2026 00:00`,
  `in 2h`, a pasted `<t:…>`), and `until:` also takes a length, like `8d`.
- **Nothing changes until it starts.** Then the panel redraws, the audit log
  says so, and nobody can start an application on those tracks. Anybody partway
  through one can still finish it. When it ends, the panel redraws again.
- **A track's own open or closed setting is left alone.** One closed by hand
  stays closed after a closure ends; one open stays open throughout, closed only
  for the window.
- **Repeat every year** puts it back on the same dates next year once it ends
  (29 February becomes the 28th).
- At most 60 days; close a track by hand for longer. Closures may overlap: the
  one ending last decides when a track opens again. Cancelling a running one
  reopens now.
- While one runs, every Applications tab says so at the top, and
  `/appconfig view` shows the tracks closed, with what for and until when.

### `/appconfig` — setup (Manage Server)

| Command | Purpose |
|---------|---------|
| `/appconfig channels` | `panel:` `applications:` `category:` `review:` `personnel:` `payroll:` |
| `/appconfig workspace` | Mode, naming templates, timeout, lock-on-decision |
| `/appconfig tokens` | List the naming-template tokens |
| `/appconfig role-add` / `role-remove` | Staff roles (who see applicants' channels) and per-track ping roles |
| `/appconfig acceptance` | Nickname renaming on acceptance and its template, routing numbers, and how long probation is |
| `/appconfig sales` | Payment alert channel, flag threshold, post-all, watcher on/off |
| `/appconfig rules` | Age enforcement, minimum ages, multiple/repeat applications, cooldown |
| `/appconfig organisation` | Name, non-profit URL, signature title, default consent URL |
| `/appconfig text section:` | Edit panel wording via a modal (multi-line copy) |
| `/appconfig reset-text` | Reset just the panel wording to defaults, keeping channels/roles/rules |
| `/appconfig setup-tags` | Create the forum tags |
| `/appconfig show` | Show everything currently set |
| `/appconfig reset confirm:True` | Back to defaults |
| `/appconfig purge scope:` | **Server owner only** — permanently delete this server's data |

---

## Configuration reference

### Where things happen

| Setting | Default | Meaning |
|---------|---------|---------|
| `panel` | — | Channel holding the application panel |
| `applications` | falls back to the panel channel | Channel application threads are created under |
| `category` | — | Category for application **channels** (channel mode only) |
| `review` | — | **Forum** channel submitted applications post to |
| `personnel` | — | Where personnel records are filed on acceptance |
| `payroll` | — | Where a settled pay run is announced. Empty posts nowhere |

### Threads or channels

`/appconfig workspace mode:` picks how each applicant's space is made:

- **`private_thread`** (default) — a private thread only they and staff can see.
- **`public_thread`** — a normal thread in the parent channel.
- **`channel`** — a dedicated text channel under `category`, with permissions set
  so only the applicant and the configured staff roles can see it. Needs
  **Manage Channels**.

### Naming templates

Three templates, all token-driven:

- `name-template` — applied when the thread/channel is created.
- `name-template-submitted` — applied after submission, when the character's name
  is known (needs `rename-on-submit`, on by default).
- `review-title-template` — the staff forum post's title.

Tokens: `{sequence}` `{id}` `{username}` `{displayname}` `{userid}` `{track}`
`{tracklabel}` `{position}` `{positionortrack}` `{title}` `{firstname}`
`{surname}` `{fullname}` `{date}` `{time}`

The character-name tokens are only known *after* those questions are answered, so
keep them out of `name-template`. Defaults:

```
name-template            {tracklabel}-{displayname}     → Paid-Nick
name-template-submitted  {tracklabel}-{fullname}        → Paid-John Doe
review-title-template    [#{sequence}] {fullname} — {positionortrack}
```

### What happens on acceptance

Setting an application to **Accepted** can grant roles and set the member's
server nickname to their character name. Both are off until configured.

```
/appconfig role-add target:Grant on acceptance (volunteer)  role:@Volunteer
/appconfig role-add target:Grant on acceptance (paid)       role:@Employee
/appconfig role-add target:Remove on acceptance             role:@Applicant
/appconfig acceptance rename:True nickname-template:{fullname}
```

Paid applicants get the paid roles **plus** every role that comes with the
position they applied for. A position's roles are ticked on the dashboard's
**[Positions](#positions)** page, as many as you like.

On promotion the roles swap over. Anything mapped to both the old and the new
position stays put rather than being removed and re-added, so a shared
`@Supervisors` role isn't dropped for a moment mid-promotion (or lost entirely
if the re-add fails).

The nickname template takes the same tokens as the naming templates, so
`{fullname}` gives `John Doe` and `{firstname} {surname} | {position}` works too.
Discord caps nicknames at 32 characters and the result is truncated to fit.

Both actions need permissions, and staff are told in the review thread exactly
what worked and what didn't:

- **Manage Roles** for granting and removing, and the bot's own role must sit
  **above** every role it assigns in *Server Settings → Roles*.
- **Manage Nicknames** for renaming, and again the bot's role must be above the
  member's highest role.
- **Discord never lets a bot rename the server owner** — that one is a platform
  rule, not a permission you can grant.

Roles managed by an integration (bot- or subscription-managed) can't be assigned
by anyone and are skipped with a note. Nothing here can undo the acceptance: if a
role or the rename fails, the application stays accepted and the problem is
reported for staff to fix by hand.

### Personnel records

Set a personnel channel and every acceptance files a record there:

```
/appconfig channels personnel:#personnel-files
```

A **forum** channel gets a thread per person, so records can be found and
discussed later. A **text** channel gets one message each. The record carries
their full identity (title, name, date of birth and age, gender, race), contact
details (address, city, state, phone), payroll, and the paper trail — Discord
member, application number, date taken on, and a link to their signed background
consent.

It's a live document, not a snapshot: it's filed on acceptance and edited in
place as things change, carrying a **service history** of everything that has
happened to that person.

### Promotions, standing and the roster

| Command | Purpose |
|---------|---------|
| `/personnel view user:` | Show someone's record and history |
| `/personnel roster [status:]` | Everyone taken on, grouped by standing |
| `/personnel promote user: position: [note:] [lateral:] [keep_previous:]` | Change their position. `keep_previous:True` keeps the old one as a second job |
| `/personnel second-job user: [position:] [note:]` | A job they still do alongside their position; no position takes it away |
| `/personnel track user: track: [position:] [note:]` | Move them between Volunteer, Paid and Exempt |
| `/personnel status user: status: [note:]` | Active, Probation, Reduced Activity, On Leave, Long-term LOA, Suspended, Resigned, Terminated, Retired |
| `/personnel probation user: [measure:] [length:] [default:]` | See or set one person's probation terms. **HR and management only** |
| `/personnel note user: note:` | Add a line to their history |
| `/personnel edit user: field: value:` | Correct a detail on the record |
| `/personnel add user: position: [track:]` | Open a record for existing staff |
| `/personnel ooc user:` | ((OOC)) Forum name, Discord handle and timezone |
| `/personnel rebuild-records [status:] [rename:] [include-former:]` | Rewrite filed records to the current layout |
| `/personnel activity-check user: [days:] [note:]` | ((OOC)) Ask one person if they're still around |
| `/personnel activity-sweep [status:] [days:] [quiet-days:] [note:]` | ((OOC)) Check the whole roster, after a preview |
| `/personnel activity-report [days:]` | ((OOC)) Who answered, and who didn't |

Promotions swap the **position role** over automatically — the old position's
role comes off, the new one goes on — while general roles like `@Employee` are
left alone. `lateral:True` records the move as a transfer rather than a promotion.

**A second job.** Somebody moved into one role can keep doing another: a
Store Clerk promoted to Human Resources who still works the farm. Tick **They'll
still work as … too** when changing their position on the dashboard (or
`keep_previous:True`), or set it any time under **Second job** on their file
(`/personnel second-job`). With one:

- they hold **both positions' Discord roles** and both positions' dashboard
  access;
- they're **called for both positions' farm jobs**;
- they're **paid at whichever rate is higher of the two** for each kind of
  work — Human Resources pays nothing a shift and Store Clerk nothing an
  application, so they're paid Store Clerk rates for shifts and HR rates for
  applications. The ceilings are the higher of the two, not added together;
- their file, the roster and the records list read **Human Resources (also
  Store Clerk)**, and filtering by Store Clerk finds them;
- **rank still comes from their position alone**: a second job never makes
  anybody board or management.

Taking it away removes that job's roles. Promoting somebody into what was their
second job leaves them with just the one. Each change goes in their history and
the audit log.

**The forum thread is renamed to match.** If `personnel-title-template` contains
`{position}` or `{positionortrack}`, promoting or demoting someone re-titles
their personnel thread — `Dirt McGee — Store Clerk` becomes
`Dirt McGee — General Manager`. Correcting a name does the same where the title
uses `{fullname}`.

Rather than scanning for a token, the template is simply re-rendered and
compared, so a title that doesn't depend on position is never renamed
needlessly. Note that Discord permits only **two thread renames per ten
minutes**; a rapid second promotion still applies, but the command says it's
queued rather than waiting on it.

Marking someone **Resigned**, **Terminated** or **Retired** stamps a leaving
date, recolours the record, and **takes back the roles the job gave them**.
Roles they hold for other reasons aren't touched.

The service history reads back as a career:

```
13/AUG · Taken on as Store Clerk by @HR
14/AUG · Promoted Store Clerk → Store Clerk by @HR — Strong first quarter
20/AUG · Promoted Store Clerk → General Manager by @HR
02/SEP · Terminated (was Active) by @HR — Repeated no-shows
```

Long histories keep the newest entries and drop the oldest, so a record never
outgrows what Discord will display.

### Changing several records at once

**The Owner, the Co-Owner, and anybody with the Config permission** get
tick boxes down the side of **Personnel → Records**, and a folded **Change
several at once** panel under the list. Tick people — or tick the box in the
heading, or **Everybody listed**, which respects the standing filter you're on
— pick one change, and press **Check it first**:

| Change | Does |
|--------|------|
| **Standing** | Sets it, exactly as `/personnel status` would — a departure stamps a leaving date and takes the job's roles back |
| **Position** | Promotes, or with the box ticked records a sideways move |
| **Track** | Moves them between Volunteer, Paid and Exempt, swapping the track roles |
| **Probation terms** | Gives everybody ticked who is on probation the same terms. Human Resources and management only, as on a single record |
| **Just a note** | Adds a line to each history |

An optional note goes on each person's history with any of them.

**Nothing happens on the first press.** The next page lists everybody and what
will happen to each — `Active → Suspended`, or *already Suspended — left alone* —
with a warning in red for a departure. Only its button acts, and it works once:
a refresh can't run the list twice.

Each person is changed by the same code their own record page uses, so roles,
history, the filed record and the audit log all come out as if it had been done
one by one — with one more audit entry on top saying they were done together.
Somebody who fails (a role above the bot, say) is listed with the reason and
doesn't stop the rest. At most 200 at a time, the length of the list.

The rank check is in the op, not only the page: a hand-built request from
anybody else is refused. The Owner and management don't get it by
rank — one form that can mark forty people Terminated belongs with the people
who own the place or already hold its configuration.

### The Records Desk

**Market Ops → Records Desk** is the official record of changes across the
workforce: one dated, numbered notice for every confirmation, promotion,
demotion, transfer, suspension, reinstatement, separation, termination and
retirement. Filters split it into Appointments, Promotions & Demotions,
Transfers & Reassignments, Suspensions & Reinstatements, and Terminations &
Separations, and a search looks through names, positions and reasons.

Two things stay off it:

- **Appointments, unless to an Exempt position or one only the board fills** —
  the board, management, or a position that opens Configuration. Hiring to an
  ordinary position doesn't get a notice, by hand or otherwise.
- **Leave of every kind** — On Leave, Long-term LOA, Reduced Activity —
  and coming back from it.

Anything already filed that falls under either is taken off the desk.

Nobody has to file them. The desk reads each personnel history and files a
notice for anything new — within a minute, or as soon as somebody opens the
desk — so every route counts: the record page, `/personnel`, the bulk form,
probation finishing, an application accepted. A move between positions is a
promotion or a demotion by where the two sit in the position list. The first
time the desk runs it files the whole history, so it starts full.

A notice reads like a letter: the issuing authority and the employee, the
employee's assignment, the reason, standing wording for its kind, and a signed
and dated line at the foot. Names and positions are written down when the
notice is filed, so a notice about somebody who's since been promoted, or has
left, still reads as it did on the day.

**+ Add entry** (anybody who can edit personnel) issues a notice by hand: for
something the history doesn't hold, or that happened before the desk, with any
action date and an optional paragraph printed under the standing wording. It's
signed by whoever adds it.

**Everybody signed in to the dashboard can read the desk** and every notice on
it, whatever their permissions. Their own notices are also listed on **Your
employment**.

The exceptions are hidden and deleted entries. Nothing on the desk is deleted on
its own — a notice filed in error is **hidden**, which takes it off the desk for
everybody but staff who can edit personnel. They get **Include hidden entries**
to find it again, and can bring it back. To anybody else a hidden notice reads
as not found. A notice goes for good only when its whole personnel file is
deleted, or when it's leave or an ordinary appointment, as above.

### Mail

**Market Ops → Mail** is in-character email, laid out like Outlook: folders
down the left, the folder's messages in the middle, and the open message on
the right. Nothing in it is real email; it never leaves the site.

- **Everybody on the books gets an address**, `first.last@` the organisation's
  domain, as soon as their file has a name. A second person with the same name
  gets `.2`. When somebody leaves, their mailbox closes, and mail sent to it
  comes back as **Undeliverable**. It opens again if they come back.
- **Team mailboxes**, like `hr@` or `info@`, are opened under **Setup** by
  anybody with Config. Each opens to the positions ticked on it; the board and
  Config open them all. Replies go out as the team, and the audit log keeps who
  actually sent them. A team mailbox can post a short notice of new mail in a
  channel.
- **Writing:** To and Cc take names or addresses, separated by `;`, with the
  address book offered as you type. A name two people share asks which. Reply,
  Reply all and Forward quote the message under its From/Sent/To/Subject
  header, and replies keep the conversation together. Messages can be marked
  **High importance**, and take Discord's markdown.
- **Filing:** Inbox, Drafts, Sent Items, Archive and Deleted Items, plus your
  own folders. Flag, mark unread, move, search a folder, or show only unread or
  flagged. Deleted Items empties itself after 30 days.
- **Drafts** save whatever's written, even to somebody who can't be found yet,
  and a refused send comes back as it was left.
- **Alerts:** new mail sends a DM with who it's from and the subject, never
  what it says: one DM a minute at most, however many arrive. **Mailbox
  settings** switches it off, and holds a signature for new messages.
- Nobody can open anybody else's mailbox, whatever their permissions.

**On the website, everybody else has mail too.** Signed in with GTA:World as a
character, **Mail** in the account menu opens the same three panes at
`/site/mail`, with an address on the general domain (`ava.stone@mail.sa`).

- **Partners' characters and agency members on file get a mailbox before they
  ever visit**, so staff can write first. An agency member's is theirs once
  they sign in as the character of that name through the Discord account
  they're on file with; their mail is waiting.
- **They write to our staff and teams**, by name or address, and nobody else:
  not each other. Five people a message and twenty messages a day at most. A
  blacklisted character, or somebody OOC-banned, can't send to us at all.
- A character who's on our books is sent to their staff mailbox on the
  dashboard instead.
- With their Discord linked, they get the same short DM about new mail,
  pointing at the website.

**Setup** also sets the domains: staff and teams are on the organisation's
name as a domain (`harmonyhills.com`) unless another is given, and
everybody else on `mail.sa`. Changing one moves every address across, keeping
what's before the @; a reply to mail from before still finds them by name.

### Probation

**Everybody taken on starts on Probation**, and comes off it by themselves.
Accepting an application sets the standing to Probation and starts the clock;
once they've done enough, the bot moves them to **Active**, writes it on their
history — `Probation → Active · Completed probation — 14 of 14 days served` —
DMs them, and says so in the personnel channel. Nobody has to remember.

How much is enough is the organisation's choice:

```
/appconfig acceptance probation-measure:Shifts worked probation-length:5
```

or **Settings → Acceptance** on the dashboard.

| Measure | Counts |
|---------|--------|
| **Days served** *(default, 14)* | Days since it started, **less any time away** — leave, long-term LOA, reduced activity and suspension all stop the clock |
| **Shifts worked** | Shifts turned up to, on time or late, since it started |
| **Shifts, events and meetings attended** | All three |
| **Hours credited** | Whole hours of credited attendance |
| **Until somebody passes them** | Never ends by itself |

Attendance counts by the same rule as pay: present or late, not wearing a partner
agency's hat, and on the character whose probation it is — an alt's shifts don't
carry a new character through.

**Some things wait on a person instead.** The sweep leaves somebody on probation,
and the record page says why, when:

- they're **away** — on leave, reduced activity or suspended. Nobody passes probation while they're not on the rota;
- a **warning** (or anything else that counts) was issued during it and is still in force;
- they haven't answered an **activity check**;
- they've **asked to resign**.

**Leave while on probation always goes to management.** Any leave of absence,
long-term LOA or reduced activity a probie files is held for approval, whatever
it is and however long since the last one — it's a conversation about how the
probation is going, and it pauses it. Once they come back they return to
**Probation**, picking up where they left off, not to Active.

**One person's own terms.** Human Resources and management — nobody else — can
give somebody a longer or shorter probation, a different measure, or none that
ends by itself:

```
/personnel probation user:@member measure:Shifts worked length:8
/personnel probation user:@member default:True
/personnel probation user:@member
```

The last just shows where they are. The same controls sit on their record on the
dashboard, under a progress bar. The rank check is in the op rather than on the
surfaces, so a hand-built request gets the same answer as the form. Every change
goes on their history. Shortening it past where they already are passes them
within the minute.

**By hand, as ever.** Setting somebody **Active** with `/personnel status` passes
their probation — it won't resurface the next time they go on leave. Setting
somebody **Probation** starts a fresh one, unless they're part-way through one
already (back from a leave staff put them on), in which case they pick up where
they left off. `/personnel add` for staff who predate the bot leaves them off it
unless you choose Probation.

**Upgrading.** Anybody already marked Probation gets a start date — the last time
their standing was set to it, or failing that when they were hired — and is
measured like everybody else. Anybody already past the default length is passed
by the first sweep after the update.

### Staff who predate the bot

```
/personnel add user:@member position:Store Clerk track:Paid
```

Opens a record without an application. A short form takes their character name,
and optionally date of birth, phone, address and routing number — the address is
split back into street, city and state for you. Anything left blank can be filled
in later with `/personnel edit`. They then behave exactly like anyone hired
through the application system: promotable, statusable, and on the roster.

### Bank routing numbers

New hires are asked for their routing number in their own application thread once
they're accepted, and the record is updated when they reply:

```
/appconfig acceptance collect-routing:Paid applicants only
```

`off`, `paid` (default) or `both`. The prompt is in character, with the practical
part bracketed:

> There's one last thing we need before payroll can be set up: your **bank
> routing number**. Send it here and we'll add it to your file.
>
> (( You can find it by running **/banking** in game, or at
> https://banking.gta.world — just reply with the number. ))

While the bot is waiting for that reply, **the thread is deliberately not locked**
even with `lock-on-decision` on — locking it would make the question impossible
to answer. It closes once the number arrives, and staff get a note on the review
post confirming it landed.

If someone can't supply it themselves, staff can enter it by hand and the record
updates the same way:

```
/application routing id:12 number:1234-5678
```

### Who can use what

**Access is by position only, one action at a time.** On the dashboard's
**[Positions](#positions)** page each position ticks exactly what it may do in
each part of the dashboard: Human Resources can work on applications without
being able to accept or deny, and somebody can read payroll without being able
to send money. Discord roles open nothing. Somebody needs a personnel record
whose position (or second job) holds the permission, for the character they are
acting as. `/permissions show` lists which positions hold each one.

**Administration → Who can do what** (`/access`) shows it the other way round,
for anybody who can see personnel files or holds Configuration: every
permission and rank, the positions that hold it and the people in them, with
"Nobody yet" where nobody does. Pick a person to see everything they can do,
and which of it came from a second job, or one area to see just that part.
It's read only; changes are made on the Positions page.

**Any one permission in an area lets somebody into it**: ticking **Accept and
deny** alone still lets them open the application they're deciding. Where they
can't do something, the button or form isn't shown, and the bot refuses it
anyway if it's sent by hand.

| Area | Permissions |
|------|-------------|
| Applications | **See applications** (the queue, each application, its review post) · **Work on applications** (claim, reply, interviews, holds, background checks, interview logs, and Pending, Under Review or Interview) · **Accept and deny** · **Open and close hiring** (open and close tracks, mark positions filled, the panel) |
| Personnel | **See records** (files and the activity page) · **Edit records** (notes, corrections, OOC details, routing numbers, probation terms) · **Change positions** (promote, demote, track, second jobs, adding by hand) · **Change standing** (suspend, terminate, leave, bringing back) |
| Shifts, Meetings, Events | **See** · **Schedule** (post, edit, announce, cancel) · **Record attendance** (close sign-ups, record who came; for meetings, the minutes too) |
| Payroll | **See payroll** (runs, rates, the budget, sales) · **Rates, budget and sales** (pay rates and salaries, budget lines, payment links, reviewing payments) · **Run payroll and send money** |
| Discipline | **See conduct records** · **File conduct records** (file and withdraw marks, run activity checks) · **Delete conduct records** (current or archived) |
| Incidents | **See incident reports** · **Handle incident reports** (anyone may file one) · **Delete incident reports** (with their Discord post) |
| Farm jobs | **See farm jobs** · **Manage farm jobs** (the catalogue, calling one out by hand) |
| Wholesale orders | **See partner orders** · **Handle orders** · **Order payment links** · **Partners and the catalogue** |
| Policies | **Write policies**. Everybody can read what is in force |
| Website | **Edit the website**. Positions with the mass-editing power and anybody with Configuration always hold it |
| Audit log | **Read the audit log** |
| Configuration | **Configuration**: every setting, and the Positions page |

**Positions saved before single permissions existed keep everything** they
opened: a whole area ticked then still means every permission in it, until the
position is next saved on the Positions page, when it's stored one permission at
a time.

Ranks still sit on top of permissions. Only the board accepts people into senior
positions or moves them; handing an application to somebody is management's;
deleting an application, and the blacklist, are the board's.

**Staff roles** (`/appconfig role-add target:Staff`, or Settings →
Applications) no longer open anything. They only decide who is let into an
applicant's private channel when interviews happen in channels.

**Manage Server opens everything** unless strict mode is on: tick **Manage
Server alone opens nothing** on the Positions page, or run
`/permissions strict enabled:True`, so an administrator without the right
position can't run payroll. Two deliberate exceptions prevent a lockout: the
**server owner** always has everything, and Manage Server always keeps
**Configuration**.

> **Note on Discord's own permissions.** `/application`, `/personnel`, `/shift`,
> `/treasury` and `/logs` no longer set a default member permission — otherwise
> Discord would hide them from a Finance role that lacks Manage Server, and the
> positions would do nothing. The bot enforces access and replies privately
> when someone lacks it. If you'd also rather they weren't *visible*, restrict
> them per role in **Server Settings → Integrations**. `/appconfig` still
> requires Manage Server at the Discord level as well.

### Positions

**Every position lives on the dashboard: Administration → Positions**
(`/settings/positions`, behind Configuration). It's the only place positions are
made or changed, and everything else reads them from there:

- **Applications:** the paid positions are what applicants pick from, in Discord
  and on the website, and each gets a page on the website.
- **Discord:** every `position:` option (`/personnel promote`, `second-job`,
  `track`, `add`, `/application filled`, `/treasury salary`) suggests the
  server's positions as you type, so a new one appears without redeploying
  commands. Names that aren't positions are refused.
- **Roster and website:** the order on the page is the roster's order and the
  order of the website's leadership.
- **Pay:** a new paid position appears on the pay scale to be given its rates.

Each position has:

| | |
|---|---|
| **Name** | Up to 40 characters. Renaming it carries the new name to everyone holding it, the pay scale, filled postings, farm jobs and applications in flight. Past history keeps the old name |
| **Track** | Paid (applied for, and paid), Exempt (appointed, and unpaid) or Volunteer (held by volunteers, unpaid). Can't change while somebody holds it |
| **Standing** | Powers only a position gives, never a role (below) |
| **Opens** | What it may do, one permission at a time, in a row per area. The only way in: Discord roles open nothing |
| **Discord roles** | Given to whoever holds it, as their position or second job, and taken off when they stop |

**Make** one at the bottom of the page (it starts last, opening nothing), use
**↑/↓** to move it up or down the order, and **Delete** one nobody currently
holds. Every change is in the audit log. A server that never opens the page
keeps the positions it always had: Owner, Co-Owner, Owner,
General Manager, General Manager, Store Clerk, Human Resources,
Store Clerk and Volunteer, with the standing below.

**Volunteers hold a position too.** An accepted volunteer is taken on as the
first volunteer position in the order (**Volunteer** to start with), and so is
anybody moved onto the volunteer track or added to the roster as a volunteer
without one named. Give it permissions and roles like any other. There's always
at least one: the last can't be deleted or moved to another track. Only a
volunteer position may be called "Volunteer", and renaming it leaves the
volunteer posting on the website and in Discord as it is.

#### Who can hand out a position

Positions are the only way in, so handing one out is handing out access. The
server owner and anybody with Configuration may move anybody. Everybody else
(HR with Personnel, say):

- **can't change their own position or standing**;
- can only promote, demote, move track, suspend or terminate people whose
  positions are **below their own** in the order, so nobody can act on their
  seniors;
- can't hand out a position that opens **Configuration** or carries a power
  they don't hold themselves.

**Senior positions are the board's.** A position that carries Board or
Management, or opens Configuration, is senior (marked on the Positions page).
Only the board (and the owner, and Manage Server unless strict mode is on) may
accept an applicant into one, move anybody into or out of one, or change the
standing of somebody who holds one. Configuration alone isn't enough. Everything
else is as above: Human Resources still accept and move everybody else.

#### Standing: powers that aren't features

A feature is a **job**, handed out by role or position. These are **standing**,
read only from the position on the personnel record of the character somebody is
acting as (their main position, not a second job), so an Owner's Store Clerk alt
is a Store Clerk. The server owner always has them, and Manage Server does unless
`/permissions strict` is on.

| Power | Starts on | What it unlocks |
|------|-----------|-----------------|
| **Board** | Owner, Co-Owner, Owner | The board's own decisions: deleting an application or record, paying outside the cap. Board positions count as management too |
| **Management** | The board, General Manager, General Manager | Putting somebody else's name on an application, taking an expense back off the budget |
| **Probation terms** | Management and Human Resources | Setting, extending and ending somebody's probation |
| **Mass editing and the website** | Owner, Co-Owner | Changing many records or farm jobs at once, and always editing the website |

### Rules

| Setting | Default | Meaning |
|---------|---------|---------|
| `enforce-age` | on | Reject a DOB below the track's minimum |
| `hide-exempt` | off | Leave the exempt track off the panel entirely |
| `volunteer-min-age` | 16 | |
| `paid-min-age` | 18 | |
| `allow-multiple-open` | off | Whether one member can hold several open applications |
| `allow-reapply` | on | Whether they can apply again after a decision |
| `reapply-cooldown-hours` | 0 | Wait before re-applying; 0 disables |
| `timeout-minutes` | 30 | Inactivity before an unfinished application closes |
| `lock-on-decision` | on | Lock and archive the applicant's thread once decided |

### Filled positions

A position can be marked **filled** on its own, without closing its track:
`/application filled position:General Manager`, or tick it under **Settings →
Who can apply → Positions filled**. `filled:False` (or unticking it) takes
applications for it again. A filled position:

- drops out of the position list in the Discord interview, and a menu posted
  before it was filled refuses it with "that position has just been filled";
- shows as **Filled** on the website's positions, and its Apply page says so;
- is named under Paid on the application panel ("Filled for now: …"), which
  updates by itself.

With every paid position filled, the Paid track reads **FILLED** on the panel
and its button says so rather than opening a thread; the same for
**Volunteer**. Each change is in the audit log.

### Panel wording

`/appconfig text section:` opens a modal for each part — header (title, accent
colour, image), Volunteer, Paid, OOC requirements, and the message shown when
someone clicks a closed track. Modals are used rather than command options
because the requirement lists are multi-line. The panel re-renders on save.

---

## How it's put together

```
src/
  index.ts              Client, event wiring, inactivity sweep
  interactions.ts       Routes every button/select/modal/command by custom id
  panel.ts              Components V2 panel rendering
  panelManager.ts       Posting and refreshing the live panel
  interview.ts          Workspace creation, question loop, submission, timeouts
  review.ts             Staff forum post, statuses, replies, claiming
  backgroundCheck.ts    The LSPD criminal history request, field by field
  questions.ts          The question set, validation and normalisation
  dates.ts              Date parsing, DD/MMM/YYYY formatting, age maths
  naming.ts             Template token substitution
  defaults.ts           Default panel copy and config
  permissions.ts        Staff checks
  types.ts              Domain types, statuses, tracks
  db/
    schema.ts           SQLite schema and connection
    store.ts            Typed queries
  commands/
    definitions.ts      Slash command definitions
    application.ts      /application handlers
    appconfig.ts        /appconfig handlers
```

Custom ids follow `app:<action>:<args>`, so every component stays functional
across restarts — nothing depends on in-memory listeners.

State lives entirely in SQLite (`DATABASE_PATH`, default
`./data/applications.sqlite`), so restarts mid-application are safe: the
applicant just carries on from the question they were on.

### Tests

```
npm test                   # build, then run every test
npm test -- registrations  # only tests whose names contain "registrations"
npm test -- --verbose      # list every check, not only failures
TEST_SHOTS=./shots npm test   # keep the screenshots the browser checks take
```

Each file in `test/` boots the real dashboard and website against its own
throwaway database, with a stand-in for Discord (and, for paid votes, for the
bank), and checks what a person would see and do: entering a contest, voting,
paying, editing the farm jobs sheet, scheduling a closure and so on. `npm test`
builds into `.testbuild/` first and runs the files one after another, about
half a minute in all.

- **Browser checks** (pages render without script errors, nothing scrolls
  sideways on a phone, keyboard moves in the sheet) need
  [Playwright](https://playwright.dev). It isn't a dependency of the bot; where
  it isn't installed those checks are skipped and the rest still run.
- **Migration tests** open a database made by an older version of the code, to
  prove an upgrade keeps everybody's data. They build that version from git
  history once, into `.testbuild-old/`, and are skipped in a checkout whose
  history doesn't reach back that far.

Shared helpers are in `test/support/`: `boot.mjs` starts the dashboard, and
`env.mjs` has the paths, a picture to upload, and the browser and old-build
helpers.

---

## Shifts and attendance

```
/appconfig shifts channel:#shifts reminders:60,15,0
/appconfig role-add target:Ping for shifts role:@Volunteers
/shift create title:Saturday Market starts:09:00 duration:4h location:The Stalls
```

The post carries **Coming / Maybe / Can't make it** buttons and keeps a live
head-count. Pressing the same button again withdraws the response. Times are
posted as Discord timestamps, so everyone reads them in their own local time.

| Command | Purpose |
|---------|---------|
| `/shift create` | Post a shift |
| `/shift list [past:]` | Upcoming, or shifts that have run |
| `/shift view id:` | One shift, its sign-ups and recorded attendance |
| `/shift cancel id: [reason:]` | Cancel and DM everyone signed up |
| `/shift conclude id:` | Close sign-ups and ask for attendance, once it has happened |
| `/shift attendance id: user: status: [minutes:] [note:]` | Correct one person |
| `/shift totals [days:] [user:]` | Credited time per person |

**Times are UTC, the server's time, not your own.** `starts:` accepts `in 2h`,
`+90m`, `19:00` or `7pm` (today, or tomorrow if it's passed), `20/AUG/2026 19:00`
or `20/AUG/2026 7pm` — or month first, `08/20/2026 19:00` — a raw Unix timestamp,
or a pasted `<t:…>`. 12-hour times (`7pm`, `7:30 PM`, `12am`) work anywhere a
24-hour one does, for shifts, meetings, events and interviews, and a trailing
`UTC` or `server time` is fine. Every form and command that takes a time says
it's UTC, and the reply after scheduling says so again; Discord then shows it in
each reader's own timezone, so check it reads as you meant. `duration:` takes
`90`, `1h30m` or `2h`.

#### Converting a time

`/time` on its own is the clock: UTC, and what that is where you are. Its
options convert, either way, privately:

- `now:True` — your time now, in words, and the same moment in UTC.
- `time:7pm` — your 7pm in UTC. `from:UTC → my time` goes the other way, which
  is how to read a shift posted for 19:00 UTC. A time can carry a day:
  `tomorrow 8am`, `06/DEC 7pm`, `06/DEC/2026 19:00`.
- `timezone:` — where you are: `EST`, `GMT+1`, `+5:30` or `Europe/London` (a
  named place keeps its daylight saving right). It's asked once and remembered;
  staff who gave a timezone on their application aren't asked at all.

Every answer carries a `<t:…>` stamp to paste into a post, which Discord shows
to each reader in their own time. The dashboard's **Time** page has the same
converter under its clocks, worked out in the browser, which already knows
where you are: a **Use my current time** button, or a date and time to type.

### Recording who turned up

**Record attendance** on the post opens a picker pre-ticked with everyone who
signed up. Untick the no-shows, add anyone who turned up without signing up, and
submit. Everyone selected is marked **present** with the shift length credited;
anyone who signed up but isn't selected is marked a **no-show**.

Use `/shift attendance` afterwards for the cases the picker can't express —
🟡 Late, 🔵 Excused, or a different amount of credited time.

On the dashboard, **Record attendance** on a shift's page does everyone at once:
a row per sign-up, and anybody already recorded, each with a status and credited
minutes. Rows start as what's on file, or Present for anybody coming. Change the
ones that went differently, set everybody with one click, paste the IDs of anyone
who turned up without signing up, and save once, concluding it in the same go.
Setting a row to **Not recorded** takes its record off.

Credited minutes are stored per person per shift, and only **Present** and
**Late** contribute. `/shift totals` reads them back:

```
1. @u9 — 3h across 2 shifts
2. @u1 — 2h 30m across 2 shifts
```

That table is the groundwork for paying people; the figures are already
accumulating, so a payout feature only has to decide a rate.

### Reminders

Everyone marked **Coming** or **Maybe** gets a DM, and the configured roles are
pinged **in a thread on the post itself**. Offsets are set with
`/appconfig shifts reminders:` — `60,15,0` means an hour before, a quarter of an
hour before, and at the start. The same offsets serve all three kinds.

**Reminders go in a thread, not the channel.** A busy week posts a lot of pings,
and putting them in the channel buries the posts they're about. In a thread
everything for one shift stays under the shift, and people can talk there
without cluttering the yard. Mentioning a role in a thread still notifies it, so
nothing is quieter for being tucked away.

The thread is opened on the **first reminder that needs it**, not when the shift
is posted — something nobody is reminded about shouldn't leave an empty thread
hanging off its message. Its id is then remembered, so every later reminder for
that shift lands in the same place.

Discord's own "Harmony Hills started a thread" line, which it posts in
the channel whenever the bot opens a thread under a message, is deleted as soon
as the thread is confirmed to exist: the thread already shows on the post. If
the thread can't be found, the line stays. Members' own threads are left alone.

Three things that happen in a live server, and what each does:

| | |
|---|---|
| Discord archived the thread for being quiet | Un-archived first, since posting to an archived thread fails |
| Somebody deleted the thread | The stored id is cleared and a fresh one opened |
| A member already started a thread on the post | That one is adopted — a message carries at most one thread |
| The post itself is gone | Falls back to the channel — a reminder in the wrong place beats one nobody sees |

**Interviews have their own set of offsets**, defaulting to `1440,60` — a day
and an hour. An interview is one appointment made days ahead between two people,
and the reminder that saves it is the one the evening before, long enough to
rearrange; fifteen minutes before is too late to do anything but apologise. It
follows the same rule as the shift set: only the most urgent outstanding
reminder is sent, so a bot that was off overnight says "in an hour" rather than
"tomorrow" followed a moment later by "in an hour". Set it under **Applications**
in the dashboard settings, or leave it empty for no reminders at all.

Sent offsets are recorded on the shift, so a restart can't repeat a reminder. If
the bot was down across several, it sends only the most urgent one outstanding
rather than firing three pings at once.

## Discipline and activity checks

```
/appconfig discipline channel:#hr-records activity-check-days:7
/personnel discipline user:@member type:Written Warning reason:…
/personnel record user:@member
```

Marks run 🗣️ Verbal, 📝 Written, 🚨 Final, ⏸️ Suspension, ⛔ Dismissal, plus
🌟 **Commendation** — filed identically but never counted against anyone.
`expires-days:` makes a mark lapse on its own; omit it to keep it permanent. The
member is DMed the reason, so it's written to be read by them.

`/personnel rescind id:` withdraws a mark. It **stays on file marked as
withdrawn** rather than disappearing, so the record can't be quietly rewritten.

### Current and archived, and deleting

The dashboard's **Discipline** page has two tabs. **Current** holds what was
filed in the last 30 days, plus anything older that's still running: an
activity check waiting on its answer, or a mark whose lapse date hasn't come.
Everything else moves to **Archived** on its own, with no sweep to wait for.
Archived records still count, and still show on each personnel file.

Any record, current or archived, can be **deleted** by somebody holding
**Delete conduct records**: from either tab, or from the Conduct record on a
personnel file. A page asks first, and needs a box ticked. It's for a mark that
shouldn't be on file at all, like one filed against the wrong person; one that
was right and is being withdrawn is better rescinded. The audit log keeps a line
saying it was deleted, and by whom.

Records filed from now on remember their post in the disciplinary channel, and
deleting one takes that post too unless you untick it. For older records the
post isn't known, and the page says to remove it by hand. The DM the member was
sent stays.

### (( OOC )) details on a record

```
/personnel ooc user:@member
```

Opens a box for the three things that describe the **player** rather than the
character: their **GTA:W forum username**, their **Discord username**, and their
**timezone** where they've given one. The Discord handle is prefilled from the
member, so it's a confirmation rather than retyping, and it's stored rather than
read live so a later nickname change doesn't lose what you had.

These sit in their own block at the foot of the record, under a
`### (( Out of character ))` heading with every line fenced in `(( ))`. Keeping
them last and visibly bracketed means nothing above can be mistaken for
something the character would know. The block is always present: with nothing
recorded it says so, so a gap reads as a gap rather than as an absence of the
feature.

They're held as one JSON column, so adding a fourth OOC field later is a code
change rather than another migration.

### Rebuilding filed records

```
/personnel rebuild-records
/personnel rebuild-records rename:True include-former:True
```

Personnel records are **Components V2** containers, which is what gives them
real headings, separators, the avatar beside the name, and a properly fenced OOC
block. Records filed by an earlier build went out as embeds, and a message must
carry the `IS_COMPONENTS_V2` flag to use the new layout.

Discord's documentation is explicit that the flag **cannot be removed** once
set, but says nothing about whether it can be *added* to an existing message. So
this doesn't assume: it tries an in-place edit first, keeping the message id so
every link and pin still points at the record, and falls back to re-posting only
where the edit is refused. The superseded copy is then deleted so two
contradictory records can't sit side by side — except a forum starter message,
which can't be removed without taking the whole thread with it.

It previews before doing anything, and the confirmation is single-use with a
five-minute expiry.

| Option | Effect |
|--------|--------|
| `status:` | Only this standing |
| `rename:` | Also re-title threads from the current template |
| `include-former:` | Include resigned, terminated and retired staff |

Records are rewritten **from what's stored**, so nothing is invented and nothing
is lost — anyone whose record was never filed gets one created. The reply
reports what was updated in place, re-posted, filed for the first time, renamed,
and anything that needs a look.

### 📡 OOC activity checks

```
/personnel activity-check user:@member days:7
```

DMs the **player**, not the character, asking whether they're still around. They
answer with a button — *I'm still active* or *Taking a break* — and the answer is
kept on the same record.

**Nothing happens automatically.** If nobody answers by the deadline the record
is flagged `no_response` and staff are told in the disciplinary channel; the
member's employment standing is left exactly as it was. Deciding what to do is a
person's job via `/personnel status`. Auto-dismissing someone for missing a DM
would be indefensible, so the bot won't.

If their DMs are closed the check is marked as no-reply **immediately** and you're
told, rather than waiting a week for an answer that could never arrive.

### The activity page

**Dashboard → Personnel → Activity.** Every figure on it was already being
written down — attendance for payroll, farm jobs for the rota, letters for the
applicant — and none of it was anywhere you could read across. *Has anybody seen
Marguerite lately?* meant opening four pages and holding the dates in your head,
so it got asked out loud in a channel instead, or not at all until somebody had
been gone two months.

The page is that read, done once for the whole roster. It counts nothing new and
changes nothing: a row per person, with shifts, meetings, events, farm jobs and
applications worked, the date each was last done, and how long they have been
quiet.

| Column | Where it comes from |
|--------|---------------------|
| Shifts · Meetings · Events | Attendance marked **present** or **late** |
| Farm | Jobs they took on, dated from when they claimed one |
| Applications | Statuses they moved, and letters they sent — never their own |
| Last seen | The most recent of all of those, and of their own joining date |
| Quiet for | Days since that, green under a fortnight, amber to a month, red past it |

The counts are over a window — 30, 60, 90 days or a year — and the **dates are
the most recent of each whether or not they fall inside it**, because "nothing
this month, and the last was in March" is the answer somebody actually needs. A
count of `0` means they have done it before but not lately; a dash means never.

It opens **quietest first**, because the question the page answers is who has
gone missing and the answer should not need scrolling to. Anybody never seen at
all sorts above the rest: there is nothing to compare, and it is the row most
likely to be a mistake on a record. **Roster order** puts it back.

### Who it shows, and who it doesn't

Three rows of filters, at three grains:

| Row | What it asks |
|-----|--------------|
| **Working · Away · Everyone here** | Whether they are expected to be turning up |
| The individual standings | One exactly — Probation, On Leave, and so on |
| **Doing** | One job, from the jobs somebody currently holds |

It opens on **Working** — Active, Probation and Reduced Activity — because
somebody on leave being quiet is the arrangement rather than the news, and a
page that mixes the two teaches you to ignore the red. **Away** is On Leave,
Long-term LOA and Suspended: still staff, not expected on the rota. Asking for
an exact standing overrides the group, since asking for On Leave plainly means
you want to see them.

The **Doing** picker is built from the jobs people actually hold rather than
from a fixed list, so a server that calls its positions something else gets its
own words and never an option with nothing behind it.

**Nobody who has left appears at all.** Somebody who resigned in March reading
as three hundred days quiet is not a person who has gone missing — they are a
person who left, and the two questions have nothing to do with each other.

### Activity checks from the activity page

Anybody who can **File conduct records** can send the same OOC activity check
from **Personnel → Activity**, without going to Discord:

- **Tick people** in the table, choose how many days they have to answer (the
  setting's, to start with) and an optional note, and press **See who'd be
  asked**.
- Or press **Check everybody gone quiet**: everybody on the list as filtered
  who's been quiet over a month, isn't brand new, isn't already waiting on a
  check, and hasn't answered one in the last month.
- **The preview** lists who'd be DMed and who's left out and why (already
  waiting, has left, not on our books), with their last check beside each.
  Nothing is sent until you press **Send**, and pressing it twice sends nothing
  twice.
- Each check is filed straight away and the DMs go out in the background, a
  second or so apart. Anybody whose DMs are shut is marked no reply at once.
  It's one entry in the audit log for the batch.

The **Activity check** column shows each person's latest: *Waiting* with the
days left, *Still active*, *Taking a break* or *No reply*, and a tile counts
those waiting. The column is for anybody who can see conduct records; the tick
boxes only for those who can send checks. At most 60 people in one go; for the
whole roster, `/personnel activity-sweep` in Discord.

### The archive

**The archive** is where they go instead: everybody who has resigned,
been terminated or retired, most recently gone first, with the job they held,
how they left, when, and what they did while they were here. Chips narrow it by
how they left.

The figures there are **lifetime** rather than windowed. A window is a way of
asking "lately", and there is no lately for somebody who has gone; what is
worth keeping is the whole of their time.

Nothing is deleted and nothing is hidden. These are the same records as ever,
reachable from their own page and from anywhere that already linked to them —
the archive is only the list that keeps them out of the way of the questions
they have nothing to do with.

**Several at once, from here too.** The same tick boxes and folded panel as the
records list, for the same readers, offering what makes sense for somebody who
has gone: their **standing**, to bring them back or to correct how they left,
and a **note**. Correcting how they left — Resigned to Terminated, say — keeps
the date they went, on a single record as much as in bulk. Bringing them back
clears the leaving date but doesn't give back the roles the job took away when
they left; the check-first page says so, and setting their position on each
record puts those right.

**They are off the records list and off the roster too.** A record of somebody
who left last spring answers a different question from every other row on
**Personnel → Records**, and leaving them in meant the counts across the top,
the timezone breakdown beneath them and the list itself were all quietly
describing a group nobody works with. The standing cards and chips there now
cover only the standings somebody still on the books can be in, so no filter
comes back empty by design, and an **Archived staff** button beside *Add
somebody to the roster* carries the count and the way through. An old link to
`/personnel/standing/terminated` redirects to the archive rather than showing
an empty table.

The **Roster** page never listed them, so nothing changed there.

It has no place in the menu. Looking somebody up who has left starts from
one of two questions — *who is on the books* or *who has gone quiet* — so it is
reached from the pages that ask them: the **Archived staff** button on Records,
and the line under the heading on Activity. A permanent entry in the menu would
be a section of the dashboard that nobody's working day passes through.

Two things are deliberately not counted:

- **Being paid.** Payroll runs whether or not somebody turned up, so counting it
  would reset everybody's clock on payday and the page would say nobody had ever
  gone quiet.
- **Work done in a partner's hat.** An agency hand's hours are theirs rather
  than ours. They are left out of pay for that reason, and out of this for the
  same one.

Somebody's own joining date *does* count, so a new hire reads as quiet for a
week rather than as quiet forever — which is true, unhelpful, and would put
every new hire at the top of a list of people to chase.

**A new starter gets an asterisk beside their name**, with the date they
started on hover, for their first **30 days**. A row of dashes means one of two
opposite things — somebody who has stopped turning up, or somebody who started
on Tuesday and has not been rostered yet — and the table cannot tell them apart
on its own. The asterisk is the smallest thing that can: it takes no column,
changes no count, and says why the row is empty to anybody who wonders. The
mark comes off on the day an empty row stops being explicable. Their own record
carries the same thing as a **new** tag beside when they were taken on.

The start date is read from the **hired** event rather than from their
application, because the gap between applying and being taken on can be weeks.
A record filed before those events existed, or added to the roster by hand,
falls back to the application.

The same figures appear on each personnel record, under **Activity**, with
their own application and interview dates and when they were last paid beside
them. Nothing here disciplines anybody or sends anything: it is a read, and the
sweep below is still how you actually ask.

### Checking the whole roster

```
/personnel activity-sweep
/personnel activity-report
```

Doing this one person at a time is the reason it never gets done, so the sweep
takes the roster in a single pass.

It is also the most outward-facing thing the bot does — a DM to every member of
staff — so **it previews first**. You get the exact list of who would be
contacted, who is being skipped and why, and a button to send. The
confirmation is single-use, expires after five minutes, and only whoever started
it can press it.

| Option | Effect |
|--------|--------|
| `status:` | One standing only. Defaults to **Active** and **Probation** |
| `days:` | How long they have to answer (defaults to your configured value) |
| `quiet-days:` | Skip anyone checked this recently. Default **30** |
| `note:` | A line added to every message |

**Who is left out, and why:**

- **People on leave, and former staff.** Asking someone who has resigned whether
  they're still around is a strange message to receive.
- **Anyone mid-check.** A second DM about a check they're already holding makes
  the whole thing look automated and ignorable.
- **Anyone who answered inside the quiet window.** Nagging somebody who
  confirmed last week is how a check stops being taken seriously.

DMs go out with a short gap between them, so a large roster arrives steadily
rather than as a burst that looks like spam. The preview tells you roughly how
long that will take. Closed DMs are marked no-reply as they happen and listed
back to you at the end.

`/personnel activity-report [days:]` reads the answers back in four groups: still
active, taking a break, yet to answer, and no reply. Only the newest check per
person is counted, so someone checked twice appears once. It changes nobody's
standing — that stays a decision for a person, through `/personnel status`.

## The blacklist and the OOC ban list

Two lists of people who can't be hired, both on the dashboard under
**Personnel → Blacklist**. They're the **board's alone**: only the board sees the
page, the panel on a personnel file and the reasons, and only the board can add
to them or lift an entry (the server owner always counts, and Manage Server does
unless **Manage Server alone opens nothing** is ticked).

- **The employment blacklist** is in character. It names a character, and stops
  that character being taken on again. Mark somebody from their personnel file
  (**Hiring · board only → Mark unhireable**), or add a character who never had a
  file here by name, with their GTA:W character ID if you have it. An entry
  matches the file, the GTA:W character, or the character's name (ignoring case,
  spacing and accents). The same player on another character isn't affected.
- **The OOC ban list** is out of character. It names a Discord account, and stops
  whoever plays it being hired as any character. Add an ID on the Blacklist page,
  or ban a file's account from the same panel on the file.

Where they're enforced:

| | Blacklist | OOC ban |
|---|---|---|
| Starting an application on Discord | — | Turned away |
| Applying on the website | Turned away | Turned away (by the linked Discord account) |
| Accepting an application (dashboard, review post, canned reply) | Refused | Refused |
| `/personnel add` and adding by hand | Refused | Refused |
| Bringing a former member back to a current standing | Refused | Refused |

Somebody applying through Discord gives their character's name partway through,
so a blacklisted character can still send an application in. The application
then carries a warning, and it can't be accepted.

Staff who aren't on the board are only told that somebody can't be taken on, which
list it is, and to ask the board. The audit log records who added or lifted an
entry, but never the reason. Lifting keeps the entry, marked lifted, under
**Lifted** on the page. Putting somebody on either list doesn't change the
standing of anybody still working here. Do that on their file.

## Incident reports

```
/appconfig incidents channel:#incident-reports
/incident report
```

**Anyone can report** — members as well as staff. The form asks what happened,
when and where, who was involved, the details, and **proof**, then posts it to
the configured channel and pings the configured roles.

| Command | Purpose |
|---------|---------|
| `/incident report` | File one — open to everyone |
| `/incident list [status:]` | Everything reported |
| `/incident view id:` | One report in full |
| `/incident status id: status: [outcome:] [action-taken:]` | Update it |

### Proof and the evidence thread

Proof is a **required field** on the form — links, or a description of what you
have. Because Discord modals can't take attachments, every report also opens an
**evidence thread** on its own message, and the bot pings the reporter there:

> 📎 **Evidence — incident #4**
> @reporter, please attach anything that backs this up here: screenshots, chat
> logs, video links.
>
> (( Attachments can't go in a form, which is why this thread exists. If you have
> nothing, just say so — a report without proof is still worth filing. ))

In a **forum** the post is already a thread, so evidence goes straight in it. In
a **text channel** a thread is started on the report message, which also keeps
staff discussion out of the channel and off the report itself.

### Deleting a report

Somebody holding **Delete incident reports** gets **Delete this report** at the
foot of a report's page on the dashboard. A page asks first, and needs a box
ticked. Its Discord post goes too unless you untick it: in a forum, the whole
post, evidence and all; in a text channel, the message and its evidence thread.
The audit log keeps a line saying it was deleted, and by whom, and its number is
never handed out again, even when it was the newest.

### Statuses and outcomes

| Status | Meaning |
|--------|---------|
| 🔴 Open | Filed, not yet picked up |
| 🔍 Investigating | Being looked into |
| ✅ Resolved | Dealt with |
| ⚪ Dismissed | Closed without further action |
| 🚫 **(( Voided ))** | Duplicate, test, or filed in error — an OOC act, hence the brackets |

Alongside the status, `outcome:` records **how** it was handled: ➖ No action
needed · 🤝 Resolved informally · 📘 Guidance or retraining given · ⚠️ Warning
issued · 📝 Disciplinary action taken · ↗️ Referred onward · 🚫 Unfounded ·
🔁 Duplicate report · • Other. Closing a report without one nudges you to add it.

The status dropdown on the report does the same as the command. Any closing
status DMs whoever filed it — with the outcome and what was done — so reporting
never feels like shouting into a void.

## Policies

The rules of the place, written down once and readable by everybody. A policy
has a title, a one-line summary, a category and a body in Discord markdown, and
lives in one of three states: **draft** (staff only, still being written),
**published** (in force, readable by anyone who can sign in) and **retired**
(kept, but no longer applies — a retired policy says so above its text, where it
cannot be read past on the way in).

The library is on the dashboard under Administration; reading it needs no
permission at all, and **writing needs the `policies` feature**. It is grouped
by category and ordered so a category appears once rather than twice, which is
what happens if you sort by state first.

Nothing here is enforced by the bot. It is a filing cabinet, not a rule engine:
the point is that "what is our policy on calling off a shift" has one answer in
one place, rather than three answers in three Discord threads of different ages.

## Meetings

```
/appconfig meetings channel:#board-room minutes-channel:#minutes
/appconfig role-add target:Ping for meetings role:@Management
/meeting schedule title:Owner — Q3 starts:19:00 duration:1h
```

Meetings ride the same engine as shifts — identical sign-up buttons, reminders
and attendance recording — but post to their own channel, summon their own
roles, and are styled separately so the two are never confused at a glance.

| Command | Purpose |
|---------|---------|
| `/meeting schedule` | Post a meeting with an agenda |
| `/meeting list [past:]` | Upcoming, or already held |
| `/meeting view id:` | Attendees and recorded attendance |
| `/meeting edit id: [for:] [ping:] [usual-ping:] …` | Change one already posted |
| `/meeting cancel id: [reason:]` | Cancel and DM everyone attending |
| `/meeting conclude id:` | Close sign-ups and ask for attendance, once it has been held |
| `/meeting minutes id: notes:` | Write up what was decided |

**Meetings for some positions only.** `for:` takes one or more positions,
separated by commas (suggested as you type), and the dashboard's schedule form has
the same as tick boxes. Such a meeting:

- can only be answered by people holding one of those positions, as their main
  position or a second job, and by whoever posted it. Everybody else pressing a
  sign-up button is told who it's for;
- pings those positions' own Discord roles (set on the Positions page) instead of
  the usual meeting ping, in the post and in the reminders.

`ping:` swaps the usual ping for any role you choose, whether or not the meeting is
for certain positions. On `/meeting edit`, `for:-` opens it to everybody again and
`usual-ping:True` goes back to the normal ping.

Attendance is recorded with the same **Record attendance** button, and the time
**counts towards credited hours exactly as a shift does** — so board time is paid
time when payroll runs. Meeting pay sits **outside** a position's weekly ceiling,
so a meeting adds to the total rather than eating into shift pay.

Scheduling and running meetings needs a position that opens **Meetings**
([who can use what](#who-can-use-what)).

## Events

Market events — a fundraiser, an open day, a stall. The third kind on the shift
engine: identical sign-ups, reminders and attendance, its own channel and ping
roles, and its own permission.

```
/appconfig events channel:#events default-duration:180
/appconfig role-add target:Ping for events role:@Crew
/event schedule title:Summer Open Day starts:22/AUG/2026 13:00 duration:4h location:The Orchard public-description:Tours, tastings and tree planting. Bring the family.
```

| Command | Purpose |
|---------|---------|
| `/event schedule` | Post an event for people to sign up to |
| `/event list [past:]` | Upcoming, or already held |
| `/event view id:` | Who is coming, and recorded attendance |
| `/event edit id: [description:] [public-description:] …` | Change one already posted |
| `/event cancel id: [reason:]` | Cancel and DM everyone signed up |
| `/event conclude id:` | Close sign-ups and ask for attendance |
| `/event attendance id: user: status:` | Record or correct one person |

### How times are shown

Every time on the dashboard is UTC, the server's time, the one staff type and
the game runs on, with the reader's own after it in OOC brackets:
`03/NOV/2026 5:29 PM UTC (( 12:29 PM your time ))`. Their date is only given
where it isn't UTC's, and nothing is added for somebody whose own time is UTC.
A date with no time stays UTC's date.

**Times** in the menu under your name, top right, chooses **12-hour** or
**24-hour**, and whether your own time shows at all. It's kept per character:
each character you act as has its own, and somebody acting as none keeps one for
their Discord account. The clock in the top bar follows it too. New to it, a
character reads 12-hour with their own time shown.

The public website shows times the same way: events, applications, interviews,
partner orders and race entries. Signed in, **Times** is in the menu under the
character's name, and it's the same choice as the dashboard's: picking 24-hour
on one picks it on the other for that character. Visitors who aren't signed in
read 12-hour with their own time shown. With scripting off, every time still
reads in UTC.

**Coming up** on the Overview lists the next eight shifts, meetings and events
together, soonest first, with whatever kinds you can see; an event with a public
arrival shows it under the workers' start.

### Workers and public arrive at different times

Where the workers come first to set up, give the event a **public arrival** as
well as its start: `public-arrival:` on `/event schedule` and `/event edit`, or
**Public arrive** on the dashboard. `starts:` is then when the **workers**
arrive, and the shift is theirs: the staff post, their reminders, attendance and
pay all run from it, and `duration:` is from then to the end. The public
arrival is a time (`8pm`) or how long after the workers (`1h`), and must fall
before the end.

Everything the public sees uses theirs: the public post, the website's What's
on, a registration's date (and entries closing), and the reminders for people
who pressed Interested, which come before the public time. The staff post shows
both. Moving the workers' time moves the public's with it; a dash puts the
public back with the workers. Events without one work as before.

### Two descriptions

An event has a **description**, for staff, and a **public description**, for
everyone else. The staff post and the dashboard show the first; the public post
and the website's **What's on** show only the second, so notes like who's
bringing the van never reach the public. Leave the public one empty and the
public sees just what, when and where. Both are on the dashboard's new-event and
edit forms, and on `/event schedule` and `/event edit` as `description:` and
`public-description:`.

Events made before this keep the public seeing what they saw: their old
description was copied into the public one when the database was upgraded.

### The public post

An event has two posts, and they are read by different people for different
reasons. The one in the events channel is for staff: sign-ups, the head-count,
the attendance control — it is asking *are you working this*. Set
**Events — the public post** in the settings and a second, plainer post goes to
a channel the whole server can see, asking the only question a guest has an
answer to: **do you want telling when it starts.**

It carries an **Interested** button. Pressing it again takes the mark off, the
same way the sign-up buttons work, and everyone who pressed it is DMed before the
event starts and told if it moves or is called off. The count shows on the post;
no names do, because a public channel has no business showing a roster of who is
coming. Nothing on it pings — the staff post pings the roles that have to turn
up, and an invitation that pings a whole server is an annoyance.

With no public channel set, none of this happens and events behave exactly as
they did.

**It exists as its own kind because payroll pays it differently.** For the field
roles an event counts towards the same weekly ceiling as a shift, so three
attendances of either kind reach the cap. Human Resources is paid **$10,000 per
event and nothing per shift** — which is unrepresentable if events and shifts are
the same thing.

### The wrap-up

Once an event has started, its page links to its **wrap-up**
(`/events/<id>/wrap-up`): everything about it on one page, for anybody with
**See events**.

- **Who worked it**, by their names on our books, with late arrivals and agency
  helpers marked, against how many signed up and how many pressed Interested.
- **What it took in**, and from where: entries, votes and the event's payment
  links. Refunds still to send for its money are pointed out, and not
  counted.
- **Each registration at it:** entries, free and paid votes, and the winners
  with what they entered, once results are out.
- **For a news post:** plain sentences to copy, thanking the people who worked
  it, saying what it took in and who won.

It's built fresh each time it's opened, so a late payment or results announced
afterwards show up next time. An event still running says so.

## Concluding a shift, meeting or event

`conclude` closes sign-ups once the thing has happened, and **asks whoever posted
it to record who turned up** — a message in the channel, pinging them, with a
**Record attendance** button on it:

> @poster, **Saturday Market** is done.
> Record who turned up and it'll be credited towards their hours.

Credited attendance is what payroll reads, so a concluded shift with nobody
recorded is the one state worth chasing. The prompt is **skipped when attendance
is already on file** — concluding a shift that was recorded person-by-person is
just closing it out, and asking again would be asking for work already done.

The prompt goes to the **channel rather than a DM**, and that isn't a
preference: the picker the button opens needs a guild context, so the same button
pressed inside a DM would do nothing at all.

A concluded post keeps its **Record attendance** button and loses its sign-up
buttons — you can't sign up for something that's over, but recording who came is
the entire point. A cancelled post loses both, since there was no attendance to
record.

Concluding sends **no DMs**. Unlike a cancellation, nobody who turned up needs
telling that the thing they attended took place.

## Farm jobs

Jobs around the farm, called out to whoever is on. They exist to give people a
reason to be somewhere doing something, so nothing about them is binding: a job
nobody takes simply passes.

```
/appconfig farm channel:#the-yard enabled:true
/appconfig role-add target:Ping for farm jobs role:@Crew
/farmtask add                                     # write one
/farmtask edit id:1 trigger:weekly at:10:00 days:sat
/farmtask edit id:2 season:Spring                 # only in spring
/farmtask fire id:1                               # call it out now
```

A row in the catalogue is a **template** — something that could need doing, and
the circumstances under which it should be raised. Each time one is raised it
writes a **run**, which is the thing somebody claims.

### Pings are opt in

Jobs ping **one role, and only that role**: the one set by
`role-add target:Ping for farm jobs`. People put themselves in it with the
**Ping me for jobs** button, which is on every job post.

They used to ping whatever roles the job's positions mapped to, which meant
holding a job role was the same thing as consenting to be pinged by it. Somebody
who wanted the work but not the notifications had no way to say so short of
giving up the role, and a busy day read as noise nobody could turn off.

The button is on **every** post, including finished jobs and ones nobody can
claim. Opting out has to be reachable from whatever post prompted somebody to
want out, and a card with no buttons would be a dead end.

**Positions still say who a job is for.** They narrow who a random assignment
can land on, and they still show on the card. They just no longer decide who
gets tapped on the shoulder about it. A job assigned to one person by name still
pings that person, opt-in or not, because it was addressed to them rather than
broadcast.

With no role configured, jobs post with no ping at all, and the button says so
rather than doing nothing.

### When one comes up

| Trigger | What it means |
|---------|---------------|
| **By chance** | A percentage per hour, so it turns up unannounced |
| **Every day** | At the same time each day |
| **Weekly** | At a set time on the days you pick |
| **Monthly** | At a set time on one day of the month |
| **Every so often** | On a fixed cycle, in minutes |
| **Only when called** | Never on its own; `/farmtask fire` only |

The chance figure is **per hour**, and the sweep converts it to the per-tick
odds that actually produce that rate. Rolling the hourly figure once a minute
would fire it sixty times too often; rolling only on the hour would skip an
hour entirely whenever the bot restarted across the boundary.

Daily, weekly and monthly are one mechanism told apart by which dates count, so
they behave identically in every other respect: each goes at its time, at most
once that day, and **catches up rather than skipping** if the bot was down when
the moment passed.

A monthly day is capped at **28**, so no month quietly misses one.

The **random** triggers — by chance and every so often — additionally carry a
window: the hours they may come up in, and which days. A window written
backwards (`22:00` to `04:00`) is read as a night shift rather than as an
empty range, because that is what somebody setting one means by it.

**Scheduled jobs have no window at all.** Their time of day *is* the schedule,
so a window around it could only ever contradict it. That used to be enforced
by refusing to save the contradiction; not having it to get wrong is better.

### Time of year

A separate axis from the trigger: the trigger says how often, the season says
whether the job applies yet.

```
/farmtask edit id:7 season:Spring
/farmtask edit id:8 season:spring,summer
/farmtask edit id:9 season:custom season-from:20/AUG season-until:31/OCT
```

Frost management is a daily job that only means anything in spring; harvest
picking runs every day from late August through October and not once otherwise.
Without this, both would need pausing and resuming by hand twice a year.

**Several can apply at once**, because plenty of jobs do: pruning is spring
*and* summer, and a job can want doing at either end of the year without wanting
doing in between. Tick as many named seasons as fit, add a custom range beside
them, or tick nothing for all year.

The season is checked **before anything else**, so an out-of-season job is not
a near miss — it does not apply, and nothing after that point is asked about
it. The list and the job page both mark one as *out of season* so it never
looks broken.

Named seasons are northern-hemisphere and only fill the two dates in, so a
custom range behaves identically. A range running backwards (1 December to 28
February) wraps the year end, which is the case a naive comparison reads as
"never".

### Partner agencies

A partner farm's hands might help out on market day. They can be
called on for a job the same way a position can:

```
/appconfig agency name:SANFIRE role:@SanFire
/farmtask edit id:12 agencies:SANFIRE
```

On the dashboard the agencies and their roles are set up on **Partners →
Agencies → Setup**, a tab beside the people on file, for anybody with the
Config permission. (It used to be under Settings; an old Settings link lands on
the tab.) Somebody with Config but not personnel goes straight to Setup.

**Their work is theirs to pay for, not ours.** Attendance recorded against an
agency never reaches a payroll run and never earns credited hours.

**Alt characters are the reason this isn't a role check.** One account can play
a Store Clerk here *and* a SanFire hand, and both roles sit on it at once, so no
amount of looking at roles can say which one turned up today. Instead the
sign-up carries the answer: anybody holding more than one hat is asked which
character is coming, and the choice is stored beside their RSVP.

- Somebody with **one** hat is never asked — there is only one answer.
- Somebody with **none** counts as a guest of ours, which pays nothing anyway.
- Somebody who has **left** keeps only their agency hat, not both.

Attendance inherits the hat from the sign-up, because that is where the choice
was made and asking twice would let the two disagree. Somebody who turned up
without signing up counts as one of ours; `on-behalf-of:` on
`/shift attendance` corrects it either way.

The sign-up and attendance tables on the dashboard tag agency rows, so an
absence from payroll reads as intended rather than as a bug.

#### Agency members on file, and what each agency turns up for

The **People & turnout** tab of **Partners → Agencies** keeps people from each agency on file: the agency,
their Discord account, their character's name and an optional note (a rank or
a station), and nothing more. They're kept apart from the roster, so they're
**unpaid**, have **no access** to the dashboard, and never meet payroll,
activity checks, probation or permissions. Putting somebody on file can give
them the agency's Discord role; taking them off can take it back.

Being on file is a hat of its own: somebody on file with SANFIRE signs up as
SANFIRE even without the role. Attendance recorded by hand for somebody who
never signed up is put down to their agency when they're on file with just one
and aren't on our books.

The page counts each agency's help from the attendance recorded on shifts,
meetings and events, over 30 days, 90 days, a year or all time: how many times
its people **turned up** (present or late), the **hours** worked (as recorded,
or the shift's length where none was), how many **people** came, how many are
**on file**, how many of the turn-ups were at **events**, the **no-shows**, and
when somebody last came. Under the cards, a row per person says the same for
each of them, including anybody who came wearing the agency's hat without being
on file, marked *not on file*. Taking somebody off file keeps what they turned
up for counted.

Seeing the page needs any Personnel permission; putting people on file or
taking them off needs **Change positions**, as adding to the roster does.

### Areas

`area:` files a job under a part of the farm — Apple Field, the Produce Stand, the
Lab, whatever suits — and the list groups by it. Nothing else depends on it.
It exists because a catalogue of fifty jobs in one flat table is unreadable,
and the areas are yours to invent rather than ours to hardcode.

### Editing many at once: the sheet

**Farm jobs → Edit jobs in a sheet** puts the whole catalogue on one page, a
row per job, the way a shop owner edits a page of products at once. Change as
many cells as you like (name, area, where, urgency, pay, how it comes up,
chance, time, interval, cooldown, weight, takeable, live) and **Save** them
together. Filter by area or search by name to work on part of it.

- **Changed cells are marked** and the save bar counts them. Enter and the
  arrow keys move up and down a column. **Columns** hides the ones you don't
  need, and the page remembers. Leaving with unsaved changes asks first.
- **All or nothing.** If any row is wrong (a pay of "lots", an empty name),
  nothing is saved. The sheet comes back with what you typed, and each bad row
  is marked with why.
- **Fill a column.** Tick rows in the box beside each name (a box in the
  header ticks them all, and shift-click ticks a run), pick a column in the
  save bar, give it a value, and press **Fill**: every ticked row gets it,
  marked as a change, to look over and save with the rest. Pick and tick
  columns (urgency, how it comes up, takeable, live) offer their choices.
  Nothing is saved by filling.
- **Only changed rows are written**, with one audit entry for the save.
- **A row somebody else changed** after you opened the sheet is refused rather
  than overwritten. Reload to see their change.
- Seasons, days of the week, agencies and the wording stay on each job's own
  page, a click away from its `#` number.

It changes many jobs at once, so it's held to the same rule as the other bulk
tools: **Manage farm jobs** plus the **Mass editing** power (the Owner and
Co-Owner to start with), or the Config permission.

### Keeping it sane

Three things stop a full catalogue turning into a wall of pings:

- **A cooldown per job**, so the same one doesn't repeat too soon.
- **A quiet window** after each random job, server-wide.
- **A daily cap** across every trigger.

The quiet window holds back **random jobs only**. A job set for 09:00 is
somebody's decision about when it should happen, and a stray post ten minutes
earlier shouldn't cancel it.

At most one random job comes up per tick, and the roll is made **once for the
group** rather than once per job — so adding jobs makes the farm more varied
without making it noisier. Which one wins is weighted.

### Who gets called

A job names **positions**, resolved to roles through the same `positionRoleIds`
mapping that grants those roles on acceptance — so "Store Clerk" means the
same people here as everywhere else. Naming nothing falls back to the default
ping roles.

`who:random` picks **one person off the roster** instead of putting it to the
group, skipping anyone on leave, suspended or gone. If nobody suitable is on the
roster it goes to the group rather than staying silent: the job still wants
doing, it just has nobody's name on it.

### Taking one on

Most posts carry **I'll take it**. Once somebody has it the buttons become
**Done** and **Can't do it after all**. These are open to anyone who can see the
channel, deliberately — making people pass a permission check to say they
watered the polytunnel would defeat the point.

Whoever presses **Done** gets the credit even if somebody else claimed it and
wandered off. The point is that the work happened.

**Make a shift of it** is the one button on a job that isn't open to everybody.
Some jobs want a crew and an hour set aside rather than one person with a
spare ten minutes, and this turns the one into the other: it opens a form
already filled in from the job — its title, where, and what needs doing — with
only the time left to type. What comes out is an ordinary shift, made by the
same op `/shift create` uses, so it carries sign-ups, reminders, attendance and
pay like any other.

It is gated on the **shifts** permission, which already means "may put a shift
on the board" — a button gated on anything else would open a form and then
refuse to save it. A shared post can't label itself per reader, so it sits there
for everyone and turns away anybody without that permission; it disappears once
the job is marked done, since a shift for finished work is nobody's idea of one.

**`/farmtask refresh-posts` puts it on the jobs that went out before it
existed.** A Discord message keeps whatever components it was posted with, and
a job card is only redrawn when something about the run changes — so a job
nobody has picked up, which is exactly the pile worth making a shift of, is the
one where nothing ever does. The sweep redraws every job still on the board
from the same code that draws a fresh one, and reports how many it did, how
many nobody has taken, and how many it couldn't reach because the message or
its channel has gone. Nothing about the jobs themselves changes: no claim, no
completion, no new post, and running it twice does the same thing twice.

It stops there deliberately. *Making* the shift needs a time, and only a person
knows when the crew can be there — which is what the form asks for.

| Command | Purpose |
|---------|---------|
| `/farmtask add` | Write a job: title, what needs doing, where, positions |
| `/farmtask edit id:` | Set when it comes up, its season, its area. With only `id:`, rewrites the wording |
| `/farmtask list` | Every job, and how the caller is set up |
| `/farmtask show id:` | One job in full |
| `/farmtask fire id:` | Call it out now, ignoring window, cooldown and cap |
| `/farmtask pause id:` / `resume id:` | Stop or restart one without deleting it |
| `/farmtask remove id:` | Delete the template. Jobs already called out stay |
| `/farmtask history` | What has been called out lately, and who took it |
| `/farmtask refresh-posts` | Redraw every job still on the board, so older posts gain the buttons added since |
| `/farmtask edit id: pay:` | What a job pays, once proof is approved. `0` is unpaid |
| `/farmtask pick job:` | Anybody on the books: pick a job to do yourself. See [Paid farm jobs](#paid-farm-jobs) |
| `/farmtask proof job: screenshot: [note:] [helper:]…` | Send proof a job is done, with up to two screenshots and four helpers |
| `/farmtask mine` | Your jobs on the go, and how your proof is getting on |
| `/farmtask putback job:` | Put back a job you picked |

### Paid farm jobs

Jobs can pay. Give one a price (**Pays** on its page, or `/farmtask edit id:
pay:`) and it's paid to whoever does it, once their proof is approved. Jobs
still come up on their own exactly as before; on top of that, anybody on our
books can pick one to do themselves.

- **Picking:** `/farmtask pick` in Discord, or **Your employment → Farm jobs** on
  the dashboard, offers every live, takeable, in-season job with its pay. A
  picked job is theirs for 24 hours, then goes back; three at a time at most.
  The same job can't be picked again by the same person inside its cooldown
  (an hour at least). Picking doesn't touch the caller: no cooldown, no count,
  nothing against the day's allowance.
- **Proof:** a screenshot or up to four (PNG, JPEG, WebP or GIF, 4 MB each), a
  line about it, and who came along, from `/farmtask proof` or the same page.
  Screenshots are kept by the bot, as Discord's links stop working after a day.
  **Done** on a paid job that came up on the board asks for proof the same way;
  an unpaid job is still marked done with a press.
- **Review:** **Farm jobs → Proof of paid jobs** (badged on the menu) shows each
  one with its screenshots, note, helpers and what it comes to. Anybody with
  **Manage farm jobs** approves or rejects it, with a note; a rejection needs
  one. Nobody can approve their own. Whoever did it is DMed either way, and paid
  helpers are told their bonus.
- **Review in Discord:** set a **Proof channel** under Farm jobs settings and
  each new proof is posted there too, screenshots and all, with **Approve** and
  **Reject** buttons (Reject asks for the reason). The same rules hold: only
  Manage farm jobs, never your own. Once it's decided, there or on the
  dashboard, the post says who decided it and how, and the buttons come off.
- **Pay:** approved jobs go on the next payroll run as **Farm jobs** and **Farm
  job bonuses** lines, in the period the proof was approved in. The pay and
  bonus are as they stood when the proof was sent, so repricing a job later
  changes nothing already earned. They count whatever the attendance floor, and
  on top of an agreed personal rate.
- **Bringing others along:** set **Bonus for bringing others along** under
  Settings → Farm jobs. With anybody named as helping, the one who did the job
  gets it once, and so does each paid employee they brought. Volunteers can be
  named and count toward it, but payroll never pays volunteers, so they draw
  nothing; the same goes for a volunteer doing a job themselves.

| Setting | Default | Meaning |
|---------|---------|---------|
| `farm channel:` | — | Where jobs are called out. Nothing fires while unset |
| `farm enabled:` | `false` | Whether jobs come up on their own at all |
| `farm quiet:` | `90` | Minutes of quiet after a random job |
| `farm daily-cap:` | `6` | Most jobs in one UTC day. `0` for no limit |
| `role-add target:Ping for farm jobs` | none | The opt-in role jobs ping. Handed out by the **Ping me for jobs** button |

Managing the catalogue sits behind its own **Farm jobs** permission, opened per
position on the Positions page. The whole thing ships **off**: a bot that starts
calling out jobs on its own the moment it updates is a bad surprise.

## Payroll

Pay is **earned per thing attended**, not a flat wage. Each position has a rate
per shift, per meeting and per event, plus a rate per application closed, and
each of those has a ceiling for the period. Somebody who worked one shift earns
one shift's rate.

```
/treasury settings period:Weekly
/treasury salary position:General Manager per-shift:15000 per-event:15000 cap:45000
/treasury generate
```

`/treasury generate` works out who is owed what and attaches a
`destination_routing,amount,comment` CSV ready to upload to the GTA:W banking
app's bulk transfer.

### The scale, as shipped

A starting point: set the market's real figures on the dashboard's Positions
page or with `/treasury salary`.

| Position | Per shift | Per event | Per meeting | Per application | Ceiling |
|----------|-----------|-----------|-------------|-----------------|---------|
| General Manager | $15,000 | $15,000 | $15,000 | — | $45,000 on shifts and events |
| Human Resources | — | $10,000 | — | $5,000 | $30,000 on events |
| Store Clerk | $11,000 | $11,000 | $11,000 | — | $33,000 on shifts and events |
| Part Time Clerk | $8,000 | $8,000 | $8,000 | — | $16,000 on shifts and events |

**Shifts and events share one ceiling**, because the agreed weekly maximum
covers them together: three shifts, or two shifts and an event, both come to the
cap. **Meetings are paid on top of it** and ship uncapped, so a busy week of
meetings adds to the total without limit — set a meeting ceiling if that isn't
wanted.

Ceilings are stored in **whole dollars rather than as a number of shifts**. The
figure that was agreed is 45k, so 45k is what's written down; a count would have
to be multiplied back out to check it, and it wouldn't answer what happens when
somebody attends two shifts and an event.

**Human Resources is on a different basis.** No shift pay: $5,000 per
application closed, plus $10,000 per event up to $30,000. The application fee
follows **whoever claimed it** — see below.

Everything here is editable, per position, from
[the dashboard's pay scale page](#the-pay-scale-from-the-browser) or with
`/treasury salary`.

| Command | Purpose |
|---------|---------|
| `/treasury generate [period:]` | Draft a run and produce the CSV |
| `/treasury confirm run:` | Mark a run paid after uploading its CSV |
| `/treasury cancel run:` | Throw away a draft. Refused once a run is settled |
| `/treasury pay run:` | Send a run through Fleeca directly (needs an API key) |
| `/treasury send amount: [user:] [routing:] [reason:]` | Pay one person outside payroll |
| `/treasury expense amount: category: for: [paid-to:] [receipt:] [date:]` | Write down money spent, for [the budget](#the-budget) |
| `/treasury runs` | Past and pending runs |
| `/treasury sales [flagged:] [days:]` | Money that has come in |
| `/treasury payment-link amount: [description:] [sandbox:]` | Create a link to give a customer. Live unless you ask for sandbox |
| `/treasury balance` | Merchant account balance (needs an API key) |
| `/treasury salary position: [per-shift:] [per-event:] [per-meeting:] [per-application:] [cap:] [meeting-cap:] [application-cap:] [clear:]` | Set a position's rates. Only what you pass changes |
| `/treasury override user: amount:` | A personal figure that **replaces** the calculation |
| `/treasury rates` | The whole scale as configured |
| `/treasury settings` | Pay period, attendance floor, CSV comment |

A **personal rate replaces the calculation rather than adding to it**. Somebody
on an agreed figure draws exactly that and no per-shift pay on top, because the
alternative is paying them twice for the same week.

### Paying outside the ceiling

Some weeks somebody works more than the scale was written for: a cover
fortnight, a harvest push, a manager standing in for two people. A ceiling is
the agreed maximum for an **ordinary** week rather than a rule about what
anybody may ever be paid, so a single shift, event or meeting can be marked
**exempt** and paid on top of it.

An exempt attendance earns its position's full rate, isn't trimmed by the
ceiling, and **doesn't eat into it** either. Four ordinary shifts against a
$42,000 ceiling still come to $42,000, and an exempt fifth adds its $14,000 on
top. It gets its own line on the payslip — *Shifts (outside the cap)* — so the
working still adds up on the page.

**Only the board may grant one** — Owner, Co-Owner, Owner. The
tick box isn't shown to anybody else, and `cap-exempt:` from anybody else is
refused with a note to schedule it as normal and ask them. That check lives in
the scheduling code rather than only on the form, because this is the one switch
that pays somebody above the agreed scale, and it fails closed if the roles
can't be read.

Set it when the thing is created, or at any point afterwards:

```
/shift create title:Harvest push starts:19:00 cap-exempt:True
/shift edit id:41 cap-exempt:True
```

or tick **Paid outside the cap** on the dashboard's shift form. An edit that
doesn't touch the box leaves the exemption as it was. An exempt shift says so on
its own post and carries an *outside the cap* tag on the dashboard, so nobody
signs up to one without seeing why it is different.

### Pay periods

Runs are tracked against **calendar periods** — `2026-08` monthly, `2026-W33`
weekly (ISO weeks, Monday-based, UTC) — so "has August been paid?" has an
answer. `period:` accepts `last` (the default, meaning the period that just
ended), `current`, or an explicit key; `2026-8` and `2026-w33` are understood too.

### Not paying twice

`/treasury generate` stores the run as a **draft**. Settling it — either
`/treasury confirm` after a manual CSV upload, or `/treasury pay` — marks
everyone on it paid for that period.

Generating again for the same period then **leaves those people out** and lists
them under *Already paid*. So the safe loop is: generate, pay the people who can
be paid, fix whatever was flagged, generate again — the second run only contains
the ones still owed. Regenerating while a run is still a draft replaces it rather
than stacking duplicates.

### Saying it is done

```
/appconfig channels payroll:#payroll
```

Settling a run posts there. Not the payslip — the period, how many people were
paid, the total, who settled it and how, with a link to the run on the
dashboard. What any one person earned is on their own record and stays there.

Before this, being paid was something you found out by noticing money in your
account, or by asking. The person who settled the run saw an ephemeral reply,
the audit log got a line nobody reads daily, and "has payroll been done?" was a
question asked in three channels every month with no answer anybody could point
at. For an organisation where being paid is the deal, that is worth a message.

A **forum** channel gets a thread per run, which over a year is payroll in
order with somewhere to ask about each month; a text channel gets a message.
Nothing is pinged — the person who settled it is named in the body, and
mentioning them would ping them for their own work.

Leave it unset and nothing is posted; that is the default, since a server that
hasn't said where this goes shouldn't have it turning up wherever was handy.
A run where **every** Fleeca transfer failed stays a draft and says nothing,
because "payroll is done" is the one message people would act on without
checking. Where some went through and some didn't, it says so and says the
missing are still owed. And a channel somebody has since deleted costs the
notice, never the settlement: the money is already recorded as gone by then.

### Throwing a draft away

```
/treasury cancel run:12
```

For a draft built against the wrong period, or before somebody's rate or routing
number was corrected. Nothing is lost: nobody is marked paid, no money moves, and
`/treasury generate` rebuilds the period from current attendance. Regenerating
already replaced a draft, so a draft was always the disposable half of this.

**A settled run cannot be discarded, and the guard is not just its state.** The
thing that stops somebody being paid twice for a period is the set of *paid
payment rows*, so a run carrying any is refused even if the run itself still
reads as a draft — which a run whose transfers all failed does. Deleting one
would quietly re-enter everybody on it into the next run.

There is a **Discard this draft** control on the run's dashboard page, folded
away under the settle form. It takes a single-use token but no typed
confirmation: unlike settling or paying, this moves no money and the period can
simply be drafted again.

### Who gets paid

Someone appears in a run when **all** of these hold:

- they're on the **paid** track — volunteers are unpaid by definition;
- their standing is **Active**, **Probation** or **Reduced Activity** — both
  leaves, Suspended and former staff are left out entirely. Reduced Activity is
  in on purpose: they are working, and pay is per attendance, so somebody doing
  half the shifts already draws half the pay without anyone adjusting a figure;
- their position has rates set, or they have a personal rate;
- **they earned something.** Because pay is per attendance, this mostly enforces
  itself: attend nothing, earn nothing, and you're listed as skipped rather than
  paid.

The attendance window is the calendar period itself, **bounded at both ends**. A
run for a finished week cannot pay for work done in the week still running, which
matters far more now that the amount moves with the shift count.

`min-minutes` still sets a floor of credited time before **attendance** pay is
earned. It deliberately does not gate application pay — Human Resources earns
that without attending anything, and applying the floor to their whole payslip
would delete it.

Every payable line shows its working — `3 × $15,000 shifts`, and `(capped at
$45,000)` where the ceiling bit. A total nobody can check is how payroll disputes
start.

### What's flagged

Anyone eligible but unpayable is listed in the reply and **kept out of the CSV**,
so a run can never send money to a blank routing number:

| Flag | Meaning |
|------|---------|
| ⚠️ No routing number | Owed, but hasn't given banking details — chase them, then re-run |
| ⏭️ Nothing earned | Attended nothing and closed nothing this period |
| ❓ No pay configured | Their position has no rates at all — a setup gap, not their fault |

Those last two are reported separately on purpose. "No rates configured" sends
you to fix the scale; "earned nothing" means the scale was fine and they simply
weren't there. Reporting both as the same thing had you checking a table that was
already correct.

### Applications closed by somebody else

The $5,000 application fee follows **whoever claimed** the application. Where a
final decision was taken by somebody who hadn't claimed it, the run pays nobody
for it and says so instead:

> 🖐️ **Closed by somebody who hadn't claimed it (2)**
> **#31** — closed by @Jane, claimed by @Mark
> **#34** — closed by @Jane, never claimed
> *No application fee was paid for these. Settle by hand with `/treasury send` if
> one is owed.*

The engine will not guess who earned a fee. It appears on the Discord run **and**
the dashboard, because the closer might hold no personnel record at all and so
appear on no line — which is exactly the case that would otherwise go unnoticed.

### The CSV

```csv
destination_routing,amount,comment
141414141,9000,Salary - Big Cheese
123456789,5000,Salary - Dirt McGee
151515151,2500,"Salary - Comma, Quote"" Name"
```

Fields are quoted only when they contain a comma, quote or newline, with quotes
doubled — so a character called `Comma, Quote" Name` can't break the file. The
comment comes from `comment-template`, which takes the usual naming tokens.

Amounts are whole dollars. Generating a CSV doesn't mark anyone paid on its own —
run `/treasury confirm run:N` once you've uploaded it.

### One-off payments

```
/treasury send user:@member amount:500 reason:Covering the greenhouse repair
/treasury send routing:020001001 amount:250 reason:Supplier invoice
```

For bonuses, expenses, reimbursements and paying anyone who isn't on payroll.
`user:` uses the routing number on their personnel record; `routing:` pays a
number directly, for suppliers or anyone without a record.

Because this moves money the moment it's confirmed, it asks first:

> **Confirm payment**
> **Amount:** $500 · **To:** `020001001` — @member
> Balance now **$150,000** → **$149,500** after.
> **This sends real money immediately. There is no undo.**

The balance is fetched for that summary, so a stray zero is visible *before* the
transfer rather than after. Only whoever started the payment can confirm it, the
confirmation is consumed on the first click so a double-click can't send twice,
and it expires after five minutes.

**One-off payments are deliberately kept out of period tracking.** They aren't
salary, so they never mark anyone as paid for a month and can't cause someone to
be skipped in the next payroll run. The audit log is their record.

Without a Fleeca key it produces a one-row CSV instead, exactly as payroll does —
no money moves until you upload it.

### Paying automatically through Fleeca

Set `FLEECA_API_KEY` and `/treasury pay run:N` sends the whole run through
Fleeca's `POST /api/v2/transfers` in a single call, then marks each person paid
or failed **from the API's own per-recipient response** — which is what makes
"already paid" trustworthy rather than a note someone remembered to make.

Fleeca processes recipients sequentially and one failure doesn't cancel the
rest, so results are read per recipient: successes are marked paid, failures are
listed with their reason and stay owed. A run where *every* transfer failed
stays a draft so it can be retried. If the API is unreachable entirely, nothing
is marked and the CSV route still works.

Getting a key, from the docs:

1. Open the [Merchant Center](https://banking.gta.world/merchant-center) and
   create a merchant against your business's settlement account.
2. Generate an API key. A redirect URL and callback URL are required by the
   form. Set the **redirect URL** to `<WEB_PUBLIC_URL>/fleeca/redirect` (for
   example `https://harmonyhills.example.com/fleeca/redirect`): it's where a
   payer's browser lands after paying, and the bot shows them a **Thank you**
   page there, with a button back to the website. Point it at any other host and
   they get that host's 404 instead. The callback URL is covered below.
3. Put the key in `FLEECA_API_KEY` and restart. `/treasury rates` will confirm
   Fleeca is connected, and `/treasury balance` proves the key works.

**There is no sandbox for outbound transfers** — `mode` only applies to incoming
payments, so `/treasury pay` moves real money the first time you use it. Test
with a one-person run before a full payroll. The endpoint is rate-limited to 10
requests per minute, but a run is one request regardless of headcount.

## The budget

**Dashboard → Treasury → Budget.** Payroll answers *what did we pay people*.
This answers the question that comes after it — *can we afford it* — which
before now was answered by scrolling the receipts channel and adding up.

The page opens on the period in progress (payroll opens on the last one,
because you pay for a month once it has finished; a budget is only useful
while there is still something to be done about it) and shows four figures:

| Tile | Where it comes from |
|------|---------------------|
| **Came in** | Payments marked successful in the window |
| **Went out** | Payroll runs *settled* in the window, plus the receipts |
| **Up / down on the period** | The difference. Down means more went out than came in |
| **In the account** | Fleeca, live, where a key is set |

Wages are dated by **when the run was settled**, not by the period it covered:
a budget is about money leaving the account, and August's payroll paid in
September left in September.

### Writing down what was spent

There is no feed merchant with an API, so everything that isn't wages is typed
in: an amount, a category, what it was for, who was paid, the day it went, and
a link to the receipt. Anyone with **Rates, budget and sales** can record
one, on the page or in Discord with
`/treasury expense amount: category: for: [paid-to:] [receipt:] [date:]`; the
date decides which period it lands in, and the page follows it there rather
than leaving you looking at a month the receipt isn't in.

The category is free text with the usual suggestions offered (the categories
already used, then the usual headings for direct costs: Supplies, Equipment,
Travel, Personnel, Fringe benefits and so on). Invent whatever suits the
organisation, and keep the spelling steady, because the bars group by exactly
what you type. In Discord the category is suggested as you type.

Taking one back off is **management only**. Writing a figure down is everyday
treasury work; removing one is the sort of thing somebody has to answer for.
The row goes, and what it said stays in the audit log.

### Planning what things should cost

Give a category a figure — one standing figure used for every period — and its
bar gets a notch showing where the plan sits. The fill is then coloured by
where it stands:

| Colour | Means |
|--------|-------|
| Green | Inside the plan and roughly at the period's own pace |
| Amber | Ahead of that pace. Not wrong yet — worth knowing in week one |
| Red | Past the figure altogether, whatever the date says |

Pace matters: a month a third gone having spent half its feed budget is not
over budget, and a page that said so would teach everybody to stop reading it.
Categories over the figure are also named in a line at the top, so the answer
is there without reading the bars.

Setting a plan to `0` drops it again.

## Reimbursements

For money staff spent for us out of their own pockets, like canned goods for a
supplies for the stalls or fuel for a delivery, and want back.

**Asking.** Anyone with a current personnel file asks, with
`/employment reimburse amount: for: [category:] [receipt:] [date:]` or the
**Reimbursements** section of their Your employment page: how much, what for,
a category (Supplies unless they say otherwise), a link to the receipt and the
day they spent it. Their requests and where each stands are listed on the same
page.

**Deciding.** Requests wait under **Treasury → Reimbursements**, badged on the
rail. Somebody with **Rates, budget and sales** approves or denies each
one; a denial needs a reason, and they're sent it.

**Paying.** Somebody with **Run payroll and send money** pays an approved one:
through Fleeca to the routing number on their file, or marked paid by hand when
the money went another way. Paying records it on [the budget](#the-budget) as an
expense under the category they asked against, so it's counted once, and it
can only be paid once.

| | Who |
|---|---|
| Ask | Anyone with a current personnel file |
| See the list | Any payroll permission |
| Approve or deny | Rates, budget and sales |
| Pay | Run payroll and send money |

Nobody handles their own request, except the server owner. They're told by DM
when it's approved, denied and paid, and every step is in the audit log.

## Sales

```
/appconfig sales channel:#sales threshold:10000 watch:true
/appconfig role-add target:Ping for flagged payments role:@Management
```

Every minute the bot reads the merchant account's payments. Anything at or above
the threshold is posted with a ping and a **Mark reviewed** button, so a large or
unexpected payment gets looked at rather than sitting in the account unnoticed.
A forum channel opens a thread per payment; a text channel just posts the alert.

| Option | Effect |
|--------|--------|
| `channel:` | Where alerts go — forum or text |
| `threshold:` | Flag at or above this many dollars (default 10,000) |
| `post-all:` | Post every payment, not only flagged ones |
| `watch:` | Turn the checking on or off without losing history |

`/treasury sales [flagged:] [days:]` lists what has come in, with the total. On
the dashboard it's **Treasury → Sales**.

### What the API can and can't see

The bank only reports payments made through a **payment link**. Money wired
straight to the market's routing number is invisible: there's no endpoint that
lists incoming transfers. So for a sale to be tracked, take it with a link:
`/treasury payment-link amount: [description:] [sandbox:]`. Links are live unless
you ask for `sandbox:true`, which completes instantly, moves no money, and is
never announced, flagged or counted.

Wholesale orders, the website's pay links and event entries make links of their
own. The same watcher settles them on their own pages, and leaves them off the
Sales list so nothing is counted twice, unless a pay link is set to **Record it
under Sales**.

The first check after switching the watcher on records everything already in
the account **without announcing each one**: one summary instead of a wall.

## The monthly report

**Treasury → Monthly report** (`/treasury/report`, for anybody with **See
payroll**) is a calendar month of money on one page, with the months before it
a click away:

- **In**, from where: direct payments, payment links (gifts and sales apart),
  registration entries, votes and wholesale orders. Each payment is put down to
  what it paid for by the link it came through; one that came through none of
  ours is a direct payment. It's the budget's count: live,
  successful Fleeca payments, less anything refunded. Of what came in, how much
  was given rather than bought.
- **Out:** payroll runs paid that month, and spending by category set against
  the budget's line for it (when the budget is monthly), with anything over
  marked. Reimbursements paid back to staff are among the spending.
- **Refunds** sent that month (already taken off money in), and any still to
  send.
- **The year to that month:** in, out and ahead or behind for each, starting
  from the first month anything happened.
- **Download as a spreadsheet (CSV):** a line per payment in, payroll run and
  receipt, in date order, with totals at the foot.

## Refunds

**Treasury → Refunds** lists money owed back, badged on the menu for whoever can
send money. The bot notes each one when it spots it:

| Why | When |
|-----|------|
| **Paid twice** | A second payment for an entry or a lot of votes already paid |
| **Paid after it filled** | An entry paid after its last place went (refund it, or keep them in and make room) |
| **Cancelled after paying** | Staff cancelled an entry that had been paid for |
| **Paid too late to count** | Votes paid for after voting closed |
| **For an entry that was hidden** | Paid votes for an entry staff hid. Showing it again takes this off the list; hiding it again notes it afresh |

Each one says who paid, how much, why, and links to where it came from. Then,
with **Run payroll and send money**:

- **Refund through Fleeca** sends it back to the account that paid, after a tick
  to confirm. The routing number comes from the payment itself (typed in only
  where the bank doesn't say). It's claimed before it's sent, so two clicks can't
  send it twice; a failed transfer leaves it owed and says why.
- **Refunded by hand**, for cash or money sent another way, with a note of how.
- **Keep it**, with a reason, for money somebody asked us to keep.

A refund, sent or marked, takes the money back off the Sales list, and refunded
votes stop counting for good. Every step is in the audit log.

## Audit logging

```
/appconfig logs channel:#audit-log level:Important only
/logs user:@member area:Personnel
```

Every action taken through the bot is recorded — who did it, to whom, and what
changed. Entries are written to SQLite *and* posted to Discord, so the trail
survives the log channel being deleted or cleared.

### Where it goes

`channel:` accepts three kinds of destination:

- a **text channel** — posts straight into it;
- a **thread**, whether the bot made it or someone else did — posts into it, and
  un-archives it first if Discord has closed it;
- a **forum** — the bot opens one thread (named by `thread-name:`, default
  *Audit log*) and remembers it. If that thread is later deleted, a new one is
  opened automatically; if it's archived, it's reopened.

### How much

| Level | What's posted |
|-------|---------------|
| `off` | Nothing is posted — entries are still stored and readable with `/logs` |
| `important` | Default. Decisions, records and settings |
| `all` | Also minor traffic: claims, cancellations, panel posts |

**Important** covers anything that changes a record, a decision or a setting:
application status changes and replies, background-check generation, hiring,
promotions and transfers, employment standing, record corrections and manual
entry, routing numbers, shift creation, cancellation and attendance, every
configuration change, and the purge. Destructive ones — denials, terminations,
cancellations, purges — are coloured red.

**Minor** is everyday traffic: claiming an application, an applicant cancelling
their own, posting the panel, signing out, and opening a record on the dashboard.

### Signing in to the dashboard

Dashboard access is logged, and **at `important`** — so it appears in the channel
under the default level rather than only in `/logs`:

| Entry | When |
|-------|------|
| `web.login` | Somebody signed in. Records which permissions the session got, and the browser |
| `web.refused` | Somebody proved who they are and was turned away for holding no features |
| `web.gtaw.link` | A GTA:W account was connected to a Discord one for the first time. Records the forum name and the characters it owns |
| `web.gtaw.characters` | Personnel files were matched to characters. `important` when any could not be matched, since those need a person |
| `web.logout` | Somebody signed out. `minor` — the sign-in is the interesting half |
| `web.view` | A full application or personnel record was opened. `minor`, and there are a lot of them |

A session that can read dates of birth, addresses and bank routing numbers is
worth a line in the channel. A **refused** attempt is worth one too: it is either
a member who thinks they should have access, or somebody finding out they
haven't, and no session exists to leave a trace any other way.

**The IP is deliberately not posted.** It is kept on the session row for whoever
needs it, but the audit channel is read by more people than need to know where
staff live. The browser string goes in, since that is what distinguishes "signed
in from their phone" from "signed in from somewhere unexpected".

`/logs area:Dashboard` filters to just these.

### Reading it back

`/logs` reads the stored trail rather than the channel, with optional `user:`,
`area:` (Applications, Personnel, Shifts, Configuration) and `limit:` filters.
It works even with `level:off`, and still works if the log channel is gone.

Logging never interferes with the action being logged: writes are best-effort
and the Discord post happens in the background, so a missing channel or a
permission problem can't fail a promotion or block an acceptance.

### Signing out is complete

**Sign out**, on the website or the dashboard, ends every website and dashboard
session the person has, in every browser, and forgets the character the website
was remembering for them. The next **Sign in** asks GTA:World to log them in
again (`prompt=login`) rather than being approved silently because GTA:World
still remembers them; after that, sign-ins are quiet as usual.

### The character you've chosen sticks

The website goes by the character you're acting as, and remembers it. Signing
in again (which the dashboard does quietly whenever its own, shorter session
has lapsed) picks the same character back up, and a new browser starts on the
one you last chose, as long as GTA:World still lists it. What the header offers
follows that character: **Wholesale orders** only for a partner's character, and
**Go to dashboard** only for a character with a current personnel record. The
board (a position with the Board power, on any of the account's characters) and
the server owner see **Go to dashboard** whoever they're acting as.

## Wholesale portal

The market's business customers and regular locals place bulk orders on the website, at
**`/portal`**, signed in with GTA:World as a character staff have set up.

**On the dashboard: Orders → Wholesale orders** (the **Wholesale orders**
permission, ticked per position).

- **Partners:** add one (a long-term *partner* or a regular *local*), then the
  characters who order for them. Anybody who has signed in to the website can be
  picked by name; anybody else by GTA:World character ID and name. A character
  orders for one partner at a time. Untick **Can place orders** to pause a
  partner: their characters still see their orders but can't place new ones.
  **Remove** takes a partner off the list for good: their characters lose the
  portal, and their past orders are kept under their name, marked removed. It's
  refused while they have an open order.
- **Their portal:** each partner's own look and details, under **Their portal**
  on the partner: a **welcome line**, an **accent** (barn orange, olive, hill
  green, harvest gold, rust, berry or sky blue), a **logo** (PNG, JPEG or WebP,
  kept in the website's photo library, which won't delete it while a portal
  shows it), and their **usual delivery details**, which every new order starts
  from.
- **Their prices:** a partner's own price for any catalogue item, under **Their
  prices**. Blank is the standard price. Orders are placed at the partner's price
  and keep it, whatever changes later.
- **Catalogue:** what partners can order, sold per a unit ("tray of 12"), with a
  price per unit or blank to quote each order, and a smallest order. Hiding an
  item takes it off the portal and leaves past orders alone.
- **Orders:** open ones first. Each has its lines (with the prices they were
  ordered at), when it's needed, where it's going and their notes. Move it
  through **Submitted → Accepted → Ready → Delivered** (or **Declined**), set the
  total they'll pay, and leave a note they see on the portal. The menu's badge
  counts orders nobody has picked up.

- **Payment:** **Generate a payment link** on an order makes a Fleeca link for
  its total (set a total first if anything on it is quoted). It's shown on the
  order to send yourself and on their portal as **Pay now**. When the payment
  clears, the order is marked **Paid** (checked once a minute, whether or not
  sales are being watched). Every link made for an order is kept, so an older
  one paid late still counts, and **an order's payment is never counted under
  Sales twice**.

**On the website:** partners find **Wholesale orders** in their account menu
while acting as the character that orders for the partner, and only then: the
website follows the character you've chosen, not the account.
The portal opens on the partner's own banner (logo, name, welcome line, in their
accent), with their own prices (the standard one struck through beside it) and
their usual delivery details filled in; ticking **Remember these delivery
details** makes an order's details the new usual ones. They order from the
catalogue, see an estimate until you quote a total, follow every order the
partner has placed, can cancel one until you've started on it, and can press
**Order this again** on any past order to have it filled in on a fresh form
(anything no longer on the catalogue is left out, and said so). Anybody else who
opens `/portal` is told what it's for and pointed at the shop.

**Asking for something we don't carry.** Below the order form, **Can't find it?
Ask us** lets a partner ask for anything that isn't on the catalogue (what it is,
how much, when it's needed, anything else), up to ten waiting at a time. They
follow each request on the portal with your answer, and can withdraw one until
it's settled. On the dashboard, **Orders → Wholesale orders → Requests** lists
them (unanswered ones count on the menu's badge). Each can be:

- **answered:** set **Looking into it**, **Answered** or **Can't get it**, with
  a reply they read on the portal; or
- **made into an order:** give it a name, how many, what it's sold per and the
  price each, and it goes on their portal as an **accepted** order at that total,
  linked from the request, to pay through **Generate a payment link** like any
  other.

**In Discord:** set **Settings → Channels → Wholesale orders** and every order and
request is posted there, and the post is kept up to date as it moves along.
Nothing pings.

## The shop

The regular order portal, for the public: **`/shop`** on the website, also
linked as **Order online** in the strip across the top of every page. Anybody can
see what's on it and what it costs; ordering is as a character, signed in with
GTA:World.

**On the dashboard: Orders → Shop orders**, under the same permission as
wholesale orders: **Handle orders** works an order, **Order payment links**
makes a pay link, and **Customers and the catalogue** keeps the shop's catalogue
and settings.

- **Shop catalogue and settings:** the shop's own items, apart from the
  wholesale catalogue, each with a price, what it's sold per, a line about it, the
  most one order can have, and its place on the page. The settings say whether
  the shop takes orders (closed, it still shows its items), whether people can
  **collect at the market**, have it **delivered**, or both, the **delivery fee**,
  a note on when and where to collect, and a few words for the top of the page.
- **Ordering:** a card per item with how many, then collect or delivery, when
  would suit, a phone number and anything else. A delivery needs an address and
  carries the delivery fee as it stood. One character can have up to five orders
  on the go. Nothing is charged on ordering.
- **Confirming:** open the order, set it **Confirmed**, and its total (blank is
  the shop prices, delivery included) goes on their order page with a Fleeca
  **Pay now** link, made there and then. **Make a pay link** makes another if the
  total changes. The order is marked **Paid** when the bank says so, and the
  payment is never counted under Sales twice; it's its own line, **Shop orders**,
  on the monthly report. Then **Ready**, and **Done**, or **Declined**.
- **On the website:** customers follow each order on `/shop` (also **My shop
  orders** in the account menu): its items and total, the note you leave them,
  **Pay now** once it's confirmed, and **Cancel** until it's paid.
- **In Discord:** shop orders are posted to the same orders channel as wholesale
  ones, and kept up to date.

## Payment links

A payment link is an address on the public website, `https://<site>/pay/<name>`,
that sends whoever opens it straight to the bank to pay a set amount. Put one on
a poster or post it in-game for an event's tickets or entry: every visit asks
Fleeca for a **fresh** payment page and redirects to it, so one address does for
everybody, and nobody has to sign in.

Make them on the dashboard under **Treasury → Payment links**, or from an
event's page, which lists that event's links. Each has:

- a **name**, the end of its address: lowercase letters, numbers and hyphens, up
  to 40 characters, and unique on the server. Renaming one stops the old address
  working;
- an **amount**, in whole dollars;
- an optional **description**, which is what the payer sees on the bank's page
  (the event's name, or the link's, when left blank);
- an optional **event** it belongs to;
- **Record it under Sales**. Off (the default), what's paid is counted on the
  link alone and kept off the Sales list, the same way a wholesale order's
  payment is. On, it's recorded under Sales like any other payment;
- an on/off switch. A link that's off, or a name that doesn't exist, shows a
  page in the site's look saying so instead.

Each link counts how many times it has been opened and how many of those have
paid, and how much, from the same once-a-minute read of Fleeca the payment
watcher uses (it keeps reading while a link made in the last week is unpaid,
even with sales watching off).

Opening links is rate-limited, so a crawler or a refresh loop can't eat the
bank's ten requests a minute: five a minute from one address, and pay links share
one ceiling of eight a minute across everybody. The visitor's
address is read from `X-Forwarded-For` when the request comes from the reverse
proxy, so behind Cloudflare's orange cloud everybody would look like Cloudflare.
Link previews (Discord's, and other chat apps') are shown a plain page rather
than spending a payment link.

Seeing them needs any payroll permission; making, changing, switching and
deleting them needs **Rates, budget and sales**. Every change is in the audit
log.

## Registrations

A registration is a sign-up on the public website: a paid market event, a free
naming contest, a best-in-show, anything people enter. Each one asks its own questions,
can be free or paid, can take more than one entry from each person, and can
choose winners by a staff pick or a public vote. Somebody signs in with GTA:World
and enters as one of their characters. Nobody's word is taken for a payment: a
paid entry is sent to a Fleeca link made for **that entry alone**, and the same
once-a-minute read of Fleeca the payment watcher uses marks it paid when that
link has been.

Make them on the dashboard under **Scheduling → Registrations**. Start from a
template, which only fills in the form; everything stays editable:

| Template | Fee | Entries each | Winners | Asks |
|----------|-----|--------------|---------|------|
| **Sign-up** | $1,000 | 1 | None | Phone number, anything else |
| **Naming contest** | Free | 3 | Public vote | Your suggestion, why this name |
| **Photo contest** | Free | 1 | Staff pick | Your photo, its title |
| **Paid vote contest** | Free | 1 | Public vote at $100 a vote, entries checked first, announced | Your entry, a picture |
| **Blank** | Free | 1 | None | Nothing but their name |

Each registration has:
- a title and a **short name** (like `harvest-fair`);
- an **entry fee** in whole dollars. **0 is free**: an entry counts as soon as it's
  sent, with its number, and never goes near Fleeca or the treasury;
- **entries per person**, from 1 to 10;
- **how winners are chosen**: no winners, staff pick, or public vote;
- optional **places** (it shows as full and takes no more once that many are in);
- an optional **event** (its time and place show beside the form, and entries
  close when it starts);
- an open/closed switch.

A paid registration with entries can't quietly turn free, nor a free one start
charging.

Two more settings sit with how winners are chosen:

- **Check entries before they're shown.** Each new entry waits for a member of
  staff to **Approve** it (or **Approve all waiting**) before it's on the
  website, the ballot or the results; the entrant is told it's waiting, and the
  menu badges how many are. Changing an approved entry sends it back to be
  checked. Turning this off shows whatever was waiting.
- **Announce it in Discord.** Voting opening, its last day (where it runs for
  more than a day) and the results are posted in the public events channel, or
  the events channel where there's no public one, each once, with a button to
  the page that shows it.

**Download as a spreadsheet (CSV)** on a registration's page gives every entry
with every answer, votes, place and whether it's hidden or approved, for prizes
or follow-ups. Pictures are links that need a staff sign-in.

### The form

The registration's page has **The form**: the questions it asks, in order, under
the entrant's name. Add, change, remove and move them up and down.

| Kind | For |
|------|-----|
| **Short text** | A line: a name suggestion, a team name |
| **Long text** | A few sentences |
| **Pick one** | One from a list, like a T-shirt size |
| **Pick several** | Any from a list |
| **Number** | A whole number, optionally with a highest |
| **Yes or no** | "Bringing a vehicle?" |
| **Image** | A PNG, JPEG or WebP up to 5 MB, for a photo or design contest |

Each can be **required**, and **shown publicly**: public answers appear with the
entry on the ballot and in the results, and the first one is its headline (the
suggested name, say). A question somebody has answered can be reworded but not
turned into another kind; remove it and add a new one instead. Removed questions
keep their answers on record.

Registrations made before forms existed were given their old two questions, a
phone number and anything else, with every entry's answers copied across.

### Entering

On the website, the **Registration form** section shows the form. Signed in, a
visitor sees **Your entries** above it: each with its number and where it
stands, and **Change it** (until entries close), **Take it back** (a free one
before judging starts, or a paid one before paying) and **Pay** for one waiting on
the bank. **Send another** appears while they're under the limit.

- Going back to pay within half an hour hands out the same link; after that a
  fresh one. Every link is kept, so whichever they pay counts.
- Places go to whoever's in first. Somebody who entered while there was room but
  hadn't paid when it filled isn't sent to pay; a link paid after it filled
  anyway is still an entry, flagged in the audit log to make room or refund.
- Entry fees are settled with their registration, and kept off the Sales list.
- A second payment for an entry already paid is recorded and flagged in the audit
  log, as somebody is owed a refund.
- Staff can **mark an entry paid by hand** for money taken in person, and cancel
  an entry; cancelling a paid one asks first and says to refund by hand.
- Pictures are shown to the public only once they're on show (a public question,
  while voting or the results are up). Until then only the entrant and staff see
  them.

### Choosing winners

The registration's page has **Winners**, and the entries list gets a column for
each question, a **Hide** button (off the website, the ballot and the results:
for a name that won't do) and, when judging, a place.

**Staff pick:** give entries 1st, 2nd and 3rd in the entries list, then
**Announce results**.

**Public vote:** set when voting opens and closes (UTC) when you make the
registration, or later from its Winners panel, or just **Open voting now**.
Voting opens and closes on its own at the times set. Entries close when voting
opens. The section on the website becomes a ballot of
every entry that's in and not hidden, showing their public answers but **not who
sent them**, so votes go to the entry rather than the person.

- **One vote per GTA:World account**, so a player's several characters count
  once. It can be changed until voting closes. Nobody can vote for their own
  entry.
- **The count is for staff only** until the results are out, so nobody simply
  backs whoever's ahead. The Winners panel shows it live.
- Hiding an entry takes back the votes already cast for it, so those voters can
  choose again.
- **Votes can cost money.** Set **A vote costs** (say $100) and people buy as many as they like, up to 100 at a time, for any entry
  but their own, each lot paid through a Fleeca link of its own. Votes count once
  the bank says they're paid. The ballot shows the price, their votes and whether
  each is counted yet, and the Winners panel shows what's been raised.
  - Paid votes are **sales**, like entry fees, and stay on the Sales list.
  - Paid after voting closed, votes don't count. The money's kept and flagged in
    the audit log, and noted under Treasury → Refunds, to keep or refund.
  - Hiding an entry with paid votes says how many and how much, to refund or
    keep.
  - Once anybody has voted, free voting can't start costing money, nor paid
    voting become free.
- **Close voting**, then **Announce results**. Places come from the count; a tie
  shares the place (two 1sts and then a 3rd). Places set by hand beforehand are
  kept instead.

Once announced, the section shows the winners with their public answers and
names, and for a vote, every entry's count. Winners with a linked Discord account
are told by DM. **Take the results down** to change them; the places are kept.

A naming contest, start to finish: make it from the **Naming contest** template,
put it on a page with a Registration form section, let people send up to three
names each, hide anything that won't do, open voting for a couple of days, close
it, and announce.

### On the website and the dashboard

To put one on the website, add a **Registration form** section to a page in the
site editor and put its short name under *Which registration*.

- The **participants list** is everybody who's in, by number, with their answers,
  and the same as plain text with a Copy button, to paste into Discord. It's
  linked from the registration's page, the list of registrations, and the
  dashboard page of the event it's for.
- Taking a registration off the list keeps its entries and money on record, and
  a link paid late still counts.

## News

News articles for the public website are written on the dashboard, under
**Administration → News** (`/articles`), and read on the website's **News** page
(in the navigation) and each at its own address, `/news/<address>`.

- **Writing:** a headline, an optional summary (shown on the News page and at the
  top of the article), the article itself with the same formatting as Discord
  (**bold**, *italics*, headings, lists, links), an optional photo from the
  website's photo library, and a byline, which starts as your own name. The
  address is made from the headline unless you give one, and two articles can't
  share one.
- **Publishing:** an article saves as a draft first; nothing reaches the website
  until **Publish**. Its writer can preview a draft at its address, marked as a
  draft. **Take it down** makes it a draft again, and **Delete** removes it for
  good. Every save, publish and delete is in the audit log.
- **On the site:** the News page lists every published article, newest first.
  The site editor also has a **News** section to put the latest few on any page,
  the home page for one.
- **Who:** the **Write news** permission, under Website on the Positions page.
  It doesn't open the site editor, and anybody who can edit the website can write
  news too. Photos are added in **Website → Photos**, by somebody who edits the
  site; a photo can't be deleted while an article shows it.

## Facebrowser

The market's Facebrowser page (face.gta.world, GTA:World's social network) is
worked from the dashboard, through Facebrowser's **Page API**: **Administration
→ Facebrowser** (`/social`), and the **On Facebrowser** part of a published
news article.

**Setting it up.** Sign in to <https://face.gta.world/api-keys> as somebody who
owns or admins the page and press **Generate key** (two at most per person). Put
it in `FACEBROWSER_API_KEY` (in Portainer, the stack's environment variables;
`docker-compose.yml` passes it through) and redeploy the stack so the bot
starts with it. It's a secret like the Fleeca key: it posts as every page its
owner manages. Then open the Facebrowser page on the
dashboard and choose which page to post as; **Post as a different page** at the
bottom changes it. Articles shared on the page before are let go when it
changes: their posts stay on Facebrowser, managed there.

**Posting.** Words, up to ten photos (JPEG, PNG, GIF or WebP, 10 MB each,
recognised by their bytes) or both. The page's posts are listed newest first,
read live from Facebrowser, with their photos, likes and comments. Each can have
its words edited (its photos stay as they are) or be deleted, and **Comments**
opens it with what's been said and a box to comment as the page.

**Sharing the news.** A published article has **Share on Facebrowser**, and
publishing one has **Share it on Facebrowser too**, ticked. The post is the
headline, the summary (or the opening paragraph) and a link to the article,
with its photo; the form shows it before it goes. Once shared, **Update its
words** brings the post back in line with an edited article and **Delete it from
Facebrowser** takes it down, and the Facebrowser page says which posts came from
which articles.

| | Who |
|---|---|
| The Facebrowser page: posting, editing, deleting, commenting | **Facebrowser** (under Website on the Positions page) |
| Sharing an article, and updating or deleting its post | Whoever can **Write news** |

Everything done is in the audit log. Photos on the page are shown through the
dashboard (`/social/photo`), which fetches only from GTA:World's own addresses,
since the dashboard's security policy loads images from itself alone.

The Page API also has the page's direct messages, which aren't on the dashboard
yet.

## Changelog

What's changed, in one place: **Administration → Changelog** on the dashboard,
and a Discord channel of your choosing.

- **Bot updates write their own entries.** Each update ships with release notes
  (`RELEASES` in [`src/changelog.ts`](src/changelog.ts)), and the bot adds any
  it hasn't seen when it starts. The first time, only the newest is posted; the
  history is on the dashboard to read.
- **Staff notes.** Anybody with Configuration can write an entry on the
  Changelog page, in Discord markdown. It's posted to the channel straight
  away, and **Remove** takes it off the dashboard and deletes its post. Bot
  updates can't be removed.
- **The channel** is set in **Settings → Channels → Changelog** or with
  `/appconfig channels changelog:`. With none set, entries show on the dashboard
  only, and the newest few waiting are posted once a channel is set (a longer
  backlog posts just its newest three). A post that keeps failing is given up
  on after five tries and marked on the page.
- Everybody signed in to the dashboard can read it. Posts ping nobody.

## Staff web dashboard

Optional, and off unless you turn it on. It serves everything the bot holds —
applications, the roster, discipline, incidents, shifts, meetings, events, payroll,
sales and the audit log — at your own domain, so a record can be looked up
without scrolling a forum thread, and most of it can be managed from there too.

It runs **inside the bot process** rather than as a second container. Every
permission decision needs a live Discord `GuildMember`, so `hasFeature` is
reused exactly as the slash commands use it rather than reimplemented against
raw API payloads. That also means the listener only starts once the gateway is
ready, which is what makes the container healthcheck meaningful.

### 1. Discord Developer Portal

- **OAuth2 → Redirects** → add exactly `https://your.domain/auth/callback`, with
  no trailing slash. Discord string-matches it.
- **OAuth2 → Client Secret** → copy it into `DISCORD_CLIENT_SECRET`.
- **No new intents.** Sign-in fetches the member over REST, so the dashboard
  needs nothing beyond the two the bot already has (see *Create the bot*).

### 2. Environment

```
WEB_ENABLED=true
WEB_PUBLIC_URL=https://harmonyhills.example.com
WEB_GUILD_ID=<your server id>
DISCORD_CLIENT_SECRET=<from the portal>
```

The redirect URI is derived from `WEB_PUBLIC_URL` rather than being configured
separately, so the two cannot drift apart. `WEB_PUBLIC_URL` must be https
anywhere but localhost — session cookies are set `Secure`, and a browser
silently discards those over plain http.

To sign in with GTA:W instead of Discord, add:

```
GTAW_ENABLED=true
GTAW_CLIENT_ID=<issued by GTA:W>
GTAW_CLIENT_SECRET=<issued by GTA:W>
```

Register the **same** redirect URI with GTA:W that Discord uses,
`<WEB_PUBLIC_URL>/auth/callback`. Both providers share it; which flow a callback
belongs to is decided by the handshake cookie the browser carries, not by the
path. `GTAW_ENABLED` without `WEB_ENABLED` fails at start-up rather than sitting
there doing nothing.

Compose publishes the container on **`127.0.0.1:1138` only**, so nothing but a
reverse proxy on the same host can reach it.

### 3. DNS

An `A` record for the subdomain pointing at the host. If you use Cloudflare and
leave it **DNS-only (grey cloud)**, Let's Encrypt's HTTP-01 challenge works
without any extra configuration. Note the origin IP is then public, so Apache is
the only thing standing in front of the dashboard.

### 4. Apache

```bash
sudo a2enmod proxy proxy_http headers ssl
```

Write the **port 80 vhost only**, and let certbot create the HTTPS one. A
hand-written `<VirtualHost *:443>` without `SSLEngine on` and a certificate is
worse than none: Apache falls back to whichever SSL vhost loaded first and
serves that site's certificate instead, which the browser reports as
`ERR_CERT_COMMON_NAME_INVALID` naming some unrelated domain.

`/etc/apache2/sites-available/harmonyhills.conf`:

```apache
<VirtualHost *:80>
  ServerName harmonyhills.example.com

  ProxyPreserveHost On
  ProxyRequests Off
  # Accepting an application chains a dozen rate-limited Discord calls, so the
  # default 60s timeout is not enough once phase two lands.
  ProxyTimeout 120

  # The public website's photo uploads go up to 10 MB. Only matters if a
  # LimitRequestBody lower than that is set elsewhere. A photo over the limit
  # is read to the end and answered with a message in the editor, so Apache
  # never sees the connection dropped part-way (which it shows as a 502).
  <Location /site/images/upload>
    LimitRequestBody 10551296
  </Location>
  # A finished background check: up to 25 MB in one upload.
  <LocationMatch "^/applications/[0-9]+/check-files$">
    LimitRequestBody 26279936
  </LocationMatch>
  # A Facebrowser post with its photos: the same.
  <Location /social/posts>
    LimitRequestBody 26279936
  </Location>

  ProxyPass        / http://127.0.0.1:1138/
  ProxyPassReverse / http://127.0.0.1:1138/

  Header always set X-Content-Type-Options "nosniff"
  Header always set Referrer-Policy "same-origin"
  Header always set Content-Security-Policy "default-src 'self'; frame-ancestors 'none'; img-src 'self' data: https://cdn.discordapp.com"
  # No script-src, so inline scripts are blocked. The dashboard writes none:
  # its one script is served from /assets/app.js, which 'self' allows.

  # %U logs the path only. With %r the query string lands in a plaintext log,
  # and these pages are about people.
  LogFormat "%a %t \"%m %U %H\" %>s %b" noquery
  CustomLog /var/log/apache2/harmonyhills-access.log noquery
  ErrorLog  /var/log/apache2/harmonyhills-error.log
</VirtualHost>
```

No redirect to HTTPS yet — that comes later, and adding it now only gets in the
way of the certificate challenge.

```bash
sudo a2ensite harmonyhills && sudo systemctl reload apache2
curl -H "Host: harmonyhills.example.com" http://127.0.0.1/healthz
```

That must print `ok`. It proves Apache reaches the container while TLS is still
out of the picture, so a failure now is a proxy problem rather than a
certificate one.

```bash
sudo certbot --apache -d harmonyhills.example.com
```

Certbot clones the vhost to `*:443`, adds `SSLEngine on` with the certificate
paths, installs the renewal timer, and offers to add the HTTP→HTTPS redirect.
Say yes to the redirect.

Once HTTPS is actually working, add these two to the `*:443` vhost certbot
created — HSTS is a promise that is painful to withdraw, so it goes on last:

```apache
  RequestHeader set X-Forwarded-Proto "https"
  Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains"
```

**If the browser shows a certificate for a different domain entirely**, Apache
has no working SSL vhost for this name and is falling back to another site.
Check with `sudo apachectl -S` — the hostname should appear under `*:443` — and
`sudo certbot certificates` to confirm one was actually issued.

### Your employment

The one page that isn't behind a permission, because it isn't about anybody
else: **anyone we've taken on can sign in and see their own record**, whether or
not they hold a single staff role.

That is a change to who gets in at all. Signing in used to need a feature, and a
member holding none was turned away with no session. Now a **personnel record is
enough on its own** — someone with neither a feature nor a record is still
refused, since for them there would genuinely be nothing to show. A member with
no features lands straight on their employment page rather than an overview
listing the nothing they can see.

**Three money figures, kept apart because they answer different questions:**

| | |
|---|---|
| **Paid to date** | Settled and gone out |
| **Owed** | On a drafted run that hasn't been settled. Real, and somebody has to act |
| **Accruing** | What this period has earned before anyone drafts a run. An **estimate** — attendance recorded later changes it |

Accruing is worked out by the same `buildComponents` the payroll run uses, so the
figure somebody reads on their own page comes from the rules that will actually
pay them. It shows its working: `3 × $15,000 shifts`, and where a ceiling bit.

**What they can do**

| Action | Effect |
|--------|--------|
| **Step back** | Usually immediate — see below |
| **End it** | Immediate. Back to **Active** — or to **Probation**, if they hadn't finished it |
| **Ask to resign** | **A request.** Nothing on the record changes |

Returning goes back to where they were: **Probation** for somebody who hadn't
finished it, since the leave paused it rather than ending it, and **Active** for
everybody else. Probation is held on the record apart from the standing, which is
what lets a probie on leave read **On Leave** and still be one when they return.

### Stepping back: three kinds

`/employment leave kind:` on Discord, or **Step back for a while** on the
dashboard. Identical either way — one op, one set of rules, two front doors.

| Kind | Standing | For | Paid? |
|------|----------|-----|-------|
| 🔵 **Leave of absence** | On Leave | Up to **one month** away | No |
| 🌑 **Long-term LOA** | Long-term LOA | **Longer than two months** | No |
| 🌗 **Reduced activity** | Reduced Activity | Still working, just around less | **Yes** |

**Reduced activity is out of character and is not an absence.** They keep their
place on the rota, keep taking farm jobs, and keep drawing pay for what they
work. It exists so somebody who can still do the job but is online less has a way
to say so — otherwise a quiet fortnight reads as having vanished, and the only
thing they could file was a leave they did not want.

**Two reasons, both required.** One in character, which is what goes into the
announcement; one out of character, which staff see and nobody else does. They
are usually different answers — *"travelling upstate for a family matter"* and
*"exams until the 20th"* — and the second is the one that actually helps somebody
cover the rota. The OOC half is bracketed and labelled `(( OOC: … ))` everywhere
it appears, because the channel it lands in is read in character.

### What waits on a person, and what doesn't

Everything is auto-approved except three cases:

| | Why |
|---|---|
| **Anything filed while on probation** | Stepping back part-way through is a conversation about how the probation is going, and it pauses it. See [Probation](#probation) |
| **A long-term LOA** | A post empty for two months usually has to be covered. That is a decision about the rota, and a bot has no business making it |
| **Filing again within a month of the last one ending** | Somebody should be asking how the member is, rather than a database quietly recording their third disappearance |

Both thresholds are `LOA_MAX_DAYS` and `BACK_TO_BACK_DAYS` in `leaves.ts`, and
both are 31 days — deliberately the same number, because "went again inside the
time the first one was meant to last" is exactly the pattern worth a look.

A held request **changes nothing at all**. The member keeps their standing, stays
on payroll, stays expected; they are told plainly to carry on as normal until
somebody answers, and they are answered by DM either way. Staff decide it from
**Approve / Decline** buttons on the announcement, or on the member's record on
the dashboard. Declining requires a note, because the member is told it word for
word; approving does not, since agreeing is the whole message.

**The one-month LOA limit is enforced by being visible rather than by a sweep.**
An LOA past 31 days is tagged *past a month* on the record with its day count, so
a Foreman reading it goes and asks — which is the conversation that had to happen
anyway. Nothing ends anybody's leave for them. Long-term LOAs are exempt, being
long by definition, and so is reduced activity, which has no clock on it.

**Resigning is deliberately not self-service.** It strips the roles the job gave
them, stamps a leaving date and takes them off payroll — none of which should
follow from a misclick, and all of which a manager would have to rebuild by hand.
So it files a request, announces it, and leaves the decision with a person,
exactly as an activity check does. A second request is refused while one is
outstanding.

Every request and the resignation are announced in the discipline channel
(or the personnel channel, if that's all that's set), and every one of them
writes an audit entry with the **member** as the actor — so the service history
reads "filed their own leave" rather than implying a manager did it.

All four are on the bot too, as `/employment view | leave | return | resign`.
Asking for money back is `/employment reimburse`, or the **Reimbursements**
section on the same page: see [Reimbursements](#reimbursements).
There is no `user:` option on any of them, deliberately: that is the difference
between `/employment` and `/personnel`.

### Getting around

Across the top of every page sits the **masthead**, held to the top of the
window as you scroll. Its first row has the logo and name, which are the way
home, then the UTC clock, the documents, and who you are signed in as. **Your
name opens your account menu**: the character you're acting as, how times are
shown, light or dark, your account, and the way back to the public site. Sign
out sits beside it rather than inside it, a few pixels apart, because it ends
your session.

Under that is **the menu**: **Overview**, then a section each:

| Section | Holds |
|---------|-------|
| **Market Ops** | Your employment (anybody with a file), Records Desk, Mail |
| **Personnel** | Applications, Records, Roster, Activity, Discipline, Incidents, Blacklist |
| **Scheduling** | Shifts, Meetings, Events, Registrations, Farm jobs |
| **Treasury** | Payroll, Budget, Sales, Reimbursements, Payment links |
| **Partners** | Wholesale orders, Agencies |
| **Administration** | Policies, Website, News, Facebrowser, Audit log, Changelog, Positions, Settings |

A section opens as a panel of its pages, two to a row, each with its icon. With
a mouse it opens as the pointer passes over it; a click or a tap opens it too,
and keeps it open. Only one is open at a time, and a click elsewhere or Escape
shuts it. The section you're in is underlined, and a section carries the
badges of what's waiting inside it, so the work is visible without opening
each one.

**Right under the menu is the section you're in**: its name, then every page in
it, the one you're on marked. Moving around a section is one click, without
going back through the menu. Overview, your employment and your account sit in
no section, so they have no bar.

**Overview lives at `/dashboard`**: `/` is the public website's home page, so a
bookmark to the bare domain lands there.

**Pages sit in one centred frame** up to 1600px wide, lined up with the menu,
so a wide screen isn't all on one side. Tables and cards use the width, while
paragraphs keep a readable line. Pages made of separate parts put them **side by
side** from 1280px wide and stack them below that:

- **Your employment**: the money, payments and reimbursements on the left; your
  record and its history on the right.
- **Your account**: in character on the left, out of character on the right.
- **Shifts, Meetings, Events**: what's on beside the form to schedule another.
- **Payroll**, **Farm jobs**, **Payment links**, **Positions**: the list beside
  the form or the history that goes with it.
- **Reimbursements**: what's waiting beside what's settled.
- **News**, **Wholesale orders**, **Blacklist**: drafts and published, open and
  done, the employment blacklist and the OOC ban list, each pair side by side.

The **Time** page sets its two clocks side by side and larger, with the
converter under them.

On a phone the logo and name take the first line, with the clock, documents
and your initials under them. The menu folds away behind a **☰ Menu** bar
across the width; opened, the sections are a grid of buttons, two to a row,
and a section's pages open in a panel below them, one to a line. The section
bar puts its name on a line of its own with a **×** beside it, and its pages
scroll sideways underneath. The × folds the pages away, leaving the name, and
stays that way from page to page until you bring them back.

The sections are `<details>` elements and the phone menu is a checkbox, so all
of it works **with scripting off**: a click opens a section and another shuts
it. The script only adds the menu-bar manners: hovering, one at a time, and
shutting on a click elsewhere or Escape.

### The look, and light or dark

The dashboard is themed from the logo: the barn orange, the olive of its leaves
and ridge, the dark green-grey of its hill, and the cream it is drawn on.

The mark itself lives in [`src/web/logo.ts`](src/web/logo.ts) as an **SVG
string**, served from `/assets/logo.svg`. Same reasoning as the stylesheet and
the script: `tsc` only emits JavaScript, so a file in `src` would never reach
`dist` and the Dockerfile would need a copy step. SVG rather than the original
PNG because it is text, it stays sharp at any size, and the top bar draws it at
40px where the full artwork's detail would turn to mud.

**It is a simplified mark, not the original artwork** — the barn with its
arched door, the hill sweeping across its foot, and a sprig of leaves either
side, on a cream circle. At that size that is all that reads. To use the
real PNG instead, base64 it into a module beside `logo.ts` and serve it the same
way; do not add a file to `src` and expect the build to carry it.

**The masthead stays hill green in both themes**, the menu's panels and the
account menu with it. Keeping it the same colour in both means
the brand doesn't change character when
somebody switches to light, and the logo never sits on a background it wasn't
designed for.

| Choice | What happens |
|--------|--------------|
| **Auto** | Follows the reader's operating system, dark where it has no preference |
| **Light** | Cream surfaces, olive ink |
| **Dark** | Deep olive surfaces, cream ink |

The switch is in the account menu, under your name. It is **a form, not a script**,
and the choice is stored in a year-long `sh_theme` cookie that the server reads
as it renders the page. Two reasons, both deliberate:

- **No flash of the wrong theme.** Applying a theme from JavaScript means the
  first paint is whatever the stylesheet defaulted to, and the correction lands
  a frame later. Stamping `data-theme` on the root server-side means the first
  paint is already right.
- **It works with scripting off**, like every other control here.

Colours are CSS custom properties, defined once per theme. Every token is
defined in **both** palettes — one defined only in the dark block renders as
nothing at all in light mode, which is the failure this arrangement is prone to.
Tone colours (the ok/warn/bad tags, flashes and callouts) are themed too rather
than reused across both, because the translucent greens and ambers that read
well on near-black wash out completely on cream.

### Signing in with GTA:W

`GTAW_ENABLED=true` switches the dashboard's sign-in from Discord to GTA:W. The
affiliated-website rules require it: *"Authentication should be only done via
GTA World OAuth."* Turning the setting off puts the Discord flow back, so the
change can be made and undone in one step while everyone migrates.

**Only authentication moves. Permissions do not.** GTA:W says who you are;
Discord roles still say what you may do, so `hasFeature` is untouched and the
dashboard and the slash commands cannot drift apart.

That needs the two accounts tied together, and the rules forbid a Discord login
on the website — so the tie is made **from inside Discord**, where identity is
already proven:

1. Run `/dashboard`. It replies with a single-use link, good for ten minutes.
2. Opening it starts the GTA:W consent screen.
3. Coming back, the two accounts are linked and you are signed in.

After that, sign in at the dashboard address itself. The link step happens once.

**Or connect from the dashboard.** Anybody already signed in and not yet linked
gets a **Connect your GTA:World account** prompt on every page until they do.
One click, no round trip through Discord: a live session already establishes
which Discord account is at the keyboard, which is the same thing the
`/dashboard` link carries and a stronger form of it than a token posted into a
channel. The prompt is on every page rather than tucked away on one, because it
is what stands between somebody and still being able to sign in once the Discord
way back in is switched off.

`/dashboard public:true` never includes a link, only the address — a live token
in a public channel would be somebody else's way in. Ask people to run the
command themselves.

**No access token is stored**, matching the Discord flow: the user lookup is made
once during the exchange and the token dropped. There is no documented refresh
token to keep either, so re-authorising is just another redirect.

A link is unique in both directions: one GTA:W account is one Discord account
and back again. Connecting an account that is already spoken for is refused with
an explanation rather than quietly moving the link, and undoing one is a
deliberate admin act.

### The way back in

`GTAW_DISCORD_FALLBACK=true` keeps the Discord sign-in reachable at
`/auth/discord`.

**It is not a second front door.** The rules say authentication should be done
only via GTA:W OAuth, so leaving Discord on offer beside it would put the site
back where it started. It is the fire escape: for when GTA:W is the thing that
is broken, the service is down, an account is locked, or a link is wrong.

- The sign-in button always says **GTA:World**, and always goes there.
- The Discord route is linked **only from a sign-in that has already failed**.
- With the flag off it returns 404, and a leftover Discord handshake cookie is
  refused at the callback as well. Which cookie the browser holds decides which
  branch of the callback runs, and a cookie is the reader's, so gating the route
  that sets it is not enough on its own.
- Every fallback sign-in is logged as a flagged `web.login`, saying so on its
  own line. A run of them is either an outage or somebody avoiding the
  migration, and both are worth noticing.

**Leave it on until everybody has linked.** `/appconfig gtaw` lists who has
connected an account and who has not, and says outright when it is safe to turn
off. Turning it off early locks out whoever is still on that list, which is the
one genuinely hard-to-reverse step in the whole migration.

### Working here as more than one character

One player can work the farm as two characters, so **a personnel file belongs to
a character rather than to a Discord account**. Without that, the second file
silently shadowed the first: `getPersonnelRecord` returned whichever was newest,
so a Foreman who took on a Store Clerk alt stopped being a Foreman as far as the
bot was concerned.

Characters come from the GTA:W link, which is why this needs `GTAW_ENABLED`.

**Files are matched to characters automatically, on the name.** It runs on every
sign-in, considers only files that have no character yet, and assigns one only
where exactly one character matches and that character holds no other file.
Anything else is logged as unmatched with a reason. **It never guesses** — two
characters sharing a name, or a name matching nothing, is left for a person,
because hours and pay on the wrong character are worse than a file left
unassigned.

**Every personnel file says whether a character stands behind it.** On the
dashboard the record shows **Linked** or **Not linked**, and the GTA:W account
behind it is shown only to somebody who holds **Configuration** — the answer is
useful to anyone reading the file, but the account names a person outside the
fiction, so it stays with the people already trusted with the server's settings.
The Discord personnel post carries the yes or no and never the account: it is a
forum post, it stays there, and it is read by whoever can open the channel.

A file counts as linked only where all three hold: it names a character, the
person has connected an account, and that account still lists that character.
The third is checked rather than assumed, so a character since sold or removed
stops reading as linked instead of reporting a fact that has stopped being true.
Where GTA:W sign-in is off the row is left out entirely rather than shown as a
no, since that would describe a setting rather than the people.

**Only a character with a personnel file may be acted as.** The records are
what say somebody works here, so they are what say which of their characters may
stand in front of the dashboard. A character GTA:W knows about but the market
has never taken on is not listed at all, rather than listed and refused, and a
posted form naming one is turned down as well: the page filters, and the handler
enforces. Somebody with no file for any character sees no character section.

Which character you are acting as is one setting shared by every surface:

| | |
|---|---|
| `/character show` | Who you're acting as, and what each of your characters holds |
| `/character switch` | Change it |
| Dashboard | The name chip in the top bar opens a menu (with **Your account** and **Return to public site**) that also switches characters, and **Your account** lists them. The switcher appears only where two or more characters have files |

Somebody with a single character is switched to it automatically, so most people
never see any of this.

**Acting as a character decides whose record you are looking at, not what you may
do.** Permissions still come from Discord roles.

Where nothing has been chosen, or the chosen character has no file, lookups fall
back to the newest accepted file, exactly as they always did. That fallback is
what makes this safe to deploy before anything has been matched.

**Nicknames** can only show one name, so they follow whoever is acting, and only
where the server renames on acceptance in the first place.

### Granting a feature to a position

Permissions come from a **position**, never a role. A position follows the
personnel file of the character you currently are, so an Owner's Store Clerk alt
can do what a Store Clerk can do. Positions are given features on the dashboard's
**[Positions](#positions)** page, under **Opens**.

A file whose holder has left grants nothing, whatever its position says.

### Position roles are reconciled, not swapped

`syncPositionRoles` used to move roles from the old position to the new one.
That was wrong once an account could hold two files: accepting a Store Clerk alt
took the Foreman roles off the character who had earned them.

It now works out what the member **should** hold across every job they still
have, and reconciles. What it may take away is bounded by the roles some position
maps to, so general `@Employee` style roles and anything unrelated are never
touched.

One behaviour change worth knowing: **a position role granted by hand, for a
position the member does not hold, is now removed.** It is a managed role and
this is what managing it means.

### Documents

The **?** beside your avatar, in the top bar of every page, serves the same
guides as `/help`, at `/docs`. Not a second copy of them: the text comes from
the same `buildHelpEmbed` the slash command uses, rendered through the same
markdown renderer that draws staff replies, so a topic edited once changes in
both places.

It was a link in the footer until it wasn't. The footer is where a reader's eye
goes last and a hand goes never, and this is the one thing on the page somebody
wants at the exact moment they are stuck — which is not a moment for scrolling.
Beside the avatar it sits with the other *about you and this thing* controls,
as a mark rather than a word, with its name on hover.

It is outside the feature-gated groups for the same reason it always was, like
**Your employment**: the people who most need to read how shifts and employment
work are the ones holding no management permission, and the groups show them
nothing.

Staff-only topics are withheld from a reader with no features, by the same flag
`/help` uses, so the contents list never offers a page that would turn them
away. An unknown or withheld topic falls back to the overview rather than
404ing, so a stale bookmark or a demotion still lands somewhere readable.

### Your account

The name in the top bar opens `/account`, which is where somebody changes what
the dashboard holds about them. It is two panels, and it says which is which,
because a form that let you edit a character's address next to your real
timezone without saying so would guarantee somebody typed the wrong one into the
wrong box.

- **In character** — your file with the organisation: the name on your
  paperwork, the address a letter would go to, the number somebody rings when a
  shift changes. Changes are recorded on the record's own history with your name
  against them, the same as if a manager had made them.
- **(( Out of character ))** — your forum name, Discord handle and timezone.
  Staff use these to reach you out of character, and none of it ever appears in
  character. The timezone is what the records page counts.

Both run the same ops as the personnel page, so a self-correction and a manager's
correction are validated identically and read identically in the log. Neither
form can be pointed at anybody else's record: they act on the viewer's own and
never on an id from the request, which is the whole of the permission model on
that page.

### Search everything

The box in the top bar (a magnifying glass on a narrow screen) searches
people, applications, the Records Desk, registrations and their entries
(including what an entry said), farm jobs, incidents, policies, and your mail,
and shows what it found grouped by where it lives. Every word typed has to be
there somewhere, so fewer words find more. Each group is searched only for
somebody who can open what's in it: a Store Clerk sees the Records Desk,
published policies and their own mail, not personnel files. Mail is only ever
the mailboxes you can open yourself, never somebody else's, and not Deleted
Items.

### Who can sign in

Signing in proves identity only. The bot then fetches that member
from `WEB_GUILD_ID` and applies **the same per-feature checks as the slash
commands**: guild owner always, then what their position opens, then Manage
Server unless strict mode is on.

Somebody with no features gets a "no access" page and no session at all. The
menu only lists what your position reaches, and a page you can't reach returns 403
rather than pretending not to exist. **A section whose every page is out of reach
isn't on the menu at all**, rather than as a heading that opens onto nothing.

Access is re-checked every request, cached for 60 seconds, so a demotion takes
effect within a minute. Losing every feature destroys your sessions outright,
including in other tabs.

Sessions last **7 days absolute, 24 hours idle**, both enforced server-side. They
live in a `web_sessions` table rather than a signed cookie so they can actually
be revoked, and so a redeploy doesn't sign everyone out.

### Managing applications from the browser

An application's page is laid out in cards, after GovNet's recruitment page
(with thanks to ThePlod). Across the top, the **interview**: when, with whom,
where, and whether they've confirmed or asked to move it. Down the middle, the
**application responses** (open while it's still being read, folded after),
the **conversation**, newest first, each reply a card signed with the name on
the staff member's file and each message from the applicant marked as theirs,
with **Write reply** above it; then the **background check and interview log**
and the **status history**. Down the side, **Recruitment actions**: status
(with hold and deny), the employee record once they're accepted, the handler,
interview management and the background check request. Then the applicant's
Discord, routing number and consent record, and **case notes**.

**Case notes** are staff's own notes on an application: how the interview
went, something to check, what to do next. They're never sent to the
applicant or shown on the website. Anybody who can work on applications adds
one; whoever wrote it, or management, deletes it, and both are in the audit
log, a deleted note with what it said. Somebody who can only look at
applications can read them, but gets no actions, no Write reply and no Add
note.

The page carries the same actions the review post does: claim and
release, set a status, reply, put on hold with reasons, and generate the LSPD
criminal history request. They run **the same code as the slash commands** —
each operation lives in [`src/ops/applications.ts`](src/ops/applications.ts),
takes a Discord client rather than an interaction, and writes its own audit
entry, so the trail is identical whichever surface fired it.

Canned replies work here too: type `[interview]`, `[accepted]` or `[denied]`
and it expands on send, signed with your own name and the job title from your
personnel record. `[denied]` needs the **Reason** filled in under the message. A template that carries a decision moves the application as
well, with no separate status message on top of the letter.

**The queue narrows.** Status chips carry their own counts, and a filter bar
underneath takes an applicant's name, a track and a date range. It is a plain
`GET` form, so what comes back is a URL — "every volunteer application from
August" is a link you can send a colleague rather than four boxes you have to
describe. The chips carry the rest of the filter with them, so looking at a
different status doesn't throw away the name you typed.

**Current and Archived.** Applications marked **Accepted**, **Denied** or
**Withdrawn** move to the **Archived** tab once they've been so for 30 days,
counted from when they were marked rather than when they came in, so a decision
made yesterday stays in view. Everything else stays **Current** however old.
Nothing about an archived application changes: it opens as before, and anybody
accepted is still on the roster. The archive has the same filters, and switching
tab keeps the name, track and dates you typed.

**Interviews.** **Interview management**, down the side, arranges one: when (UTC, the
same formats shifts take), who is holding it, where, and anything the applicant
should know. Both sides are told immediately and reminded a day and an hour
beforehand by DM; the applicant is also told in their own thread, because a
closed DM and a muted thread fail the same silent way. The reply says which of
the three landed.

The applicant answers with a button, and where things stand — *confirmed*, *not
confirmed yet*, *asked to move it* — shows on the review post and here. A
request to move forces the panel open and says so in its heading: it is the one
thing on the page somebody has to act on, and behind a collapsed summary it
would sit for a week.

**The interview log** is filed here and nowhere else. Press **Interview Log** on
the review post — or run `/application recording id:` — and the bot hands you the
address of a page with one big box on it. Paste the whole scene in; it goes onto
the record in full, is read back from there, and is never shown to the applicant.

This is a browser page rather than a modal for one reason: **Discord cannot hold
an interview.** A modal text field stops at 4,000 characters, a message at 2,000,
an embed description at 4,096, and a scene played out properly is several times
any of those. So the record of the most substantial thing in a hiring decision
used to live in whoever's client scrollback until it scrolled away. Up to 200,000
characters go in here.

The review post carries a note that one was filed, its opening line or two so it
can be recognised, and a link — never the log itself. The post's own summary
counts them, and the button's label does too, so *has the interview been written
up?* is answerable without opening anything.

A second sitting is filed the same way and sits **alongside** the first rather
than over it. Filing is for anybody with the applications permission; taking one
back off is for whoever filed it — the mis-paste is the ordinary reason — or for
management. What it said goes with it, and the log entry keeps its length, title
and who filed it, so "what happened to the second interview?" has an answer that
isn't a copy of something somebody asked to have removed.

**Who is handling it.** Claim and release are self-service, and their refusals
are what stop two people writing to the same applicant. **Management** can
override that outright — set the handler, or clear it — which is also the only
way to free an application whose handler has gone quiet. Whoever gains it and
whoever loses it are both told. On the dashboard the handler is picked from a
list of everybody whose position (or second job) can **Work on applications**,
plus the server owner. Each person is listed by the character name on their file and
their position, with their GTA:World account and its ID where they've linked one.

**Deleting one** is the board's alone, and the only thing on the dashboard that
destroys anything. It exists for the test applications a new server leaves
behind. The page asks first, counting what actually goes — the answers, the
letters, the warnings — warns when the person is on the roster, since the
application *is* their personnel file, and offers to take the Discord threads
with it. It refuses outright where payroll has paid them: a payment line
pointing at a record that no longer exists is a hole in the books.

**Nothing repeats itself.** Every form posts and redirects, so refreshing
re-renders the page rather than re-running the action. A status change carries a
**single-use token** on top of that: accepting somebody twice would grant roles
twice and DM them twice, which is a failure mode Discord's interaction model
simply cannot produce, so the web needs its own guard. The back button re-posting
an old form is refused.

**Forms are checked twice.** The `Origin` header must match `WEB_PUBLIC_URL`,
*and* a per-session token must match. A failure is a **403 with an explanation**,
never a redirect — a refused write should be visibly refused, to the browser and
to whatever is reading the access log.

### Managing personnel from the browser

The record page carries the same actions the slash commands do: change position,
move track, change standing, add a note, correct a detail, and edit the OOC
block. A conduct record can be filed from there too.

**Discipline stays a separate permission.** The form only appears for someone
whose position opens `discipline`, and posting to it without that returns 403 even
though the rest of the page is theirs to use. Personnel and discipline are
deliberately distinct on the Positions page, and the dashboard honours
that split rather than collapsing it because both live on one page.

Track and standing changes carry a **single-use token**, because both swap roles
and a departure strips them. Running either twice from a refreshed page would
report failures for roles the first pass already removed.

Only the fields in `EDITABLE_FIELDS` can be corrected — a consent record is not
editable from a form. **A correction goes through the same validator the
question used when it was first asked**, so a date typed any way you like comes
back as `DD/MMM/YYYY` and a name comes back with its capitals put right. Before
that, a correction bypassed all of it: anything at all could go into a date of
birth, and the age printed beside it would quietly stop making sense. Saving is
all or nothing, and the change lands on the record's own history as well as in
the audit log.

**The records list is broken down by timezone**, read from the OOC block on each
record. West to east, so who overlaps with whom is a matter of looking down the
rows rather than working it out. It reads IANA zone names through the runtime's
own zone table (with today's daylight saving applied), explicit offsets however
they are written, the common abbreviations, and a short list of unambiguous
phrases — `Europe/London`, `GMT+1`, `EST`, `US Eastern`. Australia is
deliberately not on that list, because Australia is three zones and picking one
would put somebody in the wrong half of the country. Anything unread keeps the
words it was given, quoted, and is counted anyway; the people who have said
nothing get a row of their own. It counts the rows on screen, so a standing
filter narrows it too.

**It folds away.** A roster of forty is forty bars standing between the reader
and the table they came for, so the heading is a fold: press it and the section
shuts, keeping only the line saying how many people have said. The choice is
remembered in that browser, so it stays shut until the same reader opens it
again. It opens by default — it was there before, and hiding it from everybody
to please whoever wanted it shut is the wrong trade — and with scripting off it
still folds, it simply forgets.

**A bank routing number has its own panel**, deliberately outside that list: it
is financial rather than a corrected personal detail. Use it for somebody who
can't reply in their own thread, or to fix what they sent there. It runs the same
op as `/application routing`, so the record and the audit trail come out
identical whichever surface was used. Payroll reads it the next time a run is
drafted; saving it moves no money.

**Somebody who predates the bot** can be put on the roster from the browser as
well as with `/personnel add`. The form is roomier than the Discord modal, which
caps at five rows: the address gets its own fields and the OOC block fits.

No roles are granted. This records somebody who was already here and already
has whatever roles they were given by hand; re-granting them would be noise. A
second record for the same person is refused outright, since that would split
their history in two.

**Ask them to fill in their own details** is ticked to start with. Then only
their Discord account and position are needed (the name can be left for them
to give), and the bot DMs them a **Fill in my details** button. It opens a form
for their character's first name, surname, date of birth, phone number and
address (street, city, state on one line), filled in with whatever's already on
their file. What they send is checked and tidied exactly as the account page
does it, a name's capitals put right and a date written DD/MMM/YYYY, and goes
straight onto their file and into its history. The DM also links to **Your
account** on the dashboard, where they can change any of it after by signing in
with Discord. Only the person the file is for can use the button, and only
while the file is open.

The form can be sent again from any file: **Ask them for their details** in its
Manage panel, for anybody with **Edit records**. If their DMs are closed, the
page says so, and they can fill the details in under **Your account** instead.

### The roster from the browser

Not a second copy of the records page. That one is a filing cabinet — every
record, every standing, filters and a way in to each file. The roster is the
board on the wall: current staff as cards, grouped by rank, most senior first,
so "who runs the market" is answered by looking rather than by searching.

Four numbers across the top — on the books, working now, away, how many ranks —
then a search that matches a name **or a job title**, and four views: everyone,
working, away, suspended. All `GET`, so a search is a URL, and the views keep
whatever has been typed.

Each card carries initials, the name, the job, how long they have been on, and a
dot for availability. Somebody away has the kind and how long it has been
running against them — *Leave of absence · 12 days* is what gets a month-long
leave noticed in its third month; *On leave* on its own never did.

**Reduced activity counts as working**, not away, on the numbers and on the
cards. Somebody on reduced hours is on the rota, takes shifts and draws pay for
them; counting them as away would tell a Foreman they have fewer people than
they do.

It is behind no feature, like the employment page: it is the list of who works
here, which everybody here has a reason to look up. Names only link through to
the files for a reader who could already open them.

### Managing operations from the browser

Incidents take a status, an outcome and a note on what was done, all in one
form. Shifts, meetings and events can be scheduled, cancelled, concluded and
have attendance recorded, and a meeting can be minuted.

Attendance takes a **typed Discord user ID**, with the sign-ups offered as
suggestions rather than as the only choices. People turn up who never signed
up, and the slash command has always accepted any user.

All three kinds share a table, so the `kind` check is the permission boundary:
`/shifts/12` returns 404 for a meeting, to a GET and a POST alike, even though
the row exists. Somebody holding only `shifts` cannot reach a meeting or an event
by guessing its number.

The **Discipline** list shows a member's display name with their Discord ID
beneath it, rather than the bare snowflake — resolved from the gateway cache with
no extra API calls, and falling back to the ID alone where the member isn't
cached.

### Payroll from the browser

A run can be drafted for a period, its CSV downloaded, and the run marked
settled once that CSV has been uploaded to the banking app. Where Fleeca is
connected, a run can also be paid outright, and a one-off payment sent.

**The CSV is rebuilt from the stored run, not recomputed.** Attendance keeps
being recorded after a run is drafted, so recomputing would hand back a file
that no longer matches the run it claims to be.

**Everything that spends money is two pages.** The first shows what is about to
happen — the lines, the total, and the account balance read live, so a stray
zero is visible before the money goes rather than after. The second is a POST
carrying a single-use token and **the figure typed back by hand**. The figure is
checked *before* the token is spent, so a typo costs nothing but a retype.

Downloading a payroll CSV writes an audit entry of its own. Routing numbers
leaving the building is worth a line.

A one-off payment is deliberately **not** recorded against a period. It is not
salary, so it must not mark somebody as paid for a month and quietly drop them
from the next run. The audit log is its only record, which is why it is written
whether the transfer succeeded or failed.

> Do the first live payment as a **one-person run**, exactly as with
> `/treasury pay`. Partial failure is normal and handled — a bad routing number
> fails its own line and leaves the rest paid — but the first time is worth
> watching on a small one.

### The pay scale from the browser

**/treasury/rates** is where the scale is actually managed. A section per
position, collapsed to a one-line summary — `$15,000/shift · $15,000/event · max
$45,000/week` — expanding to the seven figures behind it: a rate per shift,
event, meeting and application, and a ceiling on each of the three buckets.

It has a page of its own rather than a row in
[the settings table](#settings-from-the-browser), because that table describes
one scalar per key and this is a map of objects. Every other setting stayed
declarative; this one couldn't.

**A position saves all or nothing.** One bad figure rejects the whole section and
names the field, because a scale where four of seven numbers saved is a pay scale
nobody agreed to.

The page also lists anyone on a **personal rate**, with the reminder that a
personal rate *replaces* the calculation rather than adding to it, and states the
current attendance floor and what it does and doesn't gate.

Editing the scale writes an audit entry naming every figure. Changing what people
are paid is worth a line.

### Farm jobs from the browser

The catalogue is easier to work with here than in Discord. The list groups by
area and marks anything paused or out of season; writing and editing each get
their own page, so a long form never sits under a long table.

The form is grouped into **the job**, **who it's put to**, **when it comes up**
and **time of year**, with the finer controls folded away. Only the fields the
chosen trigger actually reads are shown — pick Weekly and you get a time and a
set of days, pick Monthly and you get a time and a day of the month.

That hiding is done by a small inline script, and it **only ever hides**. With
scripting off every field shows and the form works exactly as it did, which is
the right way round: a page that degrades to noisy is fine, one that degrades to
half its fields being unreachable is not.

**Clear jobs nobody took** sits above **Called out lately**, for whoever can
manage the jobs. It says how many jobs are on the board with nobody's name on
them, and clears the ones called out more than 6 hours, a day (the default), 3
days or a week ago. Each one's post comes down from the jobs channel, and its
buttons stop working if the post couldn't be reached. Jobs somebody has taken
are left alone, however old. Cleared jobs stay in **Called out lately**, marked
*nobody took it · cleared*, so the record still shows what went unanswered.

**Call one out** posts it immediately, ignoring the season, the window, the
cooldown and the daily cap. **Delete** needs the job's title typed back, because
it sits alongside the rest of the controls and a misclick shouldn't cost the
whole thing.

**Setting the lot at once** is a panel above the catalogue, shut by default. It
puts every job on **by chance**, on **only when called**, or **off** — for
turning the farm quiet for a month without switching the caller off, which would
stop the jobs you call out by hand as well. Three settings and not six: a bulk
control offering every trigger would be a way to wipe out a schedule somebody
spent an evening building with one click. Picking by chance *asks* for the
chance rather than assuming one, since a quietly defaulted 15% across every job
on the farm is exactly the kind of thing nobody notices. By chance and only-when
-called switch paused jobs back on; off leaves each trigger alone, so switching
back on later restores what they were.

**Changing several at once** is the finer tool, under the catalogue, for the
Owner, the Co-Owner and anybody with Config — the same readers as on the
records. Tick jobs, or the box in any table's heading, then change how urgent
they are, how they come up (only when called, or by chance at a chance you
give), their area, their cooldown, their weight, whether they carry the button
to take them on, or pause them. **Only live jobs can be ticked**: a paused job
was put away on purpose, and a change meant for the jobs coming up now has no
business rewriting it — resume it from its page first. It shows what will
happen to each job before anything does, and only that page's button acts,
once.

### Settings from the browser

Everything `/appconfig` holds, grouped into a page each: organisation, channels,
applications, who can apply, acceptance, pings, shifts and meetings, payroll and
sales, the audit log, and the application panel.

**Every section is in a menu down the left of the page**, under its group, with
Positions first; the section you're on is marked, and its settings are on the
right. The menu stays in view as a long section scrolls. **Settings** opens on
the first section, Organisation. On a phone the menu is a single row of
sections above the page, scrolling sideways.

The pages are generated from a single table in
[`src/web/configFields.ts`](src/web/configFields.ts) which names every setting,
what it is, and how to read it back. The form and the parser are the same
declaration, so a field can only be rendered as the thing that reads it. Adding
a setting is one line.

`/appconfig` itself is untouched. It is 1600 lines of working Discord-shaped
code, and reimplementing it would be two sources of truth for one table.

**A page saves all or nothing.** One bad value rejects the whole submission and
says which field was wrong. Half-applying a dozen settings would leave you
guessing which half.

**The live panel follows the settings.** Change anything the panel shows —
wording, colour, image, or whether a track is open — from the dashboard or from
a slash command, and the posted panel is re-rendered in place. Which settings
count is worked out from the change itself rather than remembered at each call
site, because the one thing that has to be right every time is the thing that
only has to be forgotten once.

`purge` is not on the dashboard and will not be. An irreversible
data-destruction button on a web form is a bad trade; it stays behind
`/appconfig purge`, where it takes a typed confirmation in Discord.

### What it shows, and where that data goes

The pages carry everything the Discord embeds do: date of birth, address, phone
number, gender, race, felony answers, bank routing numbers, and the OOC forum
and Discord handles that tie a character to a real person.

A URL is a much more leakable thing than an ephemeral Discord message, so:

- every authenticated response is `Cache-Control: no-store` and
  `Referrer-Policy: same-origin`, and framing is denied outright;
- no record id or personal data ever appears in a query string, which together
  with the Apache `LogFormat` above keeps it out of the access log;
- opening a full application or personnel record writes a `web.view` entry to
  the audit log, so reads are as traceable as writes.

### Verifying it works

```bash
curl -I https://harmonyhills.example.com/healthz
```

Should be `200` with the HSTS header. Then check the loopback binding held, from
a different machine:

```bash
curl --connect-timeout 5 http://<host-ip>:1138/
```

That must fail. If it succeeds, the port is exposed and the `ports:` line in
`docker-compose.yml` has been changed.

## The public website

The same server, on the same address, also serves a public website:
`https://harmonyhills.example.com/` is its home page, and the staff dashboard
sits beside it at `/dashboard`. Nothing extra to host, no second domain, and no
change to the GTA:W app's redirect address.

| Page | Address |
|------|---------|
| Home | `/` |
| About | `/about` |
| Positions, and one per position | `/positions`, `/positions/store-clerk` … |
| Our produce | `/produce` |
| Visit us | `/visit` |
| What's on | `/whats-on` (the dashboard keeps `/events`) |
| FAQ | `/faq` |
| News | `/news` |

Anybody can read it without signing in, and it carries the OOC line GTA:World
asks affiliated sites for.

**The look**, in the logo's barn orange, olive and cream, and with thanks to
ThePlod, whose work inspired it: an olive dusk with a faint scatter of stars,
sections as panels of frosted glass with a fine bright edge, numbers set large,
a header whose current page is underlined, and main buttons that glow from
orange into sage. Dark is the site's own look, so
**Auto** in the footer's switch means dark; **Light** keeps the same shapes on
cream, with no stars. The stars and glass are drawn in CSS, nothing fetched,
so the site's content-security policy is unchanged.

Some sections are **live**, read from the bot's own records every time the page
is shown, so they can't go out of date:

- **Open positions**: every position with its track open, the pay from the pay
  scale, the hours ceiling and the minimum age when age is enforced;
- **What's on**: upcoming events. When a public events channel is set, only the
  events posted there are shown;
- **Leadership**: whoever currently holds the board positions;
- **Figures**: a figure can be `{staff}`, `{shifts}` or `{events}` for the live
  count.

### Positions on the website

What the website says about each position is written on the dashboard, under
**Settings → Positions**, in the position's own card under **On the website**:
the line on its card on the positions page, what the role is, what you'll do and
the requirements (the last two in Markdown). Volunteering, where it's shown, is one
card on the website, so its words are in their own box beside the positions.

The same words, and a **photo** for each position, are on the site editor's
**Positions** page (`/site/positions`, linked from the editor), for anybody who
can edit the website: pick one from the photo library, or upload one there.

Each position's page, `/positions/<name>`, is built from those words, with the
photo beside them where there is one, and the pay, the hours ceiling, the
minimum age, whether it's hiring and the way to apply added live. A section with
nothing written is left off. These pages aren't edited section by section;
website editors get an **Edit this page** bar that opens the position on the
Positions page, and Configuration holders one that opens its dashboard card. A
photo a position uses can't be deleted from the library. Renaming a position
carries its words and photo with it. The positions page itself stays in the site editor,
and lists the positions by itself.

Words written on a position's page in the site editor before this were moved to
the dashboard once, placeholders left behind.

### Signing in, and who you are

**Sign in with GTA:World** in the top corner is the only way in, as the
affiliated-website rules require. It is the same GTA:World app the dashboard
uses, so nothing new has to be registered.

- **Anybody with a GTA:World account can sign in.** Being linked to a Discord
  account, or having any role, isn't needed to browse, choose a character or
  write an application.
- **Choose your character.** With more than one, the site asks which is doing
  the talking, and shows where each stands: works here, an application in
  review, or nothing yet. The header shows who you're acting as; **Switch
  character** changes it.
- **Staff get both.** Signing in from the website with a GTA:World account
  that's linked to somebody who may use the dashboard signs them in to the
  dashboard too, and the site's header then shows **Go to dashboard**. Signing
  in from the dashboard does the same the other way round, and the name chip
  on the dashboard opens a menu with **Return to public site**.
- **Your account, from the header.** On the website, the name chip in the
  header opens a menu: My applications, Switch character, Discord account,
  Go to dashboard (for staff) and Sign out. The same links stay in the
  footer's **Your account** column.
- **Two separate sessions.** The website's sign-in is its own cookie and its own
  table, and no staff page reads it: a website session on its own opens nothing
  behind the dashboard's wall. Signing out ends both.
- **Unlinked accounts** are only told they aren't connected when they try the
  dashboard itself.

### Applying on the website

Every position's page has **Apply**, which leads to one form for the chosen
character:

- **The questions are the Discord interview's own**, checked by the same rules,
  so a date of birth, an age limit or a missing signature is refused here
  exactly as it would be there. What's wrong is marked in place, with what you
  typed kept.
- **The name comes from the character** and can't be changed on the form; the
  position comes from the page; the forum name is filled in from GTA:World.
- **Save draft** keeps it for later (under **My applications**), and **Review**
  reads it all back before **Send application**. Nothing reaches Human
  Resources until then, and a draft never counts as an open application in
  Discord.
- **Checked before anybody starts typing:** a closed track, a character who
  already works here, or one with an application already waiting on a decision
  get a page saying so instead of a form.

**Sending needs a Discord account linked, once.** Everything after an
application — the thread, the review post, interviews, messages, roles, pay —
is addressed to a Discord account, so the review page asks for that first:

1. The site shows a code, and the invite to the server (set in Settings).
2. The applicant runs `/link code:ABCD-EFGH` in any channel.
3. Back on the site, **I've done it**.

A code lasts fifteen minutes and works once. One GTA:World account links to one
Discord account and the other way round; undoing a link is still a manager's
job.

**What staff see is a normal application.** It gets the applicant's own private
thread (with a line saying it came from the website), the review post in the
forum, the status history and the audit line — the same path a finished Discord
interview takes. It is marked **🌐 on the website** on the review post and
**via website** in the dashboard's queue, and it is filed against the
character, so the personnel record lines up with the character switcher.

### My applications

Signed-in visitors see every application their chosen character has made, with:

- where it has got to (Submitted → Under review → Interview → Decision);
- the interview's time, place and who with, once arranged;
- Human Resources' replies, beside anything they've written back;
- a **Reply** box, which posts into their thread and reaches whoever is handling
  it exactly as a message in Discord would;
- **Withdraw**, which asks first.

### Events

- **What's on** gives a signed-in visitor with Discord linked an **I'm
  interested** button: the same mark as the Interested button on the Discord
  post, so the same reminder by DM.

### Settings

**Settings → The public website** holds the switches:

- **Take applications on the website** pauses the website alone, leaving
  Discord open. Each track's own open switch still applies.
- **Discord invite link**, shown to applicants who need to join first, and as a
  **(( Join our Discord ))** button in the footer of every page. Left empty,
  there's no button.
- **Facebrowser page**, linked from a camera button beside it — Facebrowser's
  own camera, in its orange. Set to the market's page to start with; emptied,
  there's no button.
- **Hotline**, the in-game phone number shown under the name in the footer of
  every page: **19002670** to start with. It's plain text rather than a phone
  link, which would try to ring it on a real phone. Emptied, there's no line.
- **Seasonal look**: *Autumn* (the default) warms the website's colours in both
  light and dark — pumpkin and rust in place of the gold, a ribbon of turning
  leaves under the header and over the footer, autumn trees in the drawn hero
  picture, and a few leaves drifting down the home page's hero. Anybody whose
  device asks for less motion gets no drifting leaves. *None* puts the everyday
  look back. The staff dashboard is never affected.

### Editing it

Every page is written on the site itself. Nothing is in the code, so the words
and photos can change as often as you like without a release.

**Who may edit:** anybody whose position opens the **Website** feature, plus
positions with mass editing (the Owner and Co-Owner to start) and anybody
with Configuration.
In the dashboard, it's **Administration → Website**.

Signed in to the dashboard, open any page of the site and a slim bar at the top
offers **Edit this page**. **Hide** puts it away so you can read the site as
visitors do; a small ✎ in the bottom corner brings it back. The choice is kept
in that browser. In edit mode the page still looks like the site:

- **Click a heading or a paragraph and type.** It saves a moment after you stop.
- **Each section has a toolbar** when you point at it: move up or down,
  duplicate, hide or delete.
- **Edit this section**, under each one, opens its full settings: buttons and
  where they go, photos, list items such as cards or questions, and the rest.
- **+ Add a section here** sits between sections, with a picker of every kind:
  hero, text, photo and text, cards, questions, gallery, call to action, and the
  live ones above.

Text boxes take Discord markdown, the same as news articles and staff replies:
`**bold**`, `*italic*`, `# headings`, `- lists`, `> quotes`, `[links](https://…)`,
and `-# small print`, a line drawn small and muted under the one above it, as
Discord shows it. Small print works on the dashboard too, wherever markdown is
shown.

**Nothing you do is public until you press Publish.** Visitors keep seeing the
published page while you work. **Preview** shows the draft exactly as a visitor
would see it, and **Discard** throws the draft away. Publish takes an optional
note.

**History** keeps every publish, with who and when. Restoring one brings it back
as a draft, so it still needs publishing, and whatever was published stays
until then.

**Two people on one page:** the second save made on top of somebody else's newer
one is refused with a "reload" message, rather than silently overwriting it.

**Photos** are PNG, JPEG or WebP, up to 10 MB. A big screenshot doesn't need
saving smaller first: the editor scales anything over 2560 pixels, or over
1.5 MB, down to a web-sized WebP in the browser before it is sent. The file's
own contents decide its type, not its name, so a text file renamed to `.png` is
refused. The same photo uploaded twice is kept once. **Photos** in the edit bar
lists them all with their description for screen readers, and a photo still
used on a page can't be deleted: the page says which pages use it.

**Adjusting a photo.** A photo is cropped to fit wherever it goes: a wide strip
in a hero, 4:3 beside text or in a card. To choose which part shows, press
**Adjust photo** on it in edit mode, drag it about, zoom in with the slider, and
**Save** (the arrow keys move it too, and Escape cancels). It's set for that spot
alone, so the same photo can sit one way in a hero and another in a card, and a
different photo chosen there starts centred again. Without the editor's script,
the same settings are sliders under the photo in **Edit this section**. Works on
heroes, photo-and-text sections, card photos and each photo in a gallery.

A **news article's photo** is framed on its form on the dashboard: under the
photo is a preview cropped as the News page crops it, to drag about, with
sliders for the same thing. It's saved with the article, and the article's own
page uses the same framing.

**Photos on the CDN.** With `ZIPLINE_URL` and `ZIPLINE_TOKEN` set (the same
Zipline the background check consent records go to), **Settings → The public
website → Store website photos on the CDN** sends each new photo there, and
pages load it from the CDN rather than from the bot. The address kept is the
file itself — `https://cdn.example.com/raw/…` — not Zipline's `/u/` viewer page,
which an image tag can't show. If Zipline can't be reached the photo is kept on
the site instead and still works; **Move them to the CDN** on the Photos page
sends any photos still kept on the site, and tries those again. Deleting a
photo removes it from Zipline too, where Zipline gave its id.

**Before switching it on**, add the CDN to `img-src` in the site's
Content-Security-Policy (the Apache vhost under "Staff web dashboard"), or the
browser will refuse to show the photos:

```apache
Header always set Content-Security-Policy "default-src 'self'; frame-ancestors 'none'; img-src 'self' data: https://cdn.discordapp.com https://cdn.example.com"
```

**Pages:** Home, About, Our produce, Visit us, Positions, What's on, FAQ and
News, and a page per
position, exist from the start with placeholder text. **New page** adds your
own, like `/partners` or `/history`: it starts unpublished, so only editors see
it until it is published, and **Page settings** decides whether it shows in the
menu and where. Addresses the site or dashboard already use are refused. The
starting pages can be edited and hidden from the menu, but not deleted.

Without scripting, every part of it still works: typing in place is the one
thing that needs it, and each section's settings form does the same job.

Every publish, restore, upload and photo deletion goes in the audit log.

## When something goes wrong

Nothing anybody typed is thrown away because the answer was no.

**On the dashboard**, every form posts and redirects — which is what stops a
refresh repeating an action, and what used to throw away a page of typing
whenever the answer came back "that isn't a date I can read". A refused write
now parks its body against the page it is about to land on, and the page picks
it up as it renders: the words are back in the boxes, and the panel they were
in opens itself so the answer is in front of the fields it is about.

It covers every form on the dashboard where there is anything to lose: the
policy editor, the five panels on an application, the five on a personnel
record, the account page, adding somebody to the roster by hand, the farm job
form with its forty-odd fields, scheduling a shift and editing one, and a
settings page — which saves a dozen values at once and refuses all of them if
one is wrong, so a mistyped number used to cost every other change on the page.
Tick-boxes come back as they were left, including the ones that were cleared: a
row of boxes that posts nothing is an answer rather than a silence.

Drafts are held in memory, read once and forgotten, and expire after half an
hour. They are scratch — the worth of one lasts the few seconds between the
redirect and the page — and keeping half-written letters in a table would be a
worse trade in every direction, privacy included. The CSRF and single-use
tokens are deliberately *not* kept: the page mints those fresh, and a stale one
would fail the very submission this exists to rescue.

**A crash gets the same treatment.** An unhandled error used to end at a line
of plain text with no way back; it now renders a page that says what happened,
offers the way back, and says that what was typed is still in the form — which
it is, parked by the same mechanism. The status stays **500**: a redirect would
read as success in the access log, and something that broke should look broken
to whatever is watching.

**In Discord**, a bot cannot reopen a modal with the answers in it and cannot
prefill a command. What it can do is hand the text back in a code block that
copies cleanly, so a refused operation replies with the reason *and* what was
submitted — the command as it was run, options and all, or every field of the
modal. Pasting a command does not run it; Discord's picker only opens for a
typed slash. The point is the retyping it saves: the position, the date worked
out, the three paragraphs of a leave request.

Both halves apply to **refusals**, not to permission checks — being told a page
isn't yours has nothing to hand back. Anything over Discord's 2000-character
limit is clipped from the tail with a note saying so, because a reply that
overruns is refused outright, which would lose the reason as well as the text.

## Clearing test data

```
/appconfig purge scope:Everything, including all settings
```

Wipes this server's data so a trial run leaves nothing behind. Two scopes:
**applications** removes applications and personnel records but keeps your
channels, roles and panel wording; **everything** also resets the settings.

Guarded three ways, because it can't be undone:

- **Server owner only** — not administrators, not staff. Checked again when the
  confirmation is submitted, not just when the command is run.
- **Typed confirmation** — a modal that requires the word `DELETE`, so it can't
  happen by misclick.
- **Scoped to the calling server.** If the bot serves several guilds, one
  owner's purge cannot reach another's data.

Child records go with their application through `ON DELETE CASCADE`, inside a
transaction, so a failure part-way can't leave the database half-deleted.

**Discord messages are not touched.** Old review posts, personnel records and
application threads stay where they are and need deleting by hand — the bot
deliberately doesn't mass-delete channels.

**For one stray application rather than all of them**, the board can delete a
single one from its dashboard page — see *Managing applications from the
browser*. That one *does* offer to take the Discord threads with it, which is
the difference between tidying up after a trial run and starting the server
again.

## Credits

Made by **awucard**.

Built with [discord.js](https://discord.js.org), better-sqlite3 and
[@resvg/resvg-js](https://github.com/yisibl/resvg-js). `/about` shows the running
version, which is read from `package.json` at start-up.

## Notes and limits

- **Message Content Intent is required.** Without it the bot sees empty message
  bodies and no typed answer ever registers.
- **Dates are GTA:World's `DD/MMM/YYYY` — `25/SEP/2026` — everywhere.** Every
  date shown is written that way, including on the dashboard, where it used to
  follow the browser's locale; every date box asks for it, including the ones
  that used to be the browser's own date picker, which can't be made to show
  it. American `MM/DD/YYYY` is accepted anywhere a date is typed: a date written
  all in numbers is always read month first, so `05/09/2026` is the ninth of
  May. `4 June 2026` and ISO `2026-06-04` work too. Seasons are `20/AUG`, pay
  periods `AUG/2026`, and times `25/SEP/2026 19:00`. `{date}` in a template
  writes the same shape.
- **"Today's Date ((Server Time))" resolves to UTC** when the applicant sends
  `today`.
- **DMs may bounce.** Replies and status notices always post in the applicant's
  thread; the DM is best-effort and staff are told when it fails.
- **Forum tags are matched by name.** `/appconfig setup-tags` creates them;
  rename them and automatic tagging stops until the names line up again.
- **Age checks are re-askable, not terminal.** An underage applicant is told why
  and can correct a typo or cancel — the bot doesn't hard-fail them, since a
  mistyped year is the more common cause.
