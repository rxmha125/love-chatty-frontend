# Frontend Deploy (Vercel)

## Repo root for Vercel
Push only the `frontend/` folder contents to the frontend repo (or use Vercel root directory = `frontend`).

## Validate env before deploy
- Template check:
  - `node scripts/validate-production-env.mjs --file=.env.production.example --allow-placeholders`
- Real production env check:
  - `node scripts/validate-production-env.mjs --file=.env.production`

## Required env vars (production)
- `VITE_API_BASE_URL=https://<your-backend-domain>/api`
- `VITE_SOCKET_URL=https://<your-backend-domain>`
- `VITE_AUTH_API_URL=...`
- `VITE_OTP_GENERATE_API_URL=...`
- `VITE_OTP_SEND_API_URL=...`
- `VITE_OTP_VERIFY_API_URL=...`
- `VITE_CLIENT_ERROR_ENDPOINT=https://<your-backend-domain>/api/telemetry/client-error`
- `VITE_ENABLE_CLIENT_ERROR_REPORTING=true`

## Build settings
- Framework preset: `Vite`
- Build command: `npm run build`
- Output directory: `dist`

## Notes
- `frontend/vercel.json` already includes SPA rewrite to `index.html`.
- Frontend should not proxy `/api` in production. Use the backend URL in `VITE_API_BASE_URL`.
- `VITE_SOCKET_URL` must be the backend origin only (no `/api`).
