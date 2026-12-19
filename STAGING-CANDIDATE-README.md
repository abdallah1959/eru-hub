# ERU Hub — Staging Integration Candidate

This branch is a non-production integration candidate for review only.

## Composition
- Starts from the current `feature/staging-frontend` head, then overlays the reviewed Hardening Worker and its security regression invariants.
- Uses the isolated Staging Worker URL and dedicated Staging Turnstile site key in `voice-config.js`.
- Retains the Arabic/English OTP Inbox and Spam/Junk guidance and the Facebook provider labels.
- Includes the guest-browsing policy, shared logout redirect fix, `robots.txt`, and baseline Cloudflare Pages security headers.
- Removes the out-of-scope cosmetic public administration team page and does not include the `publicTeam` function or `/api/team` route.

## Safety boundaries
- This branch is not deployed or connected to Cloudflare Pages by this change.
- It does not change `main`, Production Worker, Production D1, Production Pages, DNS, secrets, or bindings.
- Manual acceptance checks remain deferred and are not marked as passed.
- CI passed on the latest code-bearing commit `8ecd5f4de037b6aa0f0bfc1d3231fe09809a3ad2` (run #50426572927). Subsequent commits only updated Markdown documentation; the workflow is path-filtered to code and test files. Re-run if code or test files change.
- PR #5 is the clean integration review. PR #4 remains open as a historical Draft and is not the preferred integration path.
