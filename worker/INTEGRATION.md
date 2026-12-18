# Worker hardening integration notes

The Worker is currently deployed separately from this GitHub Pages repository. These files are reviewed implementation patches, not a deployable Worker bundle.

## Required D1 migration

Apply the root `schema-upgrade.sql` to a disposable/staging D1 database first. It is additive and must be reviewed against the actual live schema before production use. In particular, verify that `sessions.token_hash` is a primary or unique key compatible with the `session_device_links` foreign key.

## Integration order

1. Apply the staged registration replacements from `registration-hardening.patch.js`.
2. Apply the trusted-device replacements from `trusted-devices.patch.js`.
3. Replace `sendOtp` with the purpose-aware version in the trusted-device patch.
4. Replace `sessionReply`, `authLogin`, `authExchange`, and `authLogoutAll` as documented in the patch.
5. Add these routes to the Worker route table:
   - `POST /api/auth/device-verify` → `authDeviceVerify`
   - `POST /api/auth/device-resend` → `authDeviceResend`
   - `POST /api/auth/devices` → `authDevices`
   - `POST /api/auth/device-revoke` → `authDeviceRevoke`
6. Deploy only to a staging Worker bound to the staging D1 database and a test mail provider.
7. Test account registration, legacy account login, password login, Google/GitHub OAuth, new-device OTP, trusted-device login, device revocation, and logout-all.
8. Review the GitHub Pages UI changes in Arabic and English. Do not publish the frontend before the staging Worker exposes the matching routes.

## Device security properties

- The browser receives a random credential only after e-mail verification.
- D1 stores a SHA-256 hash of the credential, not its raw value.
- Trust expires after 90 days. A changed User-Agent forces a fresh e-mail challenge; IP changes alone do not.
- Session hashes are linked to the trusted-device row. Revoking a device removes its active sessions.
- The UI never displays credentials, raw IP addresses, or raw User-Agent strings.
- Local storage is exposed to same-origin JavaScript; the credential is therefore revocable and time-limited, but this does not replace XSS prevention and CSP work in the later security phase.

## Deployment state

No production D1 migration or Worker deployment has been performed. The live Worker remains unchanged by these patches.


## Security Sentinel patch

The initial owner-only Sentinel integration artifact is `security-sentinel.patch.js`. An owner-only tab has also been added to `admin.html` with severity filtering, 7-day counters, event review controls, and safe rendering.
It provides best-effort event logging with keyed hashes, allowlisted details,
burst deduplication, and owner-only list/review handlers. It is not wired into
the production Worker. Before integration, reconcile helper names and owner-role
representation with the actual Worker source, then test against staging D1.
Never pass request bodies, credentials, OTPs, tokens, or private-message content
to the event logger.
