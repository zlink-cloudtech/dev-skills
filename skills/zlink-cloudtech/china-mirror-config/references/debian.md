# Debian Configuration Guide

## Detection

```bash
lsb_release -a
# Or
cat /etc/os-release
```

Note the `VERSION_CODENAME` (e.g., `bookworm`, `bullseye`, `buster`).

## Configuration Files

- **DEB822 (Debian 12 Bookworm+)**: `/etc/apt/sources.list.d/debian.sources`
- **Traditional (Debian 11 and earlier)**: `/etc/apt/sources.list`

## TUNA Help Page

- **URL**: `https://mirrors.tuna.tsinghua.edu.cn/help/debian/`

## Components

| Component | Description | Notes |
|-----------|-------------|-------|
| `main` | Free/open-source software | Always include |
| `contrib` | Free software depending on non-free | Optional |
| `non-free` | Non-free software | Optional |
| `non-free-firmware` | Firmware packages (non-free) | **Debian 12+ only** |

> **Important**: `non-free-firmware` was split from `non-free` in Debian 12 (Bookworm). Do NOT add it for Debian 11 or earlier.

## Config Templates

### Debian 12 (Bookworm) — DEB822 Format

File: `/etc/apt/sources.list.d/debian.sources`

```
Types: deb
URIs: https://mirrors.tuna.tsinghua.edu.cn/debian
Suites: bookworm bookworm-updates bookworm-backports
Components: main contrib non-free non-free-firmware
Signed-By: /usr/share/keyrings/debian-archive-keyring.gpg

Types: deb
URIs: https://security.debian.org/debian-security
Suites: bookworm-security
Components: main contrib non-free non-free-firmware
Signed-By: /usr/share/keyrings/debian-archive-keyring.gpg
```

> Security updates (`bookworm-security`) should remain at **`security.debian.org`** — TUNA mirrors security updates with a delay.

### Debian 11 (Bullseye) — Traditional Format

File: `/etc/apt/sources.list`

```
deb https://mirrors.tuna.tsinghua.edu.cn/debian/ bullseye main contrib non-free
# deb-src https://mirrors.tuna.tsinghua.edu.cn/debian/ bullseye main contrib non-free

deb https://mirrors.tuna.tsinghua.edu.cn/debian/ bullseye-updates main contrib non-free
# deb-src https://mirrors.tuna.tsinghua.edu.cn/debian/ bullseye-updates main contrib non-free

deb https://mirrors.tuna.tsinghua.edu.cn/debian/ bullseye-backports main contrib non-free
# deb-src https://mirrors.tuna.tsinghua.edu.cn/debian/ bullseye-backports main contrib non-free

deb https://security.debian.org/debian-security bullseye-security main contrib non-free
# deb-src https://security.debian.org/debian-security bullseye-security main contrib non-free
```

## Execution Steps

### Debian 12+ (DEB822)

1. **Backup original**:
   ```bash
   sudo cp /etc/apt/sources.list.d/debian.sources /etc/apt/sources.list.d/debian.sources.bak.$(date +%Y%m%d)
   ```
2. **Write new config** (use the Bookworm template above, substituting codename if needed):
   ```bash
   sudo tee /etc/apt/sources.list.d/debian.sources <<'EOF'
   <paste template here>
   EOF
   ```
3. **Verify**:
   ```bash
   sudo apt update
   ```

### Debian 11 and Earlier (Traditional)

1. **Backup**:
   ```bash
   sudo cp /etc/apt/sources.list /etc/apt/sources.list.bak.$(date +%Y%m%d)
   ```
2. **Write new config**:
   ```bash
   sudo tee /etc/apt/sources.list <<'EOF'
   <paste template here>
   EOF
   ```
3. **Verify**:
   ```bash
   sudo apt update
   ```

## Common Pitfalls

- **Wrong codename**: Always confirm with `lsb_release -c` before writing the config.
- **`non-free-firmware` on Debian 11**: This component does not exist on Debian 11 — adding it causes `apt update` errors.
- **Security mirror**: Do not replace `security.debian.org` with TUNA for security repos; TUNA's security mirror lags behind official.
- **Mixing formats**: Do not use both DEB822 (`*.sources`) and traditional (`sources.list`) files for the same repo — they will conflict.
