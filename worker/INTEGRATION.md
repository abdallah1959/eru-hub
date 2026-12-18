# Worker hardening integration notes

## Current source state

`worker/index.js` is a source snapshot of the currently deployed Cloudflare Worker, copied into this repository and modified on the `feature/platform-hardening` branch. The branch contains the integrated registration hardening, owner-only Security Sentinel, trusted-device authentication, Facebook mailbox verification, university-ID dispute flow, and private messaging. The current Worker source is deployed only to the isolated staging Worker; it has not been deployed to production.

The standalone `*.patch.js` files are retained as review artifacts. They are not the source of truth for the integrated Worker.


## Current verified staging snapshot — 2026-12-18 18:46 UTC

This section supersedes older dated notes below wherever they describe an earlier staging state.

- The latest staging Worker deployment is version `483dd9a3-4144-40f9-b777-afad72d2ab36` at 100% traffic on `eru-student-hub-api-staging-qa`. It includes the DM acceptance-response correction (no misleading expiry timestamp); the previous version was `fe52bcbb-097c-41d8-92c4-200cf13615af`. Its D1 binding points to `eru-voice-staging-qa` only.
- Current staging Worker bindings are `DB`, `HASH_SALT`, `OTP_SECRET`, `PASSWORD_PEPPER`, `ALLOWED_ORIGINS`, and `SITE_URL`. No mail provider, Turnstile secret, Facebook app credentials, or disposable owner/admin test account is configured. Do not treat registration, OTP delivery, Facebook OAuth, CAPTCHA success/failure, or authenticated admin/owner E2E as tested.
- Read-only D1 inspection confirms the required core tables and these indexes are present: six-digit unique indexes for users and pending registrations, the open university-ID dispute uniqueness index, and the Facebook OAuth pending-expiry index.
- Read-only counts are zero for `users`, `sessions`, `oauth_pending`, and `uni_id_disputes`; `PRAGMA foreign_key_check` returns no rows. The checks made no database writes.
- Disposable staging SQL regression tests previously verified the unique-ID constraints, dispute uniqueness/state lifecycle, per-message read-relative DM expiry, pending-request no-read behavior, atomic rate quota, OTP resend cooldown, and one-time Facebook pending-row consumption. These are D1-level tests, not Worker endpoint tests.
- The current branch CI passes the Worker ES-module parse and all 17 structural security invariants (run `50363914040`). The latest PR remains open and draft. Production Worker, production D1, production secrets, and production schedules remain untouched.

## Required D1 migration

Apply the root `schema-upgrade.sql` to a disposable/staging D1 database first. It is additive and must be reviewed against the actual live schema before production use. In particular, verify that `sessions.token_hash` is a primary or unique key compatible with the `session_device_links` foreign key.

## Integrated trusted-device behavior

- Password login and Google/GitHub code exchange enforce the same device-trust check after resolving the user.
- Unknown devices receive no session until the email OTP challenge succeeds.
- The browser receives a random device credential only after verification; D1 stores its SHA-256 hash.
- Trust expires after 90 days. A changed User-Agent forces a fresh email challenge; IP changes alone do not.
- Revoking a device removes sessions linked to that device.
- Logout-all deletes all sessions and revokes all trusted devices for that account.
- Device inventory responses omit credentials, raw IP addresses, and raw User-Agent strings.
- New-device challenge and verification-failure events are sent to the owner-only Sentinel with allowlisted metadata.
- The frontend in `account.html` sends the credential on password and OAuth login, stores it only after successful verification, and exposes resend. `me.html` calls the device inventory and revoke routes.

## Staging test plan

1. Apply `schema-upgrade.sql` to a disposable/staging D1 database after confirming the base schema and foreign-key compatibility.
2. Bind a staging Worker to that database and a test mail provider.
3. Test a password login from a new browser: confirm no session is returned before OTP.
4. Test OTP success, invalid OTP, expiry, resend, rate limiting, and mail delivery failure.
5. Test a trusted-device login, then a User-Agent change, and an IP-only change.
6. Test Google and GitHub OAuth on both known and unknown browsers.
7. Test device inventory, revoke one device, confirm its linked sessions stop working, and confirm other devices remain signed in.
8. Test logout-all and confirm all sessions and trusted-device credentials are invalidated.
9. Test owner Sentinel events and verify no credentials, OTPs, raw IP/UA, or private content are logged.

## Deployment state

The additive D1 migration has been applied only to the isolated staging database, and the feature-branch Worker is deployed only to the isolated staging Worker. No production database change, production Worker deployment, PR merge, or frontend publication has been performed. Syntax checks are compile-only; they do not prove mail delivery, OAuth correctness, authenticated API behavior, or browser end-to-end behavior.

## Security notes

- Local storage is exposed to same-origin JavaScript. The credential is revocable and time-limited, but this does not replace XSS prevention and CSP work.
- IP is a changing network signal, not a permanent identity. It is HMAC-hashed and does not independently revoke trust.
- Do not log request bodies, credentials, OTPs, tokens, raw IP/UA, or private-message content.

## Private messaging and privacy implementation (feature branch only)

The current branch now includes a first private-messaging backend and UI:

- Routes: POST /api/dm/request, /api/dm/respond, /api/dm/conversations, /api/dm/messages, /api/dm/send, /api/dm/react, /api/dm/block, /api/dm/report; admin report review routes are /api/admin/dm/reports and /api/admin/dm/report.
- Privacy settings: POST /api/me/privacy reads settings when called without fields and saves when fields are supplied. A GET read route is also registered.
- The migration adds ordered user-pair columns and a partial unique index for active request/accepted conversations.
- Requests respect recipient policy (everyone, requests, closed) and blocks in either direction. Accepted conversations are limited to 24 hours from accepted_at.
- Message reads/writes require accepted membership and an unexpired conversation. Expired message rows are deleted by scheduled cleanup; report snapshots remain because the report row stores its own bounded JSON snapshot.
- Report snapshots are created only by the explicit report endpoint and include at most 10 messages with 300-character excerpts. Admin report access uses requireAdmin; general admin wall APIs do not include DM contents.
- Notifications store generic titles and no message previews. Push delivery is generic as well.
- me.html contains privacy controls; chat.html is the first messaging UI. Attachments are intentionally not enabled yet because private object delivery and scanning have not been implemented.

## DM staging checklist

1. Apply the additive migration to a disposable D1 database with the existing base schema.
2. Verify the new dm_conversations.user_low_id/user_high_id references and partial unique index.
3. With two test users, test request creation, duplicate request prevention, reverse-direction requests, everyone auto-accept, closed rejection, accept/reject, and both-direction block checks.
4. Confirm no session or non-participant can read messages; confirm pending requests cannot fetch message content.
5. Test 24-hour expiration, scheduled cleanup, unread/read status, reactions, generic notifications, and request/send/report rate limits.
6. Submit a report explicitly and confirm the snapshot is capped at 10 messages × 300 characters; confirm only admin/owner can retrieve it.
7. Test private profile behavior and opt-in university ID visibility on public user cards.
8. Test Arabic/English UI, narrow screens, and session expiry.

No production D1 migration or Worker deployment has been performed. The code has compile-only validation at this stage.


### Persistent notification history

- Added `POST /api/notifications` for the authenticated user's own notification history and `POST /api/notifications/read` to mark one item or all items as read.
- The header bell combines public announcements with personal notification history. DM notifications use generic copy and do not include message previews or message bodies.
- Notification listing never returns internal payload JSON; read updates are scoped by the authenticated user ID.

### Profile visibility enforcement

Private profiles are hidden by the user-card endpoint and their public wall posts/quoted author labels no longer reveal the account name to other students. The account owner and administrators retain visibility. Public posts themselves remain public; only the author identity is masked when profile visibility is private.


## Read-only production schema inspection

A read-only inspection of the current D1 schema confirmed that the existing base tables are present and `sessions.token_hash` is defined as the table primary key. This validates the referenced-key shape for `session_device_links`; it does not validate the full migration. No SQL writes, DDL, migration, or production data changes were performed. The complete migration still requires a disposable staging D1 test before deployment.

The `dm` push topic is now allowlisted and included by default for new push subscriptions; existing subscriptions can opt in through the notification preferences UI. In-app notification history remains independent of browser push delivery.


### Admin review of explicit DM reports

The admin dashboard now has a dedicated private-message reports tab. It lists report metadata without conversation content; an administrator must explicitly open a report to retrieve its bounded snapshot, and can set its status to reviewing/resolved/dismissed. Review actions are audited. The `dm` push topic is available in notification preferences and included for new subscriptions.


## Account suspension appeals

- `POST /api/appeals/request` sends an OTP only when the submitted email belongs to a banned account, while returning the same generic success response for all addresses to reduce account enumeration.
- `POST /api/appeals/submit` requires the appeal-purpose OTP and a bounded reason, then creates or updates the account's pending appeal.
- `POST /api/admin/appeals` lists appeal metadata for admins. `POST /api/admin/appeals/review` permits one pending-to-approved/rejected decision, records the reviewer and note, audits the action, and clears `users.banned` only on approval. It does not create a session.
- `appeal.html` is linked from the account login screen. The user must sign in normally after approval.
- Rate limits apply to appeal requests/submissions; OTP secrets are not returned to the browser.

Appeals still require email-delivery and two-account staging tests before deployment. Identity bans are now enforced for HMAC-hashed email addresses and unique university IDs during registration, password login, OAuth callback/exchange, and university-ID completion. Admin account bans create those hashes; manual unban or an approved appeal clears only `account_ban` entries. Shared university IDs are not automatically banned.


### Private-message notification preference and pending-request cleanup

- `GET /api/me/notification-preferences` and `POST /api/me/notification-preferences` expose only the signed-in user's `dmEnabled` preference. It defaults to enabled. Disabling it suppresses new persistent DM notification rows and DM push delivery; per-device push topics remain a separate control.
- A DM request's opening message has no TTL until acceptance. To avoid retaining unaccepted content indefinitely, rejecting a request deletes that pending message. Blocking a pair also deletes any unaccepted request messages; accepted messages retain their existing 24-hour conversation expiry.


### Expired-message report boundary

DM report submission now rejects a referenced message if it is deleted or expired, and the bounded report snapshot selects only messages that are not deleted and either have no expiry (an unaccepted request opening message) or have an expiry later than the current time. This prevents the cron cleanup interval from creating a window where expired private content could still be copied into a new report.


## D1 migration verification (staging only)

A separate D1 database named `eru-voice-staging-qa` was created. Its base schema was recreated from production `sqlite_master` DDL only; no production rows were copied. The first migration attempt exposed an invalid table-constraint order in `dm_conversations`; the table-level CHECK was moved after all column definitions. All 37 migration statements then succeeded, and a second full replay also succeeded. Staging checks rejected a duplicate active user pair, reversed pair ordering, invalid conversation status, and oversized DM body. `SELECT * FROM pragma_foreign_key_check` returned no violations. Test users and their linked records were removed; the test appeal row was also explicitly cleaned because its user FK is intentionally SET NULL. These results validate the D1 schema and selected constraints only, not Worker runtime, email, OAuth, push, or browser flows. Production D1 remains untouched.


## Isolated staging Worker smoke-test endpoint

A separate Worker `eru-student-hub-api-staging-qa` is deployed and bound only to the disposable `eru-voice-staging-qa` D1 database. It has no production bindings and no secrets. Read-only endpoints: `/health` and `/schema-check`; the latter returns aggregate counts only (no table names or user data). Cloudflare API metadata confirms the D1 binding. An external HTTP invocation has not yet been verified, so this is not counted as a completed runtime smoke test.


## Production configuration gate — security secrets and delivery

Source review found development fallback strings in the Worker for `HASH_SALT`, `OTP_SECRET`, `PASSWORD_PEPPER`, and device-signal hashing`. These are not acceptable production credentials. Before any production rollout:

- Configure independent, high-entropy Cloudflare Worker secrets for `HASH_SALT`, `OTP_SECRET`, and `PASSWORD_PEPPER`; do not paste their values into GitHub, this document, or chat. Keep them stable and backed up in the organization's approved secret manager.
- The current password hash format does not record a pepper version. Changing `PASSWORD_PEPPER` (or the fallback value used by older hashes) without a compatibility/rehash plan can lock out existing password users. Preserve the currently effective pepper until a separately tested migration supports versioned verification and rehash-on-login.
- Configure a real email provider (`MAIL_PROVIDER` plus its required credentials/from address) before enabling registration, password reset, device verification, or appeals. The staging harness intentionally has no mail credentials and cannot validate OTP delivery.
- CAPTCHA fails closed when `TURNSTILE_SECRET` is absent: protected routes return `503 captcha_unconfigured`; they do not bypass verification. Configure the server secret and matching public site key, then verify both successful and unsuccessful Turnstile responses in staging before enabling protected flows.
- Set `ALLOWED_ORIGINS` to the exact deployed frontend origin(s); do not use `*` with authenticated APIs. Confirm OAuth client IDs/secrets and callback URLs separately. Facebook OAuth is implemented on the feature branch and requires `FACEBOOK_CLIENT_ID` / `FACEBOOK_CLIENT_SECRET` plus a matching Facebook Login callback URL. The frontend shows the button only when both values are configured.
- Verify the owner identity configuration (`OWNER_EMAIL`) and all required bindings before deployment. Never infer that an unset secret is safe merely because the Worker can start.

These are configuration and compatibility gates identified by source inspection, not proof of the current production secret state. No secret values were read or changed. Password-pepper rotation remains blocked until a versioned migration is designed and tested.


## OTP single-use concurrency fix — 2026-12-18

- `checkOtp()` now consumes OTPs with a compare-and-delete predicate on email, purpose, hash, and expiry, and requires exactly one affected row. Concurrent password-reset submissions therefore cannot both consume the same OTP after reading it.
- Failed-code attempt increments are conditional on the same OTP hash still being current and below the configured attempt limit.
- The change was syntax-checked in isolation with Node.js. Full Worker runtime and concurrent D1 integration tests remain pending; do not treat this as end-to-end verification.


## Private messaging authorization review — 2026-12-18

- Static route review found no general admin endpoint for listing or reading private-message bodies. The admin report list returns metadata only; the report-detail endpoint requires an admin session and returns only the bounded snapshot attached to an explicitly submitted report.
- Report creation requires the caller to be a conversation member. Its snapshot excludes deleted and expired messages and is limited to the latest 10 messages with each body truncated to 300 characters.
- Normal conversation reads require an accepted membership, an accepted conversation still within its 24-hour window, and no active block between participants.
- Found and fixed a privacy-settings update issue: omitted fields in a partial update previously reverted other settings to defaults. Updates now preserve existing values for fields not supplied.
- These findings are source-level checks. Full authenticated runtime tests for participant/admin access and concurrent requests remain pending.


## D1 rate-limit concurrency fix — 2026-12-18

The D1-backed `rate()` helper now performs quota evaluation and insertion in one conditional `INSERT ... SELECT` statement. The previous separate `SELECT COUNT(*)` and `INSERT` allowed concurrent requests to observe the same remaining quota and exceed the configured limit. A request is accepted only when the atomic statement reports exactly one inserted row; otherwise the existing 429 response and relevant Sentinel event are preserved. This closes the check-then-insert race at the database statement boundary. It has not yet been exercised with concurrent requests against the staging Worker, so a parallel-request integration test remains outstanding.


## Stored password-hash parameter validation — 2026-12-18

- `verifyPassword()` now rejects malformed PBKDF2 records before starting expensive derivation: the iteration field must be a decimal integer from 10,000 through 100,000, the decoded salt must be 16 bytes, and the expected digest must be 32 bytes.
- This prevents corrupted or tampered stored hash parameters from requesting excessive PBKDF2 work or causing avoidable decoding exceptions. The bounds match the hash-generation policy in this Worker.
- Existing valid `p1` hashes generated by the current helper use a 16-byte salt and an iteration count in this range. Runtime login compatibility should still be verified against a staging account before rollout.


## Password-reset device revocation — 2026-12-18

- Password reset now updates the password, deletes all active sessions, revokes all currently active trusted-device records, and consumes pending new-device challenges for that user in one D1 batch.
- This prevents a previously trusted browser token from silently authorizing a fresh login after the account password has been reset. The reset request itself still receives a normal session on the current browser; future logins must re-verify the device.
- The source change is now present in the isolated staging Worker. Runtime verification of reset/session/device revocation through authenticated HTTP flows is still pending; no production data or deployment was changed.

## OTP resend cooldown concurrency fix — 2026-12-18

- `sendOtp()` now enforces the 45-second resend cooldown inside one SQLite upsert. A new OTP is inserted, or an expired cooldown is replaced, only when the previous record is at least 45 seconds old.
- Concurrent resend attempts for the same email and purpose can no longer both pass a separate read and replace the code. A blocked request receives the remaining cooldown time; the follow-up read is used only to calculate that message, not to authorize the write.
- The mail-failure cleanup still deletes only the exact OTP hash created by that request.
- This is a source-level concurrency fix. Verify D1 `ON CONFLICT ... WHERE ... RETURNING` behavior and concurrent resend handling against the disposable staging database before release.

## Worker source integrity repair — 2026-12-18

- Removed an accidental duplicated/truncated trailing Worker source segment that began after the first complete module export. The duplicate introduced a malformed `};);` boundary and repeated declarations/exports.
- Retained the first complete Worker module, which contains the current atomic rate-limit helper, PBKDF2 parameter checks, and password-reset trusted-device revocation.
- Added `.github/workflows/worker-syntax.yml` to run Node's ES-module syntax parser on pull requests and feature-branch pushes that touch the Worker.
- The workflow run has not yet been observed through the connected GitHub status endpoint. Treat the source integrity checks performed during the edit as structural checks, not as a completed Node syntax test.

## New-device challenge User-Agent binding — 2026-12-18

- New-device verification now compares the current User-Agent hash with the hash captured when the challenge was created. The comparison is repeated in the atomic challenge-consumption `UPDATE`, so a challenge cannot be consumed from a different User-Agent between the initial read and the claim.
- IP is intentionally not required to match: a legitimate network change during email verification should not invalidate the challenge. The challenge still requires its secret device ticket and the email OTP.
- A User-Agent mismatch returns the same generic expired-challenge response and records only an allowlisted Sentinel reason; no raw User-Agent or IP is logged.
- Runtime tests for same-UA success, changed-UA rejection, IP-only change acceptance, and concurrent verification remain pending on a staging Worker with the full auth routes.

## OAuth browser binding and one-time state — 2026-12-18

- Google and GitHub OAuth start now set a short-lived, HttpOnly, Secure, SameSite=Lax cookie containing the random state, scoped only to that provider's callback path. The callback requires the returned state to match the initiating browser's cookie, reducing login-CSRF risk from a state created in an attacker's browser.
- Callback state is claimed with one conditional `DELETE ... RETURNING` statement requiring the matching provider and a creation time within the 10-minute validity window. Parallel or replayed callbacks cannot both claim the same state.
- Callback responses clear the short-lived state cookie. A provider denial, missing/mismatched state, expired state, token failure, and success all follow the cleanup path.
- The flow fails closed when cookies are unavailable. The full Worker source is deployed only to isolated staging; browser tests are still needed for Google/GitHub redirects, provider denial, multiple tabs, cookie policy, replay, and callback URL configuration.

## Session revocation review — 2026-12-18

- Single-device logout deletes only the presented session hash. Logout-all deletes all sessions for the authenticated user and revokes that user's active trusted-device credentials; it does not affect other accounts.
- Per-device revocation is scoped by both device ID and authenticated user ID, then removes sessions linked to that device. Staging tests must still verify session-device link cleanup/cascade behavior and that unrelated devices/accounts remain active.


## OAuth verified-email linking guard — 2026-12-18

- Google profile acceptance now requires `email_verified === true`; missing, false, or malformed verification metadata is rejected. GitHub continues to select only an explicitly verified email (preferring the verified primary email).
- The normalized provider email is tagged internally as verified, and `oauthUser` refuses account lookup/linking unless that explicit verification flag is present.
- Existing provider-ID mappings no longer fall through to email lookup if their user row is missing. When linking a new provider ID to an existing account by verified email, the code re-reads the identity after `INSERT OR IGNORE` and continues only if the mapping belongs to the selected account; a uniqueness race/conflict fails closed.
- Required tests: Google verified=true / false / missing; GitHub primary verified and unverified-only cases; existing verified-email account linking; provider ID already linked to another account; concurrent identity-link attempts; stale identity mapping. The code is deployed only to isolated staging; provider/browser E2E remains pending.


## OAuth concurrent account creation — 2026-12-18

- New OAuth-only account creation and provider-identity claiming now run in one D1 batch. The user insert is conditional on the provider identity and email not already existing; the identity insert selects the canonical user row by normalized email.
- The existing `users.email` UNIQUE constraint is confirmed in the isolated staging schema. Concurrent callbacks for the same verified email therefore converge on one user row; callbacks from a second verified provider can claim the same canonical account rather than creating a duplicate.
- Username uniqueness collisions are retried. Provider-ID conflicts are re-read and verified against the canonical account email; a provider identity already mapped to a different email fails closed. A stale identity mapping also fails closed.
- The batch uses `INSERT OR IGNORE` for unique-key races and verifies the resulting identity-to-user mapping before returning. This is source-level hardening; a D1 concurrent callback test and full OAuth provider tests remain outstanding.


## OAuth code exchange and trusted-session binding — 2026-12-18

- OAuth `login_codes` are now consumed and their owning user ID returned by one conditional `DELETE ... RETURNING` statement. Expired or already-consumed codes return the same generic invalid-code response; parallel exchange requests cannot both obtain the user ID.
- Session creation and trusted-device linkage now run in one D1 batch. For trusted sessions, the session insert is conditional on the device still belonging to the user, remaining unrevoked, and not being expired; the link insert is conditional on the session row and active device existing in the same batch. The response is not returned unless both inserts report exactly one changed row.
- This closes the gap where a session could be created but its device link fail separately, leaving a valid session outside per-device revocation tracking. The old standalone session helper was removed to avoid an alternate non-atomic path.
- Staging schema inspection confirmed `session_device_links.session_hash` references `sessions.token_hash` with ON DELETE CASCADE and `device_id` references `trusted_devices.id` with ON DELETE CASCADE.
- Required runtime tests: parallel exchange of one code (exactly one success), expired code rejection, trusted-device revoke racing session creation, session/device-link creation and cascade on logout, and cross-account device-ID attempts. The full Worker is now deployed to isolated staging, but authenticated HTTP/browser E2E remains pending.


## Ban and account-deletion credential revocation (2026-12-18)

- Both admin ban entry points (user-management action and message moderation action) now revoke active trusted-device credentials, consume outstanding new-device challenges, and delete unexchanged OAuth login codes in the same D1 batch that marks the account banned and deletes active sessions.
- Self-service account deletion explicitly revokes trusted devices, consumes outstanding challenges, and deletes pending OAuth login codes before deleting the user. Existing foreign-key cascades remain an additional cleanup safeguard.
- This is source-level consistency hardening. The full Worker is now deployed to isolated staging; concurrent ban-vs-login/device-verification and account-deletion cascade tests still require authenticated HTTP test accounts and end-to-end execution.
- No production deployment, migration, data change, or PR merge was performed.


## Sensitive account updates (2026-12-18)

- Password reset now deletes outstanding, unexchanged OAuth login codes in the same D1 batch that changes the password, revokes sessions and trusted devices, and consumes pending new-device challenges.
- University-ID profile completion/update now enforces case-insensitive uniqueness in the conditional UPDATE itself. The existing staging schema has a non-unique lookup index on `users.uni_id`, so application-level conditional ownership is required; a conflict returns `uni_exists` rather than silently overwriting another user's identifier.
- Email-change and authenticated password-change endpoints are not present in the reviewed Worker source; password recovery is handled by the OTP reset flow. No new email-change feature was introduced.
- Staging schema/index inspection was read-only. The full staging Worker is now deployed; runtime concurrency tests for simultaneous university-ID claims and reset-vs-OAuth-exchange still require authenticated HTTP execution.


## University identity profile protection (2026-12-18)

- The self-profile endpoint now treats an already assigned university ID as immutable through ordinary profile editing. A different value is rejected; first assignment checks active HMAC identity bans and rejects an ID already associated with another user.
- Email-change and authenticated password-change endpoints are not present in the current Worker route set. Password reset remains the supported password replacement path and revokes sessions, trusted devices, pending device challenges, and unused OAuth login codes.
- The staging users schema now has a partial UNIQUE index enforcing six-digit IDs; this supersedes the earlier non-unique-index observation. The migration was applied only after staging duplicate preflight. Production duplicate counts and migration must be assessed separately before release.
- No production deployment, migration, data change, or PR merge was performed.


## Admin role and ban authority review (2026-12-18)

- The authenticated-user lookup joins the session to the current `users` row on every request; admin authorization therefore uses the current database role rather than a role snapshot embedded in the session. A demoted administrator loses admin access on their next request.
- Owner-only promotion, demotion, administrator invitation, and invite removal are enforced in the Worker handlers. Self-role changes and changes targeting an owner are rejected.
- A review found that a regular administrator could use the `unban` action against an account whose role was administrator, even though regular administrators could not ban administrator accounts. The `unban` path now applies the same owner-only restriction to privileged targets.
- This is an authorization source fix deployed only to isolated staging. Runtime authorization tests for owner/admin/user combinations, concurrent role changes, and invite verification still require disposable test accounts and authenticated HTTP execution.
- No production deployment, migration, data change, or PR merge was performed.


## Concurrent ban-appeal review guard (2026-12-18)

- Review found that appeal approval previously read a pending appeal, then batched a conditional appeal-status update alongside unconditional account-unban and identity-ban-clear statements. Two concurrent reviewers could race: a losing approval request could still execute its unban side effects after another review had already decided the appeal.
- Account unban and each identity-ban clear now require the same appeal row to be in `approved` state and attributed to the approving reviewer. A losing concurrent review therefore cannot perform those side effects.
- This is a source-level race-condition fix deployed to isolated staging. A concurrency test with opposing approve/reject requests still requires authenticated admin HTTP execution.


## DM report content minimization and review-state guard (2026-12-18)

- A participant report now stores message content only when the participant explicitly selects a message. In that case, the snapshot contains only that message, with its body truncated to 300 characters. A report without a selected message stores no conversation-message content.
- The report detail endpoint still requires an administrator and returns only the report's stored snapshot; it does not expose a conversation/thread browsing endpoint. Opening report details now creates an audit event containing the report ID and whether a target message was attached, never the message body.
- Review updates are conditional on the report still being pending or reviewing. Once a report is resolved or dismissed, later requests cannot overwrite or reopen that decision; a stale/concurrent reviewer receives a conflict response.
- This privacy and state-transition fix is deployed to isolated staging. Runtime tests for participant-only report creation, bounded snapshots, admin authorization, audit events, and competing review requests remain pending until authenticated HTTP test accounts are configured.
- No production deployment, migration, data change, or PR merge was performed.


## Fail-closed audit for private report access (2026-12-18)

- The general audit helper remains best-effort for ordinary actions, but viewing a DM report detail now uses a strict audit insert. If the audit row cannot be persisted, the endpoint fails rather than returning the private reported-message snapshot without an access record.
- The report-state guard now allows `pending -> reviewing` only once; terminal decisions may be made from pending or reviewing. A repeated/concurrent attempt to enter reviewing no longer counts as a successful state transition.
- Source-level change only. Verify audit-table failure behavior, authorized/unauthorized detail access, and concurrent status transitions against a full staging Worker before release.


## Admin invitation privacy and audit (2026-12-18)

- The administrator directory remains available to authorized admins, but pending invitation e-mail addresses are now returned only to the owner. Regular admins receive an empty invitation list and cannot enumerate pending invitees through this endpoint.
- Removing an invitation now records an audit event when a row was actually deleted and returns whether a removal occurred. The owner-only authorization remains enforced before the delete.
- Source-level verification plus staging deployment are complete. Runtime tests for owner/admin role separation, invite listing/removal, and audit persistence still require authenticated admin HTTP execution.


## Admin role transition and invitation race hardening (2026-12-18)

- Role assignment from owner-email configuration or a pending admin invitation now runs only for an email-verified user. The invitation path conditionally promotes only a still-regular user while the matching invitation still exists, then consumes the invitation in the same D1 batch. If an owner removes the invitation before the batch, it cannot grant the role.
- The role is re-read after applying the transition so the in-memory user object reflects the database's current role.
- Manual promote/demote actions now use conditional role transitions: promotion only changes an unbanned regular user to admin; demotion only changes an admin to regular user. A stale or concurrent transition returns a conflict rather than overwriting a newer role or owner role.
- Adding an already-registered administrator is idempotent for an existing admin, rejects owner targets, and conditionally promotes only an unbanned regular account.
- Source-level verification plus staging deployment are complete. Runtime tests for verified/unverified accounts, invite removal racing with login, duplicate invite acceptance, and concurrent promotion/demotion still require authenticated HTTP execution.
- No production deployment, migration, data change, or PR merge was performed.


## Facebook OAuth — feature branch

- Added Facebook Login using the Meta OAuth dialog and Graph API profile lookup (id, name, email, and profile picture). It uses the existing provider-scoped state cookie, one-time state consumption, login-code exchange, trusted-device checks, and identity-linking rules.
- Configure FACEBOOK_CLIENT_ID and FACEBOOK_CLIENT_SECRET in the target environment and register the exact callback URL: https://<worker-host>/api/auth/facebook/callback. Request email and public_profile permissions and complete Meta app review/availability requirements before enabling it for general users.
- The source and UI are implemented; no Facebook app credentials are configured or tested in this repository. Facebook sign-in is not considered enabled until a staging app is configured and a full browser test passes.

## Per-message read-relative DM expiry — feature branch

- A pending request exposes only its opening message to the recipient. Fetching that preview does not update read_at, so the sender sees no read receipt while the request is pending.
- Accepting a request does not start a conversation-wide timer. When the recipient opens an accepted chat, each unread incoming message receives its first read_at and an expires_at exactly 24 hours later. New outgoing messages have no expiry until the other participant reads them.
- Conversations remain accepted after 24 hours; scheduled cleanup deletes only individual messages whose own expiry has elapsed. This preserves the chat container and any newer/unread messages.
- The migration converts legacy unread messages to no expiry and legacy read messages to read_at + 24 hours. Validate the migration on a disposable staging database before any production application.
- Runtime tests still required: pending preview has no read receipt; accepting alone does not mark read; opening after acceptance marks only incoming unread messages; each message expires from its own read timestamp; unread messages persist; a chat remains usable after earlier messages expire.

## Six-digit unique university ID — feature branch

- Registration and profile completion now require exactly six ASCII digits. New pending registrations and users are protected by partial unique indexes for six-digit IDs, while source-level checks return uni_id_taken for an existing ID.
- The index migration includes a preflight query for duplicate six-digit IDs in existing users. Resolve any existing duplicates before applying it to a database with real account data; do not bypass or drop the unique index to force a migration.
- Concurrent registration/verification is protected by the pending-registration and users unique indexes. Runtime D1 tests for duplicate attempts and concurrent claims remain pending.

## Owner-only account deletion — feature branch

- Added POST /api/admin/user-delete, restricted to the current owner role. Regular admins cannot call it; owner accounts cannot be deleted through this route.
- The operation removes private posts and account-linked data, anonymizes public wall posts, revokes sessions/trusted devices/challenges, removes OAuth identities and deletes the user in a guarded D1 batch. The admin dashboard shows the delete action only to the owner.
- This route has not yet been exercised against staging. Confirm foreign-key behavior and the resulting anonymization/deletion scope before rollout.

## University-ID account recovery — feature branch

- The login recovery form now accepts either the registered e-mail or the six-digit university ID. The ID flow sends a one-time code to the e-mail already stored on that account and returns only a masked address hint (for example, a first character and masked domain).
- Reset by university ID rechecks the ID-to-account mapping, consumes the purpose-scoped OTP, changes the password, and revokes active sessions, trusted devices, pending new-device challenges, and unexchanged OAuth login codes.
- Only e-mail delivery is currently implemented as a recovery channel. No phone number or other recovery channel is stored/configured in this project. Unknown IDs receive a generic response without an address hint.
- Runtime tests remain required for valid/unknown IDs, masked hints, OTP expiry/replay, rate limits, password reset, and session/device revocation.

## Owner/admin privacy boundaries — feature branch

- Regular admins receive masked e-mail addresses and university IDs in user/admin listings and masked e-mail addresses in appeal lists. The owner retains full values.
- DM report metadata and status management remain available to admins, but opening the private-message snapshot is owner-only. The dashboard hides the content-view action from regular admins.
- Existing owner-only controls include role promotion/demotion, admin invitations/removal, Security Sentinel, and account deletion. Regular admins cannot delete accounts or change admin roles; they can still perform routine moderation within the existing policy.
- This is the current source-level permission boundary. Continue reviewing every admin route for sensitive data exposure and role-change races before deployment.

## Ban/unban role-race guards (2026-12-18)

- Both account-management and message-moderation ban paths now re-check the acting administrator's current database role and the target account's current role inside the same D1 batch as the ban mutation.
- Session deletion, trusted-device revocation, pending-challenge consumption, OAuth login-code deletion, and HMAC identity-ban inserts use the same guard. A role change between the initial read and the write cannot cause a regular admin to ban an account that has since become an admin, or allow a demoted actor to finish the action.
- Unban uses the same actor/target role guard for the account update and identity-ban clearing. Stale actions return HTTP 409 user_changed without running the guarded side effects.
- This is a source-level race hardening change. Concurrent admin/owner role-change tests and full staging Worker authorization tests remain required; no production resources were changed.

## Review of requested Facebook, university-ID, account recovery and DM behavior (2026-12-18)

- Facebook OAuth configuration, callback routing, profile lookup, and conditional sign-in UI are present. The button appears only when both Meta app credentials are configured. No Meta browser login has been verified against staging.
- Important provider-verification caveat: the Facebook Graph API profile path currently treats the presence of an `email` field as `emailVerified: true`; it does not inspect a separate `email_verified` claim. Do not treat this as independently proven email ownership for account linking until Meta's guarantee is verified or ERU sends its own email OTP before linking/creating the account. Keep Facebook staging tests blocked on this decision.
- University IDs are validated as exactly six ASCII digits. The migration defines unique partial indexes for six-digit IDs in both registered users and pending registrations; registration checks both tables and final writes are protected by the indexes. The migration must be applied only after checking legacy duplicates on the target database.
- Password recovery by university ID currently sends the OTP only to the account's stored e-mail and returns a masked e-mail hint. No alternate recovery channel is implemented. The response intentionally avoids returning the full e-mail address.
- Owner-only account deletion is enforced in the Worker, not only the UI. Regular admins cannot delete accounts; the delete batch rechecks the acting owner and target's non-owner role.
- DM source behavior matches the requested lifecycle: pending request preview does not write a read receipt; accepted conversation reads mark each unread incoming message and set that message's expiry to 24 hours from that read; the conversation itself has no 24-hour expiry. This is source review, not a two-account runtime test.
- The dedicated university-ID ownership dispute/report flow is now implemented in source and linked from registration, with an admin review tab. The flow still needs mail/Turnstile configuration and authenticated end-to-end verification in staging.
- Required next tests: Facebook verified-email/linking behavior, duplicate ID across pending and registered accounts, concurrent ID claim, ID recovery privacy/rate limits, owner-vs-admin deletion authorization, and two-account DM request/accept/read/expiry checks.

## University ID ownership dispute workflow (2026-12-18)

- Added a public dispute request flow. A student provides a six-digit university ID, contact e-mail, name, and a bounded explanation; an OTP is sent to the supplied contact e-mail and must be verified before the dispute is stored.
- OTP purpose is isolated as `uni_dispute`; IP, university-ID HMAC, and e-mail HMAC rate limits apply. The open-dispute partial unique index prevents multiple simultaneous pending/reviewing disputes for the same ID.
- `uni_id_disputes` stores the disputed ID for authorized investigation plus an HMAC lookup key. The Worker returns the full ID and e-mail only to the owner; regular admins receive a masked ID and masked e-mail. Review is available to admins, with actor role checked in the conditional status update; terminal states cannot be overwritten.
- Added `uni-id-dispute.html`, linked from registration, and an admin panel tab. The additive table and indexes are applied to isolated staging D1 only; production migration has not been applied.
- Before release, verify the Turnstile secret/site key pairing, OTP delivery and replay resistance, rate limits, duplicate submissions under concurrency, owner/admin field masking, status transition races, and the end-to-end form in an isolated staging deployment.

### Dispute workflow implementation status update
- The dedicated university-ID ownership dispute flow is now implemented in source and UI: e-mail OTP verification, a separate OTP purpose, IP/ID-HMAC/e-mail-HMAC rate limits, a single active dispute per ID, bounded reason text, and pending/reviewing/resolved/dismissed states.
- The admin list returns full university ID and contact e-mail only to the owner. Regular admins receive masked values; the raw fields are removed from their JSON response rather than merely shadowed with masked aliases.
- The form is linked from registration and the admin console has a review tab. The additive migration is applied to isolated staging D1 only, not production.
- Earlier note that the workflow was not implemented is superseded by this section. Runtime testing and the final post-fix Worker syntax workflow remain outstanding.

### Dispute OTP binding clarification
- The dispute OTP purpose now includes the HMAC of the exact six-digit university ID. A code requested for one ID cannot be submitted with a different ID, even if the same contact e-mail is used. The email content uses the same dedicated dispute template for these scoped purposes.

## Admin appeal-list runtime reference fix
- The admin appeal listing now retains the authenticated admin object returned by `requireAdmin()` before applying owner-only versus masked e-mail output. Previously the handler referenced an undeclared `me` variable and would fail at runtime when listing appeals. This was a source-level correction; the route still needs staging verification.

## Full feature-branch Worker deployed to isolated staging (2026-12-18)

- Replaced the read-only smoke-test script on `eru-student-hub-api-staging-qa` with the current `worker/index.js` from `feature/platform-hardening` using the Cloudflare Workers API. The deployment is attached only to D1 `eru-voice-staging-qa` (`91e11b2e-3e87-4020-aa5a-c0b964b59c2e`). Production Worker `eru-student-hub-api` and production D1 were not changed.
- Staging bindings verified after upload: D1 `DB`, secret bindings `HASH_SALT`, `OTP_SECRET`, `PASSWORD_PEPPER`, and plain-text `SITE_URL=https://staging.invalid/` plus empty `ALLOWED_ORIGINS`. The three staging secrets were freshly generated random values; their values were not read back or recorded.
- Added the `uni_id_disputes` table and its status/open-ID indexes to the staging D1 database only. Verification query returned: dispute table present, both indexes present, 0 foreign-key violations, 0 users, and 0 sessions.
- This is a full Worker code deployment, but not a complete integration-ready environment: no mail provider credentials are configured (`MAIL_PROVIDER` is unset), no Turnstile secret/site key is configured, no Google/GitHub/Facebook OAuth credentials are configured, and no owner account is seeded. Therefore OTP delivery, CAPTCHA enforcement, OAuth, and authenticated owner/admin flows cannot yet pass end-to-end tests. Do not treat staging as public beta or use real student data.
- Cloudflare upload returned deployment ID `eae0970377f54a84ba3269c5000da628`, entry point `worker.js`, handlers `fetch`, `scheduled`, and `queue`. Worker settings confirm the D1 binding and secret names. External HTTP invocation of `/api/health` was not verified in this session because the web fetch endpoint was inaccessible; confirm with a direct browser/curl request before counting an HTTP smoke test.
- No production deployment, production migration, or PR merge occurred.

### Staging test readiness checklist
1. Verify `GET /api/health` and `GET /api/config` on the staging Worker URL.
2. Configure a dedicated staging-only mail provider and sender; never reuse production mail credentials unless explicitly approved and isolated.
3. Configure a separate staging Turnstile site/secret pair if CAPTCHA behavior is to be tested.
4. Configure test-only OAuth apps with callbacks pointing only to the staging Worker and staging frontend.
5. Create disposable test accounts and owner/admin roles only in staging, then run the registration, duplicate-ID, recovery, owner/admin, DM request/read/expiry, and dispute workflows.
6. Keep `ALLOWED_ORIGINS` empty until a dedicated staging frontend origin is known; then allow only that exact origin.

### Staging scheduled cleanup trigger
- Configured the staging Worker Cron Trigger to `*/2 * * * *`, matching the existing production schedule, so the deployed `scheduled()` handler can exercise its staging-bound cleanup/maintenance path. This changed only the staging Worker schedule; production schedules were read-only inspected and left unchanged.

## Additional staging hardening and D1 regression checks (2026-12-18)

- **CAPTCHA fail-closed:** changed `captcha()` so a protected route returns `503 captcha_unconfigured` if `TURNSTILE_SECRET` is missing, rather than silently bypassing CAPTCHA. Staging currently has no Turnstile secret, so CAPTCHA-protected registration/recovery/dispute requests are intentionally blocked until a staging-only Turnstile pair is configured. The current feature-branch Worker was redeployed to staging as deployment `aae4b28a171440688496ce844ee898e4`; existing D1/plain-text/secret bindings were retained and verified after upload.
- **University ID database enforcement:** inspected both user and pending-registration tables before migration. Both had zero rows and no duplicate six-digit IDs. Applied `idx_users_uni_id_six_unique` and `idx_pending_registrations_uni_id_six_unique` to staging only. Disposable D1 tests confirmed a second user with the same six-digit ID is rejected, and a second pending registration with the same six-digit ID is rejected. Test rows were deleted; final test-row count was zero.
- **DM lifecycle D1 regression test:** created two disposable staging users and one pending request. Before acceptance, the opening message retained `read_at=NULL` and `expires_at=NULL`. After acceptance, simulated recipient reads of two separate messages at different times; each message had `expires_at - read_at = 86,400,000 ms`. This validates the D1 columns and read-relative TTL behavior in isolation, not the HTTP handlers or browser UI. All disposable users, conversation, members, and messages were deleted; final counts were zero.
- **University ID dispute D1 regression test:** verified the table rejects a malformed five-digit ID and the partial unique index rejects a second pending/reviewing report for the same hashed ID. Terminal-state non-reopening is enforced in the Worker update predicate; direct unrestricted SQL can still change a terminal status, so this is an application-layer invariant, not a database CHECK constraint. All disposable reports were deleted; final count was zero.
- **Limits:** these checks used the live isolated staging D1 API directly. They do not prove that the deployed HTTP handlers, OTP email, Turnstile, OAuth, session issuance, or admin UI work end-to-end. Direct HTTP calls to the staging Worker could not be verified in this session. Production DB and Worker were not changed.

## Security regression automation and DM request UI polish

- Added `worker/security-invariants.mjs`, a Node 22 structural regression suite covering fail-closed CAPTCHA configuration, atomic rate-limit and OTP cooldown writes, pending-versus-accepted DM read/expiry invariants, six-digit ID uniqueness migrations, open dispute uniqueness, Owner-only account deletion, admin dispute masking, audited Owner-only DM report detail, and OAuth state binding/replay prevention.
- Updated `.github/workflows/worker-syntax.yml` so changes to Worker code, root HTML pages, and `schema-upgrade.sql` trigger both Worker ES-module parsing and the security-invariant suite.
- Both GitHub Actions runs for head `b40179544093213054cc24211bf5070c6fb2afde` completed successfully: push run `50361033425` and pull-request run `50361041859`. Both ran the Worker parser and security regression step successfully.
- Fixed a pending-DM UI issue: message reactions are no longer displayed until the recipient accepts the request. This avoids presenting an action that the API correctly rejects while the conversation is pending.
- Added Arabic and English user-facing text for `captcha_unconfigured` so an incomplete environment does not show a raw internal error code.
- These automated checks are structural regression guards, not substitutes for HTTP/browser end-to-end tests. Staging still needs a dedicated mail provider, Turnstile pair, OAuth apps, staging frontend origin, and disposable Owner/Admin accounts before full workflow testing.

## Facebook OAuth mailbox-verification flow

- Meta's Graph API User reference documents an email field as the primary profile email when a valid address is available, but does not expose an explicit email_verified claim in the documented field response. The Worker no longer treats presence of this field as verified. (Meta docs: https://developers.facebook.com/docs/graph-api/reference/user/ and https://developers.facebook.com/docs/graph-api/overview/.)
- Facebook OAuth callback now creates only a short-lived oauth_pending record, sends a one-time code to that email, and redirects to a dedicated verification screen. No account is created and no existing ERU account is linked until the user proves mailbox access with the OTP.
- OTP purpose is bound to the pending token hash; resend is rate-limited by the hashed mailbox identity and per-IP, and the pending flow expires after 10 minutes. Successful verification consumes both the OTP and pending token before linking/creating the account. The scheduled cleanup removes expired pending records.
- If an existing Facebook identity's current profile email no longer matches the linked ERU account email, login is rejected rather than silently re-linking it.
- Added oauth_pending plus its expiry index to schema-upgrade.sql; applied that additive table/index to staging D1 only. Verification: table present, index present, zero pending rows. Production migration has not been applied.
- Staging has no Facebook app credentials or mail provider, so this flow is source-reviewed and syntax/structural-check tested, not end-to-end tested with Meta or email delivery.

## Latest CI and frontend repair
- Repaired a malformed GitHub social-login SVG string in account.html that the new inline-script parser caught. The SVG block is now valid JavaScript.
- GitHub Actions run 50361704153 for head 7b80d41148389205163307ee6874367bb1c11fec completed successfully. It passed Worker ES-module parsing, all security invariants, and inline-script syntax parsing for the edited HTML pages.
- Current staging Worker deployment 81c9e6bb3f584b6a9f7c8e77ffea2ac4 includes fail-closed CAPTCHA and the Facebook OTP routes. Its D1 binding remains staging-only; oauth_pending table/index are present and empty.

### Facebook pending-flow D1 check
- On staging D1, inserted a disposable pending Facebook OAuth row, consumed it with the same conditional DELETE ... RETURNING pattern used by the handler, then verified a second consume returned no row. The table CHECK rejected a non-Facebook provider. All test rows were deleted; final count was zero.
- This checks the pending-record schema and single-use SQL pattern only. It does not test Meta redirects, OTP email delivery, or browser completion.

### Final Facebook verification guard and staging deployment sync
- Rechecked email identity bans at the moment Facebook OTP is completed, not only at the initial OAuth callback, so a ban added during the 10-minute pending window still blocks account linking.
- GitHub Actions push run 50362100017 completed successfully after the additional guard.
- Redeployed the latest Worker source to isolated staging as deployment fe52bcbb097c41d892c4200cf13615af. The deployment retained the staging D1 and staging-only secrets. No production resources were changed.


## Final CAPTCHA and Facebook verification review — 2026-12-18

- Corrected this document's earlier stale fail-open description: the current Worker throws `503 captcha_unconfigured` when `TURNSTILE_SECRET` is missing. The implementation is fail-closed; staging still needs real Turnstile configuration and HTTP tests of both success and failure.
- Reviewed the Facebook OTP frontend: the OAuth fragment is removed from browser history before processing; the relative `next` destination is validated before the Facebook verification view is shown; resend cooldown honors the server-provided `otp_wait` value; and successful login uses the validated next destination through the normal welcome flow.
- Reviewed the backend: OTP verification uses compare-and-delete on the exact hash and expiry; the pending Facebook OAuth row is separately claimed with conditional `DELETE ... RETURNING`; the email identity-ban check runs after the OTP/pending claim and before account linking. The identity-linking helper independently requires `emailVerified === true`.
- Added regression assertions for single-use OTP consumption and the Facebook callback/UI continuation path. These are source-structure checks; they do not replace browser, mail-provider, Meta OAuth, or authenticated Worker HTTP tests.


## DM acceptance response contract correction — 2026-12-18

- The accept/reject response no longer returns an `expiresAt` value for accepted requests. Acceptance changes the conversation state only; it does not start a timer.
- The 24-hour expiry timestamp is assigned separately to each incoming message on its first read. The DM UI ignores the previous response field, so this is a contract clarification without a UI behavior change.
- Added a structural regression invariant to prevent an acceptance-time message expiry update or misleading `expiresAt` response from being reintroduced.


- Latest staging redeployment after the DM response contract correction: deployment `dd7c5384-a842-4add-9803-94973b902422`, Worker version `483dd9a3-4144-40f9-b777-afad72d2ab36`, 100% traffic. The staging D1 and secret/plain-text binding names were preserved and rechecked after deployment.


## Facebook invalid-pending user message — 2026-12-18

- Added Arabic and English translations for the backend `oauth_pending` error, so an invalid or malformed Facebook verification token now gets a clear retry message instead of falling back to the generic server error.
- Added a regression assertion requiring both language dictionaries to contain the key. Latest CI run `50364169479` passed the Worker parser and all 17 structural invariants, including inline-script parsing.
- The static frontend has not been published; this change remains on the feature branch for review.


## Account-recovery rate limiting and session race guard — 2026-12-18

- University-ID password reset now applies an atomic per-IP quota and a separate per-university-ID HMAC-keyed quota. Email-based password reset now applies a per-IP quota and a separate per-account email-HMAC quota.
- Both password-reset paths update the password only while the account remains unbanned. Session creation now uses a conditional INSERT ... SELECT guarded by a current users.banned=0 check for both ordinary and trusted-device sessions, preventing a stale pre-reset user row from creating a new session after a concurrent ban.
- Regression coverage was added to worker/security-invariants.mjs; the latest GitHub Actions run passed Worker module parsing and all 18 structural invariants.
- A disposable staging-D1 check exercised the per-identity quota statement: five reservations succeeded, the sixth was rejected, and the temporary test rows were removed. This verifies the SQL quota behavior, not the authenticated HTTP reset flow or email delivery.
- The updated Worker was deployed to the isolated staging Worker only. Cloudflare's deployed architecture view confirms the DB binding still points to eru-voice-staging-qa and the existing two-minute scheduled trigger remains configured. Production Worker and D1 were not changed.


## Owner authority race hardening — 2026-12-18

- Owner-only promote/demote operations now recheck the actor's current owner role and unbanned state inside the same conditional database write that changes the target role.
- Adding an existing administrator, creating an admin invitation, and removing an invitation likewise recheck live Owner authority in their SQL write. This prevents a request that began with an Owner session from completing a privileged mutation after that account loses authority or is banned.
- Regression coverage increased to 19 structural checks. GitHub Actions run 50365868351 passed Worker module parsing and all 19 invariants.
- Updated Worker deployed to isolated staging only: deployment d359e82c-f6df-4417-a883-6fb623c8b99a, version d359e82c-f6df-4417-a883-6fb623c8b99a, 100% traffic. Cloudflare's architecture view confirms the staging DB binding and existing schedule remain configured.
- No production Worker, production D1, or static frontend was changed. These are source/CI checks and a staging deployment; no authenticated browser end-to-end Owner/Admin role workflow has been run.


## Duplicate university-ID registration race — 2026-12-18

- Registration already performs an early duplicate check, but a concurrent registration could win the unique-index race after that check. The pending-registration insert catch now removes the just-created verification OTP, rechecks registered and pending records for the same six-digit university ID, and returns the existing `uni_id_taken` response instead of a generic server error when the race is confirmed.
- Added a regression invariant covering cleanup-before-recheck and the duplicate-ID error mapping. GitHub Actions run 50366360273 passed Worker module parsing and all 20 structural invariants.
- The combined Worker batch (live Owner-authority SQL guards plus duplicate-ID race handling) is deployed to isolated staging: deployment 4a5f89bd858942c5baa2e862ed7d1c6d, 100% traffic. No production Worker/D1 or static frontend was changed.
- No authenticated registration/browser end-to-end test was possible because staging does not yet have the required CAPTCHA and mail-provider configuration.

## OAuth avatar fetch hardening — 2026-12-18

- Server-side avatar imports now accept HTTPS URLs only from the expected provider image hosts: Google googleusercontent.com subdomains, Facebook fbcdn.net / fbsbx.com subdomains, and GitHub avatars.githubusercontent.com.
- Avatar fetches use manual redirect handling, so a trusted image host cannot redirect the Worker to an arbitrary URL. Invalid/unrecognized avatar URLs are not stored as external profile images.
- Added a security regression invariant for provider-host allowlisting, redirect behavior, and both OAuth avatar persistence paths.
- GitHub Actions PR run 50367618831 passed Worker ES-module parsing and all 21 structural security invariants. An earlier failed run exposed a test-regex typo and an over-broad redirect assertion; both were corrected before the passing run.
- Deployed the corrected Worker to isolated staging only: deployment ae1addf7-35dc-4408-826d-83577a6717e1 (Worker version eee6e3cd-cb25-49b5-9d50-99db470d33d2), 100% traffic. Cloudflare architecture inspection confirmed the staging D1 binding and existing schedule remain connected.
- No production Worker, production D1, static frontend, or PR merge was changed. This is a source/CI/staging deployment check, not an authenticated OAuth or browser end-to-end test.

## Push endpoint SSRF hardening — 2026-12-18

- Push subscription registration now parses the endpoint URL and permits HTTPS only on known browser push-service hosts: FCM, Mozilla Push, Apple Web Push, and Windows Notification Service subdomains. Credentials and non-default ports are rejected.
- The sender revalidates every stored endpoint immediately before making an outbound request. Invalid legacy rows are treated as dead subscriptions and are not fetched.
- Added a regression invariant covering the host allowlist, registration-time validation, and sender-side validation.
- GitHub Actions run 50368103559 passed Worker ES-module parsing and all 22 structural security invariants.
- Deployed the combined OAuth-avatar and push-endpoint hardening to isolated staging: deployment 7dfd08d7-14e0-42a2-9cd7-7a73b10b1a0d (Worker version e0b06b12-6f1a-4725-adf5-fd6af7cc941b), 100% traffic. Cloudflare architecture inspection confirmed the staging D1 binding and schedule remain connected.
- No production Worker, production D1, static frontend, or PR merge was changed. No real push-provider delivery or authenticated browser end-to-end test has been run.


## Push subscription ownership hardening — 2026-12-18

- Push subscription upserts now refuse to overwrite a subscription already owned by another account. A subscription created while signed out may be claimed by the account that subsequently signs in; an account-owned subscription cannot be reassigned by a different or anonymous client.
- Push topic reads/updates and server-side unsubscribe now require an authenticated account and match both the endpoint and the authenticated user ID. Unknown or other-account endpoints return a generic not-found response.
- The shared logout action now disables/unlinks the current device's push subscription before deleting its session, so the authenticated ownership check remains usable.
- Added a structural regression invariant covering upsert ownership, topic management, unsubscribe authorization, and logout ordering. These are source-level checks; two-account HTTP/browser tests remain outstanding.


## Trusted-device push ownership and revocation — 2026-12-18

- Added the additive `push_device_links` table, linking each push endpoint to the trusted device whose authenticated session registered it. Both endpoint and device foreign keys cascade on deletion.
- Push registration resolves the current session's `session_device_links` record and binds the endpoint to that device. An endpoint already linked to another active device is not silently reassigned; a stale link to a revoked/expired device may be claimed by a newly verified device.
- Revoking one trusted device now atomically revokes that device, removes only sessions linked to it, and deletes only push endpoints linked to it. Other devices and their push endpoints remain intact.
- Password reset by university ID, password reset by e-mail, account bans, and global logout detach account-owned push subscriptions so they cannot continue receiving private/account notifications after credential revocation. Account deletion continues to delete its subscriptions.
- Applied the new table and index to isolated staging D1. Read-only verification confirmed both objects exist and `PRAGMA foreign_key_check` returned no rows.
- A disposable staging D1 test created two trusted devices for one test account, each with its own session and push endpoint. Revoking the first removed its sessions and push endpoint while preserving the second device's session and push endpoint. All test records were removed afterward.
- This is a staging D1 SQL regression test, not a live authenticated Worker/browser or real push-provider delivery test. The Worker change must pass CI and be deployed to staging before HTTP behavior is considered verified. No production resource was changed.


### Staging rollout completion — 2026-12-18 19:24 UTC
- GitHub Actions run `50370863661` passed Worker ES-module parsing, shared `core.js` parsing, and all 26 structural security invariants.
- The latest Worker source is deployed to isolated staging: deployment `83dd8b89-40d2-466a-bc2e-4a62d85ef065`, version `26cf92ef-758c-433e-9b57-21722b13ccae`, 100% traffic.
- Verified the staging Worker still binds only to the expected staging D1 database `eru-voice-staging-qa` and retains the six expected binding names. Staging D1 read-only inspection shows zero users, sessions, trusted devices, and push-device links after disposable tests; foreign-key check returned no violations.
- Staging SQL tests exercised the actual endpoint-link insert statement and device-scoped revocation SQL. An authenticated Worker request and real browser push delivery test remain outstanding.
- No production Worker, production D1, static frontend publication, or PR merge occurred.


## Single-device logout, account switching and session expiry — 2026-12-18

- The account-page "Sign out" action now disables/unsubscribes the current browser's push subscription before clearing its local session, matching the shared site-header logout flow.
- The Worker logout endpoint independently removes push endpoints linked to the exact session's trusted device before deleting that session. It accepts an optional validated endpoint for sessions created immediately after password reset, which are intentionally not yet linked to a trusted device.
- The Worker preserves device push delivery if another unexpired session for the same trusted device still exists; logging out one session does not revoke a different active session on that device.
- Expired sessions are cleaned lazily when presented: the session is deleted and its device's push endpoint is removed only when no other unexpired session remains on that device.
- Push subscriptions are now assigned to an account only when the current authenticated session is linked to a live trusted device. Subscriptions created during an untrusted post-reset session remain unowned until a trusted session claims them.
- Disposable staging D1 SQL regression test: logging out device/session A removed A's endpoint and session while preserving B's; expiring B then removed its endpoint and session. Test data was deleted afterward. Staging counts returned zero for users, sessions, trusted devices, push subscriptions and device links; foreign-key check had no violations.
- CI run `50371500181` passed Worker ES-module parsing, shared browser JS parsing, and all 27 security invariants.
- Worker deployed to isolated staging: deployment `db5ecb88-e187-49e6-be6d-4c5c51807679`, version `f735700e-ef46-4d94-b9ab-dfefe0b7d345`, 100% traffic. Verified the staging D1 binding and all six expected bindings.
- This remains source/CI/staging SQL verification. Authenticated browser tests across two real accounts and actual push-provider delivery are still outstanding. No production resources, static frontend publication, or PR merge were changed.


## Security Sentinel failed-login telemetry — 2026-12-18

- Added `login_failed` events for incorrect passwords and unknown identifiers on the password-login route.
- The event stores only the bounded reason `invalid_credentials`; it does not store the submitted email, username, password, or account identifier. Existing 30-second duplicate suppression limits repeated identical event noise by IP hash and route.
- Confirmed Sentinel event listing and review handlers both enforce Owner authority server-side. Review remains a one-way guarded update (`reviewed_at IS NULL`) so concurrent reviewers cannot overwrite the first review.
- CI run `50371930575` passed Worker ES-module parsing, shared browser JS parsing, and the security regression invariant suite, including the new failed-login and Owner-only checks.
- Staging Worker deployment: `1cd8a4eb71fe4114aa51697ac718cce1`, 100% traffic. No database migration was needed.
- Authenticated HTTP validation of real failed-login event creation and Owner/Admin/Student access remains pending because staging has no disposable accounts configured. The Sentinel list and review UI remain Owner-only; regular Admin and Student requests are denied by the Worker.


## Browser account-switch isolation — 2026-12-18

- Shared `core.js` now snapshots the active session token and auth revision when each API request starts. If the account/session changes before the response arrives, the response is rejected as `stale_session` and cannot be returned to page code for rendering or caching.
- A late `401` from an old request cannot clear a newer account's session; the clear is conditional on the exact token and revision still matching.
- The shared API wrapper now always writes its captured token after spreading caller data, so a request payload cannot override the authenticated session token.
- Cross-tab token changes trigger a page reload. This clears page-local private state such as open DM threads, profile forms and admin views rather than leaving the previous account's content mounted under the new session.
- A current-session `401` clears the session and reloads the page so stale private UI is not left visible after server-side expiry/revocation.
- CI run `50372448785` passed Worker ES-module parsing, shared browser JS parsing, and all 29 structural security invariants, including the new stale-response, guarded-401, token-authority and cross-tab reload checks.
- This change is frontend-only (`core.js` plus regression tests). It remains on the feature branch; no static frontend publication or Worker deployment was performed.
- Remaining validation: authenticated two-account browser E2E with deliberately delayed API responses, plus cross-tab logout/login and role-change scenarios. Structural CI does not substitute for those browser tests.


## Moderation API identity masking — 2026-12-18

- Found that the shared moderation serializer `adminRow` returned full author email and university ID to every Admin role, even though the account-management endpoints already masked those fields for regular Admins.
- Updated `adminList` and `adminThread` to pass the authenticated actor's Owner status into the serializer. Owner retains full identity visibility; regular Admin receives `maskEmail(...)` and a university ID suffix only (last two digits).
- The server response is now masked at source; this is not dependent on frontend hiding.
- Added a regression invariant covering both moderation endpoints and both identity fields.
- CI run `50372788002` passed Worker ES-module parsing, shared browser JS parsing, and all 30 security invariants.
- Deployed to isolated staging Worker `eru-student-hub-api-staging-qa`: deployment `d338070a-1736-468e-9c9d-f86dfd61f044`, version `1a43972d-74cc-496d-87d7-d93ff991e119`, 100% traffic. Verified D1 binding still points to staging database `eru-voice-staging-qa` and the expected secret/plain-text binding names remain present.
- No schema migration, static frontend publish, production deployment, or PR merge.
- Remaining validation: authenticated Owner-vs-Admin HTTP test accounts are not configured in staging, so the actual response payload comparison remains unverified at runtime. CI verifies the serializer and route wiring structurally.


## Reaction, report, and deletion authorization review (2026-12-18)

- Public reaction and report endpoints now verify the parent thread as well as the target reply. A reply cannot be reacted to or reported through the public API if its parent thread is hidden or private, even if the reply row itself still has an approved/public state.
- The public-report daily quota now uses the shared atomic D1 rate limiter keyed by authenticated account. This closes a count-then-insert race in which simultaneous requests could exceed the intended daily quota.
- Ownership review: `/api/delete` requires the authenticated account to own the target message; moderation deletion is separately gated by `requireAdmin`. DM reactions require an accepted, active conversation membership and a live message in that conversation. Pending-request previews do not expose reaction controls, and the Worker rejects reactions until the conversation is accepted.
- DM reports require conversation membership and only snapshot an explicitly selected, non-deleted, non-expired message; report detail is Owner-only and access is audited before content is returned. Regular Admin report listing and status review expose metadata/status only.
- Parent-message deletion intentionally removes the associated reply thread, reactions, and public reports as a single D1 batch. Authenticated HTTP tests with multiple accounts, plus concurrent quota/reaction tests, remain outstanding; source invariants are not substitutes for runtime authorization tests.


## DM report review lifecycle correction (2026-12-18)

- The staging D1 schema defines `dm_reports.status` with default `open`, but the review handler previously expected `pending`. This made freshly submitted reports visible in the Admin list but impossible to transition through the review endpoint.
- The Worker now accepts `open -> reviewing/resolved/dismissed` and `reviewing -> resolved/dismissed`. Terminal decisions remain immutable through the handler's conditional UPDATE.
- Staging D1 inspection confirmed the actual table CHECK/default contract; there were no existing staging DM report rows to migrate. No schema migration is required.
- The account-deletion policy currently cascades private conversations, their messages/reactions, and reports tied to the conversation or deleted reporter. This is destructive by design in the current schema; report-evidence retention after account deletion would require an explicit product/privacy policy and schema redesign, not an incidental FK change.
- No per-message DM delete action exists in the current UI/API. Messages are removed by expiry, rejection/block cleanup for unaccepted requests, or account/conversation cascade. Do not imply users currently have an individual delete-for-everyone control.


## DM report review audit atomicity — 2026-12-18

- Review-state transitions now update the report and insert the corresponding dm.report.review audit row in the same D1 batch. The audit insert is conditional on the exact report ID, resulting status, reviewer, and review timestamp written by that transition.
- If the audit insert fails, the D1 batch is expected to roll back rather than leave a report status change without its audit record. The handler also checks both statement change counts before returning success.

- The conditional audit INSERT also requires SQLite `changes()=1`, so it only records the immediately preceding successful report transition; a no-op or competing transition cannot create a misleading audit entry.
- Source regression coverage requires the transactional batch and rejects the previous best-effort audit path. Authenticated HTTP and forced audit-insert failure tests remain required on staging.
- DM report content remains Owner-only and access still uses auditRequired; regular Admins can list metadata and perform permitted status transitions but cannot retrieve snapshot content.
- Account deletion currently cascades the conversation and reporter references, so associated report evidence is deleted as well. Retention after account deletion remains an explicit privacy/product policy decision; no schema change was made in this update.


## DM report metadata minimization and review UI — 2026-12-18

- Regular Admin report-list responses now omit reporter user IDs and conversation IDs. The list returns only report ID, reason, status, creation time, and a boolean indicating whether a specific message was attached.
- The Admin UI no longer renders internal reporter/conversation/message identifiers.
- Review controls now reflect the server transition graph: open -> reviewing/resolved/dismissed; reviewing -> resolved/dismissed; terminal statuses have no transition control. The UI no longer offers an invalid "reopen" option.
- Owner-only detail retrieval and audited snapshot access are unchanged.
- Source regression checks cover response minimization and the legal transition controls. Authenticated Admin/Owner HTTP behavior remains to be exercised on staging.

## DM evidence behavior on account deletion — 2026-12-18

- Confirmed the current schema intentionally uses cascading deletion from either conversation participant to the conversation, from the conversation to its messages, and from both conversation and reporter to dm_reports. Deleting the specific message alone sets message_id to NULL, but the bounded snapshot remains attached to the report until the report itself is deleted.
- Therefore, deleting either participant's account removes the conversation and its report evidence. This applies to both self-service account deletion and Owner-initiated account deletion; it is not an archive or retention workflow.
- reviewed_by is ON DELETE SET NULL; report evidence does not retain the reviewer account through that field. The separate audit table currently has no user foreign key, so its historical actor ID can remain after account deletion.
- Added a structural regression invariant that pins these FK semantics and confirms both account-deletion handlers delete the user rather than silently introducing a report archive.
- No retention duration or evidence-preservation policy is inferred by this technical check. If the product later chooses to preserve reports after account deletion, that requires an explicit privacy/product decision, a minimal evidence schema, bounded retention/deletion, and Owner-only audited access—not merely changing a foreign-key action.
- This change is documentation and regression coverage only; no schema migration, D1 write, Worker deployment, frontend publish, or production change was performed.

## DM expiry cleanup and retained report evidence — 2026-12-18

- Read-relative message expiry is enforced by the scheduled dmCleanupTick; it deletes dm_messages rows whose expires_at has passed. The dm_message_reactions.message_id foreign key cascades, so reactions are removed with the message.
- A disposable staging D1 probe created synthetic users, a conversation, an already-expired message, a reaction, a report snapshot, and a generic DM notification. After running the expiry DELETE, the message and reaction counts were zero, while the report remained and its explicitly submitted bounded snapshot remained readable. The notification body was generic and its payload contained only conversation/message IDs. All probe users, conversations, reports, and notifications were subsequently deleted; cleanup counts were zero.
- Tightened cleanup so dm_message notification rows whose payload messageId belongs to an expired message are deleted in the same D1 batch as the expired message. This avoids leaving stale notification metadata pointing to a message that no longer exists. Other notification kinds are unaffected.
- The report snapshot intentionally remains after message expiry because it is the explicit evidence submitted for moderation; message_id becomes NULL through ON DELETE SET NULL. This snapshot currently has no time-based retention rule. Its retention duration remains a product/privacy decision and is not silently changed here.
- No DM attachment path currently uses dm_messages.asset_id; DM attachments remain disabled. No attachment object cleanup behavior is claimed.
- Added a structural invariant covering atomic notification/message cleanup, reaction cascade, and the report snapshot relationship. GitHub Actions run 50376272607 passed Worker ES-module parsing, shared browser JavaScript parsing, and all security regression invariants.
- Deployed the Worker to isolated staging only: deployment 57000545-23ff-451e-9bf2-528ef99bd0aa, version 627acfef-65cf-448b-8cc8-09cf68c9ad02, 100% traffic. Verified DB remains bound to staging D1 eru-voice-staging-qa, all six expected bindings remain attached, and the two-minute cron schedule is still configured.
- A second disposable staging D1 probe exercised the new notification cleanup SQL: one stale DM notification was deleted, the expired message was deleted, reactions cascaded, the report remained with message_id NULL and its bounded snapshot intact, and all temporary users/conversations/reports/notifications were removed. The D1 REST probe ran the two DELETE statements separately; the Worker source uses D1 batch for atomic execution.
- No production Worker, production D1, static frontend, or PR merge was changed.
- No production Worker, production D1, static frontend, or PR merge was changed.

## DM conversation metadata and notification lifecycle — 2026-12-18

- Accepted conversations remain stored after all their messages expire. The row retains participant IDs, status, and created/accepted/last-message/update timestamps; `dm_members` retains membership and read/delivery timestamps. There is currently no scheduled age-based purge for terminal (`rejected`/`blocked`) conversations or inactive accepted conversations. This is an identified retention-policy gap, not a claim that all such metadata is necessary indefinitely.
- DM notification rows contain generic titles/bodies and conversation/message IDs only, not message bodies. Message-expiry cleanup removes matching `dm_message` alerts. Request accept/reject now removes the recipient's obsolete `dm_request` alert; blocking removes DM alerts for both participants; self-service and Owner account deletion remove the counterpart's DM alerts before conversation cascade deletion. A sender-facing rejection notice is retained as a user-facing outcome notice.
- `dm_reports` remains tied to the conversation and cascades away when the conversation is deleted. Explicit bounded report snapshots remain after message expiry, but are removed with the conversation/account lifecycle. No age-based retention period for conversations, outcome notices, or report snapshots is introduced here; this needs an explicit product/privacy decision.
- DM attachments are not currently enabled in the messaging flow; the schema has an optional `asset_id`, but no DM send/read attachment path was found. No R2/Drive object cleanup behavior is asserted for DM messages.
- Added a regression invariant for obsolete notification cleanup across request decisions, block, and both account-deletion paths. GitHub Actions run 50376729862 passed Worker ES-module parsing, shared browser JavaScript parsing, and all security regression invariants.
- Deployed Worker commit 748286e5 to isolated staging: deployment 520a2cc6-06d2-4be4-ac03-68ce9e6a097d, version d4e3241a-be62-4b51-87cb-64a9c8088762, 100% traffic. Verified the DB binding remains the staging database eru-voice-staging-qa (UUID 91e11b2e-3e87-4020-aa5a-c0b964b59c2e), all six expected bindings remain attached, and the two-minute scheduled trigger remains configured.
- The latest verification was static CI plus deployment/binding inspection; no authenticated browser/API end-to-end test of accept/reject/block/account-deletion routes was run for this change.
- No production Worker, production D1, static frontend, or PR merge was changed.

## Moderation, audit and notification retention review — 2026-12-18

- Public-wall reports are keyed by message/device hash and are explicitly deleted with the reported message (including its replies) or when the reporter account's report key is removed. They do not keep a separate message-body snapshot.
- DM reports retain only the bounded snapshot for a message explicitly selected by the reporter; message expiry sets `message_id` to NULL while the snapshot remains. Conversation or reporter-account deletion cascades the report. No age-based DM report retention is currently configured.
- University-ID disputes store the submitted university ID, its hash, reporter email/name, reason, review note, and reviewer/timestamps. They have a status workflow but no age-based purge or resolution-time deletion. Treat these fields as sensitive personal data; no retention period is set by this patch.
- `audit` rows are separate from user accounts and have no user foreign key or age-based cleanup in the current scheduled task. Historical `user_id` values can therefore remain after account deletion. General `audit()` writes are best-effort and intentionally swallow insert errors; private DM report-content reads use `auditRequired` and fail closed. Ban-appeal review, university-ID dispute review, and Owner security-event review now write the state transition and audit row in one D1 batch; audit failure prevents the transition from committing.
- In-app notifications have no general age-based cleanup. The DM-specific cleanup added in this branch only removes stale DM alerts tied to ended requests, blocks, account deletion, or expired messages. Read/unread non-DM notifications remain until another lifecycle action removes them or a future explicit retention policy is implemented.
- `push_jobs` retain title/body/URL and delivery metadata, and `announcements` retain title/body/URL until manually deleted; no scheduled age-based cleanup was found for either table. Deleting an announcement does not establish a retention policy for its historical push job.
- No arbitrary retention duration, automatic purge, schema change, or production operation was introduced. Product/privacy owners still need to decide retention periods and deletion rules for audit events, disputes, DM report snapshots, general notifications, push-job payloads, and announcements. Backups/provider log retention is outside this repository's observable schema and code.

## Atomic moderation audit verification — 2026-12-18

- GitHub Actions run 50377289481 passed: Worker ES-module parse, shared browser JavaScript parse, and all security regression invariants. An earlier run failed because the new invariant expected an inline `DB.batch([...])` expression while the implementation correctly constructs a `statements` array; the assertion was corrected and the latest run passed.
- Worker source commit `37baae37e20ba6984956e064f99622f520cd9c7f` deployed to isolated staging as deployment `4e05a665-d97b-4d20-9eea-79c2f008c0e8`, version `e7a40620-2885-47b8-b326-946e695a3c6e`, 100% traffic. The staging D1 binding UUID, all six expected bindings, and `*/2 * * * *` schedule were verified.
- Verification is static CI plus deployment configuration inspection. No forced D1 audit-insert failure/rollback test and no authenticated browser/API review-flow E2E were run. Production remains untouched.

## Owner/Admin authorization regression checks — 2026-12-18

- Added a security invariant confirming `sentinelRequireOwner` rejects non-Owner roles with 403 and records a best-effort `admin_action_denied` security event; DM report content and security-event list/review handlers use this Owner gate. The general Admin gate separately requires an Admin or Owner role.
- Push CI run `50377688313` passed. Pull-request CI run `50377698420` completed the Worker parse, shared browser parse, and security regression invariant steps successfully; the runner was still finishing its checkout cleanup when checked.
- This is source-level regression coverage, not a live authenticated Owner/Admin browser test. The staging API could not be reached through the Cloudflare account-management execution channel, so no HTTP authorization result is claimed. No Worker redeploy was needed because only the test file changed; the already deployed staging Worker remains at version `e7a40620-2885-47b8-b326-946e695a3c6e`. Production remains untouched.

## Read-only staging authorization API E2E — 2026-12-18

- Added `worker/staging-authz-e2e.mjs` and a manually triggered `.github/workflows/staging-authz-e2e.yml`. The harness is restricted in code to HTTPS hosts beginning `eru-student-hub-api-staging-qa.` and refuses production or other hosts.
- It uses separate disposable staging Admin and Owner session tokens, plus a disposable staging DM report containing a selected-message snapshot. The harness discovers a suitable report through the minimized Admin metadata list; no report ID is supplied manually. Tokens are read only from the GitHub `staging` environment secrets `ERU_E2E_ADMIN_TOKEN` and `ERU_E2E_OWNER_TOKEN`; the base URL comes from the `ERU_E2E_BASE_URL` environment variable. Never put tokens in source, workflow inputs, or chat.
- Checks cover unauthenticated denial; Admin access to minimized DM report metadata; Admin denial and Owner access to DM report snapshot content; Admin denial and Owner access to security Sentinel events; and masking of university-ID dispute and ban-appeal email/ID fields for regular Admins.
- The harness does not change moderation statuses, approve appeals, or mark security events reviewed. Reading a DM report intentionally writes the existing required `dm.report.view` audit event. It is API-level authorization E2E, not browser UI E2E.
- The workflow has not been dispatched: the staging test-account tokens have not been provisioned as GitHub environment configuration, and the inspected staging database currently has no active Owner/Admin accounts or DM reports with a retained message snapshot. CI syntax coverage was added for the harness. No credentials were created or copied, and no staging or production data was mutated by this change.

### Latest CI verification — 2026-12-18

- After adding the E2E safety invariants, the first run exposed a test-harness wiring error: the new files were read but omitted from the Promise.all destructuring. This caused ReferenceError: stagingE2e is not defined; it was a test-code issue, not an application runtime failure.
- Fixed the destructuring in commit ec4807e33513267bb9ca087a2a56e4fef76799c5.
- GitHub Actions run 50379432901 completed successfully. All steps passed: Worker ES-module parse, shared browser JavaScript parse, staging authorization E2E harness parse, and security regression invariants.
- PR #2 remains open and Draft. No merge, Worker deployment, D1 migration, or production change was performed.
- The live staging authorization E2E has not yet run. It requires two separate disposable staging accounts provisioned through normal authentication, a disposable DM report with a selected-message snapshot, and the staging Worker origin plus the two session tokens in the GitHub staging environment. Keep tokens out of source, chat, workflow inputs, and logs. Reading DM report detail creates its normal audit event; the harness otherwise does not mutate moderation state.

## Browser session-isolation behavior tests — 2026-12-18

- Added `worker/core-session-behavior.mjs`, which extracts and executes the actual shared `core.js` session implementation in an isolated Node VM with mocked browser storage, events, fetch, and navigation.
- The behavior checks cover: a delayed successful response from account A being discarded after switching to account B; a delayed 401 from account A not clearing or reloading account B; caller-supplied request tokens not overriding the captured session token; and cross-tab token changes triggering a reload of page-local private state.
- The first harness run exposed a test-fixture omission (the isolated VM did not provide the shared `LS` storage adapter). The harness was corrected; this did not require an application-code change.
- GitHub Actions run 50380002188 completed successfully on commit `9b8d04cac31f408599fa5c192ba4a7062d846112`. Worker parsing, shared browser parsing, staging authorization harness parsing, all four browser session behavior checks, and security regression invariants passed.
- These are deterministic browser-session behavior tests using mocked browser primitives, not a full real-browser two-account E2E. No staging or production data was changed and no deployment was performed.
