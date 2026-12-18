# ERU Hub — Staging Release Candidate

This branch is a non-production integration candidate for review only.

## Composition
- Starts from `feature/platform-hardening` so the newer Worker authorization, administration, status, DM, Trusted Devices, and Sentinel implementation is retained.
- Uses the isolated Staging Worker URL and dedicated Staging Turnstile site key in `voice-config.js`.
- Includes `robots.txt` to discourage indexing of the staging candidate.
- Keeps the logout redirect fix and public guest-browsing policy documentation.
- Does not add or modify the cosmetic public administration team page or its `/api/team` endpoint. The PR base (`feature/staging-frontend`) already contains that Staging-only work; because neither file is changed by this PR, the merge should preserve the base branch's existing files. This candidate does not carry those files in its own tree.

## Safety boundaries
- This branch is not deployed or connected to Cloudflare Pages by this change.
- It does not change `main`, Production Worker, Production D1, Production Pages, DNS, secrets, or bindings.
- Manual acceptance checks remain deferred and are not marked as passed.
- Before using this candidate on Staging, confirm the Worker schema and bindings match the candidate and run the available automated CI checks on this exact head.
