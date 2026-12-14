# PANARA Backend Architecture

## Runtime

Satu binary Go, satu proses, satu HTTP server. Tidak ada microservice deployment, Redis, Pub/Sub, Cloud Scheduler, atau Cloud Storage.

```mermaid
flowchart TD
    Client[React Web Client] --> HTTP[Single Gin HTTP Server]
    HTTP --> Router[Router - endpoint mapping]
    Router --> Middleware[JWT / Role / Jurisdiction / Internal Token]
    Middleware --> Handler[Handler - parsing, request validation, response envelope]
    Handler --> Controller[Controllers - business logic and SQL]
    Controller --> PG[(PostgreSQL + pgvector)]
    Controller --> SB[Supabase Storage REST]
    Controller --> Google[Google OIDC verification]
    Controller --> Captcha[Turnstile / reCAPTCHA Siteverify]
```

## Layer responsibilities

- `router`: hanya method, path, middleware, dan handler operation.
- `handler`: JSON/multipart parsing, query/path extraction, validasi request dasar, error mapping, dan response envelope.
- `controller`: seluruh use-case, business validation, SQL/query, transaction, audit call, and integration orchestration.
- `middleware`: access token validation, role gate, account active/banned check, and internal bearer-token gate.
- `database`: PostgreSQL connection pool.
- `security`: RS256 JWT, Argon2id password, in-memory jti revocation and rate limiter.
- `storage`: Supabase Storage upload via REST API.

## Transaction boundaries

Operations that change multiple relational rows (refresh rotation, receipt item synchronization, feedback voting, batch receipt publication, clarification insertion, and admin deactivation) use PostgreSQL transactions. Audit rows are append-only through a database trigger. In this MVP scaffold, audit inserts for several operations happen after the main transaction commits; see `IMPLEMENTATION_BOUNDARIES.md`.

## Redis replacement

- Access-token denylist: in-memory `RevocationStore`.
- Rate limiting: in-memory `Limiter`.
- Macro dashboard cache: PostgreSQL materialized view only.
- Since this is a single-process deployment, in-memory state is not shared across replicas and is reset on process restart.
