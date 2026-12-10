# Python (PyPI) Configuration Guide

## Supported Tools

- **pip** (Standard)
- **pdm**
- **poetry**
- **uv** (High performance)

## TUNA Help Page

- **URL**: `https://mirrors.tuna.tsinghua.edu.cn/help/pypi/`

## Configuration Strategies

### 1. Temporary Use (Recommended for one-off)

- **pip**: `pip install -i https://pypi.tuna.tsinghua.edu.cn/simple <package>`
- **uv**: `uv pip install -i https://pypi.tuna.tsinghua.edu.cn/simple <package>`

### 2. Permanent Configuration (User Scope)

- **pip**:
  ```bash
  pip config set global.index-url https://pypi.tuna.tsinghua.edu.cn/simple
  ```
  (Updates `~/.config/pip/pip.conf` or similar)

- **poetry**:
  ```bash
  poetry source add --priority=default mirrors https://pypi.tuna.tsinghua.edu.cn/simple/
  ```

- **pdm**:
  ```bash
  pdm config pypi.url https://pypi.tuna.tsinghua.edu.cn/simple
  ```

- **uv**:
  Create or edit `/etc/uv/uv.toml` (or user config at `~/.config/uv/uv.toml`):
  ```toml
  python-install-mirror  = "https://gh.llkk.cc/https://github.com/astral-sh/python-build-standalone/releases/download"
  [[index]]
  url = "https://mirrors.tuna.tsinghua.edu.cn/pypi/web/simple/"
  default = true
  ```

## Verification

- Check config: `pip config list`
- Test install: `pip install --dry-run some-package`
