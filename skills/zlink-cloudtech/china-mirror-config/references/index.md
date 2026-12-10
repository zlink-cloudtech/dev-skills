# TUNA Navigation & General Rules

## Help Page Navigation

- **Base URL**: `https://mirrors.tuna.tsinghua.edu.cn/help/`
- **Pattern**: `https://mirrors.tuna.tsinghua.edu.cn/help/<package_name>/`
  - Examples:
    - `/help/ubuntu/`
    - `/help/pypi/`
    - `/help/anaconda/`
    - `/help/docker-ce/`
- **Note**: The root `/help/` URL often redirects to a specific page (e.g., AOSP). Do not assume it lists all help pages. You must construct the target URL based on the software name.

## General Risk Management

1.  **Backup**:
    - BEFORE modifying any system configuration file, create a backup.
    - Command pattern: `sudo cp <file> <file>.bak.$(date +%Y%m%d)`
2.  **Root Privileges**:
    - System files (e.g., `/etc/apt/*`) require `sudo`.
    - User config files (e.g., `~/.pip/pip.conf`) do NOT require `sudo`.
3.  **Version Matching**:
    - Mirrors often rely on OS codenames (e.g., `jammy`, `focal`).
    - Verify the current system version (`lsb_release -c` or `cat /etc/os-release`) before writing config.
4.  **Verification**:
    - After configuration, always run a non-destructive command to verify connectivity.
    - Example: `apt update`, `pip install --dry-run <package>`
