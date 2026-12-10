# Generic Playbook

Use this workflow when the target software does not have a dedicated reference file in this skill.

## 1. Locate Help Page

1.  Try constructing the URL: `https://mirrors.tuna.tsinghua.edu.cn/help/<software_name>/`
    - Examples: `centos`, `debian`, `archlinux`, `brew`, `docker-ce`.
2.  If that fails, use `explore` agent or search tool to find the correct help URL on the TUNA site.

## 2. Analyze Help Content

Extract the following from the help page:
- **OS/Version Dependencies**: Does the config depend on OS version (e.g., Debian Bookworm vs Bullseye)?
- **File Location**: Where is the config file? (e.g., `/etc/yum.repos.d/`, `~/.npmrc`)
- **Commands**: Are there commands to run? (e.g., `sed -i ...`)
- **Revert/Backup**: Is there a default backup strategy?

## 3. Execution Plan

1.  **State the Plan**: "I found the TUNA help page for <software>. Here is the plan..."
2.  **Show Changes**: "I will modify <file> to point to `mirrors.tuna.tsinghua.edu.cn`."
3.  **Risk Check**: "This will replace your current repositories."
4.  **Confirm**: "Do you want to proceed?"

## 4. Fallback

If no TUNA page exists or the content is unclear:
1.  Inform the user: "TUNA does not appear to have a help page for <software>."
2.  Suggest alternatives (e.g., official docs, other mirrors like Aliyun/USTC if known, but prioritize TUNA as per this skill's scope).
3.  Ask for manual input: "If you have a specific mirror URL you'd like to use, I can help configure it."
