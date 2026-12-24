# Blueprint Authority

**English** · [العربية](README.ar.md)

**One project, one record.** Blueprint Authority runs a construction project from design through tender, contract, site work and payment to close-out, in one place. The owner, the design consultant and the contractor all work in the same record, and each person sees only what their role allows.

It is built for the Egyptian market. English and Arabic are equal: every page works in both, and Arabic pages run right to left.

https://github.com/user-attachments/assets/04ab2226-b66c-40fe-9891-6b72a9be29a9

## Agenda

Pick what you need and click it:

| If you want to | Go to |
|---|---|
| Understand what the project is and who uses it | [1. What the project is](#what) |
| Understand how it is built and its parts | [2. How it is built (architecture)](#architecture) |
| Just see it working, with nothing to install | [The easy way: try it on the live site](#try-live) |
| Run it on your own computer from zero | [3. Set it up on your own computer](#setup) |
| Work with the same data as the live site | [Same data as production](#production-data) |
| Start it again on another day | [Every day after that](#every-day) |
| Fix a problem you hit | [If something goes wrong](#problems) |
| Look up a technical word | [Word list](#words) |

**Every section, in order:**

- [1. What the project is](#what)
  - [The five stages](#stages)
- [2. How it is built (architecture)](#architecture)
  - [The big picture](#big-picture)
  - [The parts, one by one](#parts)
  - [Inside the API: modules](#modules)
  - [How permissions work](#permissions)
  - [A few rules the code follows](#rules)
  - [How a change reaches the live site](#release)
- [The easy way: try it on the live site (no setup)](#try-live)
- [3. Set it up on your own computer, step by step](#setup)
  - [Step 1: Install five programs (once)](#step-1)
  - [Step 2: Download the project](#step-2)
  - [Step 3: Start the database](#step-3)
  - [Step 4: Set up the API](#step-4)
  - [Step 5: Set up the web app](#step-5)
  - [Step 6: Create your first account](#step-6)
  - [Same data as production (optional)](#production-data)
  - [Every day after that](#every-day)
  - [Getting the latest version](#update)
  - [If something goes wrong](#problems)
  - [What is switched off on your computer](#switched-off)
- [4. Around the project](#around)
  - [Folder map](#folders)
  - [Secrets](#secrets)
  - [Other documents](#other)
- [Word list](#words)

---

<a id="what"></a>

## 1. What the project is

Blueprint Authority is a website that runs a construction project from the first drawing to the last payment.

Three kinds of company work on the same project:

- **The owner**: approves designs, runs tenders, signs contracts and approves payments.
- **The design consultant**: submits and reviews drawings, and inspects the work on site.
- **The contractor**: bids on tenders, builds, asks for inspections and claims payments.

Today these companies exchange files, letters and paper forms. In Blueprint Authority they all work in **one shared record**. Every drawing, decision, inspection and payment is kept once, with who did it and when. Each person sees only what their role on that project allows.

The app is made for Egypt. It works fully in **English and Arabic**. Office staff use it on a computer. Site staff use it on a phone, and it keeps working when the phone has no signal.

<a id="stages"></a>

### The five stages

| Stage | What people do |
|---|---|
| **Design** | Upload drawings, review them, add comments as pins on the drawing, approve them. |
| **Tender** | Build the bill of quantities (BOQ), publish the tender, check bidders' papers, receive sealed bids, open and compare them, award. |
| **Contract** | Set up the contract, its BOQ, its programme and the team. |
| **Site** | Inspection requests, shop drawings, NCRs (reports of bad work), RFIs (questions), daily reports. |
| **Payments** | Payment certificates, variation orders, penalties, close-out. |

---

<a id="architecture"></a>

## 2. How it is built (architecture)

<a id="big-picture"></a>

### The big picture

There are three main parts. Think of a restaurant:

- **The web app** is the dining room. It is what people see and click.
- **The API** is the kitchen. It does the real work and enforces every rule.
- **The database** is the storeroom. Only the kitchen goes in.

```mermaid
flowchart LR
    P["Person<br/>(browser or phone)"] --> W["Web app<br/>apps/web · Next.js"]
    W -->|"asks, on the person's behalf"| A["API<br/>apps/api · Laravel"]
    A --> D[("MySQL<br/>database")]
    A --> F["Uploaded files<br/>(private storage)"]
    A -.->|"live server only"| R["Redis<br/>(background jobs)"]
    A -.->|"optional"| X["Email · AI helper<br/>· drawing viewer"]
```

1. A person opens a page. The **web app** builds the page.
2. For any data, the web app asks the **API**. The browser never talks to the API directly, and it never holds the person's sign-in token. The web app keeps it on its own side. (Developers call this the "BFF" pattern: backend for frontend.)
3. The **API** checks who is asking and what they are allowed to do, then reads or writes the **database**.
4. Uploaded files (drawings, PDFs, photos) are kept in private storage. They are only served through the API after the same permission check.

<a id="parts"></a>

### The parts, one by one

| Part | Folder | Built with | Its job |
|---|---|---|---|
| Web app | `apps/web` | Next.js 16, React 19, TypeScript, Tailwind CSS | Pages, forms, English and Arabic text, the installable phone app, offline work on site. |
| API | `apps/api` | Laravel 13 on PHP 8.3 | Every business rule, permissions, saving and reading data, files, emails, scheduled jobs. |
| Database | (runs in Docker) | MySQL 8.4 | Where all records are kept. |
| Background jobs | (runs in Docker) | Redis | Used on the live server for queued work and live chat. Not needed on your own computer. |
| API description | `contracts` | OpenAPI | The API written down: every address, what it accepts, what it returns. |
| Feature notes | `specs` | Markdown | One folder per feature: what was agreed before it was built. |
| Live server files | `deploy` | Docker | How the live server is built, backed up and updated. |

<a id="modules"></a>

### Inside the API: modules

The API is one program, split into **modules**. Each module owns one area and its own database tables. They live in `apps/api/app/Modules`:

| Module | What it covers |
|---|---|
| `IdentityAccess` | Sign-in, companies, people, roles and permissions. |
| `Projects` | Projects, their settings and documents. |
| `Design` | Drawings, reviews, comments, transmittals. |
| `Tender` | BOQ sheets, tenders, prequalification, sealed bids, opening, comparison, award. |
| `Contracts` | Contracts, contract BOQ, programme, team chat. |
| `Site` | Inspection requests, shop drawings, NCRs, RFIs, daily reports, handover. |
| `Payments`, `Penalties` | Payment certificates, variation orders, penalties. |
| `CompanyRates` | Each company's library of work items and prices. |
| `CompanyPeople`, `Equipment`, `Stock` | Staff records, machines, stores. |
| `ProjectNotifications`, `BlockerHelp` | The bell, emails, and "why can't I do this?" help. |
| `ControlledEvidence` | Safe keeping of uploaded files. |
| `CompanySubscriptions` | Plans and billing state. |
| `Foundation` | Shared building blocks. |

<a id="permissions"></a>

### How permissions work

Nobody has access "to the app". A person is given a **role** in a **place**: a whole company, one project, one tender or one contract. For example, "Estimator on tender TND-001". The API checks this on every single request. The web app also hides links a person could not open.

<a id="rules"></a>

### A few rules the code follows

- **The API is the only judge.** The web app may hide a button, but the API always checks again.
- **History is never rewritten.** Important records (bids, deadlines, decisions) are added as new versions. Old ones are kept.
- **Times are stored in UTC** and shown in the project's time zone.
- **Both languages always.** Every text shown to a person exists in English and Arabic.
- **No secrets in the code.** Passwords and keys live in settings files on each machine, never in GitHub.

<a id="release"></a>

### How a change reaches the live site

```mermaid
flowchart LR
    C["Change pushed to<br/>main on GitHub"] --> G["GitHub Actions<br/>deploy.yml"]
    G --> S["Live server:<br/>build · back up ·<br/>update database · restart"]
```

Every push to `main` goes live by itself. Details are in [go-live-runbook.md](docs/go-live-runbook.md).

---

<a id="try-live"></a>

## The easy way: try it on the live site (no setup)

If you only want to see the system working, you do not need to install anything. It is easier to open the live (production) project:

1. Open **https://srv1821736.hstgr.cloud**. This server is used for development and testing, and everything on it is practice data, so you can try anything.
2. Sign in with one of the practice accounts. The accounts and their passwords are in [`test-plan.html`](https://github.com/seaf26/blueprint-authority-setup-data/blob/main/test-plan.html) in the setup-data repository. Download the file and open it in a browser.
3. If you want a ready scenario to follow, use [`5-minute-scenario.html`](https://github.com/seaf26/blueprint-authority-setup-data/blob/main/5-minute-scenario.html) from the same repository. It walks through one tender from start to finish, scene by scene, with what to click in each one.

**The scenario, only if you want to test it.** Open one browser window (a separate browser profile) for each account:

| Scene | Window | Side | Sign in as | What happens |
|---|---|---|---|---|
| 1 | 1 | Public | nobody (not signed in) | The public website and its 3D building. |
| 2 | 2 | Owner | Sanabel company admin, `admin@sanabel.example.test`<br>Password: `Bp-1Q8rjNJsE1UTZhPr` | Gives roles and names the tender committee (chair and member). |
| 3 | 3 | Owner | Sherif Ashour, `procurement@sanabel.example.test`<br>Password: `Bp-BXc4Kc5HPv91tbv2` | Builds the BOQ from the library, creates and publishes an invite-only tender, saves the committee. |
| 4 | 4 | Contractor | Tarek Shalaby Jr, `director@sahm.example.test`<br>Password: `Bp-GNS2tI4Ub81114R1` | Uploads the six company documents and sends them for review. |
| 5 | 5 | Contractor | Mahmoud Eid, `estimator@sahm.example.test`<br>Password: `Bp-4jM571IYlJqbmpZv` | Prices the BOQ from his company's library, seals and submits the bid. |
| 6 | 6 | Owner | Laila Saad, `chair@sanabel.example.test`<br>Password: `Bp-8pOO3TGyHl2weut0` | Opens an earlier tender: prices side by side and the AI price review. |
| 7 | 7 | Contractor | Omar Zaki, `siteeng@sahm.example.test`<br>Password: `Bp-v263RCX4U33Uvg0a` | Sends an inspection request from site. |
| 8 | 8 | Owner | Adel Kamel (CEO), `ceo@sanabel.example.test`<br>Password: `Bp-70QccaZlt70qf6NW` | Opens the project's Design page and views the drawing `ZH-A-101` (Ground floor plan). An extra scene, not in the 5-minute recording. |

The scenario says the files to upload are "in the Blueprint Authority folder on the Desktop". For you they are in the [`scenario-files`](https://github.com/seaf26/blueprint-authority-setup-data/tree/main/scenario-files) folder of the setup-data repository.

Good to know: the scenario was written as a script for a 5-minute recording, so it also has lines to read aloud; you can ignore them. The tender in it has real deadlines minutes apart, so scenes 3 to 5 must be done in order and without long breaks. Scenes 1, 6, 7 and 8 can be tried on their own at any time.

---

<a id="setup"></a>

## 3. Set it up on your own computer, step by step

At the end you will have the whole app running on your computer, at `http://localhost:3000`, with your own practice database. It starts empty; to load **the same data as the live site**, also follow [Same data as production](#production-data). Nothing you do here can touch the live site.

**Time:** about 45 to 60 minutes the first time, mostly waiting for downloads.

**You will use a terminal.** A terminal is a window where you type a command and press Enter. On Windows open **PowerShell** (press Start, type `PowerShell`). On a Mac open **Terminal**. You can copy each command from this page and paste it.

> **Honest note.** The empty-database steps were tested on Linux (Ubuntu) on 24 December 2026. Loading a production backup the same way was done on Linux on 22 December 2026. The Windows and Mac steps use the same commands, but they have not been run from start to finish on a clean Windows or Mac machine. If a step fails, see [If something goes wrong](#problems).

<a id="step-1"></a>

### Step 1: Install five programs (once)

Install these in order. Accept the default choices in each installer.

| # | Program | What it is for | Where to get it |
|---|---|---|---|
| 1 | **Git** | Downloads the project. | https://git-scm.com/downloads |
| 2 | **Docker Desktop** | Runs the database for you. | https://www.docker.com/products/docker-desktop |
| 3 | **Laravel Herd** (free version) | Gives you PHP 8.3 and Composer, which the API needs. | https://herd.laravel.com |
| 4 | **Node.js 22** (the "LTS" button) | Runs the web app. | https://nodejs.org |
| 5 | **Visual Studio Code** (optional) | An easy way to open and edit the settings files. | https://code.visualstudio.com |

After installing, **restart your computer**, then start **Docker Desktop** and wait until it says it is running.

Check that everything is there. Open a terminal and run these one at a time. Each should print a version number, not an error:

```
git --version
```
```
docker --version
```
```
php --version
```
```
composer --version
```
```
node --version
```

`php` should show 8.3 or later. `node` should show 22 or later.

<a id="step-2"></a>

### Step 2: Download the project

Pick a folder for it, for example Documents. In the terminal:

```
cd Documents
```
```
git clone https://github.com/seaf26/blueprint-authority-platform.git
```
```
cd blueprint-authority-platform
```

If GitHub asks you to sign in, use an account that has been given access to the project.

**From now on, "the project folder" means this `blueprint-authority-platform` folder.**

<a id="step-3"></a>

### Step 3: Start the database

In the project folder:

```
docker compose -p blueprint-foundation -f docker-compose.foundation.yml up -d mysql
```

The first time, this downloads MySQL and takes a few minutes. It creates an empty database named `blueprint_authority_test` that listens on port `33306`.

<a id="step-4"></a>

### Step 4: Set up the API

Go into the API folder:

```
cd apps/api
```

**4a. Download what the API needs:**

```
composer install
```

**4b. Create the API settings file.** In the `apps/api` folder there is a file named `.env.example`. Make a copy of it in the same folder and name the copy `.env` (just `.env`, nothing before the dot).

**4c. Edit `.env`.** Open it in Visual Studio Code or Notepad. Find each of these lines and change it to match:

```
APP_URL=http://127.0.0.1:8000
DB_PORT=33306
DB_DATABASE=blueprint_authority_test
SESSION_DRIVER=file
QUEUE_CONNECTION=sync
CACHE_STORE=file
```

Then add these two lines at the very end of the file:

```
WEB_APP_URL=http://localhost:3000
IDENTITY_ACCESS_BFF_SHARED_SECRET=
```

**4d. Make two secret values.** Run this command **twice**. Each time it prints a long random text:

```
php -r "echo base64_encode(random_bytes(32)), PHP_EOL;"
```

- Paste the **first** text after `IDENTITY_ACCESS_BFF_SHARED_SECRET=` in `.env`. Also keep it in a note; you need it again in Step 5.
- Paste the **second** text after `TENDER_FINANCIAL_ENVELOPE_KEY=` in `.env`. (This key locks bidders' prices. Without it, sealing a bid fails.)

Save the file.

**4e. Create the app key:**

```
php artisan key:generate
```

**4f. Create the database tables.** This takes two to five minutes:

```
php artisan migrate
```

Every line should end with `DONE`.

**4g. Create the sign-in keys:**

```
php artisan passport:keys
```

**4h. Create the web app's sign-in client:**

```
php artisan passport:client --password --name="Blueprint web app"
```

It prints a **Client ID** and a **Client Secret**. Copy both into your note now. The secret is shown only once.

**4i. Start the API:**

```
php artisan serve
```

It says `Server running on [http://127.0.0.1:8000]`. **Leave this terminal window open.** The API stops when you close it.

To check it, open `http://127.0.0.1:8000/api/v1/health` in your browser. You should see a short text containing `"status":"ok"`.

<a id="step-5"></a>

### Step 5: Set up the web app

Open a **second** terminal window (keep the first one running). Go to the web app folder inside the project folder:

```
cd Documents/blueprint-authority-platform/apps/web
```

**5a. Download what the web app needs** (a few minutes):

```
npm ci
```

**5b. Create the web settings file.** In the `apps/web` folder, create a new file named `.env.local` and put these five lines in it. Fill in the three values from your note:

```
IDENTITY_API_BASE_URL=http://127.0.0.1:8000
IDENTITY_ACCESS_BFF_SHARED_SECRET=<the first random text from step 4d>
PASSPORT_BFF_CLIENT_ID=<the Client ID from step 4h>
PASSPORT_BFF_CLIENT_SECRET=<the Client Secret from step 4h>
PASSPORT_BFF_REDIRECT_URI=http://localhost:3000/api/auth/callback
```

`IDENTITY_ACCESS_BFF_SHARED_SECRET` must be **exactly the same** in `apps/api/.env` and `apps/web/.env.local`. It is how the two apps recognise each other.

**5c. Start the web app:**

```
npm run dev
```

When it says `Ready`, open **http://localhost:3000** in your browser. You should see the Blueprint Authority home page. **Leave this terminal open too.**

<a id="step-6"></a>

### Step 6: Create your first account

A new database has no accounts. The first one is the **platform administrator**, created by invitation.

Open a **third** terminal window, go to `apps/api`, and run this with your own email and name:

```
cd Documents/blueprint-authority-platform/apps/api
```
```
php artisan identity-access:bootstrap-platform-admin you@example.com --name="Your Name"
```

On your computer no real email is sent. The invitation is written to a file instead:

1. Open the file `apps/api/storage/logs/laravel.log`.
2. Go to the end and find the link that contains `/auth/v2/set-password?token=`.
3. Copy the whole link into your browser.
4. Choose a password.
5. Sign in at **http://localhost:3000/auth/v2/login**.

You are now the platform administrator. From here you create companies (an owner, a consultant, a contractor), and each company's administrator invites its own people. Every invitation on your computer appears in the same `laravel.log` file.

<a id="production-data"></a>

### Same data as production (optional)

Steps 1 to 6 give you an **empty** practice database. If you should work with **the same projects, tenders, accounts and files as the live site**, follow this section as well. It tells you what to do differently in each step.

**The quick way:** the data package is kept in a separate repository, `seaf26/blueprint-authority-setup-data`, with ready-made settings files, so the AI helpers and the AutoCAD drawing viewer work too. If the owner has given you access to it, open https://github.com/seaf26/blueprint-authority-setup-data and follow the steps in its README instead of the rest of this section. That repository also has `test-plan.html`: the test plan (in Arabic) with the practice accounts and their passwords, and step-by-step tests to follow.

**The secret keys (the `production.env` file).** Saif Jamil sent you a file called `production.env` on WhatsApp, to the number 01551183965. It is a copy of the live server's `.env` file and holds all the secret keys. The keys for the AI helpers and the AutoCAD drawing viewer are not kept in GitHub, so this file is where you get them.

**Do not use it as your whole `.env`.** It is written for the live server, and several of its lines are wrong on your own computer:

- **Database:** it points to the live server's database address and password. Yours is at a different address with no password, so nothing would load.
- **Redis:** it tells the app to use Redis for sessions, cache and background jobs. You do not have Redis running, so the app would stop with errors.
- **Website address:** it says the site is at `https://srv1821736.hstgr.cloud`, so links and sign-in would send you to the live site instead of `localhost`.
- **Sign-in:** it only allows sign-in over HTTPS. Your copy runs on plain `http://localhost`, so you would not stay signed in.
- **Real emails:** it has the real mailbox switched on, so any invitation or notification you trigger while testing would go out as a real email.

**What to do with it:**

1. Use the ready-made `api.env` from the setup-data repository as your `apps/api/.env` (it is already set for your computer).
2. Open `production.env` in Notepad or Visual Studio Code and find these four lines: `ANTHROPIC_API_KEY`, `AUTODESK_CLIENT_ID`, `AUTODESK_CLIENT_SECRET` and `AUTODESK_BUCKET`.
3. In `apps/api/.env`, replace the four lines with the same names by those four lines.
4. In `apps/api/.env`, also set `SITE_ASSISTANT_ENABLED=true` and `AUTODESK_VIEWER_ENABLED=true`.
5. Save, then stop `php artisan serve` with `Ctrl + C` and start it again.

Keep `production.env` private: do not forward it, and never put it in GitHub.

**First, get the data package from the project owner.** It is never on GitHub. The owner sends it to you privately. It contains:

| Item | What it is |
|---|---|
| `database.sql.gz` | A copy of the live database. |
| The storage archive (`uploaded-files-storage.tar.gz` or `storage.tar.gz`) | The uploaded files (drawings, PDFs, photos) and the sign-in keys. |
| Two keys, as text: `APP_KEY` and `TENDER_FINANCIAL_ENVELOPE_KEY` | They unlock the encrypted parts of the data, such as bidders' prices. |

> **Treat the package like the live site itself.** It holds every record and every account. Keep it on your computer only, do not forward it, and never put it in the project folder, in GitHub or in a chat group. Delete it when you no longer need it.

Put the two files in a folder outside the project, for example `Documents/blueprint-data`.

**What changes in each step:**

**After Step 3 (database started), load the live data.** In the project folder, run these three commands. Change the path in the first one to where your file is:

```
docker compose -p blueprint-foundation -f docker-compose.foundation.yml cp ../blueprint-data/database.sql.gz mysql:/tmp/database.sql.gz
```
```
docker compose -p blueprint-foundation -f docker-compose.foundation.yml exec mysql mysql -uroot -e "CREATE DATABASE IF NOT EXISTS blueprint_authority CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
```
```
docker compose -p blueprint-foundation -f docker-compose.foundation.yml exec mysql sh -c "gunzip -c /tmp/database.sql.gz | mysql -uroot --default-character-set=utf8mb4 blueprint_authority"
```

The last one takes a minute or two and prints nothing when it works.

**In step 4c**, use this database name instead:

```
DB_DATABASE=blueprint_authority
```

**In step 4d**, still make the first random text for `IDENTITY_ACCESS_BFF_SHARED_SECRET`. But for `TENDER_FINANCIAL_ENVELOPE_KEY`, paste **the key the owner gave you**, not a new one.

**Instead of step 4e**, do not run `key:generate`. Paste the owner's `APP_KEY` after `APP_KEY=` in `.env`.

**Step 4f stays.** Run `php artisan migrate`. It only adds whatever is newer in the code than in the backup, and keeps the data.

**Instead of step 4g**, do not run `passport:keys`. Unpack the storage archive into the API's `storage` folder. From `apps/api`:

```
tar -xzf ../../../blueprint-data/uploaded-files-storage.tar.gz -C storage
```

(Use the real name and place of your archive.) This brings the uploaded files and the sign-in keys.

**Step 4h stays.** Create a new sign-in client for your computer, as written.

**Skip Step 6.** The accounts are already in the data. Sign in at http://localhost:3000/auth/v2/login with an account from the live site and its usual password. Ask the owner which account to use.

**Good to know:**

- Your copy is a snapshot. It does not follow the live site afterwards, and nothing you do in it reaches the live site.
- To refresh it later, ask for a new package, delete the local database (last row of the table below), and repeat this section.
- If you were not given the two keys, the app still runs, but sealed bids, saved bid prices and staff papers cannot be opened.
- Emails are still not sent from your computer. They go to `laravel.log`.

<a id="every-day"></a>

### Every day after that

You only do Steps 1 to 6 once. To start the app again later:

1. Start **Docker Desktop** and wait until it is running.
2. Terminal 1, in the project folder:
   ```
   docker compose -p blueprint-foundation -f docker-compose.foundation.yml up -d mysql
   ```
3. Terminal 1, then:
   ```
   cd apps/api
   ```
   ```
   php artisan serve
   ```
4. Terminal 2, in `apps/web`:
   ```
   npm run dev
   ```
5. Open http://localhost:3000.

To stop, press `Ctrl + C` in each terminal. Your data stays in the database for next time.

<a id="update"></a>

### Getting the latest version

When the project has changed on GitHub, stop both apps (`Ctrl + C`), then in the project folder:

```
git pull
```
```
cd apps/api
```
```
composer install
```
```
php artisan migrate
```
```
cd ../web
```
```
npm ci
```

Then start both apps again.

<a id="problems"></a>

### If something goes wrong

| What you see | What to do |
|---|---|
| `php`, `composer`, `node` or `git` "is not recognized" | The program is not installed, or the computer was not restarted after installing. Restart and try again. |
| `Cannot connect to the Docker daemon` | Docker Desktop is not running. Start it and wait. |
| `SQLSTATE[HY000] [2002] Connection refused` during `migrate` | The database is not running (repeat Step 3), or `DB_PORT` in `.env` is not `33306`. |
| `Class "Redis" not found` | One of `SESSION_DRIVER`, `QUEUE_CONNECTION` or `CACHE_STORE` in `.env` was not changed in step 4c. |
| `The user specified as a definer does not exist` (only with production data) | The backup was made by a database user your computer does not have. Ask a developer or the owner for a package made as `root`. |
| The web page shows an error right after sign-in | Check `.env.local`: the shared secret must match `.env` exactly, and the Client ID and Secret must be the ones from step 4h. Restart `npm run dev` after any change. |
| "Port 3000 is already in use" or "port 8000 is already in use" | Another program uses that port. Close the old terminal window that still runs the app, or restart the computer. |
| You changed `.env` and nothing happened | Stop `php artisan serve` with `Ctrl + C` and start it again. |
| Sealing a bid fails | `TENDER_FINANCIAL_ENVELOPE_KEY` is empty in `.env` (step 4d). |
| You lost the Client Secret | Run step 4h again and put the new ID and secret in `.env.local`. |
| You want to start again with an empty database | In the project folder run `docker compose -p blueprint-foundation -f docker-compose.foundation.yml down -v`, then repeat Step 3 and steps 4f, 4h and 6. **This deletes all your local practice data.** |

<a id="switched-off"></a>

### What is switched off on your computer

These need outside services and a key, so they are off until someone sets them up in `.env`:

- **Real email.** Emails are written to `laravel.log` instead.
- **AI helpers** (needs `ANTHROPIC_API_KEY` and `SITE_ASSISTANT_ENABLED=true`).
- **The AutoCAD drawing viewer** (needs Autodesk keys). PDFs and images still open.
- **Instant team chat.** Chat works, but new messages appear after a refresh.

---

<a id="around"></a>

## 4. Around the project

<a id="folders"></a>

### Folder map

```
apps/api      The API (Laravel, PHP 8.3). All business rules live here.
apps/web      The web app (Next.js, React, TypeScript). Pages, forms, EN + AR text.
contracts     The API described in writing (OpenAPI files, event schemas).
specs         One folder per feature: what was decided, the plan, the tasks.
deploy        Docker files and scripts for the live server.
docs          Guides and runbooks.
```

<a id="secrets"></a>

### Secrets

No passwords, keys or real data belong in this repository. Settings files (`.env`, `.env.local`, `deploy/.env.production`) stay on the machine that uses them and are ignored by Git.

<a id="other"></a>

### Other documents

- [PRODUCT.md](PRODUCT.md): who uses the product and what it must do.
- [DESIGN.md](DESIGN.md): the look and feel.
- [docs/go-live-runbook.md](docs/go-live-runbook.md): how the live server is set up and updated.
- [docs/baseline/runbook.md](docs/baseline/runbook.md): the developer checks (tests, lint, type-check).
- `specs/`: one folder per feature, with what was agreed before it was built.
- `contracts/`: the written description of the API (OpenAPI) and its events.

---

<a id="words"></a>

## Word list

| Word | Meaning |
|---|---|
| **API** | The program that holds the rules and the data. The web app asks it for everything. |
| **BOQ** | Bill of quantities: the priced list of work items. |
| **Database** | Where all records are stored. Here it is MySQL. |
| **Docker** | A program that runs other programs (here, the database) in a sealed box, so you do not have to install them yourself. |
| **`.env` file** | A settings file that stays on one machine. It holds addresses and secret keys. |
| **Git / GitHub** | Git keeps the history of the code. GitHub is the website where the project is stored. |
| **localhost** | Your own computer. `http://localhost:3000` is a site only you can open. |
| **Migration** | A step that creates or changes database tables. `php artisan migrate` runs all of them. |
| **NCR** | Non-conformance report: a record that some work was not done correctly. |
| **Port** | A numbered door on your computer. The web app uses 3000, the API 8000, the database 33306. |
| **RFI** | Request for information: a question from site to the consultant. |
| **Terminal** | The window where you type commands. |
