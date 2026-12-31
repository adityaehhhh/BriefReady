# BriefReady · Phase 7

## Production deployment

[Open BriefReady](https://briefready-phase1-adityaehhhh.vercel.app) on Vercel. The linked production database is supabase-purple-bell. The eight schema migrations were applied in one transaction. The build scripts use the linked server environment and the [Supabase root CA](https://supabase.com/docs/guides/platform/ssl-enforcement) to verify TLS. Normal builds skip migrations. For this release, BRIEFREADY_MIGRATE=1 as a production build flag checks the project and migration ledger and runs a database test inside a savepoint. BRIEFREADY_SMOKE=1 additionally exercises the existing public deployment with a temporary Supabase user, then removes the user and its project. Leave both flags unset on ordinary builds. Update the expected migration count and table checks before adding further migrations.

The public origin and exact /api/account redirects for the supported languages are configured. Brevo handles email using separate SMTP keys for Supabase Auth and Vercel Production. Rotate the keys in their respective settings before expiry or after 90 days of inactivity. Vercel uses SMTP_URL and MAIL_FROM for picture and approval codes. Redeploy after changing those secrets. Never commit credentials. Keep Razorpay credentials unset while payments are disabled.

The production smoke test normally uses a generated link without sending email. Adding BRIEFREADY_TEST_SENDER=1 to the two verification flags sends real picture and approval codes to the configured sender through the current public deployment. Do this only for an authorized delivery test. Keep all three flags unset for normal builds. Brevo reported delivery for the sign-in confirmation and both code messages on 30 December 2026.

## Optional test advances

Run `npx supabase migration up --local` to install the payment index and the Payment pending stage. The core and free approval flows work without credentials. To enable the integration, set RAZORPAY_KEY_ID (must begin with `rzp_test_`), RAZORPAY_KEY_SECRET and a distinct RAZORPAY_WEBHOOK_SECRET in the server environment. Restart the app. Only the test key ID goes to Checkout. Never put secrets into browser variables or commit them.

Configure the Razorpay test account for automatic capture and register the HTTPS endpoint `/api/razorpay` on the app's public origin. Subscribe to payment.captured, payment.failed, refund.created, refund.processed and refund.failed using the same webhook secret. A localhost URL cannot receive provider events directly. Review [Checkout integration](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) and [webhook validation](https://razorpay.com/docs/webhooks/validate-test/). A provider account must support the selected currency.

1. In Client rounds, prepare a proposal and enable the optional test advance. Enter the developer identity, work covered, refund terms, currency and amount. The separate proposed price text never creates an order. Supported inputs are INR, USD, GBP and EUR with two decimal places and no conversion.
2. The approver reviews the brief and terms on the client link, requests a payment code and opens hosted Checkout. Test payments move no real funds. This is not escrow. The server uses the saved amount in minor units and reuses an existing order on retry.
3. Approval requires a verified Checkout signature and an independently signed capture webhook for the same payment, order, amount and currency. The two events can arrive in either order. Approval has its own email code. Both sides can expand the payment history and receipts. Questions and change requests remain free.
4. Before confirmation the client may request a full test refund following a change, or explicitly apply the advance to a revised brief with the same amount and currency. The original brief remains available for comparison. A refund request remains pending until the provider reports its outcome. Partial refunds and live payments are outside this phase.

The private payments table indexes orders and captured IDs. The versioned client workflow stores payment terms, event times and receipt references. It does not store card or UPI details or raw webhooks. Server-side signature verification uses Node crypto, and updates use the existing revision check. Project deletion removes local test records. The provider controls its own records. No live financial retention requirements have been assessed.

For automated testing, the local Playwright server preloads `tests/gateway.cjs` only with TEST_SUPABASE=1 on the loopback test origin. It replaces Razorpay API responses and uses fixture keys. The browser test intercepts the Checkout script and submits signed callbacks and webhook fixtures. Normal startup never loads this harness. Real provider delivery, account-specific limits, and the hosted Checkout UI still require a connected test account. Missing proof leaves approval locked. If a browser closes before returning the signature or a provider request has an ambiguous outcome, reconcile against the test dashboard before retrying.

Phase 7 local verification passed with 79 Vitest checks, 16 Edge tests and a production build. This includes simulated Checkout, signature rejection, mismatched amounts, duplicate captures, revision agreement rules and refund processing. No transaction was submitted to Razorpay.

## Private pictures

Install the locked dependencies with `npm ci`, start the local Supabase stack and apply `npx supabase migration up --local`. Migration 202612300007 adds picture access, attachments, annotations and the transactional save function. Use the existing project, origin and email configuration. Local codes arrive at [Mailpit](http://127.0.0.1:54324). Hosted installs need SMTP. Sharp requires a Node server with its platform binaries.

1. Open a round on a saved project. From its private client link, expand Pictures and request a code for the named approver. Codes last ten minutes. Verification grants thirty minutes in the current page. A new code replaces the previous session. Approval uses a separate code.
2. Select one static JPG, PNG or WebP up to 5,000,000 bytes and 40 megapixels. Click or tap to add up to ten numbered notes. With the picture focused, Enter adds a pin and arrows move the latest pin. Upload saves it. Remaining counts cover five pictures per round and twenty per project.
3. The project owner can open Pictures in Client rounds or use Refresh pictures. After reviewing replies, turn a pin into an editable question, check its topic and open a follow-up round. The question and quoted note become visible to people with the client link. A picture never sets a decision. Follow-up replies go through normal review for the selected topic.

The API checks signatures and decodes the file with Sharp, applies orientation and produces a metadata-free WebP up to 2400 pixels on its longest side. It rejects animations, SVG and outputs above 4 MB. Images stay out of AI requests. The app stores only the processed image, not the original. Private Supabase Postgres rows with RLS keep the image, pins and limits in one transaction and cascade on project deletion. This uses more database space than an object bucket. Signed URLs expire in two minutes and the server rechecks access on reads. Refresh to obtain new URLs. Already downloaded images cannot be recalled.

Uploads require a saved project and an active question round. The sample demo has no mailbox or persistent uploads. Production hosts must accept 5 MB plus multipart overhead. The hosted upload path has not been tested.

Phase 6 verification passed with 71 Vitest checks, 15 Edge tests against local Supabase and a Next.js production build. The mobile picture test uses Mailpit and a generated PNG. It checks code replay, unauthorized access, link tampering, the pin-to-question workflow and revocation.

## Ask BriefReady

Apply the chat migration with `npx supabase migration up --local` on the existing local stack. The chat API uses the same server credentials and origin as the project workflow. No model key is needed.

Open Ask BriefReady in a project, on a client link or in the live demo. Try the suggested questions, a topic such as “budget”, or a reference such as “Round 1”. Answers use deterministic rules and may miss unfamiliar wording. Check the cited request lines and numbered replies for the original wording. Client explanations leave all choices to the client. Chat cannot change the brief or approve anything.

Saved projects keep prompts and answer snapshots in chat_messages. Each team member has a separate project history. The client history belongs to the project and is shared by holders of a valid client link, including replacement links. Revocation blocks access and project deletion removes the history. History loads ten exchanges at a time. Guest and demo chats stay in memory.

The display language controls chat labels and explanations. Source quotes and user messages retain their original wording. Earlier answers reflect the project when asked. Ask again after edits to check the latest version.

## Languages

Use the language menu in the header on the guest, dashboard, client, review, demo and error screens. English, Hinglish and Hindi are available alongside Bengali, Gujarati, Tamil, Telugu and Japanese. The latter five are marked Beta pending fluent review. The display preference is kept locally. Signed-in users can also save the interface language in account settings. Select the client's language separately when creating a project. The demo initializes its example from the display preference. Reset to start a new example in the current language.

The registry is in app/languages.ts. app/i18n.ts combines the English and Hinglish text with six JSON catalogs in app/locales. The Next configuration loads scripts/catalog.cjs to check required keys and email placeholders. Noto fonts are bundled locally. app/linguistics.ts contains script detection, keyword dictionaries and specific vague phrases. Each source sentence has an automatic language label with a manual override in the review. The override applies to the current review only. Mixed-script, romanized and context-dependent text can be misclassified. Matching normalizes a separate copy for analysis. Quotes retain the exact original characters and currency.

Interface labels, prompts, suggested answers and messages use local dictionaries without AI. User text, names and source evidence remain original. When an AI provider is configured, sentence translation and owner-initiated proposal translation require separate consent. These requests use the AI environment variables documented below and send masked text. The service can miss personal details. No translation provider was configured for the local preview. Provider tests used simulated responses. Approvals retain the original summary, the available translated copy, the interface language and an indication that the original wording was confirmed. An AI translation does not count as evidence.

### Phase 4 setup

Apply supabase/migrations/202612300005_languages.sql after the earlier migrations. The local Auth configuration points both magic-link and confirmation emails at supabase/templates/signin.html. If changing the template settings, restart only the local BriefReady Supabase instance while preserving its volumes. For hosted Auth, install the same templates, set the site URL to APP_ORIGIN and allow the exact /api/account callback plus the ?lang= variants listed in supabase/config.jsonc for the production origin. Keep provider credentials on the server. Approval emails use the project language. Mailpit is only for local testing.

Run npm test and npm run build. For browser coverage use the local Supabase setup below and set TEST_SUPABASE=1, APP_ORIGIN=http://127.0.0.1:3421 and all three Supabase variables, including the server-only service role key. Stop any preview using port 3421 before running npx playwright test. Test fixtures use fictional addresses. The tests check all six new mobile interfaces, mixed-language review, the original guest flows, Japanese sign-in, an independent Bengali client approval with native digits, and the two-user workflow.

### Phase 4 verification

The local production build, 53 Vitest checks and 12 Edge tests passed. The catalog guard test simulated removal of a Japanese approval label and verified rejection. Switching languages in an open question showed the localized question while retaining the original. All six new guest and live demo flows ran at 360 px. Japanese sign-in and Bengali confirmation messages were delivered to the local inbox. Fluent review, live AI translation and production email delivery remain unverified.

## Client collaboration

Open /demo/live to try the two-sided example with fictional data, a reset button and demo code 123456. The demo runs in memory and sends no mail. For an authenticated project, select Dashboard → project → Client rounds & approvals. Choose up to five questions, open a round and use Create private link. The link grants access to the request, shared conversation and summary. Treat it as confidential. The developer chooses whether to copy or open a draft in email or WhatsApp and presses Send. Opening a round marks it Sent in the workspace, which does not verify message delivery.

Client URLs use a random 32-byte token in the fragment. The browser posts it to the same-origin server. Only the digest persists on the server. Save the generated URL before leaving the screen. Replacing or revoking it disables the previous URL. Links last seven days. An expired link offers a renewal request in the owner workspace. Active pages poll every 3.5 seconds. After typing, wait for Draft saved before leaving. Changes are checked against the current workflow revision. If a save conflicts, review the newer answer before retrying.

Two-Readings uses rule-based suggestions for flagged sentences. Nothing is preselected. Developer review shows the previous wording and answer together. Pasted replies are attributed to the developer. Answers marked unknown, vague or lacking a deadline year stay open. Review source wording manually for discrepancies. Previously saved draft notes remain separate from the generated brief after accepted replies. The project dashboard reads accepted replies from a database projection. Unsubmitted client drafts are hidden from the owner.

To approve, share the summary and have the named approver acknowledge unresolved details and enter a six-digit email code. Codes expire after ten minutes or five incorrect attempts. A fresh proposal invalidates the prior code. Approval is a project confirmation, not a legal signature. Locked versions retain the scope, approver, timestamp and acknowledgment. Use Request a change to revise the amount, scope or terms. A changed proposal needs fresh approval. Closing a project disables client access. Deleting a project cascades to its conversation and versions.

### Server configuration

Follow the account setup below and apply all migrations. Set SUPABASE_SERVICE_ROLE_KEY from the local Supabase service_role value in .env.local on the server only. Do not use this credential in a browser, commit it, or log it. The account routes continue using ordinary user-scoped sessions. The workflow route checks project ownership through RLS or a private link before calling a privileged transaction. The new tables are inaccessible to ordinary user and anonymous database roles. The workflow transaction stores the timeline as a versioned JSON document. A separate append-only application path inserts locked snapshots. Operators with database administration access still control the database.

For local approval mail, set SUPABASE_URL=http://127.0.0.1:54321 and APP_ORIGIN to the exact http://127.0.0.1 origin including the port. The server uses the local Mailpit API. Hosted delivery requires SMTP_URL and MAIL_FROM in addition to Supabase Auth email configuration. Use HTTPS, a trusted reverse proxy and production anti-abuse controls before public rollout. Do not expose the development inbox or local Supabase ports to untrusted networks.

### Phase 3 verification

The production build, 23 Vitest checks and five Edge tests passed locally. Use npm test, npm run build, then run npx playwright test with TEST_SUPABASE=1, port 3421 available and the local credentials and origin described below. The tests use separate client and owner sessions and check draft recovery, stale submissions, rejection, corrections, accepted facts, invalid codes, approval, link revocation, two locked demo versions and reset. Expiration and renewal use simulated time in unit tests. No production email, actual WhatsApp send or hosted Supabase deployment was tested.

## Phase 2 account setup

## Accounts and dashboard

This workspace includes the guest demo and an authenticated dashboard. The public Phase 1 deployment has not been changed. When Supabase settings are absent the app keeps the guest flow available and hides sign-in.

### Local setup

1. Install Node 22.14+, Docker Desktop and dependencies with `npm ci`. Start Docker and run `npx supabase start -x studio,storage-api,imgproxy,realtime,edge-runtime,logflare,vector,supavisor`. This applies the SQL migrations on a fresh local instance. For an existing instance run `npx supabase migration up --local`.
2. Copy .env.example to .env.local. Use the local API URL and publishable key from `npx supabase status`. Never use a service role or secret key. Set APP_ORIGIN to the exact browser origin without a trailing slash. The local configuration allows http://127.0.0.1:3000/api/account and http://127.0.0.1:3421/api/account as callbacks.
3. Run `npm run build` then `npm start -- -H 127.0.0.1 -p 3000`. Use 127.0.0.1 instead of localhost for the configured origin. Choose English or Hinglish and sign in with a fictional email. Open the local Mailpit inbox at http://127.0.0.1:54324 in the same browser profile and follow the link. Local mail stays in Mailpit. Keep the inbox private. Do not use real client records with this test stack.
4. Choose Dashboard → New project. Save the original request with one named client approver and independent client language. The request is immutable. Save edited output with Save changes. The dashboard provides team invites, acceptance, removal, comments, progress, JSON export, closing and permanent project deletion. Account settings include language and optional TOTP enrollment. An invitation does not send an email. Share the site address separately. The verified recipient signs in and accepts within seven days.

### Data and permissions

The Next.js account route uses Zod, same-origin JSON requests, Supabase PKCE, HTTP-only SameSite cookies, HTTPS secure cookies in hosted environments, verified users and user-scoped RLS. No admin key is needed. The preliminary schema keeps client details and immutable source text on projects and derives findings and open decisions using the guest analyzer. Developer edits stay separate. Project data is fetched together on refresh, so pagination will be needed for larger workspaces. Draft → Closed is the only transition available in this phase. Closing locks edits and removes pending invitations. Owners can still export, revoke access or delete. Team members can read, tick and comment. Only manually saved edits persist. Invitees must be comfortable receiving the full project including client email. Review access before sharing.

Projects remain until deletion. Comments, progress and memberships cascade with project deletion. Profiles and audit actions persist until the associated Auth user is deleted. Audit events omit content. The browser temporarily stores the selected sign-in language across tabs. Auth recovery, account-wide deletion, client deletion requests, production retention and email delivery configuration still need work before a public account launch.

### Verification and hosted prerequisites

Run `npm test` for 15 Vitest checks, including SQL policies in PGlite with simulated Auth identities. Build before running `npx playwright test`. For the additional two-account Edge test, use a local stack only, leave port 3421 free and set TEST_SUPABASE=1 and APP_ORIGIN=http://127.0.0.1:3421 with the local Supabase environment. The test creates disposable accounts and mail. Guest tests cover 360 px and desktop, including an unavailable review endpoint. The account test uses real local Supabase Auth, PostgREST, PostgreSQL and Mailpit. No hosted provider was used.

Hosted accounts require a dedicated Supabase project, reviewed migrations, confirmed emails, TOTP enabled, production SMTP, redirect allowlisting for the exact /api/account URL, rate limits and matching Vercel environment variables. Google OAuth is optional. Configure it in Supabase before setting ENABLE_GOOGLE=true. Google and external mail delivery have not been tested.

## Phase 1 guest demo

Use Node 22.14 or newer with npm. Run npm ci, npm run build and npm start. For development use npm run dev. No database or account is required. Try an example loads the English or Hinglish seed in app/en.ts or app/hg.ts.

## Design decisions

The guest workspace is transient. POST /api/review validates with Zod and uses the same deterministic TypeScript analyzer as the browser fallback. Guest requests normally go to the app server without being saved. Reloading or re-running the guest review discards edits. Original source sentences use stable one-based indices within a review. Whitespace between sentences is omitted in the reading view. Edit request retains the full input.

Rules match keywords and conservatively hold negations, relative dates and possible conflicts. Confirmed means a direct sentence matched local rules, not client approval. Check every finding. Keywords can miss context, vague terms and contradictions or match unrelated terms. Mixed clauses can be held together. Missing items cover twelve decisions. The first five open topics are prioritized for starting work and estimating cost. A stated overall completion test is reused across checklist entries. Edited briefs and checklists copy with a developer attribution. Questions are editable outgoing drafts. Interface language changes switch between separate in-memory drafts.

## Optional AI

Leave .env.example settings blank for local rules. For a compatible chat completions endpoint set the full HTTPS AI_URL, AI_MODEL, AI_PROVIDER display name and server-only AI_KEY in .env.local. Explicit opt-in sends masked sentences. Email and phone masking is incomplete. Length-preserving replacement keeps source offsets stable. The model only proposes categories with exact evidence. Zod and quote checks run before display, with one retry. Accepted suggestions remain unclear. There are no tools or actions available to the model. A process-local 40-call cutoff resets on cold start. Set a hard provider budget and shared rate limiting before exposing AI publicly. This preview leaves AI off.

## Phase 2 test history

The Phase 2 production build passed, all 15 Vitest checks passed and all three Edge tests passed. The authenticated run included two separate browser sessions, a stale save, a forbidden deletion, team revocation and TOTP enrollment. No live model credentials were available. No formal accessibility or security audit has been performed. CSP still permits inline scripts and eval. Additional languages, chat, images and payments remain future phases.
