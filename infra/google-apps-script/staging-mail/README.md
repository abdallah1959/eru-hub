# ERU Hub Google Apps Script mail relay (Staging)

This directory contains the Google Apps Script web app used as the **staging-only**
mail relay. It is separate from the production mail configuration.

## Setup

1. Open the dedicated Google Apps Script project named **ERU Hub Staging**.
2. Replace the contents of `Code.gs` with this directory's `Code.gs`, then save.
3. In **Project Settings → Script Properties**, replace any existing `MAIL_SECRET`
   with a newly generated random secret of at least 32 bytes (for example,
   cryptographically random bytes encoded as hex). Do not commit it or send it
   in chat.
4. Select **Deploy → New deployment → Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone** (the Worker must be able to call it).
   - Deploy and authorize the requested MailApp permission.
5. Copy the deployed `/exec` URL.
6. Configure the **staging Worker only**:
   - `MAIL_PROVIDER=gas`
   - `MAIL_URL=<deployed /exec URL>`
   - `MAIL_SECRET=<same random secret, stored as a Cloudflare secret>`

The Worker sends JSON containing `secret`, `to`, `subject`, `html`,
`text`, and `name`. The script authenticates the shared secret, validates
message bounds and a single recipient, then sends HTML and plain-text versions
through `MailApp.sendEmail`.

## Safety notes

- Never reuse the production mail secret or production deployment URL for staging.
- Never commit secrets, OTPs, or real student message content.
- Do not use the editor's **Run** button to test `doPost`; it requires an HTTP
  event object. Test through the staging Worker after its staging-only bindings
  are configured.
- The public GET response is a non-sensitive liveness response; it reveals no
  configuration or credentials.
- Google Apps Script sending quotas apply.
- These instructions do not change the production Worker, secrets, or deployment.
