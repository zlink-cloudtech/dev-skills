# Shell Completion

## Contents

- [Design](#design)
- [Registration](#registration)
- [Bash Script Template](#bash-script-template)
- [Zsh Script Template](#zsh-script-template)
- [Fish Script Template](#fish-script-template)
- [PowerShell Script Template](#powershell-script-template)
- [Postinstall Auto-Registration (Windows)](#postinstall-auto-registration-windows)
- [Sync Rule](#sync-rule)

## Design

- **Embedded scripts**: bash / zsh / fish / powershell as string constants in `completion.ts`
- **Command**: `mytool completion [bash|zsh|fish|powershell]` — output to stdout
- **Dynamic completion**: supports fetching options from API
- **PowerShell**: uses `Register-ArgumentCompleter -Native` with `$commandAst` parsing; reads config from `~/.mytoolrc.json` + env var
- **Windows postinstall**: `postinstall.js` automatically appends a loader line to both PS 7 (`PowerShell/profile.ps1`) and PS 5.1 (`WindowsPowerShell/profile.ps1`) profiles — zero manual setup for Windows users

## Registration

```typescript
const BASH_SCRIPT = `...`;
const ZSH_SCRIPT = `...`;
const FISH_SCRIPT = `...`;

export function registerCompletion(program: Command): void {
  program
    .command("completion [shell]")
    .description("Output shell completion script")
    .action((shell?: string) => {
      const scripts: Record<string, string> = {
        bash: BASH_SCRIPT, zsh: ZSH_SCRIPT, fish: FISH_SCRIPT, powershell: POWERSHELL_SCRIPT,
      };
      const target = shell ?? "bash";
      if (scripts[target]) process.stdout.write(scripts[target]);
      else { process.stderr.write(`Unsupported shell: ${target}\n`); process.exitCode = 1; }
    });
}
```

## Bash Script Template

```bash
_mytool_completion() {
  local cur prev command
  _init_completion || return

  # Top-level completion
  if [[ $COMP_CWORD -eq 1 ]]; then
    COMPREPLY=($(compgen -W "download list show upload init config sync add installed completion" -- "${cur}"))
    return
  fi

  command="${COMP_WORDS[1]}"

  # Filter out already-used options
  _filter_used_options() {
    local opts="$1"; shift
    local used=("$@")
    for u in "${used[@]}"; do
      opts="${opts//$u/}"
    done
    echo "$opts"
  }

  case "${command}" in
    download)
      case "${prev}" in
        --agent) COMPREPLY=($(compgen -W "copilot claude roo" -- "${cur}")) ;;
        --output) COMPREPLY=($(compgen -d -- "${cur}")) ;;
        *) local opts=$(_filter_used_options "--agent --output --force" "${COMP_WORDS[@]:2}")
           COMPREPLY=($(compgen -W "${opts}" -- "${cur}")) ;;
      esac ;;
    config)
      if [[ $COMP_CWORD -eq 2 ]]; then
        COMPREPLY=($(compgen -W "set-token set-registry set-release-token set-update-check set-update-protocol show" -- "${cur}"))
      fi ;;
    completion)
      COMPREPLY=($(compgen -W "bash zsh fish powershell" -- "${cur}")) ;;
  esac
}
complete -F _mytool_completion mytool
```

## Zsh Script Template

```zsh
#compdef mytool
_mytool() {
  local -a commands=(
    'download:Download and install'
    'list:List available items'
    'show:Show item details'
    'upload:Upload a package'
    'config:Manage configuration'
    'completion:Output shell completion'
  )
  _arguments -C '1:command:->command' '*::args:->args'
  case $state in
    command) _describe 'commands' commands ;;
    args)
      case $words[1] in
        download) _arguments \
          '--agent[Target agent]:agent:(copilot claude roo)' \
          '--output[Output directory]:dir:_directories' \
          '--force[Overwrite existing]' ;;
        config) _arguments '1:subcommand:(set-token set-registry show)' ;;
        completion) _arguments '1:shell:(bash zsh fish powershell)' ;;
      esac ;;
  esac
}
_mytool
```

## Fish Script Template

```fish
# Top-level commands
function __mytool_no_subcommand
  set -l cmd (commandline -opc)
  test (count $cmd) -eq 1
end

complete -c mytool -n __mytool_no_subcommand -a "download list show upload config completion" -f

# download options
complete -c mytool -n "__fish_seen_subcommand_from download" -l agent -a "copilot claude roo" -f
complete -c mytool -n "__fish_seen_subcommand_from download; not __fish_option_seen --force" -l force -f
complete -c mytool -n "__fish_seen_subcommand_from download" -l output -r -F

# completion shells
complete -c mytool -n "__fish_seen_subcommand_from completion" -a "bash zsh fish powershell" -f
```

## PowerShell Script Template

Activation:
```powershell
# One-time in-session:
Invoke-Expression (& mytool completion powershell | Out-String)

# Persistent — add to $PROFILE:
mytool completion powershell >> $PROFILE
```

```powershell
Register-ArgumentCompleter -Native -CommandName mytool -ScriptBlock {
  param($wordToComplete, $commandAst, $cursorPosition)

  function Get-MyToolRegistry {
    if ($env:MYTOOL_REGISTRY) { return $env:MYTOOL_REGISTRY }
    $rc = Join-Path $HOME '.mytoolrc.json'
    if (Test-Path $rc) {
      try {
        $cfg = Get-Content $rc -Raw | ConvertFrom-Json
        if ($cfg.registry) { return $cfg.registry }
      } catch {}
    }
    return 'https://registry.example.com'
  }

  function Get-MyToolRefs {
    try {
      $registry = Get-MyToolRegistry
      $items = Invoke-RestMethod -Uri "$registry/items" -ErrorAction Stop
      $items | ForEach-Object { $_.name }
    } catch {}
  }

  function Get-LocalMyToolRefs {
    if (Test-Path './items.local' -PathType Container) {
      Get-ChildItem './items.local' -Directory | ForEach-Object { "local:$($_.Name)" }
    }
  }

  function Test-FlagUsed($flag) {
    $commandAst.CommandElements | Where-Object { $_.ToString() -eq $flag } | Select-Object -First 1
  }

  function New-Completion($text, $tooltip) {
    [System.Management.Automation.CompletionResult]::new($text, $text, 'ParameterValue', $tooltip)
  }

  $elements = $commandAst.CommandElements
  $nElements = $elements.Count
  $subcommand = if ($nElements -gt 1) { $elements[1].ToString() } else { '' }
  # prevToken: second-to-last token, accounting for whether $wordToComplete is still being typed
  $prevToken = if ($wordToComplete -and $nElements -ge 2) {
    $elements[$nElements - 2].ToString()
  } elseif (-not $wordToComplete -and $nElements -ge 1) {
    $elements[$nElements - 1].ToString()
  } else { '' }

  # Top-level subcommand completion
  if ($nElements -le 2 -and $subcommand -eq $wordToComplete) {
    $commands = @(
      @{ name = 'download';   help = 'Download and install' }
      @{ name = 'list';       help = 'List available items' }
      @{ name = 'show';       help = 'Show item details' }
      @{ name = 'upload';     help = 'Upload a package' }
      @{ name = 'config';     help = 'Manage configuration' }
      @{ name = 'completion'; help = 'Output shell completion script' }
    )
    $commands | Where-Object { $_.name -like "$wordToComplete*" } | ForEach-Object {
      New-Completion $_.name $_.help
    }
    return
  }

  $agentValues = @('copilot', 'claude', 'roo')

  switch ($subcommand) {
    'download' {
      if ($prevToken -eq '--agent') {
        $agentValues | Where-Object { $_ -like "$wordToComplete*" } | ForEach-Object { New-Completion $_ 'Agent' }
        return
      }
      if ($prevToken -eq '--output') {
        Get-ChildItem -Directory | Where-Object { $_.Name -like "$wordToComplete*" } | ForEach-Object { New-Completion $_.Name 'Directory' }
        return
      }
      if (-not $wordToComplete.StartsWith('-')) {
        @(Get-MyToolRefs) + @(Get-LocalMyToolRefs) | Where-Object { $_ -like "$wordToComplete*" } | ForEach-Object { New-Completion $_ 'Item ref' }
        return
      }
      # Flag deduplication: only suggest flags not already on the command line
      $opts = @('--agent', '--output', '--force') | Where-Object { -not (Test-FlagUsed $_) }
      $opts | Where-Object { $_ -like "$wordToComplete*" } | ForEach-Object { New-Completion $_ $_ }
    }
    'config' {
      $configSub = if ($nElements -gt 2) { $elements[2].ToString() } else { '' }
      if ($prevToken -eq 'config' -or $configSub -eq $wordToComplete) {
        $configSubcmds = @(
          @{ name = 'set-token';    help = 'Save auth token' }
          @{ name = 'set-registry'; help = 'Save registry URL' }
          @{ name = 'show';         help = 'Show config' }
        )
        $configSubcmds | Where-Object { $_.name -like "$wordToComplete*" } | ForEach-Object {
          New-Completion $_.name $_.help
        }
        return
      }
    }
    'completion' {
      @('bash', 'zsh', 'fish', 'powershell') | Where-Object { $_ -like "$wordToComplete*" } | ForEach-Object { New-Completion $_ $_ }
    }
  }
}
```

### Key PowerShell Patterns

| Pattern | How | Why |
|---------|-----|-----|
| Parse active subcommand | `$elements[1].ToString()` | CommandAst gives structured AST |
| Detect previous token | Adjust for `$wordToComplete` being typed vs. empty | PS completer fires mid-token |
| Top-level guard | `$nElements -le 2 -and $subcommand -eq $wordToComplete` | Avoids completing subcommands for positional args inside a command |
| Flag deduplication | `Test-FlagUsed` via `$commandAst.CommandElements` lookup | Hides already-present flags |
| CompletionResult | `[System.Management.Automation.CompletionResult]::new($text, $text, 'ParameterValue', $tooltip)` | Standard PS completion type |
| Dynamic API fetch | `Invoke-RestMethod` wrapped in `try/catch` | Silently skips on error |

## Postinstall Auto-Registration (Windows)

Windows users rarely run manual shell configuration steps. The `postinstall.js` script
automatically registers the PowerShell completion loader when the CLI package is installed
via `npm install`.

### Implementation (`scripts/postinstall.js`)

```js
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * On Windows, appends a PowerShell completion loader to the CurrentUserAllHosts
 * profile for both PS 7 (PowerShell/) and PS 5.1 (WindowsPowerShell/).
 * Skips silently if the profile already contains a tool entry.
 * Safe to call multiple times (idempotent).
 *
 * @param {string} [homedir]   - override home directory (used in tests)
 * @param {string} [platform]  - override process.platform (used in tests)
 */
export async function applyPowerShellCompletion(homedir, platform = process.platform) {
  if (platform !== "win32") return;

  const home = homedir ?? os.homedir();
  const TOOL = "mytool"; // replace with your CLI name
  const loaderLine =
    `\r\n# ${TOOL} shell completion (added by postinstall)\r\n` +
    `if (Get-Command ${TOOL} -ErrorAction SilentlyContinue) { Invoke-Expression (& ${TOOL} completion powershell | Out-String) }\r\n`;

  const profilePaths = [
    path.join(home, "Documents", "PowerShell", "profile.ps1"),       // PS 7
    path.join(home, "Documents", "WindowsPowerShell", "profile.ps1"), // PS 5.1
  ];

  for (const profilePath of profilePaths) {
    try {
      // idempotency: skip if profile already contains a tool entry
      try {
        const existing = await fs.promises.readFile(profilePath, "utf8");
        if (existing.includes(TOOL)) continue;
      } catch {
        // file doesn't exist yet — continue to create it
      }

      // ensure profile directory exists
      fs.mkdirSync(path.dirname(profilePath), { recursive: true });

      // append loader line
      await fs.promises.appendFile(profilePath, loaderLine);
      console.log(`[${TOOL}] PowerShell completion registered:`, profilePath);
    } catch (err) {
      console.warn(`[${TOOL}] postinstall: could not register PowerShell completion for`,
        profilePath + ":", err.message);
    }
  }
}

// Run when executed directly (not when imported by tests)
const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  await applyPowerShellCompletion();
}
```

Add a matching type declaration in `scripts/postinstall.d.ts`:
```ts
export declare function applyPowerShellCompletion(homedir?: string, platform?: string): Promise<void>;
```

### `package.json` hook

```json
{
  "scripts": {
    "postinstall": "node scripts/postinstall.js"
  }
}
```

### Required Test Cases

Inject `homedir` and `platform` to test cross-platform on any OS:

| Case | Call | Assert |
|------|------|--------|
| PS-1: non-Windows skip | `applyPowerShellCompletion(tmpHome, "linux")` | `appendFile` not called |
| PS-2: writes both profiles | `applyPowerShellCompletion(tmpHome, "win32")` | Both `PowerShell/profile.ps1` and `WindowsPowerShell/profile.ps1` contain `"mytool completion powershell"` |
| PS-3: idempotent | call twice with `"win32"` | Loader comment appears exactly once in profile |
| PS-4: non-fatal on error | mock `appendFile` to reject | `resolves.toBeUndefined()`, `console.warn` called with `"postinstall"` |

### Behaviour Summary

| Scenario | Result |
|----------|--------|
| First `npm install` on Windows | Loader line appended to both `PowerShell/profile.ps1` and `WindowsPowerShell/profile.ps1`; parent dirs created if needed |
| Re-install / `npm install` again | Profile already contains tool name → skipped (idempotent) |
| Profile file write fails (permissions) | Warning printed to stderr; process continues (non-fatal) |
| Non-Windows OS | Returns immediately, no files touched |
| Profile directory does not exist | `mkdirSync({ recursive: true })` creates it before appending |

## Sync Rule

> **IMPORTANT — Shell completion sync rule:** `cli/src/commands/completion.ts` contains
> the embedded bash, zsh, fish, and powershell completion scripts. Whenever a CLI command
> or option is **added, removed, or renamed**, the completion scripts **must be updated in
> the same commit**:
>
> | Change | What to update in `completion.ts` |
> |--------|-----------------------------------|
> | New subcommand added | Add to `commands` variable (bash), `_describe` list (zsh), `complete … -a <cmd>` lines (fish) |
> | New option on a subcommand | Add to the `case` block (bash), `_arguments` list (zsh), `complete … -l <opt>` lines (fish); if it takes a value, also handle `prev` matching (bash) |
> | Option removed or renamed | Remove/rename in all three shell blocks and update `_filter_used_options` (bash) / `__fish_option_seen` guards (fish) |
> | Subcommand removed | Remove its `case` entry (bash), `args` block (zsh), and all related fish `complete` lines |
>
> Always update the corresponding test in `tests/integration/completion.test.ts`
> to assert the new flag/command is present in all affected shell scripts.

Copy this block verbatim into `## Sync Rules` in your `AGENTS.md` / `CLAUDE.md`.
Auto-injected by `scripts/scaffold.sh --with-completion`.
