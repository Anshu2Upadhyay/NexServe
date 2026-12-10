# NexServe operations guide (zero-cost)

No paid monitoring, backup or push service is required. Everything below
uses free tiers or tools already in the stack. Nothing here has been
signed up for or deployed yet — the owner decides at launch.

## Health and uptime
- `GET /health` returns `200` only when the API is up **and** MongoDB is
  connected; otherwise `503` with `database` status and uptime. Point any
  free uptime monitor (for example UptimeRobot free or a GitHub Actions
  scheduled `curl`) at `https://<backend>/health` every 5 minutes. On
  Render free tier this also reduces cold-start sleep impact.
- Alert on two consecutive failures, not one, to avoid free-tier noise.

## Structured logging
- Every request logs one JSON line: `ts`, `level`, `requestId`, method,
  path, status, `durationMs`, user id and role. The same id is returned
  in the `x-request-id` response header — quote it when reporting a bug.
- Unhandled errors log `requestId`, message and stack as JSON.
- On free hosting, keep platform logs as the log store; export them
  before they rotate if an incident needs investigation. Do not log
  passwords, OTPs, tokens or UPI PINs (the app never asks for PINs).

## Web Push (VAPID)
Generate keys once and set them on the backend — never commit them:

```bash
npx web-push generate-vapid-keys
# Backend env:
# VAPID_PUBLIC_KEY=...
# VAPID_PRIVATE_KEY=...
# VAPID_SUBJECT=mailto:you@example.com
```

Without keys, push is disabled gracefully and in-app notifications keep
working. Push requires HTTPS in production (free hosts provide it).

## Backups (MongoDB Atlas M0 + mongodump)
Atlas M0 has no automatic backups, so take scheduled logical backups:

```bash
# Backup (run from a trusted machine, store the archive privately)
mongodump --uri "$MONGO_URI" --archive="nexserve-$(date +%F).archive.gz" --gzip

# Restore into a fresh database first and verify before switching
mongorestore --uri "$RESTORE_MONGO_URI" --archive="nexserve-YYYY-MM-DD.archive.gz" --gzip --drop
```

- Suggested cadence for a pilot: daily dump kept 7 days, weekly kept
  4 weeks, in a private free storage bucket or an encrypted local disk.
- Also back up the private worker-document storage (`UPLOAD_DIR`) or move
  it to Cloudinary/Supabase free storage before collecting real documents
  on ephemeral hosting.
- Do a restore drill before launch and after any schema change: restore
  to a throwaway database, start the backend against it, log in as
  customer, worker and admin, and open Finance and Support.

## AI dataset growth
- Admin can export labelled examples from real jobs:
  `GET /api/admin/ai/dataset.csv` (admin login required).
- Append reviewed rows to `ai-service/data/jobs.csv`, then retrain:
  `cd ai-service && pip install -r requirements.txt && python train_model.py`.
- The API returns a confidence score; low-confidence predictions ask the
  customer to confirm the category. If the AI service is down, the
  backend keyword fallback keeps booking working.
