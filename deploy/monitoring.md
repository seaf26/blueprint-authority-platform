# Monitoring and alerts

What to watch on the production server, and when someone should be woken up.
No monitoring service is chosen here; any uptime checker plus log alerts can
do this. The checks below work from the server itself with plain commands.

Shorthand used on this page (run from the repository folder on the server):

```sh
alias bp='docker compose --env-file deploy/.env.production -f deploy/docker-compose.production.yml'
```

## Health checks that already exist

| Check | Where | Healthy answer | What it proves |
|---|---|---|---|
| API health | `GET https://<api domain>/api/v1/health` | `200` `{"data":{"service":"blueprint-authority-api","status":"ok"}}` | PHP runs and the database answers. `503` with `"unavailable"` means the database is unreachable. |
| Laravel ping | `GET https://<api domain>/up` | `200` | PHP runs (does not check the database). |
| Web app | `GET https://<web domain>/` | `200` | The Next.js server runs. |
| Container health | `bp ps` | every service `healthy` | Docker's own checks: API health URL, web page, and for the queue worker and scheduler a database + Redis check (`deploy/api/healthcheck-deps.php`). |

Docker restarts a container that stops (`restart: unless-stopped`). It does
**not** restart a container that is running but unhealthy, so alerts matter.

## Logs

All services write to their container output; Docker keeps 5 × 20 MB per
container (`json-file` driver, set in the compose file).

```sh
bp logs --since 1h api          # nginx access lines + Laravel log (JSON)
bp logs --since 1h queue        # queued jobs (emails, drawing conversion)
bp logs --since 1h scheduler    # every-minute overdue scan and outbox relay
bp logs --since 1h web
bp logs --since 1h mysql redis
```

Laravel log lines are one JSON object each (`LOG_STDERR_FORMATTER`), with a
`level_name` field (`ERROR`, `CRITICAL`, ...). That makes them easy to filter:

```sh
bp logs --since 1h api queue scheduler | grep -E '"level_name":"(ERROR|CRITICAL|ALERT|EMERGENCY)"'
```

To keep logs longer than the rotation, or search across days, ship container
logs to a log service (owner choice). Logs can contain email addresses and,
while `MAIL_MAILER=log`, full invitation links: treat them as private.

## What to alert on

**Page someone now** (users are blocked or data is at risk):

| Alert | Condition | First thing to check |
|---|---|---|
| API down | `/api/v1/health` not `200` for 2 checks in a row (1 min apart) | `bp ps`, `bp logs --tail 100 api mysql` |
| Web down | `https://<web domain>/` not `200` for 2 checks in a row | `bp logs --tail 100 web` |
| Database down | `mysql` not healthy, or API health says `unavailable` | disk space, `bp logs --tail 100 mysql` |
| Disk almost full | any disk holding Docker volumes or backups above 85 % | `df -h`, `docker system df` |
| HTTPS certificate | expires in under 14 days | the HTTPS front door's renewal |

**Look at it today** (things are slowly going wrong):

| Alert | Condition | How to measure |
|---|---|---|
| Backup missing | `BACKUP_DIR/LAST_SUCCESS` older than 26 hours, or the backup log has `ERROR` | `cat /var/backups/blueprint/LAST_SUCCESS`, `tail /var/log/blueprint-backup.log` |
| Scheduler stuck | outbox events waiting more than 10 minutes (query below) | `bp logs --tail 50 scheduler` |
| Queue failing | any new row in `failed_jobs` | query below, then `bp exec api php artisan queue:failed` |
| Queue backing up | more than 100 jobs waiting for 15 minutes | `bp exec redis redis-cli LLEN blueprint_queues:default` (prefix from `REDIS_PREFIX`) |
| Container restarting | a container restarted more than 3 times in an hour | `docker ps --format '{{.Names}} {{.Status}}'` |
| Error spike | more than 20 `ERROR` log lines in 10 minutes | log filter above |
| Server errors | more than 1 % of API requests answered `5xx` over 10 minutes | nginx access lines in `bp logs api` |
| Memory / CPU | above 90 % for 15 minutes | host monitoring |

Database checks for the two queries above:

```sh
bp exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -u"$MYSQL_USER" "$MYSQL_DATABASE" -e "
  SELECT COUNT(*) AS outbox_waiting_over_10_min
    FROM outbox_messages
   WHERE published_at IS NULL AND occurred_at < UTC_TIMESTAMP() - INTERVAL 10 MINUTE;
  SELECT COUNT(*) AS failed_jobs_last_24h
    FROM failed_jobs
   WHERE failed_at > UTC_TIMESTAMP() - INTERVAL 1 DAY;"'
```

## Not covered yet

- The API health endpoint checks the database only, not Redis. Redis problems
  show up as the queue/scheduler containers going unhealthy and as errors in
  the API log.
- There is no alerting service connected. Until one is chosen, someone has to
  run these checks by hand; the minimum is an external uptime checker on the
  two HTTPS addresses plus a daily look at backups and `failed_jobs`.
