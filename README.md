# Exercise


## Project run instructions (Podman)

Requires Podman with `podman compose`.

```sh
podman compose up --build
```

This starts PostgreSQL, applies the migrations and the translation glossary, loads `database/findings.json`, and starts the server. Then open:

- Web UI: http://127.0.0.1:3000
- REST API: http://127.0.0.1:3000/api/findings (for example, a search for "phishing": http://127.0.0.1:3000/api/findings?q=phishing)
- MCP endpoint: http://127.0.0.1:3000/mcp

The server is published on `127.0.0.1` only. Loading the data is safe to re-run: `podman compose up` again does not create duplicates. To start over with an empty database, run `podman compose down -v`.

### Tests and checks

The tests run on the host and need Node.js 26.8.1 (pinned in `.nvmrc`).

```sh
cp .env.example .env
npm ci
npm test                   # unit tests, no database needed
npm run test:integration   # needs the database from `podman compose up -d db`
npm run typecheck
npm run lint
```


## Technology stack

| Part | Technology |
|---|---|
| Language | TypeScript 6.0.3 on Node.js 26.8.1 |
| Backend | Express 5.3, zod 4.6 for input validation, `pg` 8.23 with plain SQL |
| Database and search | PostgreSQL 18.7 with Estonian and English full-text search, `unaccent` and `pg_trgm` |
| Frontend | React 19.3, built with Vite 8.4 |
| MCP | Hand-written Streamable HTTP endpoint, spec 2026-07-28 |
| Logging and headers | pino, helmet |
| Tests and lint | `node:test`, supertest, ESLint with `typescript-eslint` |
| Containers | Podman and `podman compose` |

- **TypeScript everywhere.** The backend, frontend and import scripts share one language, and the API types live in a shared `types` package used by both sides. TypeScript 6.0 is the newest version that `typescript-eslint` supports.
- **Express.** Widely known. zod validates every query parameter and MCP tool argument, and bad input gets a 400 (REST) or `-32602` (MCP).
- **Plain SQL instead of an ORM.** Search relies on PostgreSQL features (`tsvector`, `ts_headline`, trigram similarity), and an ORM would hide them.
- **React.** It escapes all data by default, which matters because the data contains `<script>` and `javascript:` payloads. `dangerouslySetInnerHTML` is banned by a lint rule. No state library, UI kit or CSS framework.
- **Hand-written MCP.** The official SDK was too new to rely on for the 2026-07-28 spec when this was built. REST and MCP call the same use cases.
- **Security headers.** helmet sets a strict Content-Security-Policy and `Referrer-Policy: no-referrer`, so source sites never see the app's address.
- **Containers.** One multi-stage image runs as the non-root `node` user and serves the API, `/mcp` and the built frontend. compose starts `db`, a one-off `migrate` step and `api`.
- **No external services.** Everything runs locally: no cloud APIs, no hosted search and no translation service, so findings data never leaves the server.
- **Tests without a framework.** `node:test` is built into Node, so there is no Jest or Vitest dependency. The integration tests run against a real PostgreSQL database, in temporary databases that are dropped afterwards.

### Backend architecture

The backend uses clean architecture with four layers in `backend/src/`:

| Layer | Contains | May import from |
|---|---|---|
| `domain/` | The finding model, the cleaning rules for each field, query parsing, highlighting | nothing |
| `application/` | Use cases: search findings, get a finding, list cases and types, import findings and the glossary. `ports.ts` defines what they need from storage | `domain` |
| `infrastructure/` | The PostgreSQL repository and migrations, reading the JSON files, configuration | `domain`, `application` |
| `interfaces/` | The REST API (`http/`), the MCP endpoint (`mcp/`), and what both share (`shared/`) | `domain`, `application` |

The entry points `main.ts`, `migrate.ts`, `ingest.ts` and `glossary.ts` wire the layers together. The import rules are enforced by ESLint, so a layer that reaches outward fails the lint.

The layers keep the business logic independent of frameworks, the database and other external tools, so the infrastructure can be replaced and each part can be tested and changed on its own. The use cases only depend on the interfaces in `application/ports.ts`, not on PostgreSQL or the JSON files. Replacing the database or the data source means writing a new implementation of those interfaces in `infrastructure/`, and the domain, the use cases, the REST API and the MCP endpoint stay as they are. This is separation of concerns: each layer has one responsibility, so a change to the cleaning rules, the search or an endpoint stays in one place. The REST API and the MCP endpoint call the same use cases, so a search gives the same results through either one.


### Data storage

The findings are stored in PostgreSQL 18 rather than in memory, so the API stays stateless and can run as several instances against the same data. PostgreSQL also provides the Estonian and English stemming used for search, so no separate search engine is needed.

The database is not encrypted in this exercise. In production, columns that are only looked up by exact value could be encrypted, with a keyed hash to find them. The searched text (entities and notes) has to stay readable to the database, so it is protected by disk encryption, TLS to the database, encrypted backups and access control.

### Authentication and access control

There is no authentication and no access control: anyone who can reach the server can read every finding. To limit who can reach it, the server listens on `127.0.0.1` only, answers only to the host names in `ALLOWED_HOSTS`, and the MCP endpoint refuses origins not in `ALLOWED_ORIGINS`.

A production system would need single sign-on for the UI and REST API, OAuth for MCP, and roles that limit which findings or cases each user can see.

### Logging

The server logs every request as one JSON line to stdout, using pino, with the method, URL, status, duration and a request id. Search queries and MCP tool calls are logged with what was searched, so the logs are a record of what was searched and when. Refused requests, rate limits and timeouts are logged as warnings. On an unexpected error the client gets only `Internal error`, and the stack trace goes to the log.

Without authentication, the log can only record the client's address, not the user. The logs contain search queries, so they need the same protection as the database.

### Web application attacks

- **XSS.** React escapes everything it renders, and lint rules ban `dangerouslySetInnerHTML`, computed links and `window.open`. A Content-Security-Policy allows scripts only from the app itself.
- **CSRF.** There are no cookies or sessions to abuse. The REST API is read-only, and MCP accepts only JSON `POST` requests with an allowed `Origin`.
- **SQL injection.** User input reaches the database only as query parameters.
- **OS command injection.** The app never runs shell commands.

### Cross-language search

Search uses PostgreSQL full-text search with Estonian and English stemming, plus a hand-maintained translation table between the two languages.

Each note is indexed with the stemmer for its language, so word forms match (`serverist` and `serverile`). Queries are also expanded through the table (`phishing` = `õngitsus`), at most 5 translations per word. Each query word is also matched as a piece of the notes, so `kampaania` finds the compound `õngitsuskampaanias`.

The table makes every match predictable and explainable, and nothing leaves the server. The cost is upkeep: its terms were picked from this dataset, and new vocabulary has to be added by hand. A production system could translate notes at import with a self-hosted model and index the translations too. The glossary would stay for cybersecurity terms that general translation models get wrong, such as `õngitsus` = `phishing`. This project uses only the glossary, because an accurate local model is a heavy download and would need its own testing.

### Search filters

`C-104`, `c-104` and `c104` are treated as `C-104` in the UI, the REST API and MCP. Every search in the UI is kept in the page address, so it can be shared, bookmarked or reopened with the back button. The parameter names are the same as in the REST API.

The MCP `search_findings` tool has fewer filters on purpose: no sort, no issue filters and no source id filter. Fewer options leave an agent fewer ways to go wrong.
