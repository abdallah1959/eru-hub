// Staging-only frontend configuration.
// This branch must never point at the production API.
window.ERU_VOICE = {
  api: "https://eru-student-hub-api-staging-qa.abdoaali167.workers.dev",
  // Set only to the dedicated staging Turnstile site key after creating its widget.
  turnstileSiteKey: ""
};
