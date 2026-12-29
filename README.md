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

