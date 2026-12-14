# FreelanceFlow Backend API

Production-oriented multi-tenant SaaS backend for **FreelanceFlow**, empowering freelancers to manage clients, projects, auto-generated invoices, payment installments, payment transactions, and business analytics.

---

## 1. Project Overview

FreelanceFlow provides a secure, multi-tenant REST API where every freelancer (`User`) manages their own isolated business data:

- Manage **clients** (contact details, company info, notes).
- Manage **projects** and their lifecycle statuses (`PLANNED`, `IN_PROGRESS`, `ON_HOLD`, `COMPLETED`, `CANCELLED`).
- Automatically create **exactly one invoice** alongside **invoice items** and **payment installments** in a single atomic transaction whenever a project is created.
- Calculate all monetary subtotals, taxes, discounts, totals, and payment progress strictly on the backend using integer-cent precision.
- Record and update **payment transactions** against installments (`PENDING`, `COMPLETED`, `FAILED`), counting only `COMPLETED` payments toward paid balances and preventing overpayment.
- Generate downloadable **PDF invoices** via `pdfkit`.
- Track business performance via **dashboard** metrics and monthly revenue time series.

---

## 2. Technology Stack

- **Runtime**: Node.js 20 LTS (JavaScript, CommonJS)
- **Web Framework**: Express.js
- **ORM & Database**: Prisma ORM + PostgreSQL 16
- **Authentication & Security**:
  - `jsonwebtoken` (15-minute JWT access tokens)
  - `bcrypt` (password hashing)
  - Rotating 7-day refresh tokens (SHA-256 hashed in DB, delivered via signed `HttpOnly` cookie with reuse detection and origin verification)
  - `helmet`, `cors`, `express-rate-limit`, `cookie-parser`
- **Validation**: Zod (`body`, `query`, `params`, and startup environment validation)
- **Logging**: Winston (structured JSON in production, colorized console logs in development, sensitive key redaction)
- **PDF Generation**: PDFKit
- **API Documentation**: OpenAPI 3.0.3 (`docs/openapi.yaml`) + Swagger UI (`/api/docs`)
- **Infrastructure & CI**: Docker, Docker Compose, GitHub Actions

---

## 3. Architecture Explanation

FreelanceFlow uses a **Modular Monolith Architecture**:

- **Single Deployable Process**: One Node.js / Express application backed by one PostgreSQL database.
- **Layered Separation inside Each Module**:
  - `*.routes.js`: Express router, authentication/CSRF middleware, rate limiters, and Zod validation middleware binding.
  - `*.validation.js`: Zod schemas for `params`, `query`, and `body`.
  - `*.controller.js`: Thin HTTP transport handlers extracting validated inputs and returning standardized JSON envelopes.
  - `*.service.js`: Domain logic, multi-tenant ownership enforcement (`userId`), integer-cent calculations, and Prisma transactions.
- **Shared Cross-Cutting Infrastructure**:
  - `src/config/`: Environment validation, Prisma singleton, Winston logger.
  - `src/common/`: Auth/CSRF middleware, request validation middleware, centralized error handling, `AppError` & error codes, pagination, response envelopes, and integer-cent money helpers.

---

## 4. Project Folder Structure

```text
freelanceflow-backend/
├── src/
│   ├── app.js
│   ├── server.js
│   ├── config/
│   │   ├── env.js
│   │   ├── database.js
│   │   └── logger.js
│   ├── common/
│   │   ├── middleware/
│   │   │   ├── auth.middleware.js
│   │   │   ├── error.middleware.js
│   │   │   ├── validate.middleware.js
│   │   │   └── not-found.middleware.js
│   │   ├── errors/
│   │   │   ├── app-error.js
│   │   │   └── error-codes.js
│   │   └── utils/
│   │       ├── async-handler.js
│   │       ├── money.js
│   │       ├── pagination.js
│   │       └── response.js
│   ├── modules/
│   │   ├── auth/
│   │   ├── users/
│   │   ├── clients/
│   │   ├── projects/
│   │   ├── invoices/
│   │   ├── payments/
│   │   └── dashboard/
│   └── routes/
│       └── index.js
├── prisma/
│   ├── schema.prisma
│   └── seed.js
├── docs/
│   └── openapi.yaml
├── .github/
│   └── workflows/
│       └── ci.yml
├── .env.example
├── .eslintrc.json
├── .gitignore
├── .dockerignore
├── Dockerfile
├── compose.yaml
├── package.json
└── README.md
```

---

## 5. Database Relationships

All models are defined in [prisma/schema.prisma](prisma/schema.prisma):

- **User → RefreshToken (`1:N`)**: A user can hold multiple refresh token sessions. Only SHA-256 `tokenHash` is persisted.
- **User → Client (`1:N`)**: Each client belongs to exactly one `userId`.
- **User → Project (`1:N`)** & **Client → Project (`1:N`)**: A client can have multiple projects; deleting a client with existing projects is restricted.
- **Project → Invoice (`1:1`)**: Enforced at the database level with `@unique` on `Invoice.projectId`. Creating a project atomically creates its single invoice.
- **Invoice → InvoiceItem (`1:N`)**: Line items store `quantity`, `unitPrice`, and backend-computed `subtotal`.
- **Invoice → PaymentInstallment (`1:N`)**: Invoices split into milestones (e.g., 30% Down Payment, 70% Final Payment) whose amounts must sum exactly to `Invoice.total`.
- **PaymentInstallment → Payment (`1:N`)**: Each installment can receive multiple partial payment transactions. Only `COMPLETED` payments count toward installment and invoice paid amounts.

---

## 6. Environment Variable Setup

1. Copy the example environment file:

```bash
cp .env.example .env
```

2. Update `.env` with strong random secrets for `JWT_ACCESS_SECRET`, `COOKIE_SECRET`, and `POSTGRES_PASSWORD`:

| Variable | Description | Default / Example |
| --- | --- | --- |
| `NODE_ENV` | Runtime environment (`development`, `test`, `production`) | `development` |
| `PORT` | HTTP server port | `5000` |
| `POSTGRES_USER` | PostgreSQL username | `freelanceflow` |
| `POSTGRES_PASSWORD` | PostgreSQL password | `change_me_strong_db_password` |
| `POSTGRES_DB` | PostgreSQL database name | `freelanceflow_db` |
| `DATABASE_URL` | Prisma connection string using Docker service host `postgres` | `postgresql://freelanceflow:...@postgres:5432/freelanceflow_db?schema=public` |
| `JWT_ACCESS_SECRET` | Signing secret for JWT access tokens (min 32 chars) | - |
| `JWT_ACCESS_EXPIRES_IN` | Access token TTL | `15m` |
| `REFRESH_TOKEN_EXPIRES_IN` | Refresh token TTL | `7d` |
| `COOKIE_SECRET` | HMAC secret for signing cookies (min 32 chars) | - |
| `FRONTEND_URL` | Allowed CORS & cookie Origin (comma-separated if multiple) | `http://localhost:3000` |
| `BCRYPT_SALT_ROUNDS` | Bcrypt work factor (`10`–`14`) | `12` |
| `RATE_LIMIT_WINDOW_MS` | Rate-limit window in milliseconds | `900000` |
| `RATE_LIMIT_MAX` | General API requests per window | `100` |
| `AUTH_RATE_LIMIT_MAX` | Auth endpoint requests per window | `20` |
| `LOG_LEVEL` | Winston log level | `info` |

All variables are validated at startup via Zod in `src/config/env.js`; the server exits immediately if required values are missing or invalid.

---

## 7. Docker Setup Instructions

The Dockerfile uses a **multi-stage build** based on `node:20-alpine`:

- **Builder stage**: Installs `openssl`, `python3`, `make`, and `g++`, runs `npm ci --omit=dev`, and executes `npx prisma generate`.
- **Runner stage**: Copies production `node_modules` (including generated Prisma Client), application source, and OpenAPI docs into a minimal Alpine image running as a non-root user (`appuser`).

`compose.yaml` orchestrates:
1. **`postgres` (`postgres:16-alpine`)**: Persists data in the named volume `postgres_data`, exposes port `5432`, and configures a `pg_isready` health check.
2. **`api`**: Built from `Dockerfile`, connects over the internal bridge network `freelanceflow_network` using hostname `postgres`, loads `.env`, and waits on `condition: service_healthy`.

---

## 8. Starting the Application with Docker Compose

Build and start the PostgreSQL database and API server:

```bash
docker compose up --build -d
```

View logs:

```bash
docker compose logs -f api
```

Stop containers (preserving database volume):

```bash
docker compose down
```

---

## 9. Running Prisma Migrations Manually

Because `prisma db push` is not suitable for production schema lifecycle management, use Prisma Migrate inside the running `api` container (or a one-off container):

Create and apply an initial migration during development:

```bash
docker compose exec api npx prisma migrate dev --name init
```

Apply existing migrations in staging/production:

```bash
docker compose exec api npx prisma migrate deploy
```

Seed demo data:

```bash
docker compose exec api npm run prisma:seed
```

---

## 10. API Endpoint Documentation

Base URL: `/api/v1` (Interactive Swagger UI available at `/api/docs`; full spec in `docs/openapi.yaml`).

### Auth
- `POST /api/v1/auth/register` — Register a new user
- `POST /api/v1/auth/login` — Authenticate and receive access token + refresh cookie
- `POST /api/v1/auth/refresh` — Rotate refresh token cookie and receive a new access token
- `POST /api/v1/auth/logout` — Revoke refresh token and clear cookie
- `GET /api/v1/auth/me` — Get current authenticated user

### Users
- `GET /api/v1/users/me` — Get user profile
- `PATCH /api/v1/users/me` — Update user name/email
- `PATCH /api/v1/users/me/password` — Change password and revoke all active refresh tokens

### Clients
- `POST /api/v1/clients` — Create client
- `GET /api/v1/clients` — List clients (paginated, searchable, sortable)
- `GET /api/v1/clients/:id` — Get client details
- `PATCH /api/v1/clients/:id` — Update client
- `DELETE /api/v1/clients/:id` — Delete client (blocked if projects/invoices exist)

### Projects
- `POST /api/v1/projects` — Create project + auto-created invoice, items, and installments in one transaction
- `GET /api/v1/projects` — List projects (paginated, filterable by `status`/`clientId`, searchable)
- `GET /api/v1/projects/:id` — Get project with linked invoice and payment progress
- `PATCH /api/v1/projects/:id` — Update project metadata
- `PATCH /api/v1/projects/:id/status` — Update project status
- `DELETE /api/v1/projects/:id` — Delete project (blocked if completed payments exist)

### Invoices
- `GET /api/v1/invoices` — List invoices with computed payment progress
- `GET /api/v1/invoices/:id` — Get invoice with items, installments, payments, and progress
- `PATCH /api/v1/invoices/:id` — Update invoice items, tax, discount, dates, or installments
- `GET /api/v1/invoices/:id/pdf` — Download generated PDF invoice

### Payments
- `GET /api/v1/payments` — List payment transactions
- `GET /api/v1/payments/:id` — Get payment details
- `POST /api/v1/payments` — Record payment transaction (blocks overpayment, recalculates statuses)
- `PATCH /api/v1/payments/:id` — Update payment transaction and recalculate statuses

### Dashboard
- `GET /api/v1/dashboard/summary` — Business KPIs (clients, projects, invoiced/collected/outstanding totals, collection rate)
- `GET /api/v1/dashboard/revenue` — Monthly collected & invoiced revenue time series
- `GET /api/v1/dashboard/recent-projects` — Recent projects with invoice progress
- `GET /api/v1/dashboard/recent-invoices` — Recent invoices with payment progress

---

## 11. Authentication Flow

1. **Register / Login**: The server hashes/verifies passwords using `bcrypt`, signs a 15-minute JWT access token (`Authorization: Bearer <token>`), and generates a cryptographically random 48-byte refresh token.
2. **Refresh Token Storage**: Only the **SHA-256 hash** of the refresh token is stored in the `refresh_tokens` table. The raw token is placed in a signed, `HttpOnly`, `SameSite=Lax`, path-scoped (`/api/v1/auth`) cookie (`Secure: true` in production).
3. **Token Rotation & Reuse Detection**: Calling `POST /api/v1/auth/refresh` validates the request `Origin`/`Referer`, verifies the signed cookie, revokes the presented refresh token, and issues a brand-new refresh token + access token inside a transaction. If a previously revoked refresh token is replayed, all active sessions for that user are immediately revoked.
4. **Logout**: Calling `POST /api/v1/auth/logout` revokes the token in PostgreSQL and clears the cookie.

---

## 12. Security Considerations

- **Multi-Tenant Isolation**: Every service query scopes records by the verified JWT `req.user.id` (never trusting `userId` from request bodies/params).
- **CSRF Protection**: Cookie-authenticated endpoints (`/auth/refresh`, `/auth/logout`) enforce `Origin`/`Referer` validation against `FRONTEND_URL` in addition to `SameSite` cookies.
- **No Trust in Client Totals**: Invoice line item subtotals, totals, installment sums, and overpayment checks are computed strictly on the backend using integer cents.
- **Rate Limiting & Headers**: Helmet security headers, strict CORS allow-list, bounded JSON payloads (`1mb`), global API rate limits, and stricter auth rate limits.
- **Log Redaction**: Sensitive keys (`password`, `token`, `authorization`, `cookie`, `secret`) are automatically redacted by Winston, and production error responses omit stack traces.

---

## 13. Future AWS Deployment Architecture

When scaling to AWS:

- **Compute**: Deploy the container image to **Amazon ECS (Fargate)** behind an **Application Load Balancer (ALB)** with HTTPS termination via **AWS Certificate Manager (ACM)**.
- **Database**: Migrate PostgreSQL to **Amazon RDS for PostgreSQL** in private subnets with automated backups, Multi-AZ failover, and encryption at rest.
- **Secrets & Config**: Store `DATABASE_URL`, `JWT_ACCESS_SECRET`, and `COOKIE_SECRET` in **AWS Secrets Manager** or **SSM Parameter Store** injected into ECS task definitions.
- **Observability**: Forward Winston JSON stdout logs directly to **Amazon CloudWatch Logs** and wire `/api/v1/health` as the ALB target group health check.
- **CI/CD**: Extend `.github/workflows/ci.yml` to push tagged Docker images to **Amazon ECR**, run `prisma migrate deploy` as an ECS one-off migration task, and perform rolling ECS service updates.
