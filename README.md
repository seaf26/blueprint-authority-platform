# Blueprint Authority

**English** · [العربية](README.ar.md)

**One project, one record.** Blueprint Authority runs a construction project from design through tender, contract, site work and payment to close-out, in one place. The owner, the design consultant and the contractor all work in the same record, and each person sees only what their role allows.

It is built for the Egyptian market. English and Arabic are equal: every page works in both, and Arabic pages run right to left.

## What it does

| Stage | What happens in the app |
|---|---|
| **Design** | Drawings are submitted, reviewed, commented on with pins, and approved. Transmittals are issued. |
| **Tender** | The owner builds a bill of quantities (BOQ), publishes a tender, bidders prequalify and submit sealed bids, a committee opens and compares them, and the award is made. |
| **Contract** | The contract, its BOQ, its programme (including Primavera P6 import) and its team are set up. |
| **Site** | Inspection requests, shop drawings, NCRs, RFIs, daily reports and site handover. Site staff can work on a phone, even without signal. |
| **Payments** | Interim payment certificates (IPC), variation orders, penalties and close-out. |

Around these: a rate library per company, team chat, an activity log, printed forms on company letterhead, and optional AI helpers (off unless a key is set).

## How it is built, in one paragraph

Two apps and a database. The **web app** (`apps/web`, Next.js) is what people see in the browser. The **API** (`apps/api`, Laravel) holds every rule and is the only thing that talks to the **MySQL** database. The web app never touches the database itself. The full picture, with a diagram, is in the guide below.

## Start here

**[docs/PROJECT-GUIDE.md](docs/PROJECT-GUIDE.md)** explains the project, its architecture, and how to set it up on your own computer step by step. It is written for people who are not developers, and it also covers loading the same data as the live site. Arabic: [docs/PROJECT-GUIDE.ar.md](docs/PROJECT-GUIDE.ar.md).

Other documents:

- [PRODUCT.md](PRODUCT.md): who uses the product and what it must do.
- [DESIGN.md](DESIGN.md): the look and feel.
- [docs/go-live-runbook.md](docs/go-live-runbook.md): how the live server is set up and updated.
- [docs/baseline/runbook.md](docs/baseline/runbook.md): the developer checks (tests, lint, type-check).
- `specs/`: one folder per feature, with what was agreed before it was built.
- `contracts/`: the written description of the API (OpenAPI) and its events.

## Folder map

```
apps/api      The API (Laravel, PHP 8.3). All business rules live here.
apps/web      The web app (Next.js, React, TypeScript). Pages, forms, EN + AR text.
contracts     The API described in writing (OpenAPI files, event schemas).
specs         One folder per feature: what was decided, the plan, the tasks.
deploy        Docker files and scripts for the live server.
docs          Guides and runbooks.
```

## Going live

Every push to the `main` branch is built and released to the live server automatically (see `.github/workflows/deploy.yml`). Work on a branch and merge to `main` only when the change should go live.

## Secrets

No passwords, keys or real data belong in this repository. Settings files (`.env`, `.env.local`, `deploy/.env.production`) stay on the machine that uses them and are ignored by Git.
