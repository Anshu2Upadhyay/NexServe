# NexServe zero-cost deployment guide

No account signup or deployment has been done from this repo. This is the
configuration guide for when the owner decides to deploy.

## Local with Docker
```bash
docker compose up --build
# Frontend: http://localhost:4173
# Backend health: http://localhost:5000/health
```
Set a real `JWT_SECRET` and `ADMIN_PASSWORD` in your shell or a local
`.env` file before using this outside your own machine. Uploaded worker
documents are stored in the private `uploads` Docker volume.

## Free-tier production shape
- Frontend PWA: Vercel or Netlify free tier. Build command `npm run build`,
  output `dist`, environment `VITE_API_URL=https://<backend>/api`.
- Backend: Render free web service (may sleep when idle) or Oracle Cloud
  Always Free VM with Docker. Start command `node server.js`.
- Database: MongoDB Atlas M0 free tier. Set `MONGO_URI` on the backend.
- Maps/realtime: OpenStreetMap + self-hosted Socket.IO, no paid keys.
- Documents: local private disk by default (`UPLOAD_DIR`). On ephemeral
  free hosting, plug the storage service layer into Cloudinary/Supabase
  free storage before real worker documents are collected.
- Email: set `EMAIL_WEBHOOK_URL` (and optional `EMAIL_WEBHOOK_TOKEN`,
  `EMAIL_FROM`) to a free transactional email provider endpoint for
  password-reset mail. Without it, production reset email is not delivered.

## Required backend environment
`MONGO_URI`, `JWT_SECRET` (16+ chars), `CORS_ORIGIN` (exact frontend origin),
`FRONTEND_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` for first admin seed.
Optional service area: `SERVICE_AREA_CITY`, `SERVICE_AREA_LAT`,
`SERVICE_AREA_LNG`, `SERVICE_AREA_RADIUS_KM`.
Default service area is Gorakhpur centre (26.7606, 83.3732) with a 15 km
radius. Admin can also change it from Admin Dashboard → Service area.

## Honest free-tier limits
Free backend may sleep/slow-start, free database/storage have caps, there is
no SMS/WhatsApp, no custom domain, and no app-store listing. Payment is
cash/UPI-direct recorded in the ledger (no gateway); commission defaults to
10% (`NEXSERVE_COMMISSION_PERCENT`) and the post-arrival visiting charge to
₹0 (`NEXSERVE_VISITING_CHARGE`) until the owner decides otherwise.

## Phase 3 notes
- Web Push: set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
  (see `docs/OPERATIONS.md`). Without them, in-app notifications still work.
- Health/uptime, structured logs, backups and AI dataset export are
  documented in `docs/OPERATIONS.md`.
- Legal pages are served by the frontend at `/privacy`, `/terms` and
  `/refund-policy`; `robots.txt` and `sitemap.xml` ship in `frontend/public`
  (update sitemap locations to absolute URLs once a domain is chosen).
