# Database setup (MongoDB)

The database is the single source of truth: all content, settings, users, enquiries, orders and payment records. Media files live in Cloudinary or on the media volume, not in MongoDB. Current size is about 2 MB of data across 39 collections. The site would need many years of enquiries and orders before it outgrows the smallest paid tier.

## Recommended: MongoDB Atlas (managed)
1. **Create a project and cluster.** Create a project "All in One Event Hire" with an **M10** cluster in **AWS eu-west-1 (Ireland)**, close to the server and inside the EU for GDPR. M0/M2 free tiers are fine for staging but have no backups or SLA.
2. **Turn on backups.** Enable **Cloud Backup** (continuous, point-in-time restore of at least 7 days) and keep the nightly portable `mongodump` from the backup container as well (BACKUP-RESTORE.md).
3. **Network access.** Add only the production server's public IP, and the staging server's IP on the staging project. Never `0.0.0.0/0`.
4. **Database users** (Database Access):
   - `aioeh`: role **readWrite@aioeh**. This is the application user in `MONGODB_URI`.
   - `aioeh-backup`: role **backup** (or read@aioeh). This is the backup container's `MONGODB_URI`.
   - Staff accounts for Atlas itself are separate, with 2FA required.
5. **Connection string.** `MONGODB_URI=mongodb+srv://aioeh:<password>@<cluster>.mongodb.net/aioeh?retryWrites=true&w=majority`. Atlas enforces TLS. URL-encode special characters in the password.
6. **Alerts.** Set up alerts for connections, disk at 80%, replication lag and backup failures, sent to the office email.

## Alternative: self-hosted in the Compose stack
`COMPOSE_PROFILES=selfhosted-db` runs `mongo:8.0` with:
- `--auth`;
- a 1 GB WiredTiger cache;
- data on the `mongo-data` volume;
- no published port (internal Docker network only).

On first start, `deploy/scripts/mongo-init.sh` creates the least-privilege `aioeh` user (readWrite on `aioeh`) from `MONGO_APP_PASSWORD`. The root user (`MONGO_ROOT_PASSWORD`) is used only by backups and restores. Use `MONGODB_URI=mongodb://aioeh:<MONGO_APP_PASSWORD>@mongo:27017/aioeh?authSource=aioeh`.

Trade-offs: no replica set, so no automatic failover and no point-in-time restore. Recovery relies on the nightly backups (up to 24 hours of data loss). Use Atlas when online orders and payments go live.

## First load
```bash
docker compose -f deploy/compose.yml run --rm --no-deps api node src/seed.js
```
This creates every collection and index, imports the migrated content and redirects, and creates the first Super Admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD`. It is idempotent, and `deploy.sh <tag> --seed` runs it as the upgrade step when a release adds settings fields or permissions. Locally: `npm run seed`.

## Collections
| Area | Collections |
|---|---|
| Content | `pages` (+ `pagerevisions`), `pagesections` (section library), `products`, `categories`, `services`, `posts`, `galleries`, `testimonials`, `faqs`, `teammembers`, `casestudies`, `jobs`, `forms`, `menus`, `media` (+ `mediausages`), `redirects`, `seo_settings`, `website_settings`, `settings` |
| People & access | `users`, `roles`, `permissions`, `refreshtokens` (TTL on expiry), `auditlogs` |
| Sales | `enquiries`, `submissions`, `quotes`, `customers`, `orders`, `baskets`, `payments`, `paymentrequests`, `webhookevents`, `counters` |
| System | `outboxes` (email log and retry queue; sent mail expires after 90 days), `not_found_hits` (404 monitor; expires 180 days after last hit), `sandbox_gateway_sessions` (staging only) |

**Indexes** are declared in the Mongoose models, about 180 including the default `_id` ones, and created automatically on start. Every hot query was profiled while crawling the site, and the only collection scan is an intentional full read of the 11 product categories. TTL indexes clean up refresh tokens, sent email and old 404 entries.

**Personal data (GDPR):**
- personal data is held in `enquiries`, `submissions`, `customers`, `orders`, `payments` (payer name, email, card brand and last 4 only; **no card numbers are ever stored**), `outboxes` and `auditlogs` (IP addresses);
- form retention periods are set per form in the CMS;
- customer deletion is in the CMS, and is refused while the customer has orders kept for accounting.

## Upgrades and changes
- Schema changes are additive. New fields get defaults in the models, and `seed` back-fills new settings, so no migration framework is needed.
- **Before every deploy, `deploy.sh` takes a database backup.**
- MongoDB major-version upgrades (Atlas or the `mongo` image tag) should be rehearsed on staging first.
