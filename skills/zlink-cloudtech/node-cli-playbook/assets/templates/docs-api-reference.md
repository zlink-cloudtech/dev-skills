# API Reference — {{NAME}}

**Status**: Stable | **Last Updated**: {{DATE}}

---

## Base URL

```
http://localhost:${PORT:-3000}
```

## Authentication

- **Upload endpoints** (`POST`) — require `Authorization: Bearer <token>` (validated against `REGISTRY_TOKEN` env var)
- **Read endpoints** (`GET`) — unauthenticated by default (`REGISTRY_PUBLIC_READ=true`); set to `false` to require token on all endpoints

## Routes

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/health` | No | Health check |

### GET /health

Returns `200 OK` when the server is running.

**Response:**

```json
{ "status": "ok" }
```
