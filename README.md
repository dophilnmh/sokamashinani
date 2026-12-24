# Sokamashinani

Sokamashinani is a tournament management and live football platform with
verified M-Pesa payments, highlights, live broadcasts, and owner financial
reporting.

## Setup

Install the locked dependencies and start the development server:

```bash
npm ci
npm run dev
```

Configure these server-side environment variables:

- `LOCALSCORE_MONGODB_URI` (or `MONGODB_URI`) — MongoDB connection string.
- `LOCALSCORE_DATABASE_NAME` — optional database name; defaults to `localscore`.
- `AUTH_SECRET` — strong random secret for NextAuth sessions.
- `ADMIN_CREATION_SECRET` — one-time secret required to create the initial
  system owner at `/bootstrap-owner`.
- `PUBLIC_APP_URL` (or `NEXTAUTH_URL`) — public application base URL used in
  account emails.
- `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASSWORD`, and optionally
  `MAIL_SECURE` / `MAIL_FROM` — SMTP delivery for verification and password
  recovery.
- `MPESA_BASE_URL` — `https://sandbox.safaricom.co.ke` or
  `https://api.safaricom.co.ke`.
- `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, and
  `MPESA_PASSKEY` — Daraja credentials, configured only in the server
  environment.
- `MPESA_CALLBACK_URL` — public HTTPS URL ending in
  `/api/payments/mpesa/callback`.
- `MPESA_STK_TRANSACTION_TYPE` — `CustomerPayBillOnline` or
  `CustomerBuyGoodsOnline`. Buy Goods transactions also require
  `MPESA_TILL_NUMBER`.

The app selects the `localscore` database by default, even when it uses the
existing MongoDB connection string. Existing databases and collections are
not migrated or modified by this setup. Set an appropriate database name and
grant the MongoDB user access to it before using account flows.

Standalone team registration supports reusable custom formations, a ward
selected by county and constituency, and optional badge uploads. Existing teams
must choose a constituency and ward when edited. Badge uploads use the
Cloudinary configuration described below.

The ward lookup is adapted from [kenya-locations](https://github.com/DavidAmunga/kenya-locations),
with data from the IEBC and KNBS, licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It is grouped by
county and constituency; constituency and administrative sub-county boundaries
are not assumed to be identical.

New users verify their email before signing in. Requests for organizer, team
manager, match official, and sports media roles begin as public visitor accounts
and require approval by a system owner. Broadcaster applications can be
submitted from the visitor dashboard.
Account passwords must be 8–128 characters and no more than 72 UTF-8 bytes for
bcrypt compatibility. Password fields include a visibility toggle.
System owners can invite staff from `/owner/users`. Invitations let users set
their own password and verify their email before signing in; expired or
undelivered invitations can be resent from the user list. Match officials and
team managers can be linked to an organization during invitation. Broadcaster
invites begin as visitor accounts so the recipient can submit the required
broadcaster application; approval and tournament authorization are still
required before creating official streams.

The system owner creates hosting packages and reviews tournament submissions
from the owner dashboard. Tournaments created by the system owner are marked
fee-exempt and submitted for approval without an M-Pesa charge; other organizers
must pay the selected hosting package before owner approval. Exempt tournaments
are recorded separately from collected payments and do not add revenue to the
financial ledger. A successful STK initiation remains pending; only a
matching callback whose amount, payer phone, receipt, and Daraja STK Query
verification agree can mark hosting as paid. Payment reversals must be recorded
by the owner and suspend the related tournament. Do not configure production
Daraja credentials in client-side environment variables.

Phase 3 adds tournament applications and owner review, approved team
registrations, player verification, duplicate review, official lineups, and
signed QR registration passes. Configure `CLOUDINARY_CLOUD_NAME`,
`CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` on the server for tournament,
team, and player images. Image uploads accept JPEG, PNG, or WebP up to 5 MB.
Organizers and match officials can download an Excel player template from a
team's roster page; imports are limited to 500 rows and must pass validation
before records are committed. Verified player passes and registration-number
lookups show eligibility only while the player, team, and tournament remain
eligible. Player identification numbers are not included in QR passes or public
lookup results.

## Public tournament, team, and player profiles

The public `/tournaments` directory lists fee-cleared, owner-approved tournaments and
supports county and date-status filters. Tournament status is calculated from
the schedule using the Africa/Nairobi calendar day. Tournament detail pages
show the uploaded banner, approved participating teams, fixtures, and standings.
Approved teams can publish a logo, county/location, and description; their
verified players have individual public profiles with an optional photo,
position, nationality, biography, jersey number, and age at tournament start.
Public profile endpoints never return player contact details, identification
numbers, or exact dates of birth. Possible duplicate and unverified tournament
players are not shown publicly.

Organizers and system owners can maintain team and player profile details.
Team managers can edit team details while their team registration is submitted
or awaiting corrections, and can edit player records before verification.
Changing a player's identity details resets verification and invalidates their
existing QR pass so the updated identity can be reviewed again.

## Phase 4: fixtures and live scores

Organizers can configure match duration, half-time, extra time, penalties,
squad/substitution limits, points, group qualification, tie-breakers, walkovers,
and scheduling buffers from the tournament Fixtures page. Fixtures can be
generated for league/round-robin, knockout, group-stage, and group-plus-knockout
competitions, or created manually. Group-stage teams are assigned during
fixture generation; manually entered group fixtures must use teams assigned to
that same group.

Fixtures remain drafts until an organizer publishes them. Team and venue
overlaps are checked before publication; generated later knockout rounds need
kick-off times, venues, and an assigned referee before they can be published.
Only owner-approved tournaments with paid or fee-exempt hosting can schedule or control matches.
Lineups require eligible verified players, and an assigned match official must
confirm both match sheets before kick-off.

The match-control API persists the clock, period, score, and event history in
MongoDB. Match events are append-only; corrections void the original event and
record a linked replacement with a reason. Finalized results are excluded from
official standings until approved again after correction. Correcting a result
that has already advanced a knockout/group-knockout bracket is blocked to
prevent stale downstream fixtures.
Penalty attempts are recorded separately from match goals, and a knockout
result can only be finalized with the winner indicated by the recorded
shootout score.

The public match centre reads a persisted snapshot and subscribes to
`/api/matches/{matchId}/stream` using Server-Sent Events. Each stream polls
MongoDB every 1.5 seconds and closes after 20 seconds so EventSource can
reconnect from its last event cursor. This keeps the MVP within the existing
Next.js deployment architecture, but each connected viewer consumes a polling
connection. Deployments must support streaming responses; load-test concurrent
viewers and MongoDB capacity before production-scale events. SSE is a delivery
mechanism only—match state and events remain persisted and can be reloaded via
the public match API.

### Standalone teams and matches

System owners can register reusable standalone teams and schedule matches at
`/owner/standalone-matches`, independently of tournament approvals. Team and
match locations use county and sub-county choices. Each team can have up to 40
players, recorded by first and last name, and a formation of ten outfield
positions. The match uses the home team's registered county and sub-county.
Owners can edit teams, schedule and reschedule matches, and delete scheduled
matches; teams used by matches cannot be deleted. Matches automatically
advance through configurable halves, stoppage time and the half-time break.
Owners record or correct goals with their scorer, optional assist and match
minute, including penalty goals and own goals, and end matches manually. Selected
match squads are required for substitutions; corrections cannot invalidate later
substitutions. Existing scores entered before goal tracking
are retained. Standalone matches do not contribute to tournament standings.

The public scoreboard defaults to all matches scheduled for today in the
Africa/Nairobi calendar day. It displays a kickoff countdown or the live match
clock with seconds. While the page is visible, it refreshes match data and open
match details about every 2 seconds, and refreshes again when the page becomes
visible. Match rows expand into info, summary, lineup and head-to-head tabs.
Head-to-head history uses the same registered teams, so tournament teams from
different registrations are not automatically merged. Owners can record and
correct yellow and red cards for standalone matches. Tournament lineups appear
only after the match sheet is confirmed. The match clock is calculated
from kickoff and configured durations; adjust kickoff if play starts late.

For each scheduled match, owners can select a match squad with exactly 11
starters per team and optional bench players. Squads can be changed only before
kickoff; changing a match team clears that side's squad. Public match pages and
scoreboard details show the selected starters and bench, or indicate that a
squad has not been selected. Players are never selected automatically.
Selected player names are preserved with the match if the team roster changes.
Unlike tournament rosters, standalone players do not go through the tournament
player verification workflow.

### YouTube and Facebook broadcasts

Organizers can submit YouTube or Facebook Live links for their assigned tournaments;
authorized sports-media broadcasters can submit links for eligible public matches.
The owner approves and publishes their requests.
System owners can publish their own links immediately for any tournament fixture
or standalone match; a tournament broadcast remains private until its tournament
and match are public. The public match centre displays verified YouTube live videos and
available replays; upcoming broadcasts are announced without claiming they are
live. The app normally caches YouTube status for one minute per broadcast and
fails closed when verification is unavailable. Set `YOUTUBE_API_KEY` on the
server for verification. Videos must be public or unlisted and embeddable.

To configure verification, enable YouTube Data API v3 in a Google Cloud project
and create a server API key restricted to that API. Set `YOUTUBE_API_KEY` in
the server environment (locally, in `.env`), then restart the app. Do not commit
the key or expose it using a `NEXT_PUBLIC_` variable. Production deployments
need the same server-side setting. Without it, YouTube broadcasts cannot be
verified or published.

The owner live dashboard groups upcoming, live and completed tournament and
standalone matches. Select an upcoming or live match directly to set up a link;
managing an existing broadcast does not start its external stream.
For a completed match, the owner can add a free replay link from the Completed
tab, including when there was no earlier broadcast. YouTube recordings must be
embeddable and processed; recordings still processing are labeled accordingly.
Facebook replay availability is broadcaster-reported and unverified. Owners
can upload JPEG, PNG or WebP broadcast thumbnails (up to 5 MB) after creating
the broadcast; uploads require the existing Cloudinary configuration.

The public `/live` page refreshes its live and previous-stream lists
automatically. Mux live streams retain their existing paid access controls;
Mux recording playback and Cloudflare Stream are not currently integrated.

Facebook status is manually reported by the submitting broadcaster or owner and
is explicitly labeled unverified. Only supported public Facebook video URLs
are accepted; Facebook controls the availability of its embedded player.
Use a full video, reel or watch URL with a numeric video ID; shortened and
share links are not supported.
Marking a broadcast complete unpublishes it on Soka Mashinani but does not stop
the upstream stream.

External broadcasts are free only because viewers can watch on their source directly.
Existing Mux streaming and its paid access remain unchanged. The YouTube flow
does not ask for or store broadcaster streaming keys.

The site records anonymous first-party viewing sessions for owner analytics.
An HTTP-only cookie expires after 30 minutes without a heartbeat; only a hash
of its random session identifier, creation time, last activity and expiry are
stored. Session records expire 30 days after their last activity. Analytics
counts active sessions seen in the last 10 minutes and sessions active in the
last 30 days; they do not represent provider-wide YouTube or Facebook viewers.

## Phase 5: YouTube match highlights

Approved sports-media users and authorized tournament organizers can submit
YouTube links for approved tournaments. The platform retrieves video metadata
server-side, checks that the video is available and embeddable, and sends
submissions through review before publication. System owners configure the
default highlight price and preview duration in platform settings; only the
system owner can change an individual published highlight's price. Purchases
use the existing Daraja STK Push flow and remain locked until a matching
callback is validated against the server-side STK Query result.

Set `YOUTUBE_API_KEY` in the server environment to enable YouTube metadata
checks. Never expose it as a `NEXT_PUBLIC_*` variable. The public library embeds
YouTube playback in Sokamashinani. For paid videos, a server-tracked preview
session prevents restarting the preview by refreshing the page, and the player
pauses when that session expires. Because YouTube hosts and delivers the video,
this is not DRM and cannot prevent viewers from extracting or sharing the
original YouTube video ID. The platform does not accept or store video files.
Guest M-Pesa purchases are bound to an HttpOnly browser cookie; account
purchases remain tied to the verified account. Paid access is available while
the highlight remains published by default. The system owner can configure a
paid-access duration in days (`0` means lifetime while published); each
successful payment retains its price, terms, and expiry policy snapshot.

## Phase 6: paid live sports

Approved sports-media applicants submit their broadcaster details in the visitor
dashboard. Tournament organizers authorize approved broadcasters per tournament;
only an authorized broadcaster or the system owner can provision a live input
for a published match.
System owners can also create platform-owned broadcasts for approved tournaments
from `/owner/live`; owner-created streams use the same Mux provisioning, signed
playback, and paywall protections. Tournament creation and match/score controls
are available from `/owner/competition` and the owner tournament approval
workspace.
The live viewer is listed at `/live`. Mux handles RTMP ingest and HLS delivery;
the application server issues short-lived signed playback tokens and does not
proxy video. Mux `video.live_stream.active`, `idle`, `completed`, and `disabled`
webhooks update broadcast state.

Configure these server-only Mux environment variables:

- `MUX_TOKEN_ID` and `MUX_TOKEN_SECRET` — Mux Video API credentials.
- `MUX_SIGNING_KEY_ID` and `MUX_SIGNING_PRIVATE_KEY` — signed playback JWT
  credentials. The private key may be PEM text or base64-encoded PEM.
- `MUX_WEBHOOK_SECRET` — Mux webhook signing secret (`whsec_...`); configure
  the Mux webhook endpoint as `https://<app-host>/api/live-broadcasts/webhook`.
- `MUX_CREDENTIAL_ENCRYPTION_KEY` — 32-byte encryption key encoded as 64
  hexadecimal characters or base64. This protects stored RTMP stream keys.

Configure the platform's default live preview (2, 5, or 10 minutes) and price in
KES from owner platform settings. An owner may override the price per tournament
or scheduled broadcast. M-Pesa unlocks use the shared Daraja flow and remain
locked until callback details are verified against Daraja STK Query. A paid
unlock lasts for the remainder of that live broadcast. Paid live streams require
a verified account, and preview start times are stored against that account so
refreshing, opening another tab, or changing devices does not reset the preview.
Browser playback tokens expire after one minute and are refreshed only while the
server-side entitlement remains valid. Concurrent audience peak is the highest
Mux current-viewer sample observed when the dashboard refreshes its statistics;
Mux does not report total views through the live-input endpoint used here.

Mux RTMP input and signed HLS playback require a configured Mux account, signed
playback key, publicly reachable webhook endpoint, and valid Daraja credentials
for real-world acceptance testing. The automated test suite covers access
decisions and webhook signature validation but cannot provision a live stream
without those external credentials.

## Phase 7: owner revenue and financial management

System owners with payment-management permission can review revenue at
`/owner/revenue` and search or reconcile transactions at `/owner/payments`.
Collected revenue includes only payments with a successful, provider-verified
settlement status and paid timestamp; pending and failed attempts remain visible
in the ledger but are excluded from collections. The report separates hosting,
highlights, and live-stream purchases and groups daily, weekly, and monthly
totals using the `Africa/Nairobi` timezone.

Gross collections, refunds/reversals, and recorded provider fees are tracked
separately. Net collections are withheld until a provider fee has been recorded
for every collected transaction. Owners can record a fee of zero, or append a
refund/reversal with a unique reference, reason, approver, and reconciliation
method. The app records this financial evidence and audit history; it does not
call a Safaricom refund API. A `provider_confirmed` adjustment must therefore
only be selected after confirmation from the provider. Tournament hosting
refunds and reversals suspend the associated tournament.

The transaction ledger exports the current filters to Excel or PDF and caps an
export at 5,000 rows. It includes a totals row and explicitly reports when
results are truncated. Additional paid services can be configured in owner
platform settings as `CODE=Name|PriceKES`; signed-in customers can pay for them
from `/services`. The configured price and service name are snapshotted at
checkout, and the platform owner handles service fulfilment from the ledger.
Payment callbacks are idempotent: a payment is moved out of `pending` only
once, and M-Pesa receipt numbers are unique. Callback mismatches for known
payments appear in the ledger; unmatched and duplicate callbacks are recorded
in the owner audit log for review.

Most-viewed content is ranked by unique account or guest identities that
received playback authorization. This is not a provider-reported play count.
Mux viewer samples remain the source for broadcast concurrency statistics.
Historical purchase amounts and terms remain on each payment snapshot when
owner pricing changes.

## Tournament groups and standings

Tournament creation lets organizers choose the number of groups and points for
wins, draws, and losses. Group-stage fixtures distribute approved teams as
evenly as possible; when the team count does not divide evenly, group sizes
differ by one (for example, 10 teams in 3 groups becomes 4/3/3). Each group
requires at least two approved teams. The default standings award 3 points for
a win, 1 for a draw, and 0 for a loss.

## Checks

```bash
npm run lint
npm test
npm run build
```

The legacy alumni member-registration API returns `410 Gone`; use the account
registration flow instead.
