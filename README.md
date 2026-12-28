# NagrikSetu

A civic issue reporting platform that groups nearby reports into accountable work for municipal teams.

[Live demo](https://nagrik-setu-vn.vercel.app/dashboard) ·
[Repository](https://github.com/vanshnanda08/NagrikSetu) ·
[Application CI](https://github.com/vanshnanda08/NagrikSetu/actions/workflows/ci.yml) ·
[Project guide](PROJECT_DOCUMENTATION.md)

## What it does

Residents often report the same street problem separately, and repair progress is
hard to follow. NagrikSetu keeps every report, groups the ones about the same
problem into one ticket, sends it to the responsible department and shows its
progress publicly.

**Photo and location → grouping → assignment → repair proof → citizen verification → closure**

Citizens, staff, supervisors and administrators each have their own permissions
and workspace.

**Sample data only.** The hosted examples are labelled synthetic data around
Thapar Institute and nearby Patiala neighbourhoods. They do not represent
municipal adoption or real street conditions. The demo API runs on a free tier
that sleeps when idle, so the first visit can take a minute or two to load.

## Main features

- **Duplicate reports become one ticket.** Grouping uses PostGIS distance, GPS
  accuracy and a size cap. On 250 synthetic labelled reports it reached pairwise
  precision 1.00, recall 0.79 and F1 0.88: it joined no unrelated reports in that
  set, and missed some that belonged together.
- **Safe under simultaneous reports.** Database locks kept up to 50 identical
  reports, sent at the same moment, in a single ticket.
- **Steady response time.** Median report intake stayed between 53 and 58 ms with
  1,000 to 50,000 existing issues, measured locally.
- **Citizens check the repair.** Staff submit photo proof, and signed-in reporters
  confirm it or reopen it. If nobody answers within 72 hours, the ticket is marked
  resolved without verification, and says so.
- **Work has an owner and a deadline.** Supervisors assign work and can hand it
  over with a written reason. Late tickets are escalated while the assigned crew
  member keeps the job.
- **Staff tools.** Work queues, grouping review with split and merge, team
  performance, configuration, an audit log and CSV export.
- **Reporting with a poor connection.** Drafts stay on the device, and saved
  reports are sent when the connection returns.
- **Public view.** Issue list and map, tracking by ticket number, ward pages and
  charts, with no account needed. Accounts add report history, following and
  private messages.

The measurements come from retained local runs; see how to repeat them in
[evaluation/](evaluation/README.md). They do not show accuracy on municipal field
data or production capacity.

## Architecture

```mermaid
flowchart LR
    UI[Next.js browser UI] -->|Public and scoped requests| API[Spring Boot API]
    UI -->|Authentication and offline delivery| BFF[Next.js route handlers]
    BFF --> API
    API --> DB[(PostgreSQL + PostGIS)]
    UI -->|Photo upload| Media[Cloudinary]
    API -->|Evidence verification| Media
```

| Layer | Technologies and role |
|---|---|
| Frontend | Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4; TanStack Query for server state; React Hook Form/Zod for forms |
| Maps | Leaflet with configured service-area polygons and complaint locations |
| Backend | Java 21, Spring Boot 3.5, Spring Security/JWT, JPA/Hibernate Spatial |
| Data and jobs | PostgreSQL/PostGIS, Flyway migrations, scheduled SLA/verification processing and ShedLock |
| Verification | JUnit/Testcontainers, Vitest and Playwright harnesses |
| Hosting | Vercel frontend, Render Docker API, Supabase database, Cloudinary evidence, GitHub Actions |

The product name is NagrikSetu. Existing `civictrack` package, configuration,
storage and deployment identifiers are intentionally retained for compatibility.

Vercel and Render each deploy from `main` on their own, without waiting for CI.
The [release steps](docs/RELEASE.md) cover going live and going back.

## Run locally

Prerequisites: **JDK 21, Maven 3.9+, Node.js 22 (22.12 or newer), npm, and Docker with Compose**
(or a compatible runtime such as Colima). Use separate terminals from the
repository root.

### 1. Start PostgreSQL/PostGIS

```bash
docker compose up -d db
```

Compose uses PostgreSQL 17/PostGIS. Flyway creates and validates the schema,
reference categories, wards and organization accounts when the API starts.
The named database volume persists across restarts. If an existing volume was
created by another PostgreSQL major version, preserve it and follow the
[setup troubleshooting guidance](PROJECT_DOCUMENTATION.md#common-setup-problems);
do not delete it to make startup succeed.

### 2. Configure and start the backend

Set these variables in your backend terminal or IDE run environment. This is
an environment-value template, **not a shell script**; replace placeholders
privately and do not commit real values.

```dotenv
CIVICTRACK_DEMO_STAFFPASSWORD=<local-only-bootstrap-password>
CORS_ALLOWED_ORIGINS=http://localhost:3000
CLOUDINARY_CLOUD_NAME=<cloud-name>
VERIFY_PHOTO_EVIDENCE=true
```

```bash
cd backend
mvn spring-boot:run -Dspring-boot.run.profiles=demo
```

`demo` initializes municipal accounts that lack a password and compresses
workshop deadlines; it does not reset existing passwords. Register a citizen
locally to rehearse reporting and verification. No working account credentials
are published here.

The Compose database defaults match backend defaults. Other databases use
`DATABASE_URL` (JDBC), `DATABASE_USER` and `DATABASE_PASSWORD`. For realistic
local timings with account bootstrap, use `deploy` and a private `JWT_SECRET`
of at least 32 bytes, distinct from public fixture defaults. Keep `demo` and
`seed` off on the hosted service.

### 3. Configure and start the frontend

Copy `frontend/.env.example` to `frontend/.env.local` if that file does not
already exist. Set:

```dotenv
API_BASE=http://localhost:8080/api/v1
NEXT_PUBLIC_API_BASE=http://localhost:8080/api/v1
NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME=<same-cloud-name-as-backend>
NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET=<reviewed-unsigned-upload-preset>
```

```bash
cd frontend
npm ci
npm run dev
```

Open http://localhost:3000/dashboard. API readiness is at
http://localhost:8080/actuator/health/readiness; local API documentation is at
http://localhost:8080/swagger-ui/index.html.

Real reporting and repair proof require the matching Cloudinary configuration
and evidence verification enabled. Private Cloudinary admin keys belong only
on the server; they are not upload-preset values or `NEXT_PUBLIC_` variables.
Spring does not automatically load frontend environment files or
`backend/.env.seed`. The [full setup/environment reference](PROJECT_DOCUMENTATION.md#13-setup-and-installation)
explains profiles, private configuration and fixture-only overrides.

## Tests

With the container runtime running:

```bash
# from backend/
mvn clean test

# from frontend/
npm ci
npm run lint
npx tsc --noEmit
npm run test
npm run build -- --webpack
```

On 28 December 2026, at commit `f2225e6`, 444 backend tests ran with no failures
(2 optional ones were skipped). All 192 frontend tests, lint, the type check and
the build passed. Backend tests use a real PostGIS database. Browser and API
checks are described in [tools/README.md](tools/README.md); run the ones that
write data only against a disposable database.

## Limitations

This is an academic demo. It has not been adopted by a municipality. Physical
phones and spoken screen-reader output are untested. Email delivery and password
recovery are not enabled, and there is no native app. Offline, the site is not
guaranteed to open from scratch or to send reports after the browser is closed.

## Project and credits

**Vansh Nanda: design and development.** I wrote the backend, frontend, database, tests and deployment, using Claude Code as an AI coding assistant.

This began as a student team project at Thapar Institute of Engineering and Technology with **Udhey Goyal** and **Maurya Raheja**, who are also co-authors of the project paper.

## More documentation

| Document | Contents |
|---|---|
| [Project guide](PROJECT_DOCUMENTATION.md) | Architecture, database, environment settings and detailed setup |
| [What changed](docs/CHANGES.md) | The latest release, with proof for each change |
| [Demo runbook](docs/DEMO-RUNBOOK.md) | Demonstration and [maintenance](docs/DEMO-RUNBOOK.md#maintenance-responsibilities) |
| [Verification record](docs/NON_PHONE_CLOSEOUT.md) | Dated results from the November 2026 release |
| [Screen map](frontend/SCREENS.md) | Pages and what each role can do |
| [Sample dataset](docs/THAPAR_DATASET.md) | The labelled sample complaints |
| [Paper](paper/README.md) | Research source and attribution |

## License

Original project code and documentation use the [MIT License](LICENSE).
Bundled IEEEtran files retain their own LaTeX Project Public License notices;
see [third-party attribution](paper/THIRD_PARTY.md).
