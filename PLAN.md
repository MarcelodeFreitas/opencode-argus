> **SUPERSEDED - OpenCode v2.** This document is the original v1 implementation plan
> (OpenCode 1.18.31, `api.slots.register`, `session_prompt` replacement, `tui.json`).
> It is kept as a historical record. Do not read the v1 API claims as current.
>
> **Binding plan: PLAN-v2.md** (binary-verified 2026-11-29). It is the binding spec for this repo.
>
> What is true now (v2.4.2, per PLAN-v2.md):
> - Entry is `Plugin.define({ id, setup })` from `@opencode/plugin/tui`; `exports["./tui"]` -> `./src/tui.tsx` (no build step).
> - The prompt is **never replaced**: the HUD renders via `session.composer.top` (append) and `sidebar.content` (prepend).
> - `placement: "auto"` (default) detects the sidebar with a per-session counter in setup; the prompt-side HUD hides itself while the sidebar of the same session is mounted.
> - The HUD reads `context.data` (reactive): `session.get`, `session.message.list`, `location.model.list(session.location)`, `location.mcp.server.list(session.location)`.
> - v2 tool names: `bash` -> `shell`, `task` -> `subagent` (input `agent`), `skill` takes `id` and activation is its own `type: "skill"` message.
> - Theme tokens come from `context.theme` (ResolvedTheme): `text.base/muted/faint`, `text.feedback.{info,warning,success,error}.base`.
> - Registration is `cli.json` (`plugins` array), not `tui.json`; the install route is the hand-written `cli.json` entry, not `opencode plugin <path> -g`.
> - No devDependencies (types come from the runtime .d.ts files); `npm test` runs the pure helpers; a Babel compile check (host presets) is the syntax gate.
> - Options kept: `contextLimit` and `placement` (everything else cut per PLAN-v2.md section 9).
>
> PLAN-v2.md is the binding spec; this file is kept for historical reference.


# opencode-argus: implementation plan

A small OpenCode TUI plugin that shows a status HUD below the prompt. It works with any
provider, and it is built for local OpenAI-compatible servers (vLLM, LM Studio,
llama.cpp, and others). Target: OpenCode 1.18.31 on Windows.

Install has the highest priority. The user runs one command and nothing else.

---

## 1. Summary and scope

**In scope**
- One TUI plugin with one entry file, plus one pure formatting module.
- Placement: directly below the session prompt.
- Lines shown (same order as the Claude HUD):
  1. Header: `[model] | folder | elapsed | opencode-argus`
  2. Context: bar, plus `used/total` and a percentage
  3. MCP count (only when at least one MCP server is connected)
  4. Tools: finished `✓ bash ×6`, running `◐ read: ...file.js`
  5. Skills: `✓ skill: pdf ×2`
  6. Agents (subagent calls): `✓ explore: find auth code`, `◐` while running
  7. Tokens totals: `Tokens 48k (in: 40k, out: 6k, cache: 2k)`
  8. Last request: `last request: prompt 24k · new 22k · cache write 0 · cache read 2k · out 1k`
- Install with one command from the local folder:
  `opencode plugin C:\Users\pc\Documents\GitHub\opencode-argus -g`. Uninstall with a single
  PowerShell line. (`opencode plugin opencode-argus -g` only works after a future npm publish,
  which the user decides on later.)
- No user build step, no runtime dependencies, and no required config.

**Out of scope (removed from the Claude HUD)**
- Usage and quota bars, reset times, and cost or API-equivalent `$`. They do not apply to
  local models, so they are removed entirely (no option for them).
- Publishing to npm. That is for later, and the user decides (section 9.4).
- Any code that knows about a specific backend. The plugin reads whatever provider and model
  the session uses. The recommended setup is to declare each local model in `opencode.jsonc`
  with an explicit `limit.context` (section 9.5). `contextLimit` is only a fallback.

**Decisions on the optional lines**
- MCP count: **keep, but hide it when the count is 0.** MCP servers work the same with
  local models, and the line costs nothing when none are connected.
- Tokens totals and last-request lines: **keep** (Claude HUD parity). They show local token
  counts only, never cost. Each has an option (`showTokens`, `showLastRequest`).
- Skills and agents lines: **keep**, hidden when there is nothing to show.

---

## 2. Decisions and open questions

**Answered by the user**

| # | Question | Answer |
|---|----------|--------|
| Q1 | Header slogan | Show `opencode-argus` as the last header item. No slogan. |
| Q4 | Publish to npm? | **No.** The publish step stays listed as "later, user decision", with no commands. |
| Q5 | Which local backend? | The plugin stays backend-agnostic. Best practice: declare each local model in `opencode.jsonc` with an explicit `limit.context`. The plugin reads that value; `contextLimit` is only the fallback. |
| Q6 | Stale local provider block in `opencode.jsonc` | Already removed by the user. Nothing to do. |

**Still open (each has a default used if there is no answer)**

| # | Question | Default |
|---|----------|---------|
| Q2 | Keep the MCP line? | Keep it, hidden when the count is 0 (`showMCP: true`). |
| Q3 | Keep a `Tokens` totals line? | No. |
| Q7 | `C:\Users\pc\.opencode\opencode.json` lists a plugin named `"list"`. It looks like someone ran `opencode plugin list` by mistake, which installed the unrelated npm package `list`. Remove it? | Recommend removing it. This plan does not edit the file. |
| Q8 | The old `C:\Users\pc\.config\opencode\plugins\hud\` folder probably never loads (see section 3). Delete it once argus works? | Leave it alone. Mention it in the final report. |
| Q9 | Show the percentage next to `24k/200k`? | Yes: `24k/200k 12%`. It is cheap and quick to read. |
| Q10 | Mark the total when it comes from the `contextLimit` fallback rather than the model? | No marker. The README explains the fallback. |

---

## 3. Verified API facts vs. assumptions

Sources checked:
- **[TYPES]** `C:\Users\pc\.config\opencode\node_modules\@opencode-ai\plugin\dist\tui.d.ts` (v1.18.31)
- **[SDK]** `C:\Users\pc\.config\opencode\node_modules\@opencode-ai\sdk\dist\v2\gen\types.gen.d.ts`
- **[BIN]** strings in `C:\ProgramData\chocolatey\lib\opencode\tools\opencode.exe` (a Bun bundle; the JS is readable)
- **[CLI]** output of `opencode plugin --help`

**Important finding:** the reference plugin `plugins\hud\tui.tsx` does **not** match the
1.18.31 API. It uses `setup(context)`, `context.ui.slot({append: "session.composer.top"})`,
`context.data.*` and `theme.text.muted`. None of these exist in [TYPES], and the binary has
no `session.composer.top` string. Its file is also in a subfolder, which the directory scan
(`{plugin,plugins}/*.{ts,js}`) does not match. Use it only for its formatting helpers and
its logic for counting tools and computing "used". Do not copy its API calls.

| # | Item | Status | Source, or how to verify |
|---|------|--------|--------------------------|
| V1 | TUI module shape: `export default { id?: string, tui: (api, options, meta) => Promise<void> }`. A module must not export both `server` and `tui`. | Verified | [TYPES] `TuiPluginModule`; [BIN] "must default export either server() or tui(), not both" |
| V2 | A plugin loaded from a path must export `id`. A plugin loaded from npm falls back to `package.json` `name`. | Verified | [BIN] "Path plugin ... must export id". Export `id: "opencode-argus"` anyway. |
| V3 | The loader finds the TUI entry through `package.json` `exports["./tui"]` (string, or an object with `import`/`default`). | Verified | [BIN] `vJ()`; the install error lists `exports["./tui"]`, `exports["./server"]`, `main`, `oc-themes`. |
| V4 | `opencode plugin <module>` installs the package, reads its manifest, finds targets, and writes the entry into config. A tui target is written to the `tui` config file. Without `-g` it writes to `<project>\.opencode\`. With `-g` it writes to the global config dir (`C:\Users\pc\.config\opencode\`). `-f` replaces an existing version. | Verified | [CLI]; [BIN] `$9()`, `D3()`, `z(e)` returns `.opencode` or `Path.config`, `G(kind)` returns `"tui"` |
| V5 | `opencode plugin` also takes a local path (absolute, `./`, or `file://`) as well as an npm name. | Verified | [BIN] `pQ(q){if(Jq(q))return Xq(q) ...}`, where `Jq` = `file://`, `.`, or an absolute path (including `C:\`) |
| V6 | There is no `opencode plugin remove` command. | Verified | [CLI] lists install only. Uninstall is done in section 9.3. |
| V7 | `package.json` `engines.opencode` is checked against the running version for npm plugins. | Verified | [BIN] `mQ()`: "Plugin requires opencode X but running Y" |
| V8 | The host provides `solid-js`, `solid-js/store`, `@opentui/solid` and `@opentui/solid/jsx-runtime` at runtime, so the plugin needs no runtime dependencies. | Verified | [BIN] runtime specifier map `aV0` |
| V9 | `.tsx` files are compiled with babel-preset-solid (universal, `@opentui/solid`) at load time, so a path install needs no build. | Verified for paths **outside** `node_modules` | [BIN] `ch()` filter `^(?!.*[/\\]node_modules[/\\]).*\.[cm]?[jt]sx` |
| A1 | **A `.tsx` entry also works when installed from npm**, where the file sits under `...\.cache\opencode\packages\<name>\node_modules\`. A community HUD ships `./tui` as `./src/tui.tsx` this way, but the V9 regex suggests that files under `node_modules` are skipped. | **Assumed (critical)** | Implementation step 9: copy the repo into `C:\Users\pc\AppData\Local\Temp\argus-nm\node_modules\opencode-argus\`, install that path with `-g`, and start the TUI. If the HUD fails to load, use fallback F1. |
| V10 | Host slot names: `app`, `app_bottom`, `home_logo`, `home_prompt`, `home_prompt_right`, `session_prompt`, `session_prompt_right`, `home_bottom`, `home_footer`, `sidebar_title`, `sidebar_content`, `sidebar_footer`. There is no "above the prompt" slot. | Verified | [TYPES] `TuiHostSlotMap` |
| V11 | The host renders `<Slot name="session_prompt" mode="replace" session_id visible disabled on_submit ref>` around the default prompt, and passes `right={<Slot name="session_prompt_right" session_id/>}`. In `replace` mode, plugin output replaces the default prompt. | Verified | [BIN] session route render; slot `replace` logic |
| A2 | Registering slots: `api.slots.register({ slots: { session_prompt: (ctx, props) => JSX } })`, where `ctx.theme` is the `TuiTheme`. | Assumed | [TYPES] gives `TuiSlotPlugin = Omit<SolidPlugin<...>, "id">`. Read the `SolidPlugin` type in `@opentui/solid@0.4.5` (devDependency) at `node_modules/@opentui/solid/**/*.d.ts`. |
| A3 | The HUD can sit above the prompt by replacing `session_prompt` and rendering `<box column><Hud/><api.ui.Prompt .../></box>`, passing every host prop through (`sessionID`, `visible`, `disabled`, `onSubmit`, `ref`, `right`). | Assumed | Manual test (section 8.2): typing, submitting, and Esc must all still work. If not, set `placement: "sidebar"` (fallback F2). |
| V12 | State API: `api.state.session.get(id)` returns `Session`; `api.state.session.messages(id)` returns `Message[]`; `api.state.part(messageID)` returns `Part[]`; `api.state.provider` is `Provider[]` with `models[id].limit.context`; `api.state.mcp()` returns `{name,status}[]`; `api.state.path.directory`. | Verified | [TYPES] `TuiState` |
| V13 | `AssistantMessage` has `role: "assistant"`, `providerID`, `modelID`, and `tokens.{input, output, reasoning, cache.read, cache.write}`. `ToolPart` has `type: "tool"` and `tool` (the name). `Session.time.created` is a number, and `Session.model` is `{id, providerID}`. | Verified | [SDK] |
| A4 | `Session.time.created` is in milliseconds. | Assumed | Keep the reference guard: if the value is `< 1e10`, multiply by 1000. |
| A5 | `api.state` is reactive (a Solid store), so the HUD updates when a message arrives without waiting for the timer. | Assumed | Manual test: the context numbers change as soon as a reply finishes. |
| V14 | Theme colors: `api.theme.current.{text, textMuted, primary, success, warning, error, borderSubtle}` (RGBA). The reference keys `theme.text.base/muted/faint` do not exist. | Verified | [TYPES] `TuiThemeCurrent` |
| V15 | In `opencode.jsonc`, a provider model accepts `limit: { context: number, input?: number, output: number }`. If you give `limit`, both `context` and `output` are required. | Verified | [BIN] config model schema: `limit:D.optional(D.Struct({context:D.Finite,input:D.optional(D.Finite),output:D.Finite}))` |
| A6 | Models declared in `opencode.jsonc` with no `limit` report `limit.context` as `0` or leave it undefined. | Assumed | Treat any value that is not a positive number as unknown, then use `contextLimit`. |
| A7 | OpenAI-compatible servers report `usage` on streamed replies only if the client asks (`stream_options.include_usage`). With `@ai-sdk/openai-compatible` this may need `"includeUsage": true` in the provider `options`. | Assumed | Manual test with the user's backend. If `tokens.input` stays 0, the HUD shows `?` and the README gives the tip. |
| A8 | Global TUI config file name is `tui.json` (it does not exist yet; `opencode plugin -g` creates it). | Assumed | After the dev install, run `Get-ChildItem C:\Users\pc\.config\opencode\tui.json*` and read the file. |
| A9 | A plugin entry can carry options: `["opencode-argus", { "contextLimit": 32768 }]`, and they reach `tui(api, options)`. | Assumed | [BIN] `pluginOptions()` / `mJ()` read `spec[1]`. Verify by setting `barWidth: 10` once. |
| A10 | The theme has no `faint` token, so the empty bar `░` uses `borderSubtle` as its dim color. Its visibility on light and dark themes is not yet known. | Assumed | Manual test (section 8.2, step 8). If it is hard to see, switch it to `textMuted`. |

**Fallbacks**
- **F1 (if A1 fails):** keep `src/tui.tsx` as the source and add a dev-only script that compiles it
  with `@babel/core` + `babel-preset-solid` (`generate: "universal"`, `moduleName: "@opentui/solid"`)
  to `dist/tui.js`. Commit `dist/tui.js` and point `exports["./tui"]` at it. The user still never builds anything.
- **F2 (if A3 fails):** make `placement: "sidebar"` the default. It uses `sidebar_content`, which is
  append mode and cannot break the prompt.

---

## 4. File layout

```
opencode-argus/
  package.json
  src/tui.tsx        TUI entry: reads state, renders the HUD (Solid/OpenTUI JSX)
  src/format.js      pure helpers, no imports: fmtK, bar, pct, fmtElapsed, toolsLine, contextText, colorFor
  test/format.test.js node:test unit tests for format.js
  README.md          install (3 steps) first, then options, uninstall, troubleshooting
  LICENSE            MIT
  assets/            already exists (logo); referenced from the README
  .gitignore         node_modules
```

`format.js` is plain ESM JavaScript so that `node --test` runs it with no TypeScript tooling.
Node v22.22.2 is on this machine. It is only needed for tests, never for users.

`package.json`:
```json
{
  "name": "opencode-argus",
  "version": "0.1.0",
  "description": "Compact status HUD above the OpenCode prompt, made for local models",
  "type": "module",
  "license": "MIT",
  "exports": { "./tui": "./src/tui.tsx" },
  "files": ["src", "README.md", "LICENSE", "assets"],
  "engines": { "opencode": ">=1.18.0" },
  "keywords": ["opencode", "opencode-plugin", "tui", "hud"],
  "scripts": { "test": "node --test test/" },
  "devDependencies": { "@opencode-ai/plugin": "1.18.31", "@opentui/solid": "0.4.5" }
}
```
- There are no `dependencies` and no `peerDependencies`. npm 7+ installs peers automatically,
  and a second copy of `solid-js` is not wanted (V8).
- There is no `exports["."]`, `main` or `server`, so the installer detects exactly one tui target
  and leaves `opencode.jsonc` untouched (V4).
- devDependencies are only there to read types (A2). They are not installed for users.

---

## 5. Behavior spec

### 5.1 Placement
The HUD replaces the `session_prompt` slot. It renders the stock prompt (`api.ui.Prompt`) first,
passing every host prop through, and then the HUD box (column, `gap={0}`, `paddingLeft={1}`)
below it. It shows only on the session screen, not on home. With `placement: "sidebar"` it
renders in `sidebar_content` instead, with no prompt wrapping. The default
`placement: "auto"` registers both slots: the `sidebar_content` renderer signals when the
sidebar is mounted, and the `session_prompt` renderer hides its HUD while that signal is
true. So the HUD sits in the sidebar when it is open and above the prompt when closed.

### 5.2 Data rules
- **Active model:** the `providerID`/`modelID` of the last assistant message. If there is none,
  use `session.model` (`{id, providerID}`). If that is missing too, show `?` as the model name.
- **Model label:** `model.name` if the provider list has one, otherwise `modelID`.
- **Total (limit):** `api.state.provider.find(p => p.id === providerID)?.models[modelID]?.limit.context`.
  The best source is a `limit.context` the user declares on the model in `opencode.jsonc` (V15).
  If it is not a positive number, use `options.contextLimit` (default 200000). This covers vLLM,
  LM Studio, llama.cpp and any other OpenAI-compatible server where no limit is declared.
- **Used:** take the last assistant message whose `tokens.input + tokens.cache.read > 0`, and use
  that sum. If no such message exists, used is unknown and shows as `?`. Never show 0 as a guess.
  `0` is only printed if the formatter is given 0 explicitly (unit test).
- **Percent:** `Math.round(used / total * 100)`. The text is not capped (it can show 105%).
  The bar fill is capped at 100%.
- **Bar:** `filled = Math.round(width * min(1, used/total))`, drawn as `█` × filled plus `░` × rest.
  Unknown used gives an all-`░` bar.
- **Bar color:** `colorFor(percent)` from section 5.4. `percent` is the rounded number shown on screen.
  Unknown uses `textMuted`.
- **Elapsed:** `now - session.time.created`, shown as `0m`, `57m`, `1h 5m`. If created time is missing, show `—`.
- **Folder:** basename of `api.state.path.directory`.
- **Tools:** `ToolPart`s (`type === "tool"`) across all assistant messages through
  `api.state.part(msg.id)`. Parts named `skill` or `task` are left out (they have their own lines).
  A part whose `state.status` is `running` or `pending` is shown as running with its target.
  Every other part counts as finished, keyed by `part.tool`. Finished tools sort by count
  (descending), then name, and the top 4 are shown as `✓ name ×n`. Running tools come first as
  `◐ name: target`. The target is the first string in `state.input` among `filePath`, `path`,
  `pattern`, `command`, `url`, `query`, `name`. It is collapsed to one line and cut to 30
  characters, with a leading `...`. With no tools, show `no tools yet`.
- **Skills:** `skill` parts, grouped by `input.name`, sorted like tools, shown as `✓ skill: <name> ×n`.
  Hidden when there are none.
- **Agents:** `task` parts (subagent calls) in order, from `input.subagent_type` and
  `input.description`. Every running one is shown, plus the last 4 finished ones. Shown as
  `◐ type: description` or `✓ type: description`. The description is cut to 40 characters.
  The tool name `task` is verified in the installed binary (`subagent_type`, `description`
  inputs). The skill tool is `skill`, with input `name`.
- **Tokens:** summed over every assistant message. `in` = `tokens.input`, `out` = `tokens.output`,
  `cache` = `tokens.cache.read + tokens.cache.write`, `total` = in + out + cache.
  Short format (`fmtK`).
- **Last request:** only the last assistant message. `new` = `tokens.input`, `cache write`,
  `cache read`, `prompt` = new + cache write + cache read, `out` = `tokens.output`. No line when
  that message has no token counters. There is no cost figure.
- **MCP:** count `api.state.mcp()` entries with `status === "connected"`. Show `1 MCP` or `N MCPs`.
  Hide the line when the count is 0 or `showMCP` is false.
- **fmtK:** `<1000` gives the plain integer (`999`). `<1,000,000` gives `Math.round(n/1000)` + `k`,
  but if the rounded value reaches 1000, switch to the M format. `≥1,000,000` gives
  `(n/1e6).toFixed(1)` with a trailing `.0` removed, + `M` (`1M`, `1.3M`).

### 5.3 Exact output (default barWidth 18)

Filled context (local model, 24,000 used, no `limit.context` declared, 1 MCP, one tool still
running, a skill used twice, one subagent finished, one subagent running):
```
[qwen2.5-coder-7b] | opencode-argus | 57m | opencode-argus
Context ██░░░░░░░░░░░░░░░░ 24k/200k 12%
1 MCP
◐ read: ...src\deeply\nested\file.js | ✓ bash ×6 | ✓ read ×1
✓ skill: pdf ×2
✓ explore: find auth middleware | ◐ explore: list routes
Tokens 48k (in: 40k, out: 6k, cache: 2k)
last request: prompt 24k · new 22k · cache write 0 · cache read 2k · out 1k
```
High context (150,000 / 200,000):
```
Context ██████████████░░░░ 150k/200k 75%      (bar, /200k and 75% in warning color)
```
Empty or new session (no reply yet, or the server did not report usage, no MCP, no skills or agents):
```
[qwen2.5-coder-7b] | opencode-argus | 0m | opencode-argus
Context ░░░░░░░░░░░░░░░░░░ ?/200k
no tools yet
Tokens 0 (in: 0, out: 0, cache: 0)
```
(No last-request line, because there is no assistant message yet.)

Colors and the header folder name are as in section 5.4. The folder name and the plugin name
match in these samples only because the samples run in this repo's folder.

### 5.4 Colors

Every color comes from `api.theme.current` (V14), so the HUD follows `/theme`. Do not use hex
values or `ctx.theme`.

| Element | Token | Rule |
|---------|-------|------|
| Model name `[model]` (header) | `info` | always |
| Folder name (header) | `warning` | always |
| Separators ` \| ` and ` · ` | `textMuted` | always |
| Elapsed time (header) | `text` | always |
| Trailing `opencode-argus` (header) | `textMuted` | always |
| Labels `Context`, `Tokens`, `last request`, `prompt`, `new`, `cache write`, `cache read`, `out`, `(in:`, `out:`, `cache:` | `textMuted` | always |
| Filled bar `█` | `colorFor(percent)` | `success` below 70, `warning` from 70 to 89, `error` from 90; `textMuted` when unknown |
| Empty bar `░` | `borderSubtle` | always (see A10) |
| `used` number | `text` | always; `?` uses `textMuted` |
| `/total` and percentage | `colorFor(percent)` | same as the filled bar |
| `✓` (completed tool, skill or agent) | `success` | always |
| `◐` (running tool or agent) | `warning` | always |
| Tool, skill and agent names | `info` | always |
| Target after `:`, `×n`, agent description | `textMuted` | always |
| `no tools yet` | `textMuted` | always |
| MCP line | `textMuted` | always |
| Token and last-request numbers | `text` | always |

The colors come from the installed `TuiThemeCurrent` (`@opencode-ai/plugin` `tui.d.ts`,
around line 218). It has more tokens than the seven that V14 lists (`info`, `warning`,
`success`, `borderSubtle` and others), so the table above uses them.

- `percent` is the rounded number shown on screen, so the color and the number never disagree:
  89.6% shows `90%` and gets `error`.
- `colorFor(percent)` lives in `format.js` and returns a token name (a string). That makes it
  unit-testable with no OpenCode (section 8.1). `tui.tsx` looks the name up in `api.theme.current`.

---

## 6. Config options

All are optional. They are passed as the second item of the plugin entry in `tui.json`:
`["opencode-argus", { "contextLimit": 32768 }]`. Validate each one. If a value has the wrong
type or is out of range, use the default silently, so that a typo never breaks the TUI.

| Name | Type | Default | Rule |
|------|------|---------|------|
| `contextLimit` | number | `200000` | Used only when the model reports no limit. Must be an integer > 0. |
| `barWidth` | number | `18` | Integer from 4 to 60. |
| `showTools` | boolean | `true` | Hides the tools line. |
| `showMCP` | boolean | `true` | Hides the MCP line (it is already hidden at 0). |
| `showSkills` | boolean | `true` | Hides the skills line (it is already hidden at 0 uses). |
| `showAgents` | boolean | `true` | Hides the agents line (it is already hidden at 0 calls). |
| `showTokens` | boolean | `true` | Hides the tokens totals line. |
| `showLastRequest` | boolean | `true` | Hides the last-request line. |

There is no option for usage, quota or cost. Those lines are removed for local models.
| `refreshMs` | number | `30000` | Timer for the elapsed time only. Minimum 1000. |
| `placement` | `"prompt"` \| `"sidebar"` \| `"auto"` | `"auto"` | Dynamic sidebar/prompt placement; explicit values force one place, see F2. |

---

## 7. Implementation steps (each one is small and checkable)

1. **Repo setup.** In `C:\Users\pc\Documents\GitHub\opencode-argus`, run `git init` and add
   `.gitignore`, `LICENSE` (MIT) and `package.json` from section 4. Run `npm install` for the
   devDependencies. Check: `node_modules\@opentui\solid` exists.
2. **Confirm A2.** Open the `SolidPlugin` type in `node_modules\@opentui\solid` (search the `.d.ts`
   files for `SolidPlugin`). Write down the exact `slots` renderer signature in a code comment in
   `tui.tsx`. Check: you can name the arguments of the renderer function. Colors do not depend on this step: they come from `api.theme.current` (V14).
3. **format.js.** Write `fmtK`, `pct(used,total)`, `bar(used,total,width)` (returns `{filled, empty, ratio}`),
   `fmtElapsed(ms)`, `contextText(used,total)` (gives `24k/200k 12%` or `?/200k`),
   `toolsLine(countsMap, max=4)`, `mcpText(n)`, `colorFor(percent)` (returns the token name: `success` under 70, `warning` 70 to 89, `error` 90 and up, `textMuted` when undefined) and `readOptions(raw)` (validates options and
   applies defaults). Do not import anything.
4. **Tests.** Write `test/format.test.js` (section 8.1). Check: `npm test` passes.
5. **tui.tsx skeleton.** `export default { id: "opencode-argus", tui: async (api, options) => { ... } }`.
   Inside, call `readOptions(options)` and `api.slots.register({ slots: { session_prompt: (ctx, props) => ... } })`,
   which renders `<api.ui.Prompt sessionID={props.session_id} visible={props.visible} disabled={props.disabled}
   onSubmit={props.on_submit} ref={props.ref} right={<api.ui.Slot name="session_prompt_right" session_id={props.session_id}/>}/>`
   and nothing else yet. Read `props.x` inside JSX and never destructure, so the values stay reactive.
   Check: dev install (section 9.2) gives an OpenCode session whose prompt works exactly as before.
6. **Add the HUD box** above the prompt, with a hardcoded `opencode-argus` line, colored per section 5.4. Check: the line appears in the right colors and the prompt still works.
7. **Wire the data** (section 5.2) with a `createMemo` over `api.state`. Add a `createSignal` tick driven
   by `setInterval(refreshMs)`, cleared in `onCleanup` and also in `api.lifecycle.onDispose`.
   Wrap the snapshot in `try/catch` and render the empty state on error, so the HUD never throws into the host.
   Check: the numbers match section 5.3 after one reply.
8. **Sidebar placement.** If `placement === "sidebar"`, register `sidebar_content` (render HUD only)
   instead of `session_prompt`. Check: setting it moves the HUD to the sidebar and leaves the prompt untouched.
9. **Check A1 (npm-style path).** Copy the repo (without `node_modules` or `.git`) to
   `C:\Users\pc\AppData\Local\Temp\argus-nm\node_modules\opencode-argus\`, run
   `opencode plugin C:\Users\pc\AppData\Local\Temp\argus-nm\node_modules\opencode-argus -g -f`, and start `opencode`.
   - HUD shows: A1 holds and you are done.
   - HUD missing, or `[tui.plugin]` errors in `C:\Users\pc\.local\share\opencode\log\opencode.log`: apply F1.

   Afterwards, put the dev install back: `opencode plugin C:\Users\pc\Documents\GitHub\opencode-argus -g -f`.
10. **README.md**, in this order: install (3 steps, section 9.1), uninstall (one line), what it shows (the
    section 5.3 sample), "Set your model's context size" (section 9.5), options table, "context shows `?`"
    tip (A7). The README names no specific backend product and no port,
    except the placeholder `http://localhost:8000/v1` in the 9.5 example.
11. **Final check:** run `npm test`, then the manual test (section 8.2), then `npm pack --dry-run`
    (the file list must be: package.json, src/*, README.md, LICENSE, assets/*). Do not publish.

What to borrow from the community plugins: the `exports["./tui"]` packaging, and nothing else.
They track cost, quota and git, which is out of scope here.

---

## 8. Testing

### 8.1 Unit tests (`node --test`, no OpenCode needed)
- `contextText(24000, 200000)` gives `"24k/200k 12%"`
- `fmtK(999)` gives `"999"`, `fmtK(1000)` gives `"1k"`, `fmtK(1499)` gives `"1k"`, `fmtK(1500)` gives `"2k"`
- `fmtK(999_600)` gives `"1M"` (no `"1000k"`), `fmtK(1_000_000)` gives `"1M"`, `fmtK(1_250_000)` gives `"1.3M"`
- Percent rounding: `pct(1, 200)` gives `1` (0.5 rounds up), `pct(249, 1000)` gives `25`, `pct(2490, 200000)` gives `1`
- Under 1k: `contextText(512, 32768)` gives `"512/33k 2%"`
- Over 1M: `contextText(1_300_000, 2_000_000)` gives `"1.3M/2M 65%"`
- Unknown used: `contextText(undefined, 200000)` gives `"?/200k"`, and `bar(undefined, 200000, 18).filled` is `""` with 18 `░`
- Zero used: `contextText(0, 200000)` gives `"0/200k 0%"`, and the bar is 18 `░`
- Over limit: `contextText(210000, 200000)` gives `"210k/200k 105%"`, and the bar is 18 `█`
- Bar: `bar(24000, 200000, 18)` gives 2 `█` + 16 `░`, and `bar(150000, 200000, 18)` gives 14 + 4
- `colorFor(0)` and `colorFor(69)` give `"success"`; `colorFor(70)` and `colorFor(89)` give `"warning"`; `colorFor(90)` and `colorFor(105)` give `"error"`; `colorFor(undefined)` gives `"textMuted"`
- `fmtElapsed(0)` gives `"0m"`, `fmtElapsed(57*60e3)` gives `"57m"`, `fmtElapsed(65*60e3)` gives `"1h 5m"`
- `toolsLine` of 6 tools gives the top 4 + `" · +2 more"`. Ties sort by name. An empty map gives `"no tools yet"`.
- `mcpText(1)` gives `"1 MCP"` and `mcpText(3)` gives `"3 MCPs"`
- `readOptions({contextLimit: "big", barWidth: 2})` gives the defaults for both. `readOptions(undefined)` gives all defaults.

### 8.2 Manual test (any provider; use the user's current local server)
1. Do the dev install (section 9.2). Run `opencode` in `C:\Users\pc\Documents\GitHub\opencode-argus`.
2. Start a new session with a local model. **Before you send anything**, look for: the header
   `[<model>] | <folder> | 0m | opencode-argus`, `Context ░░░░░░░░░░░░░░░░░░ ?/200k` (or the model's real limit),
   `no tools yet`, and `Tokens 0 (in: 0, out: 0, cache: 0)`. These sit directly **below** the input box.
   There is no last-request line yet, and no skills or agents line.
3. Type text, use Shift+Enter or a newline, then submit. The prompt must behave exactly like stock OpenCode.
4. Ask something that runs a tool ("list the files here"). When the reply finishes, without waiting:
   `Context` shows a number such as `6k/200k 3%` with some bar filled, the tools line shows `✓ bash ×1`
   (or `glob`/`read`, whichever tool ran), and the tokens and last-request lines show numbers.
   While the tool runs, the tools line shows `◐ bash: <command>` in warning color.
   Check that no `$` or cost appears anywhere.
5. If `Context` still shows `?` after a reply, your server is not reporting usage (A7). Try the README tip.
   It is a pass if the HUD shows `?` and no invented number.
6. Leave the session open for over a minute. The elapsed time goes up within `refreshMs`.
7. Switch to another session and back. The numbers belong to the session on screen.
8. Switch `/theme` to a light theme, then to a dark one. Every color in section 5.4 changes with it, and the empty bar `░` stays visible against the background. If it does not, change its token as described in A10.
9. Check `C:\Users\pc\.local\share\opencode\log\opencode.log` for `[tui.plugin]` or `[tui.slot]` errors. There must be none.

---

## 9. Installation for the user

### 9.1 README top section
```
## Install
1. Close OpenCode.
2. Run in PowerShell:  opencode plugin C:\Users\pc\Documents\GitHub\opencode-argus -g
3. Start OpenCode and open a session. The HUD sits above the prompt.
```
`-g` is required. Without it, OpenCode writes to `.opencode\` in the current folder only (V4).
This needs no Node, no build step and no JSON editing, because OpenCode's bundled installer does it all.
Nothing needs configuring. The package is not published (Q4), so the install points at the local folder.

### 9.2 Dev install (local folder, before publishing)
```
opencode plugin C:\Users\pc\Documents\GitHub\opencode-argus -g
```
This is verified to accept absolute paths (V5). After editing the code, just restart OpenCode,
because the `.tsx` is compiled when it loads. Use `-f` if a different version of the entry is already configured.

### 9.3 Uninstall (one PowerShell line; it is in the README)
```
$f="$HOME\.config\opencode\tui.json"; [IO.File]::WriteAllLines($f, [string[]](Get-Content $f | Where-Object { $_ -notmatch 'opencode-argus' }))
```
- This removes the plugin line from the global TUI config. It covers both the npm name and the dev path.
  It writes UTF-8 without a BOM. The config parser allows trailing commas, so a leftover comma is fine.
  Restart OpenCode afterwards.
- The implementer must check, after the dev install, that `opencode plugin` wrote the entry on its own
  line (A8). If the entry carries options and spans several lines, the README must say to remove it by
  hand instead, or the implementer must adjust the line.
- Optional cleanup: `Remove-Item -Recurse "$HOME\.cache\opencode\packages\opencode-argus*"`.

### 9.4 Publish to npm: later, user decision
Not part of this work. The user has decided not to publish for now. If that changes, publishing
is a separate task, and afterwards step 2 of the README would become `opencode plugin opencode-argus -g`.

### 9.5 README section: "Set your model's context size"
The plugin reads `limit.context` from the model the session uses. For a local
OpenAI-compatible server, declare each model with an explicit limit. `limit` needs both
`context` and `output` (V15). `contextLimit` in the plugin options is only a fallback for
models without a declared limit.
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

---

## 10. Risks and rollback

| Risk | Effect | Mitigation / rollback |
|------|--------|-----------------------|
| Replacing `session_prompt` goes wrong (A3) | Prompt missing or cannot submit. This is the worst case. | Run the uninstall line (9.3) and restart, or start with `opencode --pure` (no external plugins) to get back in. Then set `placement: "sidebar"` or apply F2. |
| Another plugin also replaces `session_prompt` | Two prompts | Use `placement: "sidebar"`. Note it in the README. |
| `.tsx` not compiled under `node_modules` (A1) | npm install loads nothing, or errors | Step 9 catches it before any publish; use F1. |
| The HUD throws during render | The slot shows a plugin-error placeholder, and the rest of the TUI keeps working | Snapshot in try/catch (step 7). The host's slot system isolates plugin errors ([BIN] `onPluginError`). |
| A future OpenCode version changes the API | The plugin fails to load | `engines.opencode` is `>=1.18.0`. Uninstall the same way. |
| Server does not report usage (A7) | `?` instead of numbers | This is by design. The README gives the tip. |
| Model has no declared limit | The total shows 200k, which may be wrong for the model | Declare `limit.context` on the model in `opencode.jsonc` (9.5), or set `contextLimit`. |
| Uninstall line removes an unrelated line containing `opencode-argus` | Config changed unexpectedly | Very unlikely in `tui.json`. Make a backup first if you are unsure: `Copy-Item $f "$f.bak"`. |
| Stray `list` plugin (Q7) | Unrelated to argus, but it installs an unrelated package at startup | Recommend the user removes it. This plan does not touch it. |
| Empty bar hard to see on some themes (A10) | The bar looks blank | Switch its token to `textMuted` (section 5.4). |

Full rollback at any time: run the uninstall line, then restart OpenCode. If the TUI will not
start, run `opencode --pure` first. `opencode.jsonc` is never modified by this plugin or its installer (V4).
