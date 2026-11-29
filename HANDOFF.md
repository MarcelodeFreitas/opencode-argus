# opencode-argus — status snapshot (pick up here)

**Goal:** re-implement the `opencode-argus` TUI status-HUD plugin so it loads and works on
**OpenCode v2.4.2** (the installed version), replacing the current OpenCode v1-only plugin.

**Date:** 2026-11-28

---

## Decisions (user-confirmed)

- Dynamic placement is the goal: HUD in the **sidebar when it is open**, above the prompt when
  it is closed. v2 has no public sidebar-visibility flag, so keep the v1 approach: Solid slot
  mount/cleanup detection.
- **`placement: "auto"` is the default** (`"prompt"` and `"sidebar"` remain as explicit overrides).
  The prompt itself is **untouched** in every mode (use `session.composer.top` append, NOT a
  `session_prompt` replacement — v2 has no `session_prompt` slot).
- No npm publish. Keep no-build-step install (`opencode plugin <path> -g`). README/install
  instructions must stay accurate for v2.
- Keep the HUD feature set: header (model|folder|elapsed|name), context bar + %, MCP count,
  running/finished tools, skills, agents, tokens totals, last request.
- Do NOT publish; do NOT modify unrelated global config; user must be told changes need
  plugin reinstall/restart to take effect.

## Environment facts

- Installed OpenCode: **v2.4.2** (`opencode --version`). Binary:
  `C:\Users\pc\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe` (Bun bundle).
- Local devDeps were v1 (`@opencode-ai/plugin@1.18.31`, `@opentui/solid@0.4.5`) — must be replaced.
- Repo is **fully untracked in git** (`git status` shows `??` for everything). Nothing committed.
- v2 runtime provides `solid-js` / `@opentui/solid` / `@opentui/core` — plugin must NOT bundle
  or pin them (peers only).
- v2 TUI-only plugins register in `cli.json` (`plugins` array), **not** `tui.json`.
- OpenCode v2 docs: https://opencode.ai/docs/build/plugins/cli
- The previous implementation (v1 API) is in git-less working tree; key file `src/tui.tsx`.

## Completed (v1 era — keep ideas, not API)

- Dynamic placement logic implemented in `src/tui.tsx` + `src/format.js`:
  `placement: "auto"` registers prompt HUD + sidebar slot; sidebar slot renderer calls
  `setSidebarOpen(true)` and `onCleanup(() => setSidebarOpen(false))`; prompt HUD wraps content
  in `<Show when={!sidebarOpen()}>`; `onDispose` resets the signal.
- `src/format.js` helpers kept: `fmtK`, `pct`, `bar`, `fmtElapsed`, `contextText`, `toolTop`,
  `mcpText`, `colorFor`, `clip`, `toolTarget`, `splitTools`, `skillCounts`, `agentEntries`,
  `tokenTotals`, `lastRequestParts`, `readOptions` (accepts `"auto"`, default `"auto"`).
- `test/format.test.js` updated for `"auto"` — **37/37 tests pass**.
- `README.md` / `PLAN.md` updated with `"auto"` behavior (but still v1-flavored; must be re-done
  for v2).

## v2 API research DONE (verified from package dist .d.ts)

git-less temp dir with the extracted packages (re-extract if missing):
`C:\Users\pc\AppData\Local\Temp\opencode\package\dist\tui\` (@opencode/plugin@2.4.2)
and `C:\Users\pc\AppData\Local\Temp\opencode\client\dist\promise\generated\types.d.ts`
(@opencode/client@2.4.2).

### Entry shape
```ts
import { Plugin } from "@opencode/plugin/tui"
export default Plugin.define({
  id: "opencode-argus",
  setup: (context) => { /* … return cleanup fn */ }
})
// Definition = { id: string; setup: (context: Context) => Promise<Cleanup|void>|Cleanup|void }
```

### Slots (`context.ui.slot(claim)` returns an unregister fn)
`SlotMap` (every path publishes a reactive input):
- `"session.composer.top"` → input `{ sessionID: string }`
- `"sidebar.content"` → input `{ sessionID: string }`
- `"sidebar.footer"` → `{ sessionID }`
- `"prompt.footer"` → `{ sessionID?, mode, showDetails }`
- others: `"app"`, `"home.footer"`, `"home.footer.status"`, `"prompt.footer.status"`,
  `"prompt.footer.file"`, `"session.panel"` (PanelInput)

Claim shape (exactly one placement key): `{ prepend: path, render: (input) => JSX.Element }` /
`{ append: path, render }` / `{ before, render }` / `{ after, render }` / `{ replace, render }`.
Use **`append`** for `session.composer.top` (HUD above prompt, prompt untouched) and
`append` for `sidebar.content`. Input is reactive — read `input.sessionID` inside JSX, never
destructure/snapshot it.

### Context (`context`) — the v2 replacement for `api`
- `context.options` — Record<string, any> (plugin options passed in `cli.json`)
- `context.app.version`, `context.location`, `context.renderer`, `context.client`
- `context.theme` — **ResolvedTheme** (see below). No `api.theme.current`.
- `context.themeMode` — `"dark" | "light"`
- `context.data` — reactive data layer (see below)
- `context.ui` — `dialog`, `toast`, `format.path`, `router`, `panel`, `tabs`, `model.current()`,
  `slot`
- `context.keymap`, `context.storage` (durable `store` / ephemeral `memory`), `context.attention`

### `context.data` (reactive; use in createMemo / createEffect)
- `session.list()`, `session.get(id)` → SessionInfo | undefined
- `session.root(id)` / `session.family(id)` → string[]
- `session.cost(id)` → number
- `session.status(id)` → `"idle" | "running"`
- `session.message.list(id)` → `SessionMessageInfo[]` (THIS is how tool/skills/agents are found)
- `session.message.get(sessionID, messageID)`, `session.sync(id)`, `session.invalidate(id)`
- `session.pending.list(id)`, `session.permission.list(id)`, `session.form.list(id)`
- `project.list()`, `location.default()` (LocationRef)
- `location.mcp.server.list(loc?)` / `.sync()` / `.invalidate()` → `McpServer[]`
- `location.model.list(loc?)` → `ModelInfo[]` (**has `limit.context` and `limit.output`**)
- `location.provider.list(loc?)` → `ProviderInfo[]`
- `location.agent.list()`, `location.skill.list()`, `location.command.list()`,
  `location.reference.list()`, `location.mcp.resource.list()`

**No direct `part` API.** Tool parts live INSIDE assistant messages' `content[]`.

### SessionInfo (v2)
`{ id, parentID?, projectID, agent?, model?: { id, providerID, variant? }, cost, tokens: TokenUsageInfo,
time: { created, updated, busy?, idle?, viewed?, archived? }, title?, subpath?, location: LocationPublicRef, … }`
- `time.created` is a **number** (ms epoch — verify; guard `< 1e10` → ×1000).

### SessionMessageInfo (v2) — discriminated union; filter `m.type === "assistant"`
`SessionMessageAssistant = { id, time: { created, firstToken?, streamed?, completed? }, type: "assistant",
agent: AgentID, model: ModelRef, content: Array<Text | Reasoning | Tool>, snapshot?, finish?, rawFinish?,
native?, cost?, tokens?: TokenUsageInfo, error?, retry? }`
- `tokens?: TokenUsageInfo` = `{ input, output, reasoning, cache: { read, write } }`
- content item `type: "tool"` (SessionMessageAssistantTool):
  `{ type: "tool", id, name: string, executed?: boolean, native?, state: ToolState, time: { created, ran?, completed? } }`
  where ToolState is one of:
  - `{ status: "streaming", input: string }`  (input is a STRING here)
  - `{ status: "running", input: { [x]: JsonValue }, metadata: {...} }`
  - `{ status: "completed", input: {...}, content: [ToolContent, ...], metadata? }`
  - `{ status: "error", input: {...}, error, content?: [ToolContent,...], metadata? }`
- Other assistant content items: `{ type: "text", text, native? }`, `{ type: "reasoning", text, native?, time? }`
- Assistant model comes from `msg.model` = `{ id, providerID, variant? }` (NOT `session.model`).

### ModelInfo (v2)
`{ id, modelID, providerID, type?, family?, name, capabilities, variants, time: { released }, cost: [],
status, enabled, limit: { context: number, input?: number, output: number } }`

### McpServer (v2)
`{ name, status: McpStatusConnected | McpStatusPending | McpStatusDisabled | McpStatusFailed | McpStatusNeedsAuth, title?, integrationID? }`
- `status` is an OBJECT per status kind: `{ status: "connected" }` (`McpStatusConnected`) / `{ status: "pending" }` / `{ status: "disabled" }` / `{ status: "failed", error }` / `{ status: "needs-auth" }`. Count connected servers via `data.location.mcp.server.list()` filtered by `m.status?.status === "connected"`.

### ResolvedTheme (v2 — `@opencode/theme` `dist/tui/types.d.ts`)
Tokens: `text.base/muted/faint` + action/feedback variants, `background.base/raised.base|high|max`,
`border.base`, `scrollbar.base`, `diff.*`, `syntax`, `markdown`, `hue`, `categorical`, `surface(name)`.
**No** v1 `success/warning/error/info/borderSubtle` tokens. Map v1 colors → v2:
- success/warning/error/info → whatever feedback/action variants exist (check the full schema;
  `text.feedback.*` kinds are `error|warning|success|info` per `FeedbackKind` in `schema.d.ts`)
- empty bar → `border.base` or `text.faint`
- separator/label → `text.muted` / `text.faint`
- check exact paths by reading the `.d.ts` (re-fetch `https://unpkg.com/@opencode/theme@2.4.2/dist/tui/types.d.ts`)

### Config registration (v2)
TUI-only plugins: `"plugins": ["opencode-argus"]` in **`cli.json`** (global
`C:\Users\pc\.config\opencode\cli.json` or project `.opencode/cli.json`), not `tui.json`.
Plugin options are the second item of the entry: `["opencode-argus", { "contextLimit": 32768 }]`.

### Also verified
- `session.sidebar.toggle` command exists (title toggles `Hide sidebar`/`Show sidebar`).
- Sidebar renders only when right-pane mode == sidebar (mount/cleanup detection is valid).
- `context.ui.model.current()` → `{ providerID, modelID, variant? } | undefined`, reactive.
- v2 docs confirm OpenCode passes `solid-js` + OpenTUI at runtime.

## Not done / next steps

1. **Rewrite `src/tui.tsx`** in v2 style (`Plugin.define`, slot claims, `context.*`, v2 theme mapping,
   dynamic auto/prompt/sidebar placement via `session.composer.top` + `sidebar.content`).
   - Model/folder/elapsed/tokens/last-request: same plan as v1 but reading `context.data.session`
     and `session.message.list()` content (assistant `content` array) instead of `api.state`.
   - Tools/skills/agents: iterate assistant messages → `content` items with
     `type === "tool"` → `name === "skill" | "task" | <other>`; `state.status` ("streaming"/"running" =
     running); `state.input` (object; for `streaming` it's a string — normalize).
   - MCP: `data.location.mcp.server.list()` filtered by connected status.
   - Limit: `data.location.model.list()` find `providerID`+`modelID` → `limit.context`; fallback
     `opts.contextLimit`. Alternatively `context.ui.model.current()`.
   - Theme: build a small `tokenFor`/color map to v2 ResolvedTheme tokens (text/muted faint,
     borders, feedback colors).
2. **Update `package.json`**: exports `./tui` → `./src/tui.tsx` (keep); devDeps →
   `@opencode/plugin@^2.4.2` + `@opentui/solid@>=0.8.0` + `solid-js@>=1.9.0` (dev only for types);
   peers (NOT deps): `@opentui/core >=0.8.0`, `@opentui/solid >=0.8.0`, `solid-js >=1.9.0`;
   remove `@opencode-ai/plugin`. Keep `engines` (bump to `>=2.0.0`, verify).
3. **`npm test`** (37/37 — format.js helpers are unchanged, tests still valid), **Solid/Babel
   compile check** of the new tui.tsx.
4. **Update README.md** (install `opencode plugin <path> -g` for v2; `cli.json` registration;
   options incl. `placement: "auto"`; troubleshooting notes re: dynamic sidebar; keep v1 sample
   style), **PLAN.md** (update v1-era notes to v2 or mark superseded).
5. **Advise user** to reinstall the plugin (`opencode plugin C:\Users\pc\Documents\GitHub\opencode-argus -g -f`)
   and restart OpenCode; toggle the sidebar and verify HUD moves between sidebar and prompt area.

## Gotchas / warnings

- `npm i -D @opencode/plugin@2.4.2` failed with ERESOLVE until old devDeps (`@opencode-ai/plugin`,
  `@opentui/solid@0.4.5`) are removed from package.json first. Remove them manually, then install.
- v2 `format.js` colors map (`colorFor`) returns theme token names — v2 has no `success|warning|error|borderSubtle`
  tokens; update the mapping (or keep `colorFor` returning a *category* and resolve to v2 tokens in tui.tsx).
- `session.message.list()` may need `.sync()` after opening a session; message data may lag
  (guard with try/catch and never throw inside render).
- The v1 `tui.tsx` must be replaced, not patched — it imports `@opencode-ai/plugin/tui` (gone in v2).
- `session.composer.top` is a NEW slot name; verify the exact name against the binary/docs if the
  HUD does not appear (check `C:\Users\pc\.local\share\opencode\log\opencode.log` for `[tui.slot]` errors).
- `time.created` epoch format assumption (ms vs s) is unverified — keep the `< 1e10 → ×1000` guard.
