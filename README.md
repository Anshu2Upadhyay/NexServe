# NexServe

NexServe is a home-services marketplace PWA: customers book a verified
worker on a map, the nearest eligible worker gets a realtime request, and
the job runs through live tracking, OTP start, completion and rating.

> Status: Phase 1 MVP in development on the `phase1-pwa-mvp` branch.
> Payment is cash/UPI-direct with a ledger (Phase 2, zero-cost; no gateway). This is not yet a production launch.

## What works
- Customer: map-first booking inside the service-area radius, searching
  screen, live worker tracking, OTP, rating, notifications.
- Worker: map home with online/offline toggle, service-area circle and
  outside-area warning, realtime job request popup, active-job actions,
  earnings, profile photo + identity document upload.
- Admin: dashboard, users, jobs, reports, worker verification with
  document viewing, service-area settings (city, centre, radius).
- Security: JWT with token-version invalidation, helmet, rate limits,
  input validation, strong passwords, forgot/reset password, private
  document storage (owner/admin only).
- Service-area geofence: default Gorakhpur centre + 15 km radius.
  Bookings outside are rejected; workers outside receive no orders.

## Tech stack
React 19 + Vite PWA, Express 5, MongoDB/Mongoose, Socket.IO,
OpenStreetMap/Leaflet, optional Flask/scikit-learn AI classifier with a
backend fallback when it is unavailable.

## Local setup
```bash
# Backend (needs MongoDB)
cd backend && npm ci && cp .env.example .env && npm run dev

# Frontend
cd frontend && npm ci && cp .env.example .env && npm run dev
```
Or with Docker: `docker compose up --build` (frontend on
http://localhost:4173, backend health on http://localhost:5000/health).

## Tests
```bash
cd backend && npm test        # journey + realtime + sprint3 suites
cd frontend && npm run lint && npm run build
```

## Key API routes
| Area | Routes |
| --- | --- |
| Auth | `POST /api/auth/customer/register`, `/worker/register`, `/customer/login`, `/worker/login`, `/admin/login`, `/forgot-password`, `/reset-password` |
| Jobs | `POST /api/jobs`, `GET /api/jobs/my-jobs`, `GET /api/jobs/available`, `PATCH /api/jobs/:id/accept`, `/on-the-way`, `/arrived`, `/verify-otp`, `/final-price`, `/complete`, `/payment`, `/payment/confirm`, `/payment/dispute`, `GET /:id/invoice`, `/rate`, `/cancel` |
| Worker | `GET/PATCH /api/workers/profile`, `PATCH /availability`, `PATCH /location`, `GET /dashboard`, `GET /earnings`, `POST/GET /documents/:type` |
| Admin | `GET /api/admin/dashboard`, `/users`, `/jobs`, `/reports`, `/worker-verifications`, `PATCH /worker-verifications/:id`, `GET /worker-verifications/:id/documents/:type`, `PATCH /service-area` |
| Other | `GET /api/service-area`, `GET /api/notifications`, `GET /health` |

List endpoints accept `?page=&limit=` and return pagination metadata.

## Deployment
See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the zero-cost stack
(Vercel/Netlify + Render/Oracle + Atlas M0) and its honest limits.

## License
MIT — see [LICENSE](LICENSE).
