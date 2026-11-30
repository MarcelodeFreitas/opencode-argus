# opencode-argus

A compact status HUD for OpenCode v2, made for local models.
It works with any provider: it reads whatever model the session uses and shows
a context bar, elapsed session time, folder, tool-call counts and MCP status.

![opencode-argus logo](assets/opencode-argus%20logo.svg)

## Requirements

- **OpenCode v2.4+** (check `opencode --version`). v1 is not supported.
- No npm publish, no build step and no Node install. OpenCode compiles the `.tsx`
  entry when it loads, so the local folder is used as-is.

## Install

The plugin is registered in the global **`cli.json`** (not `opencode.json`, and not
through `opencode plugin add`). Run this in PowerShell — it creates the file only if
it does not exist. If Notepad opens instead, the file already exists: add the path
below to its `plugins` array (create the array if it is missing):

```powershell
$f = "$HOME\.config\opencode\cli.json"
if (Test-Path $f) { notepad $f }
else { [IO.File]::WriteAllText($f, '{ "plugins": ["C:/Users/pc/Documents/GitHub/opencode-argus"] }') }
```

Then restart OpenCode (the HUD loads on start; the folder is watched, but restart is
the only documented route), and open a session. The HUD follows the sidebar: in the
sidebar when it is open, above the prompt when it is closed.

> **Do not use `opencode plugin <path>` or `opencode plugin add <path>`.** In v2,
> `plugin add` takes an npm registry or Git package specifier — not a local folder —
> and writes the *server* config, where a TUI-only package fails to load
> ("Plugin entrypoint not found"). The `cli.json` entry above is the route.

With options, the entry is an object (options must be JSON, use forward slashes):

```json
{ "package": "C:/Users/pc/Documents/GitHub/opencode-argus", "options": { "contextLimit": 32768 } }
```

## Uninstall

Delete the `opencode-argus` entry from `$HOME\.config\opencode\cli.json`, then restart
OpenCode. If the file holds nothing but that one entry, deleting the file works too:

```powershell
Remove-Item "$HOME\.config\opencode\cli.json"
```

Do not delete the file if it holds other settings.

## What it shows

```
[qwen2.5-coder-7b] | opencode-argus | 57m | opencode-argus
Context ██░░░░░░░░░░░░░░░░ 24k/200k 12%
1 MCP
◐ shell: ls -la | ✓ shell ×6
✓ skill: pdf ×2
✓ explore: find auth code
Tokens 48k (in: 40k, out: 6k, cache: 2k)
last request: prompt 24k · new 22k · cache write 0 · cache read 2k · out 1k
```

(The folder name matches the plugin name in the sample only because the sample runs in this repo's folder.)

- **Header:** `[model] | folder | elapsed | opencode-argus`
- **Context:** bar plus `used/total` and a percentage. The bar turns green under 70%,
  yellow from 70% to 90%, and red at 90% and above. Unknown usage shows `?`, never 0.
- **MCP:** `N MCP` / `N MCPs`, hidden when none are connected.
- **Tools:** running tools first as `◐ name: target`, then finished ones as `✓ name ×n` (top 4).
- **Skills:** `✓ skill: name ×n`, hidden when none. Skills come from skill-activation
  messages, not tool parts.
- **Agents:** running `◐ agent: description`, then the last 4 finished `✓ agent: description`, hidden when none.
- **Tokens:** total with the `in:` / `out:` / `cache:` breakdown.
- **Last request:** `prompt`, `new`, `cache write`, `cache read`, `out` for the most recent assistant reply.

The prompt itself is never replaced. In every placement the HUD sits above it in its own
slot, so typing and submitting work exactly like stock OpenCode.

## Set your model's context size

The plugin reads `limit.context` from the model the session uses. Local OpenAI-compatible
servers do not always advertise a context size, so declare each model with an explicit limit.
`limit` needs both `context` and `output`. The plugin's `contextLimit` option is only a
fallback for models without a declared limit.

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "local": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "Local server",
      "options": { "baseURL": "http://localhost:8000/v1" },
      "models": {
        "my-model": {
          "name": "My local model",
          "limit": { "context": 32768, "output": 4096 }
        }
      }
    }
  }
}
```

Set `baseURL` and the model id to whatever your server uses. Set `context` to the context
length the server was started with, which is not always the model's maximum.

## Options

All optional. Pass them as the `options` object of the plugin entry in `cli.json`:

```json
{ "package": "C:/Users/pc/Documents/GitHub/opencode-argus", "options": { "contextLimit": 32768 } }
```

Changes take effect on the next OpenCode start.

| Name | Type | Default | Rule |
|------|------|---------|------|
| `contextLimit` | number | `200000` | Used only when the model reports no limit. Integer > 0. |
| `placement` | `"prompt"` \| `"sidebar"` \| `"auto"` | `"auto"` | `"auto"` uses the sidebar when it is open and falls back above the prompt when it is closed. `"prompt"` and `"sidebar"` force one place. |

Invalid values fall back to the defaults silently, so a typo never breaks the TUI.

With the default `"auto"`, the HUD moves between the two places as you toggle the sidebar.
OpenCode v2 has no public sidebar-visibility flag, so the plugin detects the sidebar by
mounting the HUD only in the sidebar slot while it is open (a per-session counter, which
stays correct across session switches) and hiding the one above the prompt for the same
session. The prompt itself is untouched in every mode. Use `"sidebar"` if you only ever
want it in the sidebar, or `"prompt"` if you never want it there.

## If Context shows `?`

Some OpenAI-compatible servers only report usage when the client asks. With
`@ai-sdk/openai-compatible`, add `"includeUsage": true` to the provider's `options` in
`opencode.json`:

```jsonc
"options": { "baseURL": "http://localhost:8000/v1", "includeUsage": true }
```

If the HUD still shows `?`, the server does not report usage at all. That is fine: the HUD
shows `?` and never invents a number.

## Notes

- If the HUD breaks or errors: uninstall with the steps above, then restart OpenCode.
- If the HUD does not load: check `C:\Users\pc\.local\share\opencode\log\opencode.log`
  for `[tui.slot]` errors or `Invalid V2 TUI plugin module`. A restart is required after
  editing `cli.json`.
- If the HUD does not move between sidebar and prompt as you toggle the sidebar, the
  sidebar-slot detection is the cause — check the log for `[tui.slot]` errors. If another
  plugin also claims the same slots, the HUD may be delayed or hidden; set
  `placement: "sidebar"` to keep it out of the prompt area entirely.
