# Backup and restore guide

## What is backed up
| Data | Where it lives | Backup | Retention |
|---|---|---|---|
| Database: all content, settings, users, enquiries, orders, payments, audit log | MongoDB (Atlas or the `mongo-data` volume) | 1. Nightly `mongodump` archive (gzip) → off-site bucket. 2. Atlas Cloud Backup (continuous, point-in-time). 3. An extra dump before **every deploy**. | 35 days (configurable); Atlas per policy (≥ 7 days point-in-time) |
| Media: migrated photographs and local uploads | `media` volume | Nightly `rclone sync` → off-site bucket; changed or deleted files are kept under `media-history/<date>` | 35 days of history |
| Media uploaded to Cloudinary | Cloudinary | Cloudinary's own redundancy. Optional: enable Cloudinary backup in the console. | Per Cloudinary plan |
| Configuration and secrets | `deploy/env/*.env`, `.deploy.vars` on the server | **Manually**, in the company password manager. Never in the bucket or git. | Current + previous |
| Code and images | GitHub + ghcr.io | Immutable version tags | Indefinite |
| The old WordPress site | Current host | Full files + database export before launch (SEO checklist) | ≥ 12 months after launch |

**Recovery targets:**
- data loss (RPO) is at most 24 hours with nightly dumps, and minutes with Atlas point-in-time;
- time to restore (RTO) is about 30 minutes, or about 60 minutes for a full server rebuild.

## Set-up (once)
1. Create a bucket at a **different provider or region** from the server. S3, Backblaze B2, Wasabi and Cloudflare R2 all work through rclone.
   - Turn on versioning and object lock or retention if available, so ransomware on the server cannot delete backups.
   - Create a key limited to that bucket.
2. Fill `deploy/env/backup.env` from `backup.env.example`:
   - `MONGODB_URI`: a **backup** user, not the application user;
   - `BACKUP_REMOTE`;
   - the `RCLONE_CONFIG_OFFSITE_*` credentials;
   - optionally `BACKUP_HEARTBEAT_URL` (healthchecks.io) to get an alert when a nightly run doesn't happen.
3. Enable the service with `COMPOSE_PROFILES=backup` (in `.deploy.vars`), and set `BACKUP_ON_START=true` once to take the first backup immediately.

```bash
./scripts/deploy.sh <current tag>
```

```bash
docker compose -f compose.yml logs backup
```

A successful run ends with `[backup] OK <bytes>`. A run fails, and is retried after 30 minutes, if the archive is suspiciously small (under 10 kB).

## Run a backup now
```bash
docker compose -f deploy/compose.yml run --rm --entrypoint /usr/local/bin/backup.sh backup
```

## Restore the database
1. List archives:
   ```bash
   docker compose -f deploy/compose.yml run --rm --entrypoint restore.sh backup list
   ```
2. **Rehearse first.** Restore into a scratch database, either a staging cluster or a local `mongod`:
   ```bash
   docker compose -f deploy/compose.yml run --rm -e CONFIRM=yes --entrypoint restore.sh backup db aioeh-2026-12-01T020000Z.archive.gz "mongodb://user:pass@staging-host/?authSource=admin"
   ```
3. To restore production: announce maintenance and stop writes (`docker compose stop app`; Caddy then serves a 502). Then restore:
   ```bash
   docker compose -f deploy/compose.yml run --rm -e CONFIRM=yes --entrypoint restore.sh backup db <archive> "<URI of a user with the restore role>"
   ```
   The backup user can only read, so pass a URI for an Atlas user with **restore** (or the self-hosted root user). Delete that temporary user afterwards. The restore uses `mongorestore --drop`, which replaces each `aioeh` collection that is in the archive. Collections created after the backup are left untouched.
4. `docker compose up -d app`, then check the site, the CMS, recent enquiries and orders.
5. Anything received between the backup time and the restore (enquiries, orders, payments) must be re-keyed from the notification emails. The payment provider's dashboard is the record for payments.

**Atlas instead:** in Clusters → Backup, choose **Restore → Point in time**, set the time to a minute before the incident, and select "restore to this cluster" (or a new one, then switch `MONGODB_URI`).

## Restore media
```bash
docker compose -f deploy/compose.yml run --rm -v aioeh_media:/restore --entrypoint restore.sh backup media /restore
```
A single deleted file can be restored from `media-history/<date>/…` in the bucket. Find it with `rclone ls`.

## Full server rebuild (disaster recovery)
1. Create a new VM and follow DEPLOYMENT.md steps 1–4, using the env files from the password manager.
2. Restore media (above), or skip this step if it is all on Cloudinary.
3. If the database was self-hosted, start `mongo` and restore the latest archive. With Atlas, nothing to do.
4. `./scripts/deploy.sh <last good tag>`.
5. If the IP changed, update the DNS A records. Caddy re-issues certificates automatically.

## Drill (do this quarterly)
Restore the latest archive into staging, then open the CMS and check record counts against production. Record the date and result here:

| Date | Archive | Result | By |
|---|---|---|---|
| 2026-12-02 | rehearsal stack, `aioeh-2026-12-02T103059Z.archive.gz` | Products collection dropped (site returned 404), restored 1,294 documents, site 200 again | Development team (QA-REPORT.md §5) |
