---
name: china-mirror-config
description: Helps configure software mirrors in China network environments. Based on Tsinghua TUNA help pages, it guides navigation, decision-making, configuration preview, and execution for various software sources, package managers, or system mirrors.
license: Complete terms in LICENSE.txt
metadata:
  organization: zlink-cloudtech
  author: zlink-cloudtech
  version: "0.3.2"
  homepage: https://github.com/zlink-cloudtech/agent-skills
  tags:
    - mirror
    - china
    - network
    - configuration
    - tuna
  draft: false
---

# China Mirror Configuration

## When to Use This Skill

Use this skill when:
- The user needs to configure software mirrors (e.g., pip, npm, ubuntu, docker) to improve download speed in China.
- The user mentions "mirror", "source", "TUNA", or "slow download" in a Chinese network context.
- You need to look up configuration steps from `mirrors.tuna.tsinghua.edu.cn`.

## Workflow

Follow this unified workflow for all requests:

1.  **Identify Target**: Determine the specific software/OS (e.g., Ubuntu 22.04, PyPI for pip/poetry) and the intended scope (temporary vs. permanent, user vs. system).
2.  **Navigate Help**: Locate the correct TUNA help page using `references/index.md` logic.
3.  **Read & Decide**: Read the specific help page or reference doc to extract configuration steps matching the user's environment.
4.  **Preview**: Summary the planned changes (files to edit, commands to run) and potential risks (e.g., overwriting system sources).
5.  **Confirm**: Ask for user confirmation before executing any write operations.
6.  **Execute**: Apply the configuration (backup first if modifying system files).
7.  **Verify**: Run a verification command (e.g., `apt update`, `pip config list`) to ensure the mirror is active.

## References

- **[TUNA Navigation & General Rules](references/index.md)**: How to find help pages, URL patterns, and safety rules.
- **[Ubuntu Configuration](references/ubuntu.md)**: Specifics for Ubuntu `sources.list`/`ubuntu.sources`, version handling, and security repos.
- **[Debian Configuration](references/debian.md)**: Specifics for Debian `sources.list`/`debian.sources`, version/component handling, and security repos.
- **[Python (PyPI) Configuration](references/python.md)**: Guidelines for `pip`, `pdm`, `poetry`, and `uv`.
- **[Generic Playbook](references/generic-playbook.md)**: How to handle software not covered by specific reference docs (fallback procedure).

## Safety & Best Practices

- **Backup**: Always backup configuration files before overwriting (e.g., `cp /etc/apt/sources.list /etc/apt/sources.list.bak`).
- **HTTPS**: Prefer HTTPS mirrors where possible.
- **User vs System**: For language package managers (pip, npm), prefer user-level config unless system-wide is explicitly requested.
- **Official Docs**: If TUNA help is outdated or ambiguous, cross-reference with official documentation if possible, or warn the user.
