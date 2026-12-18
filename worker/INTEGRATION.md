# Worker hardening integration notes

## Current source state

`worker/index.js` is a source snapshot of the currently deployed Cloudflare Worker, copied into this repository and modified on the `feature/platform-hardening` branch. The branch now contains the integrated registration hardening, owner-only Security Sentinel, and trusted-device authentication. These are source changes only; they have not been deployed.

The standalone `*.patch.js` files are retained as review artifacts. They are not the source of truth for the integrated Worker.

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

No D1 migration has been applied and no Worker deployment, production database change, PR merge, or frontend publication has been performed. Syntax checks are compile-only; they do not prove D1 compatibility, mail delivery, OAuth correctness, or runtime behavior.

## Security notes

- Local storage is exposed to same-origin JavaScript. The credential is revocable and time-limited, but this does not replace XSS prevention and CSP work.
- IP is a changing network signal, not a permanent identity. It is HMAC-hashed and does not independently revoke trust.
- Do not log request bodies, credentials, OTPs, tokens, raw IP/UA, or private-message content.