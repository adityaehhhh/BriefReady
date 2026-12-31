<div align="center">

# BriefReady

**MADE FOR CODE PULSE HACKATHON**

Turn a rough client message into a project brief both sides can approve.

[Open BriefReady](https://briefready-phase1-adityaehhhh.vercel.app) · [Try the two-sided demo](https://briefready-phase1-adityaehhhh.vercel.app/demo/live) · [Run locally](#run-locally)

</div>

> “We need a modern bakery website. Customers should be able to order online.”

Does *order online* mean a WhatsApp button or a cart with checkout? Those answers lead to different estimates. BriefReady shows the original wording, asks the client to clarify it, and records what both sides agreed to build.

[![Juniper Bakery demo showing the developer reviewing a round beside the client's mobile answer form](docs/images/live-demo.png)](https://briefready-phase1-adityaehhhh.vercel.app/demo/live)

## Try both roles in two minutes

Open the [Juniper Bakery demo](https://briefready-phase1-adityaehhhh.vercel.app/demo/live). No sign-in required. The two panels share the same fictional project.

1. **As the client**, open **What does this mean?** under the design question. Compare the two readings, choose one or write your own, then submit the round.
2. **As the developer**, review the reply. Return it with a reason to see the client’s next step, or accept it and prepare the proposal.
3. **On either side**, ask **Ask BriefReady** about “Round 1”. Open a citation to check the answer against the conversation.
4. **As the client**, review the proposal and use demo code `123456` when prompted. Check the timeline for the approved version.

The demo runs in memory. **Reset** starts over. It sends no email. To try your own wording first, open the [home page](https://briefready-phase1-adityaehhhh.vercel.app), paste a request or select **Try an example**, then choose **Review request**.

## Who uses BriefReady?

Built for freelancers, small agencies and student teams who receive project requests through chat or email, and for the people hiring them.

| User | How they interact | What they leave with |
| --- | --- | --- |
| Guest | Review a request, filter findings and select a source quote | A copyable brief, questions and a checklist |
| Developer or project owner | Sign in by email, create a project, name an approver and share a private link | Reviewed answers, an estimate and a versioned agreement |
| Invited teammate | Accept an invite, discuss tasks internally and mark progress | A shared view of what’s done and what’s pending |
| Client approver | Open the link without an account, answer in their language and verify sensitive actions by email | A record of the scope, price, exclusions and changes they approved |

## From request to approval

```mermaid
flowchart TD
    A[Original client message] --> B[Review confirmed, unclear and missing details]
    B --> C[Developer sends up to five questions]
    C --> D[Client replies through a private link]
    D --> E{Developer accepts reply?}
    E -->|Return with a reason| D
    E -->|Yes| F[Prepare scope, terms and price]
    F --> G{Client reviews proposal}
    G -->|Request changes| F
    G -->|Verify by email and approve| H[Lock approved version]
    H --> I[Propose a revision and compare prices]
    I --> G
```

### What changes after a reply?

For the bakery example, the client chooses WhatsApp ordering. Here’s how that decision can carry through the brief.

| Interaction | Example |
| --- | --- |
| **Source review** | Select the unclear item to highlight “order online” in the original request. |
| **Two-Readings** | A — send an order through WhatsApp. B — pay through a shopping cart. The client can also write another answer or say they’re unsure. |
| **Follow-up** | Pin a note to a screenshot and ask “Should each cake have its own order button?” |
| **Done when** | Tapping **Order** opens WhatsApp with the selected cake’s name in the message. |
| **Exclusion** | The first version excludes a cart and online checkout. |
| **Revision** | If the client later wants checkout, compare the updated price and scope with the locked version before approving again. |

### Working in a saved project

- **Dashboard** — save the original request, edit the brief, invite teammates, track tasks, export JSON and close completed projects.
- **Client rounds** — copy a private link or open an email or WhatsApp draft. The developer sends the message. Replace or revoke the link when access changes.
- **Ask BriefReady** — each side has separate project chat history. Rule-based answers cite request lines and replies. The assistant cannot edit scope or approve a proposal.
- **Languages** — choose the workspace and client languages independently. English, Hinglish, Hindi, Bengali, Gujarati, Tamil, Telugu and Japanese are available.
- **Approval history** — review deliverables, exclusions, price, terms and outstanding items. Email verification ties approval to a specific version.

### Razorpay test payments

A developer can request a test advance for the project. The client pays through Razorpay Checkout. Payment and scope approval are separate decisions.

```mermaid
sequenceDiagram
    participant C as Client
    participant B as BriefReady
    participant R as Razorpay Test Mode
    C->>B: Start test advance
    B->>R: Create order
    C->>R: Complete test checkout
    R-->>B: Signed checkout result via client
    R-->>B: Signed payment.captured webhook
    B->>B: Verify both before marking paid
    C->>B: Verify eligible refund request by email
    B->>R: Request full refund
    R-->>B: refund.processed webhook
    B-->>C: Show refunded status
```

Before confirmation, a client facing a scope change can request a full refund or apply the advance to a revision with the same amount and currency.

**Test mode only.** No real money moves. Leave the Razorpay variables empty to disable payments. See [payment setup](docs/implementation-notes.md#optional-test-advances) for webhook configuration and refund conditions.

## Tech stack

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Web app | Next.js 16 App Router, React 19, TypeScript | Guest review, dashboard, client views and server routes |
| Interface | Tailwind CSS 4, Lucide, IBM Plex Sans, Source Serif 4, Noto Sans | Responsive layouts, icons and multilingual typography |
| Analysis | TypeScript rules, Zod, optional AI endpoint | Classify request text and validate source evidence |
| Accounts and data | Supabase Auth, PostgreSQL, Row Level Security | Email sign-in, membership, project access and version history |
| Email and images | Nodemailer, Brevo SMTP, Sharp | Verification emails and screenshot processing |
| Payments | Razorpay Test Mode | Orders, signed events and full refunds |
| Testing and hosting | Vitest, PGlite, Playwright, Vercel | Unit tests, database checks, browser flows and deployment |

### Where access is checked

```mermaid
flowchart LR
    D[Developer or teammate] -->|Session| N[Next.js server routes]
    C[Client] -->|Private link| N
    N -->|User identity| A[Supabase Auth]
    N -->|User-scoped queries| P[(PostgreSQL with RLS)]
    N -->|Checked workflow actions| W[Server-only transactions]
    W --> P
    N -->|Verification codes| M[SMTP]
    N <-->|Orders and signed events| R[Razorpay test API]
```

Treat a client link as confidential. It opens the shared project conversation. Keep the Supabase service role, SMTP credentials and payment secrets on the server. Local request analysis and project chat work without an AI key. Optional external analysis requires opt-in.

## Run locally

Use Node.js 22.14+ and npm. Start with the guest review and live demo.

```sh
git clone https://github.com/adityaehhhh/BriefReady.git
cd BriefReady
npm ci
npm run dev -- -H 127.0.0.1 -p 3000
```

Open [the local demo](http://127.0.0.1:3000/demo/live).

### Enable saved projects and client approvals

1. Start Docker Desktop and run `npx supabase start`. For an existing local database, run `npx supabase migration up --local`.
2. Copy [.env.example](.env.example) to `.env.local`. Use `npx supabase status` to find the local API URL and keys.
3. Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and the server-only `SUPABASE_SERVICE_ROLE_KEY`. Set `APP_ORIGIN=http://127.0.0.1:3000`.
4. Restart the dev server. Sign in using a fictional email and open the link from [local Mailpit](http://127.0.0.1:54324) in the same browser profile.
5. Choose **Dashboard → New project**. Use a second browser profile for the client link to test both roles independently.

### Tests

| Command | Coverage |
| --- | --- |
| `npm test` | Vitest suite, including database checks |
| `npm run build` | Production configuration checks and Next.js build |
| `npx playwright install chromium` | Install the browser for UI tests |
| `npx playwright test` | Default browser suite after building |

For authenticated browser tests, configure the local stack and set `TEST_SUPABASE=1`. The [implementation notes](docs/implementation-notes.md) preserve phase-specific setup, verification steps and deployment history. See also [database migrations](supabase/migrations) and [test cases](tests).

## License

[package.json](package.json) declares **ISC**. This repository currently has no standalone LICENSE file.
