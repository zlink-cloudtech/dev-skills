# Configuration Reference — {{NAME}}

**Status**: Stable | **Last Updated**: {{DATE}}

---

## Overview

Configuration is resolved in priority order: **environment variables > config file > defaults**.

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `{{ENV_PREFIX}}_TOKEN` | — | Auth token; overrides config file |

## Config File (`~/.{{RC_NAME}}rc.json`)

Location: `~/.{{RC_NAME}}rc.json` (created automatically on first install, mode `600`).

Managed via CLI:

```bash
{{BIN_NAME}} config set-token <token>
{{BIN_NAME}} config show
```

| Field | Type | Description |
|-------|------|-------------|
| `token` | string | Auth token |

## Priority

```
Environment variable  →  ~/.{{RC_NAME}}rc.json  →  built-in default
```

Environment variables always win. The config file is the recommended way to persist settings.
