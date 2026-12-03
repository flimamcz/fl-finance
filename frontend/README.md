# React + Vite

## Authentication cookies

The API stores the signed session in an `HttpOnly`, `Secure` cookie; browser code
must not read or persist the session token. The frontend keeps only a short-lived
CSRF value in `sessionStorage` and sends it on state-changing API requests.

Production requests use the same-origin `/api` path. Vercel rewrites that path to
the Render API, and the Nginx configuration provides the equivalent proxy for
container deployments. This keeps the session cookie first-party, avoiding
browser restrictions on third-party cookies (including Safari on iOS).

Do not set `VITE_API_URL` in the production frontend environment; production
builds intentionally use `/api`. `VITE_API_URL` can still override the API URL
during local development.

## Google sign-in

Set `VITE_GOOGLE_CLIENT_ID` in the frontend environment and `GOOGLE_CLIENT_ID`
to the same OAuth web client ID in the backend environment. The frontend value
is public and is used by Google's sign-in button; the backend independently
verifies each ID token against its configured audience. No Google client secret
or redirect URI is used by this flow.

For local development, set `VITE_GOOGLE_CLIENT_ID` in `frontend/.env.local` and
`GOOGLE_CLIENT_ID` in the repository-root `.env`. For Vercel and the API host,
configure the same ID in their respective environment-variable settings.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react/README.md) uses [Babel](https://babeljs.io/) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh
