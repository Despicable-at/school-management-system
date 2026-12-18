# Green Leaf School — Central School Management Suite

A multi-application foundation for Green Leaf School, Atimatim–Edwenase.

## Applications

| App | Technology | Purpose |
|---|---|---|
| `apps/public-site` | Existing HTML, CSS and vanilla JS | Current public school website; preserved from the supplied ZIP |
| `apps/admin-web` | Next.js App Router, TypeScript | Student enrolment, classes, staff assignments, report-card review and printing |
| `apps/teacher-mobile` | Expo React Native, TypeScript | Teacher sign-in, assigned classes and continuous assessment entry |
| `apps/api` | Node.js, Express, TypeScript | Authenticated central API; the only application that connects to PostgreSQL |
| `db/migrations` | PostgreSQL SQL | Neon schema, report-card grading configuration and future exam-bank foundation |
| `docs/reference` | Supplied reference PDF | Original two-page report-card PDF used to transcribe the first templates |

All student records, scores and report cards are shared through the API and one Neon PostgreSQL database. Neither Next.js nor Expo connects directly to Neon.

## Technology baseline

- Next.js 16 App Router and React 19
- Expo SDK 58 / React Native 0.88
- Express 5, TypeScript and `pg`
- Neon PostgreSQL (use the pooled connection string for the live API)

The official Expo SDK 58 reference lists React Native 0.88 and React 19.3.0. Next.js App Router is used for the admin portal. Neon recommends pooled connection strings for applications with frequent or serverless connections. See the official docs linked below.

## 1. Create the Neon database

1. Create a Neon project and database named `greenleaf`.
2. Copy the **pooled** connection string from Neon (the hostname contains `-pooler`).
3. Copy `.env.example` to `apps/api/.env` and set `DATABASE_URL`, `JWT_SECRET`, `ADMIN_WEB_ORIGIN`, and bootstrap-admin values.
4. Use a long random JWT secret (at least 32 characters). Do not commit `.env` or share the database URL.

Example:

```powershell
Copy-Item .env.example apps/api/.env
```

The API loads its own `apps/api/.env`. `NEXT_PUBLIC_API_BASE_URL` belongs in `apps/admin-web/.env.local`; `EXPO_PUBLIC_API_BASE_URL` belongs in `apps/teacher-mobile/.env`.

## 2. Install dependencies

Use Node.js 22.13 or newer (required by the current Expo SDK baseline).

```bash
npm install
cd apps/teacher-mobile
npm install
npx expo install --fix
cd ../..
```

`expo install --fix` aligns Expo-managed native packages with the SDK installed in the project.

## 3. Run database migrations and create the first administrator

```bash
npm run db:migrate
npm run db:bootstrap-admin
```

The bootstrap script reads `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME`, and `BOOTSTRAP_ADMIN_PASSWORD` from `apps/api/.env`. It refuses to create a predictable default password.

## 4. Run locally (three terminals)

Terminal 1 — API:

```bash
npm run dev:api
```

Terminal 2 — admin website:

```bash
# Create apps/admin-web/.env.local with NEXT_PUBLIC_API_BASE_URL=http://localhost:4000/api/v1
npm run dev:admin
```

Terminal 3 — teacher app:

```bash
# Set EXPO_PUBLIC_API_BASE_URL in apps/teacher-mobile/.env.
# For a physical phone, use the computer's LAN IP, e.g. http://192.168.1.20:4000/api/v1
npm run dev:teacher
```

The admin website opens at `http://localhost:3000`. The API health endpoint is `http://localhost:4000/api/v1/health`.

## Important: current delivery status

This is the first integrated application foundation, not a production deployment. The public website is the exact supplied site source and remains independent. The first delivery includes the Next.js admin workflows for academic setup, class creation, student enrolment, student profiles, teacher account creation and assignments, report generation, teacher submissions, headteacher review, and class-by-class A4 print views. The Expo teacher app includes login, assigned classes, continuous-assessment entry, examination marks out of 50, and report-card attendance/pastoral details and submission. These are source-code implementations wired to the API; they have not yet been deployed or acceptance-tested against a live Neon project. Before real school data is entered, finish the school's term calendar, exact class names, teacher assignments, early-years grading ambiguity, safeguarding/privacy review, backups and acceptance testing.

No student data or real staff accounts are included. The admin bootstrap script is the only way to create the first administrator. Do not use demo credentials in production.

## Report-card source fidelity

The original supplied PDF is retained at `docs/reference/Green_Leaf_School_Terminal_Report_Cards.pdf`. It has two pages:

- Page 1: JHS report card, ten subjects, class score 50%, exam score 50%, total 100%, subject position and grade, aggregate, attendance, promotion, conduct, attitude, interest and teacher/headteacher remarks.
- Page 2: shared Creche/Nursery report card, six subjects (Literacy, Numeracy, Writing Skills, Orals, Creative Arts, Dictation), with the same score columns and pastoral fields.

The printed Creche/Nursery grading scale lists grades 5 and 6 with the same 40–49 interval. The system keeps both printed bands but marks scores in that overlap as requiring grading-rule review; it does not silently select one grade. Primary enrolment is supported, but a Primary report-card template has not yet been provided.

## API outline

- `POST /api/v1/auth/login`, `GET /api/v1/auth/me`
- `GET /api/v1/admin/overview`
- `GET|POST /api/v1/students`
- `GET /api/v1/classes`
- `GET /api/v1/teacher/classes`
- `GET /api/v1/teacher/classes/:classId/students`
- `POST /api/v1/assessments`
- `POST /api/v1/assessments/:assessmentId/scores`
- `GET /api/v1/reports/cards`
- `POST /api/v1/reports/generate`
- `PATCH /api/v1/reports/cards/:reportCardId`
- `POST /api/v1/reports/cards/:reportCardId/submit`
- `POST /api/v1/reports/cards/:reportCardId/approve`

Every protected API request requires a bearer JWT. Role, class and subject-assignment checks are enforced by the API. Marks remain pending if any required assessment or exam score has not been entered; an empty mark is not converted to zero. The system does not permit teacher submission until required subject scores are complete and any overlapping early-years grade band has been reviewed.

## Not yet implemented (planned later phase)

- The promotion batch tables are present, but the admin review/approval/apply workflow is not implemented yet. The school must confirm class-to-class progression (including the final classes) and any criteria for repeating or holding a learner before promotions can be applied. The default-promote rule should be used only after an authorized administrator reviews exceptions; it must not invent pass thresholds.
- The curriculum-topic, question-bank, examination-paper and result tables are database foundations only. The separate examination portal UI, topic import, question creation/selection, paper approval, marking and approved-result transfer are not implemented in this first delivery.
- There is no Primary report-card template yet, so Primary students can be enrolled but no Primary report card can be generated.
- The existing public website source is preserved as supplied and remains a separate static site. It has not been connected to the private student database.
- The report printing workflow batches approved pupils by class using the browser print dialog (Save as PDF); a one-click server-generated ZIP of PDFs is not included yet.

## Deployment shape

- Existing static website: keep its existing Vercel project/deployment.
- Admin website: deploy `apps/admin-web` as its own Vercel project, set `NEXT_PUBLIC_API_BASE_URL` to the deployed API URL.
- API: deploy `apps/api` to a Node-compatible host and set `DATABASE_URL`, `JWT_SECRET`, `ADMIN_WEB_ORIGIN` and `PORT`.
- Mobile app: configure `EXPO_PUBLIC_API_BASE_URL` to the deployed API before EAS builds.

The website, admin portal and mobile app should use separate hostnames/builds. The API is the only service with the Neon secret.

## Official technical references

- Expo SDK 58: https://docs.expo.dev/versions/latest/
- Next.js App Router: https://nextjs.org/docs/app
- Neon connection guide: https://neon.com/docs/get-started/connect-neon
- Neon connection pooling: https://neon.com/docs/connect/connection-pooling
