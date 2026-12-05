# Go-live runbook

How to put Blueprint Authority on a production server for the first time, and
how to release updates after that. Written so the owner can follow what is
happening; the commands are for whoever runs the server.

Nothing in this repository has been deployed. No hosting provider, email
provider or domain has been chosen yet; those are owner decisions (section 1).

Files this runbook uses:

| File | What it is |
|---|---|
| `deploy/docker-compose.production.yml` | The whole system: API, web app, MySQL 8.4, Redis, queue worker, scheduler |
| `deploy/api/Dockerfile`, `deploy/web/Dockerfile` | How the two app images are built |
| `deploy/.env.production.example` | Every setting, with secrets and open decisions marked |
| `deploy/backup/` | Backup and restore scripts, schedule, restore test |
| `deploy/monitoring.md` | Health checks, logs, what to alert on |

---

## 1. Owner decisions still needed

Each has a safe default, so work can continue, but the item marked **blocks
go-live** must be decided before real users sign in.

| # | Decision | Safe default until decided | Blocks go-live? |
|---|---|---|---|
| 1 | **Domain names** for the web app and the API (for example `app.<domain>` and `api.<domain>`) | none | **Yes** |
| 2 | **Where it runs**: which server or hosting company, and what provides HTTPS in front of it (the host's load balancer, or a reverse proxy on the server) | none | **Yes** |
| 3 | **How long a sign-in lasts** (`IDENTITY_ACCESS_ACCESS_TOKEN_TTL_MINUTES` and `..._REFRESH_TOKEN_TTL_MINUTES`). The API deliberately refuses to work in production until both are set. Local testing uses 15 and 120 minutes. | API will not start serving | **Yes** |
| 4 | **Email provider** and the sender address (smtp, Postmark, Resend or Amazon SES are already supported) | `MAIL_MAILER=log`: no email is sent; invitation links appear in the server log only | Yes, for inviting anyone other than the first administrator |
| 5 | **Off-site backup location** (somewhere other than the server) | backups stay on the server only | Strongly advised |
| 6 | **Backup frequency and how long to keep copies** | daily at 02:15 UTC, 14 days kept on the server | No |
| 7 | **Who receives alerts**, and which uptime / log service to use | none; checks are done by hand (`deploy/monitoring.md`) | Strongly advised |
| 8 | **Autodesk drawing viewer** on or off (needs an Autodesk account) | off: nothing is sent to Autodesk | No |
| 9 | **Paymob** subscription payments (comes later) | off: Paymob callbacks are refused | No |
| 10 | **Subscription grace days** after a paid period ends | none: changes stop exactly when the period ends | No |
| 11 | **Dependency security updates** (Next.js and Laravel advisories; another work stream is preparing these) | current versions | Yes, apply before go-live |

---

## 2. Before you start

- A Linux server (64-bit, Ubuntu 24.04 or Debian 12 are fine) with Docker
  Engine and the Docker Compose plugin. As a starting size: 2–4 CPUs, 8 GB
  memory, and enough disk for the database, evidence files **and** at least
  two weeks of backups.
- The two domain names pointing at the server (or at its load balancer).
- HTTPS for both names. The containers only listen on `127.0.0.1`; the HTTPS
  front door forwards:
  - `https://<web domain>` → `127.0.0.1:3000`
  - `https://<api domain>` → `127.0.0.1:8080`

  It must pass the original `Host` header and set `X-Forwarded-Proto: https`.
  Allow request bodies up to 64 MB (evidence uploads are up to 25 MB).
- A password manager (or secret store) to hold the secrets created in step 3.
- The release to deploy: a reviewed commit, with the API test suite passing
  on Linux (see the checklist in section 6).

All commands below run from the repository folder on the server. To keep them
short:

```sh
alias bp='docker compose --env-file deploy/.env.production -f deploy/docker-compose.production.yml'
```

---

## 3. First deployment, step by step

### Step 1 — Get the code

```sh
sudo mkdir -p /opt/blueprint-authority-platform && sudo chown "$USER" /opt/blueprint-authority-platform
git clone <repository address> /opt/blueprint-authority-platform
cd /opt/blueprint-authority-platform
git checkout <reviewed commit>
```

### Step 2 — Create the settings file

```sh
cp deploy/.env.production.example deploy/.env.production
chmod 600 deploy/.env.production
```

Fill in every line marked `[SET]`, the domain lines, and the owner decisions
that have been made. Set `RELEASE_TAG` to the commit (`git rev-parse --short HEAD`).

### Step 3 — Create the secrets

Run each command once, paste the result into `deploy/.env.production`, and
save a copy in the password manager. Never put them in the repository, chat
or email.

| Setting | Command |
|---|---|
| `APP_KEY` | `echo "base64:$(openssl rand -base64 32)"` |
| `DB_PASSWORD` | `openssl rand -hex 24` |
| `MYSQL_ROOT_PASSWORD` | `openssl rand -hex 24` |
| `REDIS_PASSWORD` | `openssl rand -hex 24` |
| `IDENTITY_ACCESS_BFF_SHARED_SECRET` | `openssl rand -hex 32` |
| `TENDER_FINANCIAL_ENVELOPE_KEY` | `openssl rand -base64 32` |

`APP_KEY` and `TENDER_FINANCIAL_ENVELOPE_KEY` must never be lost or changed
casually: data encrypted with them cannot be read without them, and backups do
not contain them.

### Step 4 — Build the images

```sh
bp build
```

The web image build downloads fonts from Google, so the server needs internet
access while building. To build elsewhere and copy the images over, use
`docker save` / `docker load` with the same `RELEASE_TAG`.

### Step 5 — Start the database and create the tables

```sh
bp up -d --wait mysql redis
bp run --rm --user www-data api php artisan migrate --force
```

Migrations never run automatically; this step is always done on purpose.

### Step 6 — Create the sign-in signing keys

```sh
bp run --rm --user www-data api php artisan passport:keys
```

This writes two key files onto the `private-storage` volume. It refuses to
overwrite existing keys; never add `--force` on a live system (it signs
everyone out and breaks existing tokens). The keys are included in backups.

### Step 7 — Create the web app's sign-in client

```sh
bp run --rm --user www-data api php artisan passport:client --password --name="Blueprint web app"
```

It prints a client ID and a client secret. Put them in
`PASSPORT_BFF_CLIENT_ID` and `PASSPORT_BFF_CLIENT_SECRET`, set
`PASSPORT_BFF_REDIRECT_URI` to `<WEB_APP_URL>/api/auth/callback`, and store the
secret in the password manager.

(The web app signs in server-to-server with this client. If the browser-based
`/api/auth/authorize` sign-in is ever switched on, `IDENTITY_API_BASE_URL` must
become the public API address and the client must also allow the
authorization-code grant with that redirect address; ask a developer.)

### Step 8 — Start everything

```sh
bp up -d --wait
bp ps
```

All six services should show `healthy`. Then check from outside:

```sh
curl -fsS https://<api domain>/api/v1/health    # {"data":{...,"status":"ok"}}
curl -fsSI https://<web domain>/                 # HTTP/2 200
```

### Step 9 — Create the platform administrator

The first account is created by invitation. Use the real email address of the
person who will run the platform:

```sh
bp exec --user www-data api php artisan identity-access:bootstrap-platform-admin \
  <administrator email> --name="<their name>"
```

- With an email provider set up, they receive an email with a link.
- While `MAIL_MAILER=log`, nothing is emailed. Find the link in the log and
  hand it to them privately (it is a one-time link, valid for
  `IDENTITY_ACCESS_INVITATION_TTL_HOURS`):
  `bp logs api | grep -i invitation`

They open the link, choose their own password, and sign in. From there the
first-release onboarding applies: the platform administrator creates each
company, and each company administrator invites colleagues.

### Step 10 — Turn on backups

```sh
sudo mkdir -p /var/backups/blueprint && sudo chmod 700 /var/backups/blueprint
sudo deploy/backup/backup.sh                       # first backup, by hand
sudo cp deploy/backup/blueprint-backup.cron /etc/cron.d/blueprint-backup
sudo nano /etc/cron.d/blueprint-backup            # check the repository path
```

Then do the restore test in `deploy/backup/restore-test.md` once. Do not
invite real users until it has passed.

### Step 11 — Turn on monitoring

Set up at least the "page someone now" alerts in `deploy/monitoring.md`:
an uptime check on both HTTPS addresses, disk space, and the daily backup
check.

---

## 4. Releasing an update

1. Read the release notes for new settings (compare
   `deploy/.env.production.example` with your `deploy/.env.production`).
2. Take a backup: `sudo deploy/backup/backup.sh`.
3. Get the new code: `git fetch && git checkout <reviewed commit>`, and set
   `RELEASE_TAG` to the new commit.
4. Build: `bp build`.
5. If the release has database changes, put the site in maintenance mode and
   migrate:
   ```sh
   bp exec --user www-data api php artisan down
   bp run --rm --user www-data api php artisan migrate --force
   ```
6. Start the new version: `bp up -d --wait`, then
   `bp exec --user www-data api php artisan up` if step 5 was used.
7. Check `bp ps` and the two health addresses.

**Going back.** Set `RELEASE_TAG` to the previous commit and run
`bp up -d --wait` (the previous images are still on the server). If the
failed release changed the database, restore the backup from step 2 with
`deploy/backup/restore.sh`; database changes are not undone automatically.

---

## 5. Day-to-day

| Task | Command |
|---|---|
| See what is running | `bp ps` |
| Read logs | `bp logs --since 1h api` (see `deploy/monitoring.md`) |
| Restart one part | `bp restart web` |
| Retry failed background jobs | `bp exec --user www-data api php artisan queue:retry all` |
| Monthly restore test | `deploy/backup/restore-test.md` |

---

## 6. Pre-launch checklist

Tick every line before real users are invited.

**Decisions and accounts**
- [ ] Owner decisions 1–4 and 11 in section 1 are made, and recorded.
- [ ] Email provider is set up and a test invitation reached a mailbox
      (domain sender records such as SPF/DKIM set as the provider instructs).

**Code and images**
- [ ] The release commit has been reviewed; security updates are applied.
- [ ] The API feature test suite passes on Linux (it has never been fully
      green on the Windows development PC; that run is still outstanding).
- [ ] Web checks pass: tests, lint, typecheck, build.
- [ ] Both images build on the server (or a Linux build machine).
- [ ] Base images are pinned to exact digests (`image@sha256:…`) in both
      Dockerfiles and the compose file.

**Settings**
- [ ] `APP_ENV=production`, `APP_DEBUG=false`, `DB_TIMEZONE=+00:00`.
- [ ] Every `[SECRET]` value is set, unique, and saved in the password manager.
- [ ] `deploy/.env.production` is `chmod 600` and is not in git
      (`git status` shows nothing for it).
- [ ] Sign-in lengths are set (decision 3).
- [ ] `TENDER_FINANCIAL_ENVELOPE_KEY` is set and stored safely away from backups.
- [ ] Autodesk and Paymob are off unless the owner has decided otherwise.

**Running system**
- [ ] `bp ps` shows all six services healthy.
- [ ] `https://<api domain>/api/v1/health` answers `ok`; `http://` is
      redirected to `https://` or refused.
- [ ] Ports 3000, 8080, 3306 and 6379 are not reachable from the internet
      (test from another machine).
- [ ] Sign-in, sign-out and session refresh work through the real HTTPS
      address (this exercises the web app's origin check behind the HTTPS
      front door).
- [ ] An invitation link opens the web app on the real domain.
- [ ] A file upload of about 20 MB works (evidence upload size through the
      front door).
- [ ] Scheduler is working: `bp logs --since 5m scheduler` shows the overdue
      scan and outbox relay every minute.
- [ ] Queue is working: the test invitation email (or its log line) appeared.
- [ ] Platform administrator account exists and can sign in.
- [ ] No local preview settings are present (`LOCAL_PREVIEW_LOGIN_*`,
      `SITE_PREVIEW_PASSWORD`) and no preview seed command has been run.

**Safety net**
- [ ] First backup made; scheduled backup installed and seen to run once.
- [ ] Restore test passed and recorded (`deploy/backup/restore-test.md`).
- [ ] Off-site backup copy works, or the owner has accepted server-only
      backups for now.
- [ ] "Page someone now" alerts are set up and someone receives them.

---

## 7. Known limits of this setup

- **Not tested on Docker yet.** Docker is not installed on the development
  PC, so the images have not been built and the compose file has not been run.
  The first build on a Linux machine is part of the checklist above.
- **One server.** Everything runs on one machine. If it is lost, recovery is
  from the off-site backup onto a new server (same steps as above, then
  `deploy/backup/restore.sh`).
- **Run one scheduler.** If the API is ever spread over several servers, only
  one of them may run the `scheduler` service.
- **HTTPS header trust.** The API container believes the
  `X-Forwarded-Proto` header. That is safe only because its port is bound to
  `127.0.0.1` behind the front door; do not publish port 8080 directly.
