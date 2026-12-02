# Security and deployment operations

## Secrets and production startup

Copy `.env-example` to an untracked `.env`, then fill its blank secret values
with separately generated random values. For each secret, generate at least
32 random bytes with:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Never reuse the JWT, application-database, and MySQL root secrets. Production
startup rejects a missing, short, or recognizable placeholder JWT secret and
requires exact HTTPS values in `FRONTEND_ORIGINS`. The production Compose file
also requires the database passwords and frontend origin. `MYSQL_USER` is an
application-only account scoped to the configured database; root is used only
by the database service. Do not put secret values in versioned files, build
arguments, logs, or support requests.

If a real JWT signing key was ever published or deployed with a sample or
predictable value, replace it in the provider immediately. Rotating it
invalidates existing sessions. This repository does not establish whether a
published deployment used such a value, so that must be checked in the hosting
provider's secret history.

## Compose modes and TLS

- Production: `docker compose up -d --build`
- Development: `docker compose -f docker-compose.development.yml up --build`

The default Compose file builds the frontend and serves static files with
Nginx; it runs the backend with `npm start`. It publishes only the frontend
port, bound to loopback by default. MySQL and the backend have no published
host ports, and MySQL is reachable only on the Compose network. The development
file is the only mode that starts Vite/nodemon, mounts source code, and
publishes local development ports.

Terminate TLS at a trusted reverse proxy in front of the production frontend.
Keep `FRONTEND_BIND_ADDRESS` on loopback unless the host firewall and TLS proxy
are configured. The proxy must set a trustworthy `X-Real-IP` value to the
client address and `X-Forwarded-Proto` to `https`; do not pass through
client-supplied values for these headers. `TRUST_PROXY=1` assumes the Nginx
container is the sole trusted proxy seen by Express. The same-origin Compose
deployment uses `AUTH_COOKIE_SAME_SITE=Lax`; cross-site deployments retain the
default `None` setting. Production cookies use `Secure`, `HttpOnly` for the
session, and CSRF-token validation for unsafe requests. HSTS is sent by the API
in production and is effective only when the public site is served over HTTPS.

The Compose database uses a private network connection, so its `DB_SSL=false`
setting is limited to that internal container network. For a managed or
otherwise external production database, remove that override and configure
`DB_SSL_CA_PATH` or `DB_SSL_CA`; certificate verification remains enabled.

The production image currently retains the MySQL 5.7 data format to avoid an
unverified in-place major-version upgrade. MySQL 5.7 is end-of-life; plan and
test a backed-up migration to a supported MySQL LTS release before relying on
this Compose database for a new or ongoing production deployment.

## Shared login and recovery limits

Login and recovery limits are stored as short-lived, HMAC-keyed buckets in
MySQL, so backend instances share the same per-IP and per-account/email
limits. The app applies 10 attempts per IP for login and recovery and 5 login
attempts per account or recovery attempts per email within 15 minutes. Expired
buckets are pruned opportunistically. A database/storage error fails closed
with HTTP 503; apply the shared-rate-limit migration before starting the API.
Login failures use the same response for unknown, invalid, and blocked accounts.

## Spreadsheet import and export

The frontend previously depended on SheetJS `xlsx` 0.18.5. Its only application
use was creating XLSX exports; no uploaded workbook was passed to its parser.
That dependency has been removed and the export now uses ExcelJS 4.4.0 from the
official npm registry (`https://registry.npmjs.org/exceljs`). The application
still does not parse user-supplied spreadsheet files.

## Existing environments

The local `.env` is not versioned and its values were not inspected or
disclosed during this change. Check provider configuration and deployment
history separately; rotate any credentials that were exposed or used with a
known sample value. Set production `JWT_SECRET`, `MYSQL_PASSWORD`,
`MYSQL_ROOT_PASSWORD`, `FRONTEND_ORIGINS`, and proxy settings in the provider
before deploying the production Compose configuration.
