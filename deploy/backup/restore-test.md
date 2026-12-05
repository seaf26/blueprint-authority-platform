# Restore test procedure

A backup only counts once it has been restored successfully. Do this test
**before go-live** and then **once a month**, and after any change to the
backup scripts. It restores into a separate test copy of the system on the
same server, so the live system is not touched.

Time needed: about 30 minutes. Who: whoever runs the server. Write the result
in the log at the end of this page.

## 1. Pick a backup

```sh
ls -1 /var/backups/blueprint      # folders named like 20270101T021500Z
cat /var/backups/blueprint/LAST_SUCCESS
```

Use the newest folder. For the monthly test, also use one from the off-site
copy now and then (download it to a folder on the server first), because that
is the copy you would need if the server were lost.

## 2. Make a test settings file

```sh
cd /opt/blueprint-authority-platform
cp deploy/.env.production deploy/.env.restore-test
chmod 600 deploy/.env.restore-test
```

Edit `deploy/.env.restore-test` and change only these lines:

```dotenv
COMPOSE_PROJECT_NAME=blueprint-restore-test
API_HTTP_PORT=18080
WEB_HTTP_PORT=13000
MAIL_MAILER=log
AUTODESK_VIEWER_ENABLED=false
BACKUP_OFFSITE_COMMAND=
```

The new project name gives the test copy its own database and file volumes.
`MAIL_MAILER=log` makes sure the test copy cannot email real users.
Keep `APP_KEY` and `TENDER_FINANCIAL_ENVELOPE_KEY` the same as production:
restored data can only be read with the keys it was written with.

## 3. Restore into the test copy

```sh
ENV_FILE=deploy/.env.restore-test \
  deploy/backup/restore.sh /var/backups/blueprint/<folder>
```

When asked, type `blueprint-restore-test`. **If it shows `blueprint`, stop:
that is the live system.**

## 4. Check the result

All of these must pass:

1. The script ends with `restore finished` and no `ERROR` line.
2. All containers are healthy:
   `docker compose --env-file deploy/.env.restore-test -f deploy/docker-compose.production.yml ps`
3. The API health check answers `ok`:
   `curl -fsS http://127.0.0.1:18080/api/v1/health`
4. Row counts look right (compare with the live system; they should be equal
   or slightly lower, never zero):
   ```sh
   docker compose --env-file deploy/.env.restore-test -f deploy/docker-compose.production.yml \
     exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -u"$MYSQL_USER" "$MYSQL_DATABASE" -e "
       SELECT COUNT(*) AS users FROM users;
       SELECT COUNT(*) AS companies FROM companies;
       SELECT COUNT(*) AS projects FROM projects;
       SELECT COUNT(*) AS migrations FROM migrations;"'
   ```
5. The number of evidence files matches `evidence_files=` in the backup's
   `manifest.txt`:
   ```sh
   docker compose --env-file deploy/.env.restore-test -f deploy/docker-compose.production.yml \
     exec -T api sh -c 'find /var/www/api/storage/app/private -type f | wc -l'
   ```
6. Sign in to the test copy and open one project, one drawing file and one
   payment evidence file. To reach it from your computer, use an SSH tunnel to
   ports 13000 and 18080 (the test copy's sign-in uses the production web
   address in its settings, so a developer may need to point
   `WEB_APP_URL`, `APP_URL` and `PASSPORT_BFF_REDIRECT_URI` at the tunnel
   addresses in the test file for this step).

## 5. Remove the test copy

```sh
docker compose --env-file deploy/.env.restore-test -f deploy/docker-compose.production.yml down -v
shred -u deploy/.env.restore-test   # or: rm deploy/.env.restore-test
```

`down -v` deletes only the test copy's volumes (names start with
`blueprint-restore-test_`). Check the name before pressing Enter.

## 6. Record it

| Date | Backup folder | Off-site copy? | Checks 1–6 passed? | Time taken | Done by |
|------|---------------|----------------|--------------------|------------|---------|
|      |               |                |                    |            |         |

If any check fails, treat backups as broken until it is fixed: the system is
running without a working safety net.
