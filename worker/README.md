# Worker source and deployment gate

The live API Worker is managed separately from the GitHub Pages frontend. This folder stores reviewed Worker changes for the hardening branch.

- `registration-hardening.patch.js` contains the exact replacement functions for staged email verification.
- This patch depends on the additive `pending_registrations` table in the root `schema-upgrade.sql`.
- Do not deploy the patch before the migration is applied to a staging D1 database and the auth regression checks pass.
- Production deployment is intentionally not performed as part of this branch update.
- Never commit Cloudflare secrets, mail API keys, OAuth client secrets, or production database credentials.
