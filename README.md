# opencode-argus

A compact status HUD above the OpenCode prompt, made for local models.
It works with any provider: it reads whatever model the session uses and shows
a context bar, elapsed session time, folder, tool-call counts and MCP status.

![opencode-argus logo](assets/opencode-argus%20logo.svg)

## Install

1. Close OpenCode.
2. Run in PowerShell: `opencode plugin C:\Users\pc\Documents\GitHub\opencode-argus -g`
3. Start OpenCode and open a session. The HUD follows the sidebar: in the sidebar when it is open, above the prompt when it is closed.

`-g` is required. Without it, OpenCode writes to `.opencode\` in the current folder only.
This needs no Node, no build step and no JSON editing: OpenCode's installer does it all.

## Uninstall

```powershell
$f="$HOME\.config\opencode\tui.json"; [IO.File]::WriteAllLines($f, [string[]](Get-Content $f | Where-Object { $_ -notmatch 'opencode-argus' }))
```

Then restart OpenCode. The optional cleanup below removes the cached copy.

Optional cleanup: `Remove-Item -Recurse -Force "$HOME\.cache\opencode\packages\opencode-argus*"`

## What it shows

```
[qwen2.5-coder-7b] | opencode-argus | 57m | opencode-argus
Context ██░░░░░░░░░░░░░░░░ 24k/200k 12%
1 MCP
bash ×6 · read ×1
```

(The folder name matches the plugin name in the sample only because the sample runs in this repo's folder.)

- **Header:** `[model] | folder | elapsed | opencode-argus`
- **Context:** bar plus `used/total` and a percentage. The bar turns green under 70%,
  yellow from 70% to 90%, and red at 90% and above. Unknown usage shows `?`, never 0.
- **MCP:** `N MCP` / `N MCPs`, hidden when none are connected.
- **Tools:** up to 4 tool-call counts, e.g. `bash ×6 · read ×1`.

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

All optional. Pass them as the second item of the plugin entry in `tui.json`:

```json
["opencode-argus", { "contextLimit": 32768 }]
```

Changes take effect on the next OpenCode start.

| Name | Type | Default | Rule |
|------|------|---------|------|
| `contextLimit` | number | `200000` | Used only when the model reports no limit. Integer > 0. |
| `barWidth` | number | `18` | Integer from 4 to 60. |
| `showTools` | boolean | `true` | Hides the tools line. |
| `showMCP` | boolean | `true` | Hides the MCP line (it is already hidden at 0). |
| `refreshMs` | number | `30000` | Timer for elapsed time only. Minimum 1000. |
| `placement` | `"prompt"` \| `"sidebar"` \| `"auto"` | `"auto"` | `"auto"` uses the sidebar when it is open and falls back above the prompt when it is closed. `"prompt"` and `"sidebar"` force one place. |

Invalid values fall back to the defaults silently, so a typo never breaks the TUI.

With the default `"auto"`, the HUD moves between the two places as you toggle the
sidebar. The prompt itself is untouched in every mode. Use `"sidebar"` if you only
ever want it in the sidebar, or `"prompt"` if you never want it there.

## If Context shows `?`

Some OpenAI-compatible servers only report usage when the client asks. With
`@ai-sdk/openai-compatible`, add `"includeUsage": true` to the provider's `options` in
`opencode.jsonc`:

```jsonc
"options": { "baseURL": "http://localhost:8000/v1", "includeUsage": true }
```

If the HUD still shows `?`, the server does not report usage at all. That is fine: the HUD
shows `?` and never invents a number.

## Notes

- If the HUD breaks the prompt (missing or cannot submit): uninstall with the line above,
  or set `placement: "sidebar"`. `opencode --pure` starts without external plugins.
- If another plugin also replaces the prompt, set `placement: "sidebar"`.
