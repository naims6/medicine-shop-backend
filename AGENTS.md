# AGENTS.md — Shodesh Medicine Shop Backend

> Canonical reference for any AI agent (Copilot, Claude, Gemini, Cursor, etc.) working on this codebase.
> Human contributors should also treat this as the authoritative coding standards document.

---

## 1. Project Overview

| Key              | Value                                                      |
| ---------------- | ---------------------------------------------------------- |
| **Domain**       | Pharmacy / Medicine Shop Point-of-Sale & Inventory System  |
| **Runtime**      | Node.js (ESM)                                              |
| **Framework**    | NestJS 11                                                  |
| **Language**     | TypeScript 5 (strict mode)                                 |
| **ORM**          | Prisma 8 (PostgreSQL)                                      |
| **Auth**         | JWT (access + refresh tokens via httpOnly cookies)         |
| **API style**    | REST, URI-versioned (`/api/v1/…`)                          |
| **Docs**         | Swagger / OpenAPI (`/docs`)                                |
| **Package Mgr**  | pnpm                                                       |
| **Test runner**  | Jest                                                       |

---

## 2. Directory Structure

```
backend/
├── src/
│   ├── main.ts                       # Bootstrap, global pipes/filters/interceptors
│   ├── app.module.ts                 # Root module
│   ├── app.controller.ts             # Health-check / root controller
│   ├── app.service.ts
│   ├── seed.ts                       # Database seeder
│   ├── config/
│   │   ├── env.config.ts             # Centralised env config (validated on boot)
│   │   └── swagger.config.ts         # Swagger/OpenAPI setup
│   ├── prisma/
│   │   ├── contract.prisma           # Prisma schema (single source of truth for DB)
│   │   ├── contract.json             # Emitted contract
│   │   ├── contract.d.ts             # Generated types
│   │   ├── db.ts                     # PrismaClient instance
│   │   ├── prisma.module.ts          # NestJS Prisma module
│   │   └── prisma.service.ts         # Injectable Prisma service
│   ├── common/                       # Shared cross-cutting concerns
│   │   ├── decorators/               # @Auth(), @CurrentUser(), @Roles(), @ApiEnvelope()
│   │   ├── dto/                      # Pagination, error response, user response DTOs
│   │   ├── filters/                  # HttpExceptionFilter (global)
│   │   ├── guards/                   # AuthGuard, RolesGuard
│   │   ├── interceptors/             # TransformInterceptor (envelope wrapper)
│   │   ├── interfaces/               # ApiResponse, AuthenticatedRequest, JwtPayload
│   │   └── types/                    # Enums (Role, UserStatus, SaleStatus, etc.)
│   └── modules/
│       ├── auth/                     # Login, refresh, logout, me
│       ├── users/                    # CRUD for user management (Admin only)
│       ├── medicines/                # Medicine inventory, batches, restocking, search
│       ├── sales/                    # POS transactions, due collection
│       └── dashboard/                # KPIs, sales trends, summary stats
├── test/                             # E2E tests
├── .env.example                      # Required env vars template
├── package.json
├── tsconfig.json
└── tsconfig.build.json
```

---

## 3. Architecture Rules

### 3.1 Module Pattern

Every feature lives in `src/modules/<feature>/` and **must** contain:

| File                      | Purpose                                       |
| ------------------------- | --------------------------------------------- |
| `<feature>.module.ts`     | NestJS module declaration                     |
| `<feature>.controller.ts` | Route handlers only — no business logic        |
| `<feature>.service.ts`    | All business logic and Prisma queries          |
| `dto/*.dto.ts`            | Request/response shapes with class-validator   |

- Controllers **delegate** to services. Never put Prisma calls or business rules in a controller.
- Services receive `PrismaService` via constructor injection — never import `db.ts` directly in a service.
- If a service needs another module's service, inject it; do **not** reach into another module's internals.

### 3.2 Shared Code (`src/common/`)

- Reusable guards, decorators, interceptors, filters, DTOs, interfaces, and enum types go here.
- **Never** place feature-specific logic in `common/`.

### 3.3 Prisma / Database

- The **single source of truth** for the database schema is `src/prisma/contract.prisma`.
- After editing the schema, run `pnpm contract:emit` to regenerate the contract.
- Always use Prisma transactions for operations that touch multiple tables (e.g., creating a sale and decrementing stock).
- Use `Decimal` for all monetary fields — never `Float`.
- Prefer Prisma's built-in pagination (`skip`/`take`) and return `{ data, meta }` from services for paginated endpoints.

### 3.4 Configuration

- All environment variables are validated at startup in `src/config/env.config.ts`.
- Access config exclusively via the exported `config` object — **never** call `process.env` directly outside `env.config.ts`.
- Required variables: `JWT_SECRET`, `JWT_REFRESH_SECRET`, `DATABASE_URL`. See `.env.example`.

---

## 4. API Design Standards

### 4.1 Versioning & Prefix

All routes are prefixed with `/api` and versioned via URI: `/api/v1/…`.

### 4.2 Response Envelope

Every response is wrapped by `TransformInterceptor` into a consistent envelope:

```jsonc
// Success
{ "success": true, "statusCode": 200, "data": { ... } }

// Success (paginated)
{ "success": true, "statusCode": 200, "data": [...], "meta": { "page": 1, "limit": 20, "total": 100, "totalPages": 5 } }

// Error
{ "success": false, "statusCode": 400, "message": "...", "errors": [...], "timestamp": "...", "path": "..." }
```

- **Do not** manually construct the envelope in controllers — the interceptor and exception filter handle it.
- Use `@ApiEnvelope()`, `@ApiArrayEnvelope()`, or `@ApiPaginatedEnvelope()` decorators for Swagger docs.

### 4.3 Validation

- Use `class-validator` decorators on DTOs.
- Global `ValidationPipe` is configured with `whitelist: true` and `forbidNonWhitelisted: true` — unknown fields are rejected.
- Always create separate DTOs for create, update, and query operations.

### 4.4 HTTP Methods & Status Codes

| Operation | Method   | Success Code |
| --------- | -------- | ------------ |
| List      | `GET`    | `200`        |
| Detail    | `GET`    | `200`        |
| Create    | `POST`   | `201`        |
| Update    | `PATCH`  | `200`        |
| Delete    | `DELETE` | `200`        |
| Action    | `POST`   | `200`        |

---

## 5. Authentication & Authorization

### 5.1 Auth Flow

- **Login** (`POST /api/v1/auth/login`) returns a JWT access token (15 min) and sets `accessToken` + `refreshToken` as httpOnly cookies.
- **Refresh** (`POST /api/v1/auth/refresh`) rotates both tokens using the refresh cookie.
- **Logout** (`POST /api/v1/auth/logout`) clears all auth cookies.
- **Me** (`GET /api/v1/auth/me`) returns the current user profile.

### 5.2 Protecting Routes

- Use the composite `@Auth()` decorator (combines `AuthGuard` + `RolesGuard`) on every protected endpoint.
- For admin-only routes: `@Auth(Role.ADMIN)`.
- For any authenticated user: `@Auth()` with no role argument.
- Access the current user in handlers via `@CurrentUser()`.

### 5.3 Rules

- **Never** store tokens in `localStorage` on the frontend — cookies are httpOnly.
- Passwords are hashed with `bcryptjs` — never store or log plaintext passwords.
- Inactive users (`status: Inactive`) are rejected at login and refresh.

---

## 6. Rate Limiting

- Global rate limit: **60 requests / 60 seconds** per client (via `@nestjs/throttler`).
- Auth endpoints have tighter limits:
  - `POST /auth/login` → 5 req / 60 s
  - `POST /auth/refresh` → 10 req / 60 s
- When adding new sensitive endpoints, apply `@Throttle()` with appropriate limits.

---

## 7. Coding Conventions

### 7.1 TypeScript

- **Strict mode** is enabled — never use `any` unless absolutely unavoidable (and add a comment explaining why).
- Use `import type { ... }` for type-only imports.
- Use `.js` extensions in all relative imports (ESM requirement).
- Prefer `interface` for object shapes and `type` for unions/intersections.
- Enums are defined in `src/common/types/` and mirrored in the Prisma schema.

### 7.2 Naming

| Entity                   | Convention                  | Example                        |
| ------------------------ | --------------------------- | ------------------------------ |
| Files                    | `kebab-case`                | `create-medicine.dto.ts`       |
| Classes                  | `PascalCase`                | `MedicinesService`             |
| Interfaces / Types       | `PascalCase`                | `JwtPayload`                   |
| Functions / Methods      | `camelCase`                 | `getAll()`, `findByEmail()`    |
| Constants                | `UPPER_SNAKE_CASE`          | `ACCESS_TOKEN_COOKIE`          |
| DTOs                     | `<Action><Entity>Dto`       | `CreateMedicineDto`            |
| Response DTOs            | `<Entity>ResponseDto`       | `SaleResponseDto`              |
| Enum values              | Match Prisma schema casing  | `Admin`, `Salesman`, `cleared` |

### 7.3 Formatting

- **Prettier** and **ESLint** are configured — run `pnpm format` and `pnpm lint` before committing.
- Max line length: follow the project's Prettier config.
- Use single quotes for strings.
- Trailing commas: `all`.

---

## 8. Error Handling

- Throw NestJS built-in exceptions (`NotFoundException`, `BadRequestException`, `UnauthorizedException`, `ConflictException`, etc.).
- **Never** throw raw `Error` objects — the global `HttpExceptionFilter` distinguishes between `HttpException` and unexpected errors.
- In production, unexpected error messages are masked to `"Internal server error"` to prevent leaking internals.
- Always provide a meaningful, user-friendly error message.

---

## 9. Testing

- Unit tests: `*.spec.ts` files colocated with the source file.
- E2E tests: `test/` directory with `jest-e2e.json` config.
- Run tests: `pnpm test` / `pnpm test:cov` / `pnpm test:e2e`.
- When adding a new service or controller, write corresponding tests.
- Mock `PrismaService` in unit tests — do not hit a real database.

---

## 10. Git & Workflow

- **Never** commit `.env` files — only `.env.example`.
- **Never** commit `node_modules/`, `dist/`, or `coverage/`.
- Write clear, descriptive commit messages in imperative mood (e.g., "Add medicine batch update endpoint").
- One logical change per commit.

---

## 11. Common Commands

```bash
# Install dependencies
pnpm install

# Start development server (with hot reload)
pnpm start:dev

# Build for production
pnpm build

# Start production server
pnpm start:prod

# Emit Prisma contract after schema changes
pnpm contract:emit

# Seed the database
pnpm seed

# Run linter
pnpm lint

# Format code
pnpm format

# Run unit tests
pnpm test

# Run tests with coverage
pnpm test:cov

# Run E2E tests
pnpm test:e2e
```

---

## 12. Adding a New Feature — Checklist

1. **Create the module** under `src/modules/<feature>/`.
2. **Define DTOs** with `class-validator` decorators in `dto/`.
3. **Write the service** — inject `PrismaService`, implement business logic.
4. **Write the controller** — use `@Auth()`, `@ApiTags()`, `@ApiEnvelope()`, proper HTTP methods and status codes.
5. **Register the module** in `AppModule` imports.
6. **Update Prisma schema** if new tables/fields are needed → `pnpm contract:emit`.
7. **Write tests** — at minimum a service unit test.
8. **Run** `pnpm lint && pnpm test` before marking complete.

---

## 13. Security Rules

- **Never** disable or bypass `AuthGuard` on endpoints that handle user data.
- **Never** expose internal error stacks, DB query details, or raw Prisma errors to the client.
- **Never** log sensitive data (passwords, tokens, full credit card numbers).
- **Always** validate and sanitize all user input via DTOs and `ValidationPipe`.
- **Always** use parameterized queries (Prisma handles this — never concatenate raw SQL).
- Keep dependencies up to date — run `pnpm audit` regularly.

---

## 14. Performance Guidelines

- Use Prisma `select` / `include` to avoid over-fetching — never `SELECT *` equivalent.
- Use database indexes (already defined in `contract.prisma`) for frequently queried fields.
- For list endpoints, **always** paginate — never return unbounded result sets.
- Use `@Throttle()` on expensive or abusable endpoints.

---

## 15. Do Not

| ❌ Do Not                                              | ✅ Instead                                              |
| ------------------------------------------------------ | ------------------------------------------------------- |
| Import `process.env` directly                          | Use `config` from `env.config.ts`                       |
| Put business logic in controllers                      | Put it in the corresponding service                     |
| Use `any` type                                         | Use proper types or `unknown` with type guards          |
| Return raw Prisma entities from controllers            | Map to response DTOs                                    |
| Create circular module dependencies                    | Extract shared logic into `common/` or a shared module  |
| Use `Float` / `number` for money                       | Use `Decimal` with `precision: 10, scale: 2`            |
| Skip validation on request bodies                      | Always use DTOs with class-validator                     |
| Hardcode secrets or config values                      | Use environment variables via `env.config.ts`            |
| Install packages with `npm`                            | Use `pnpm` exclusively                                  |

---

*Last updated: 2026-11-23*
