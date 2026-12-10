# Ubuntu Configuration Guide

## Detection

- **Check Version**:
  ```bash
  lsb_release -a
  # Or
  cat /etc/os-release
  ```
  Note the `Codename` (e.g., `noble`, `jammy`, `focal`).

## Configuration Files

- **Traditional**: `/etc/apt/sources.list`
- **DEB822 (Newer)**: `/etc/apt/sources.list.d/ubuntu.sources` (Used in Ubuntu 24.04+ Noble Numbat)

## TUNA Help Page

- **URL**: `https://mirrors.tuna.tsinghua.edu.cn/help/ubuntu/`
- **Content to Extract**:
  - The source template for the specific version.
  - Whether to enable source code repositories (`deb-src`).
  - **Security Repos**: TUNA often recommends keeping `security.ubuntu.com` or using the mirror's security path. Check user preference.

## Execution Steps

1.  **Backup**: `sudo cp /etc/apt/sources.list /etc/apt/sources.list.bak`
2.  **Generate Config**: Create the new file content based on the TUNA template and system codename.
3.  **Write**: Use `sudo tee` to write the file.
4.  **Update**: Run `sudo apt update` to verify.
