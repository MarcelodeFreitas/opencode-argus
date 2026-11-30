# opencode-argus: implementation plan for OpenCode v2

Status HUD for OpenCode v2.4.2 (installed). It replaces `PLAN.md`, which targets the v1 API
(`api.*`, `session_prompt` replacement, `tui.json`). `PLAN.md` stays in the repo as a record.
Sections 5.2 to 5.4 and 8.1 of `PLAN.md` still apply unless this file says otherwise.

---

## 0. Verdict

The v1 *design* (auto placement: sidebar when open, above the prompt when closed) still holds,
and it is simpler in v2. There is no prompt to wrap: both places are plain `append`/`prepend`
claims, so no mode can break the prompt. The v1 *code*, install route and tool names do not
carry over:

- The HUD is registered in `cli.json` (`plugins`), not through `opencode plugin <path> -g`.
  The v2 `plugin add` has no `-g` flag and writes to the server config, where a TUI-only
  package fails to load (section 2, V13).
- v2 renamed tools: `bash` is now `shell`, `task` is now `subagent` (input `agent`), and the
  `skill` tool takes `id`. A skill activation is its own message, `type: "skill"`.
- The sidebar-open flag must be a per-session counter, not a boolean (section 3).

---

## 1. Scope

**Unchanged (user decisions):** `placement: "auto"` default, with `"prompt"` and `"sidebar"`
as overrides. The prompt is never replaced. No npm publish, no build step. No edits to
unrelated global config. Feature set: header (model | folder | elapsed | opencode-argus),
context bar + percent, MCP count (hidden at 0), running and finished tools, skills, agents,
token totals, last request. No cost or quota.

**Changed:** `src/tui.tsx` is rewritten. `src/format.js` gets three small v2 edits (section 7).
`package.json` loses its v1 devDeps. README install and uninstall are rewritten for `cli.json`.

---

## 2. Verified facts vs. assumptions

Sources:

- **[PLG]** `C:\Users\pc\AppData\Local\Temp\opencode\package\dist\tui\context.d.ts`, `plugin.d.ts`, `plugin.js` (@opencode/plugin 2.4.2)
- **[CLT]** `C:\Users\pc\AppData\Local\Temp\opencode\client\dist\promise\generated\types.d.ts`
- **[THM]** `C:\Users\pc\AppData\Local\Temp\opencode\theme-types.d.ts`
- **[BIN]** strings in `C:\Users\pc\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe` (`grep -a`)
- **[CLI]** `opencode plugin --help`, `opencode plugin list` (both read-only)
- **[LOG]** `C:\Users\pc\.local\share\opencode\log\opencode.log`

| # | Fact | Status | Source / how to check |
|---|------|--------|-----------------------|
| V1 | The TUI module's default export must be `{ id: string (non-empty), setup: function }`, otherwise "Invalid V2 TUI plugin module". `Plugin.define` is the identity function. | Verified | [BIN] `cbt()` in the TUI loader `lbt()`; [PLG] `plugin.js` |
| V2 | The runtime provides `@opencode/plugin/tui`, `solid-js` and `@opentui/solid`. The plugin needs no runtime dependencies. | Verified | [BIN] runtime map: `h9({additional:{"@opencode/plugin/tui":{Plugin,...}}})` and `"@opencode/plugin/tui":()=>import.meta.require(...)` |
| V3 | `.tsx` files are compiled at load time anywhere, including under `node_modules` (babel-preset-solid, `generate: "universal"`, `moduleName: "@opentui/solid"`). The v1 risk A1 is gone. | Verified | [BIN] filter `(?:^(?!.*[/\\]node_modules[/\\]).*\.[cm]?[jt]s\|\.[cm]?[jt]sx)`; `a9()` |
| V4 | Slots: `session.composer.top` and `sidebar.content` (input `{ sessionID }`), plus `sidebar.footer`, `prompt.footer(.status/.file)`, `session.panel`, `home.footer(.status)`, `app`. Claims: `prepend`, `append`, `before`, `after`, `replace`. `ui.slot()` returns an unregister function. | Verified | [PLG] `SlotMap`, `SlotClaim`; [BIN] host renders `am({path:"session.composer.top"})` and `am({path:"sidebar.content"})` |
| V5 | The host clears a plugin's slot claims when the plugin is cleaned up or reloaded. | Verified | [BIN] `gxe()` cleanup calls `N(se)`, which resets `slots` |
| V6 | The built-in sidebar plugins use the same API: `t.ui.slot({append:"sidebar.content", render:(n)=>...})`, `t.context.theme.text.muted`, `data.location.mcp.server.list(session.location)`, `status.status === "connected"`. | Verified | [BIN] `opencode.sidebar.context`, `.mcp`, `.limit`, `.todo` |
| V7 | Sidebar visibility (client-local): never for a child session (`parentID`). Shown if the user toggled it open, or if the `session.sidebar` setting is `"auto"` (default) and `width - verticalTabsWidth > 120`. An open `session.panel` takes the right pane first. A terminal pane beats an auto (not user-opened) sidebar. At width ≤ 120 a user-opened sidebar is an overlay (Esc closes it). | Verified | [BIN] `Ue`/`Ve` memos and the "Close sidebar" layer |
| V8 | The sidebar component, and with it `sidebar.content`, unmounts when the right pane is not `"sidebar"`. | Re-check | Manual test M3 |
| V9 | TUI plugin sources: (1) `cli.json` `plugins` entries, (2) server plugins that are active and have a `tui` entry, (3) discovered plugin directories. A `cli.json` entry is a string or `{ "package": ..., "options": {...} }`. Paths that start with `./`, `../` or `file://`, or are absolute, are resolved relative to the `cli.json` folder. A local directory is watched for changes. | Verified | [BIN] `gxe()` reconciliation (`i.data.plugins`, `K.package`, `K.options`, `qM()`, `V.add(...)`) |
| V10 | The global CLI config file is `<config>\cli.json`, so `C:\Users\pc\.config\opencode\cli.json`. An old `tui.json` and `kv.json` are migrated into it. The file does not exist yet. | Verified | [BIN] `zCe` `join(config,"cli.json")`, "migrated cli config"; `ls` of the config dir |
| V11 | The entry inside a package directory is resolved through `package.json` `name` + `exports["./tui"]` (self-reference), or `<dir>/tui.*` when there is no `exports`. | Verified (code); see A3 | [BIN] `ab()` `tui:i(["tui"])` |
| V12 | `opencode plugin add <package>` takes one positional argument ("npm registry or Git package specifier") and no flags. It always writes the *global* config. `remove` takes a "configured package specifier". There is no `-g`. | Verified | [BIN] command table; [CLI] |
| V13 | The server-side loader fails with "Plugin entrypoint not found" when a package has neither a `server` entry nor a `gui-experimental` entry. A TUI-only package registered through `plugin add` (server config) therefore never becomes active. | Verified (code) | [BIN] `TaH`: `T=P\|\|g.gui; if(!T) ... "Plugin entrypoint not found"` |
| V14 | Tool renames: `{bash:"shell", task:"subagent", apply_patch:"patch"}`. `subagent` takes `agent` (not `subagent_type`). `read/write/edit/lsp` take `path` (not `filePath`). `skill` takes `id` (not `name`). | Verified | [BIN] `Zh={bash:"shell",task:"subagent",apply_patch:"patch"}` and the rename notices |
| V15 | Skill activation adds a session message `{ type: "skill", skill: id, name, text }`. | Verified | [BIN] `"session.skill.activated"` → `type:"skill"`; [CLT] `SessionMessageSkill` |
| V16 | Tool state: `streaming` (input is a **string**), `running` (input object, metadata), `completed`, `error`. There is no `pending`. | Verified | [CLT] `SessionMessageToolState*` |
| V17 | Model limit: `data.location.model.list(session.location)`, then find `m.providerID === ref.providerID && m.id === ref.id`. Match on `id`, not `modelID`. | Verified | [BIN] built-in `Kee()`; [CLT] `ModelInfo.limit.context` |
| V18 | `input` excludes cache: the host computes prompt size as `input + cache.read + cache.write`. | Verified | [BIN] `R(e){let n=e.tokens.input+e.tokens.cache.read+e.tokens.cache.write` |
| V19 | `FeedbackKind` is `"error" \| "warning" \| "success" \| "info"`. `text.feedback[kind]` has `{ base, muted }`. | Verified | [THM]; [BIN] `"error","warning","success","info"` |
| V20 | Folder: `SessionInfo.location.directory` (absolute). `context.location` is `LocationRef \| undefined`. | Verified | [CLT] `SessionInfo`, `LocationRef` |
| V21 | v2 has no `--pure` flag. | Verified (string absent) | [BIN] no `"pure"` flag |
| A1 | `SessionInfo.tokens` is the sum over the session's assistant messages. | Assumed (likely: [BIN] `Gge()` adds tokens and cost) | Not needed: the plan sums messages. Check M8 compares the two numbers. |
| A2 | `context.theme` is reactive: reading `theme.text.muted` inside JSX updates on `/theme`. | Assumed (built-ins read it the same way) | Manual test M6 |
| A3 | Bun resolves the self-reference `opencode-argus/tui` from the package's own folder (V11). | Assumed | Step 5. If the HUD does not load, apply fallback F1. |
| A4 | `<span style={{ fg }}>` inside `<text>` works in OpenTUI 0.9 (built-ins set `fg` on `<text>`). | Assumed | Step 6. Fallback: one `<text fg=...>` per segment in a `flexDirection="row"` box. |
| A5 | `session.message.list(id)` is filled without calling `sync()` (the built-ins never call it). | Assumed | Manual test M7 (open an old session after a restart) |
| A6 | A `subagent` call keeps `input.description`. | Assumed | Manual test M4. If it is missing, show only the agent name. |
| A7 | Each skill activation creates exactly one `type: "skill"` message, both when the model calls the tool and when the user runs a skill. | Assumed | Manual test M4 |
| A8 | `opencode plugin remove` and `plugin list` do not touch or show `cli.json` entries. | Assumed | Run `opencode plugin list` after install. If it lists argus, `remove` may work for uninstall too. |
| A9 | Editing the local folder hot-reloads the plugin (V9 watcher). | Assumed | Edit a label while OpenCode runs. The README still says "restart". |
| A10 | `time.created` is in ms. | Assumed | Keep the `< 1e10 → ×1000` guard |

**Fallback F1 (A3 fails):** drop `exports` from `package.json` and move the entry to `tui.tsx`
in the repo root, which `ab()` finds as `<dir>/tui`. `format.js` stays in `src/`.

---

## 3. Placement

| Option | What it is | Pros | Cons | User decision it changes |
|--------|-----------|------|------|--------------------------|
| **(a) auto** (current) | `prepend` on `sidebar.content` + `append` on `session.composer.top`. The composer HUD hides while the sidebar of the same session is mounted. | Always visible exactly once. Uses sidebar space when there is some. | About 10 lines of detection logic. Possible one-frame flicker. | None |
| (b) composer only | One `append` on `session.composer.top` | Smallest code, no detection, always visible | Uses 5 to 8 rows above the prompt even when the sidebar has room. Duplicates nothing. | Drops `"auto"` and `"sidebar"` |
| (c) sidebar only | One `prepend` on `sidebar.content` | Smallest code, zero prompt-area cost | Invisible at width ≤ 120 (V7, auto hide), in child sessions, and while a panel or terminal is open. Next to the built-in Context and MCP blocks, which partly repeat it. | Drops `"auto"` and `"prompt"` |

**Recommendation: keep (a).** Nothing in v2 breaks it, and v2 makes it safer: neither claim
touches the prompt. (b) and (c) stay as the `"prompt"` and `"sidebar"` overrides.

Use `prepend` on `sidebar.content` so the HUD sits above the built-in blocks (todo and file
lists can be long and would push it out of view). Use `append` on `session.composer.top` so
the HUD is the row closest to the prompt.

**Detection: a per-session counter, not a boolean.**

```tsx
const [open, setOpen] = createSignal<Record<string, number>>({})
const bump = (id: string, d: number) => setOpen((s) => ({ ...s, [id]: (s[id] ?? 0) + d }))

// sidebar.content render:
createEffect(() => { const id = input.sessionID; bump(id, 1); onCleanup(() => bump(id, -1)) })

// session.composer.top render:
<Show when={opts.placement !== "auto" || !(open()[input.sessionID] > 0)}>{hud}</Show>
```

| Failure mode | Why the counter handles it | Test |
|--------------|---------------------------|------|
| Ordering: the new sidebar mounts before the old one's cleanup runs (session switch, hot reload) | A boolean would go true and then false, leaving the HUD nowhere. The count goes 1, 2, 1. | M3, M5 |
| The sidebar stays mounted while `input.sessionID` changes | `createEffect` re-runs: its `onCleanup` decrements the old id and the effect increments the new one | M5 |
| Several sessions or tabs mounted at once | Keyed by `sessionID`, so each composer only looks at its own sidebar | M5 |
| Unmount timing: the sidebar closes and the composer HUD appears one frame later | Accepted: a one-frame flicker, no error | M3 |
| Narrow width (≤ 120 columns, V7) | The sidebar unmounts, so the HUD moves above the prompt. A user-opened overlay sidebar mounts, so the HUD moves into it. | M3 |
| Panel or terminal takes the right pane | The sidebar unmounts, so the HUD moves to the composer | M3 |
| Child (subagent) session | It never has a sidebar, so the HUD shows above the prompt if the child view has a composer | M4 |
| Plugin dispose or reload | The host disposes the render roots (V5), so every `onCleanup` runs. The signal lives inside `setup`, so a new generation starts at `{}`. | M9 |

---

## 4. Registration, install, uninstall

**Route A (default): `cli.json` entry.** Verified by reading the loader (V9, V10). It needs no
server entry. The README install becomes:

```
## Install
1. Close OpenCode.
2. Run in PowerShell (it creates the file only if it does not exist):
   $f="$HOME\.config\opencode\cli.json"; if (Test-Path $f) { notepad $f } else { [IO.File]::WriteAllText($f, '{ "plugins": ["C:/Users/pc/Documents/GitHub/opencode-argus"] }') }
   If Notepad opens, the file already exists: add "C:/Users/pc/Documents/GitHub/opencode-argus"
   to its "plugins" array (create the array if it is missing).
3. Start OpenCode and open a session.
```

- Use forward slashes (no JSON escaping). `[IO.File]::WriteAllText` writes UTF-8 without a BOM. PowerShell 5.1 `Set-Content -Encoding utf8` adds a BOM, so do not use it.
- With options, the entry is an object: `{ "package": "C:/Users/pc/Documents/GitHub/opencode-argus", "options": { "contextLimit": 32768 } }`. Options must be JSON.
- Each change needs an OpenCode restart. (The folder is watched, A9, but the README promises only a restart.)

**Uninstall:** delete the `opencode-argus` entry from `cli.json`, or delete the file if argus is
its only entry: `Remove-Item "$HOME\.config\opencode\cli.json"`. Then restart OpenCode. Do not
delete it if it holds other settings (V10: old `tui.json` and `kv.json` settings migrate into it).

**Route B (your call, not the default): `opencode plugin add C:\...\opencode-argus`.** It is a
one-command install, but:

- it needs a no-op server entry (`exports["./server"]` → `{ id, setup() {} }`), because of V13;
- the argument is documented as an npm or Git specifier, so local-path support is unverified
  (the server loader does accept absolute paths: [LOG] shows a local headroom plugin loading);
- uninstall would be `opencode plugin remove <same spec>`.

Check before adopting it: try it on a copy, read the global `opencode.json` `plugins` array, run
`opencode plugin list`, and look for `failed to load plugin` in [LOG].

README must say: v2 only (`opencode --version` ≥ 2.4); install edits `cli.json`; there is no
`-g` and no `opencode plugin <path>` in v2; restart after any change; and the options entry format.

---

## 5. v1 API to v2

| Concern | v1 (old `tui.tsx`) | v2 |
|---------|--------------------|----|
| Module | `export default { id, tui: async (api, options) => {} }` | `export default Plugin.define({ id: "opencode-argus", setup(context) {} })` from `@opencode/plugin/tui` |
| Options | `tui(api, options)` | `context.options` |
| Slots | `api.slots.register({ slots: { session_prompt, sidebar_content } })` | `context.ui.slot({ append: "session.composer.top", render })`, `context.ui.slot({ prepend: "sidebar.content", render })` |
| Slot props | `props.session_id` (+ `visible`, `disabled`, `on_submit`, `ref`) | `input.sessionID` only |
| Prompt | `api.ui.Prompt`, `api.ui.Slot name="session_prompt_right"` | **Removed.** Not needed. |
| Session | `api.state.session.get(id)` | `context.data.session.get(id)` |
| Messages | `api.state.session.messages(id)`, `role === "assistant"` | `context.data.session.message.list(id)`, `type === "assistant"` (also `type === "skill"`) |
| Parts | `api.state.part(msg.id)`, `part.type === "tool"`, `part.tool` | `msg.content[]`, `item.type === "tool"`, `item.name` |
| Model of a message | `msg.providerID`, `msg.modelID` | `msg.model.{providerID, id}` |
| Model limit | `api.state.provider[].models[id].limit.context` | `data.location.model.list(session.location)`, matched per V17 |
| Model name | `provider.models[id].name` | `ModelInfo.name` |
| MCP | `api.state.mcp()`, `status === "connected"` | `data.location.mcp.server.list(session.location)`, `status.status === "connected"` |
| Folder | `api.state.path.directory` | `session.location.directory`, else `context.location?.directory` |
| Theme | `api.theme.current.{text, textMuted, ...}` | `context.theme` (ResolvedTheme, section 6) |
| Lifecycle | `api.lifecycle.onDispose` + a global timer `Set` | **Removed.** `onCleanup` in each render is enough (V5). `setup` returns nothing. |
| Timer | `setInterval(refreshMs)` per HUD | Same, cleared in `onCleanup` |
| Sidebar flag | boolean `createSignal` | per-session counter (section 3) |

Also removed: the `@opencode-ai/plugin/tui` type imports and the long renderer-signature comment.

---

## 6. Data rules (v2 changes to `PLAN.md` 5.2)

Every rule in `PLAN.md` 5.2 stays, except for these:

- **Assistant messages:** `messages.filter(m => m.type === "assistant")`. If
  `session.revert?.messageID` is set, use only messages before it (as the built-in does).
- **Active model:** `last.model` (`{ id, providerID }`), else `session.model`, else
  `context.ui.model.current()` (`{ providerID, modelID }`). Label: `ModelInfo.name`, else the id, else `?`.
- **Total:** `limit.context` per V17 if it is a positive number, else `contextLimit` (200000).
- **Used:** unchanged: the last assistant message with `tokens.input + tokens.cache.read > 0`.
  (The built-in sidebar also adds output, reasoning and cache.write. See open question Q3.)
- **Tools:** `content` items with `type === "tool"`, mapped to `{ tool: item.name, status:
  item.state.status, input: item.state.input }`. Running means `streaming` or `running`.
  A `streaming` input is a string, so it has no target. `skill` items are dropped here (skills
  come from skill messages). `subagent` items go to the agents line.
- **Skills:** `type === "skill"` messages, mapped to `{ tool: "skill", status: "completed",
  input: { name: m.name } }`, so `skillCounts()` is unchanged.
- **Agents:** `subagent` items. Name: `input.agent`. Description: `input.description` (A6).
- **Tokens totals:** the sum over assistant messages (`tokenTotals`), not `session.tokens` (A1).
- **Elapsed:** `session.time.created`, keeping the `< 1e10` guard. Tick every 30 s.
- **MCP:** V6/V17 call with `session.location`. Hidden at 0.

Samples (`PLAN.md` 5.3) change only the tool names: `✓ bash ×6` becomes `✓ shell ×6`.

---

## 7. Theme mapping

| v1 token | v2 `ResolvedTheme` path |
|----------|-------------------------|
| `text` | `theme.text.base` |
| `textMuted` | `theme.text.muted` |
| `success` / `warning` / `error` / `info` | `theme.text.feedback.<kind>.base` (V19) |
| `borderSubtle` (empty bar `░`) | `theme.text.faint` (made for text; `border.base` is the fallback if it is hard to see) |

`colorFor()` keeps returning `success | warning | error | textMuted`. `tui.tsx` resolves it in
one line: `const fg = (k) => k === "textMuted" ? theme.text.muted : theme.text.feedback[k].base`.
Read `context.theme` inside JSX, never copy a color into a variable outside it (A2).

---

## 8. `format.js` changes (all small)

1. `isRunning`: `status === "running" || status === "streaming"` (drop `pending`, V16).
2. `splitTools`: skip `skill` and `subagent` (instead of `task`).
3. `agentEntries`: filter `p.tool === "subagent"`, and read the name from `input.agent`.
4. `readOptions`: only if the user cuts options (section 9).

Nothing else changes. `fmtK`, `pct`, `bar`, `contextText`, `colorFor`, `clip`, `toolTarget`
(it already knows `path`), `toolTop`, `skillCounts`, `tokenTotals` and `lastRequestParts` work
as they are.

---

## 9. Options and simplification

Kept: `contextLimit` (needed for local models without a limit) and `placement`.

**Your call** (I recommend cutting each one; no feature is lost):

| Item | Recommendation | Reason |
|------|----------------|--------|
| `showTools`, `showMCP`, `showSkills`, `showAgents`, `showTokens`, `showLastRequest` | Cut | MCP, skills, agents and last-request already hide when empty. Nobody asked to hide the rest. 6 options + 6 tests less. |
| `refreshMs` | Cut, fixed 30 s | It only moves a minute counter |
| `barWidth` | Cut, fixed 18 | Unless the Context line wraps in the sidebar (M3). Then fix it at 10 in the sidebar. |
| `engines.opencode` | Keep, set `">=2.4.0"` | One line. It documents the target even though a local path may not be checked. |
| `files`, `keywords` in `package.json` | Keep | Harmless, and needed if the user ever publishes |
| Global timer `Set` + `onDispose` (old code) | Cut | `onCleanup` per render covers it (V5) |
| `emptySnap` + `try/catch` | Keep | A host data hiccup must never throw into the TUI |

If the options are cut, delete the tests `readOptions: non-boolean show flags fall back
true` and the `showX`/`barWidth`/`refreshMs` asserts in `readOptions: valid values pass
through` and `readOptions: out-of-range values fall back`.

---

## 10. Files and `package.json`

```
src/tui.tsx         rewritten (v2)
src/format.js       section 8 edits
test/format.test.js updated (section 12.1)
README.md           rewritten install/uninstall/options (section 4)
package.json        below
package-lock.json   regenerated by npm install (or deleted: there are no deps)
```

```json
{
  "name": "opencode-argus",
  "version": "0.2.0",
  "description": "Compact status HUD for OpenCode v2, made for local models",
  "type": "module",
  "license": "MIT",
  "exports": { "./tui": "./src/tui.tsx" },
  "files": ["src", "README.md", "LICENSE", "assets"],
  "engines": { "opencode": ">=2.4.0" },
  "keywords": ["opencode", "opencode-plugin", "tui", "hud"],
  "scripts": { "test": "node --test test/format.test.js" }
}
```

- There are no devDependencies. The old `@opencode-ai/plugin` and `@opentui/solid@0.4.5` are
  removed. This also avoids the ERESOLVE trap noted in the old handoff. Types come from the
  extracted `.d.ts` files. (Your call: add `@opencode/plugin@2.4.2`, `@opencode/theme@2.4.2`,
  `@opentui/core@0.9.9`, `@opentui/solid@0.9.9` and `solid-js@1.9.17` as devDeps, plus a
  `tsconfig.json`, for `tsc --noEmit`.)
- `"test"` names the file because Node 22 `node --test test/` treats `test/` as a file and fails.

---

## 11. Steps (each one with a check)

1. **package.json.** Write it as in section 10. Then run `Remove-Item -Recurse node_modules,
   package-lock.json` and `npm install`. Check: `npm install` ends without ERESOLVE, and there
   is no `node_modules\@opencode-ai`.
2. **format.js + tests.** Make the section 8 edits and the section 12.1 test changes.
   Check: `npm test` passes, with zero failures.
3. **tui.tsx skeleton.** `Plugin.define({ id: "opencode-argus", setup(context) { ... } })`
   claims `session.composer.top` with one muted `opencode-argus` line. Do not claim the
   sidebar yet. Check: step 4 compiles it.
4. **Compile check (no TUI).** In the scratchpad, run
   `npm i --prefix <scratch> @babel/core@7 babel-preset-solid@1 @babel/preset-typescript@7`,
   and then a 10-line `compile.mjs` that calls `transformAsync(src, { filename: "tui.tsx",
   presets: [["babel-preset-solid", { generate: "universal", moduleName: "@opentui/solid" }],
   ["@babel/preset-typescript", { isTSX: true, allExtensions: true }]] })` on `src\tui.tsx`.
   This matches the host's `a9()` setup (V3).
   Check: it exits 0 and prints code that contains `@opentui/solid` and no `jsx(` from React.
   Run it again after every later step.
5. **Register (route A) and smoke test.** Create `cli.json` per section 4. (It is related
   config, created only because it does not exist yet. Ask the user before running this.)
   Start `opencode` in the repo.
   Check: the line shows above the prompt. Typing and submitting work. [LOG] has no
   `level=WARN ... component=plugin` or `Invalid V2 TUI plugin module` for argus. If the HUD
   does not appear, check A3 and apply F1.
6. **HUD box + colors** (section 7) with static text. Check: the colors show, `/theme` changes
   them (A2, A4).
7. **Data wiring** (section 6): `createMemo` over `context.data`, wrapped in `try/catch` →
   `emptySnap`. Add a 30 s tick with `onCleanup(clearInterval)`. Check: after one reply the
   numbers match `PLAN.md` 5.3 with the v2 tool names.
8. **Placement** (section 3): add the `sidebar.content` `prepend` claim and the counter, and
   apply the `placement` override. Check: M3 and M5 pass.
9. **README** (section 4 + options + samples with `shell`). Check: there is no `-g`, `tui.json`
   or `opencode plugin <path>` left in it. `npm pack --dry-run` lists package.json, src/*,
   README.md, LICENSE, assets/*.
10. **Report to the user:** they need a restart, and step 5 created `cli.json`. Do not publish.

---

## 12. Testing

### 12.1 Unit (`npm test`)

Keep every test in `PLAN.md` 8.1 and the 37 current tests, with these edits in
`test/format.test.js`:

- `splitTools: running tool long path, and finished tools counted`: change the `task` row to
  `{ tool: "subagent", status: "running", input: { agent: "explore" } }`.
- `agentEntries: running ones always, last 4 finished ones` and the second `agentEntries`
  test: `tool: "subagent"`, `input.agent`.
- New: `splitTools: streaming counts as running, string input gives no target`. Input
  `[{ tool: "shell", status: "streaming", input: '{"comm' }]` gives running
  `[{ name: "shell", target: "" }]`.
- New: `splitTools: error status counts as finished`.
- `colorFor` tests stay as they are. The token-to-theme mapping lives in `tui.tsx`, so M6 covers it.

### 12.2 Manual (needs the TUI; use the user's local server)

| # | Do | Pass |
|---|----|------|
| M1 | Open a new session | The header, `Context ░… ?/<limit>`, `no tools yet` and `Tokens 0 (...)` show. There is no last-request line. |
| M2 | Type, use Shift+Enter, submit, press Esc while it runs | The prompt behaves exactly like stock OpenCode |
| M3 | Toggle the sidebar (`session.sidebar.toggle`), resize to ≤ 120 and > 120 columns, open a terminal pane | The HUD shows exactly once: in the sidebar when it is shown, above the prompt otherwise. The Context line does not wrap in the sidebar. |
| M4 | Ask for a tool, a skill and a subagent | `◐ shell: <cmd>` while running, then `✓ shell ×1`. `✓ skill: <name> ×1` (counted once, A7). `✓ <agent>: <desc>` (A6). Open the child session: the HUD is above its prompt or absent, with no errors. |
| M5 | Two sessions (tabs if they are enabled): switch back and forth with the sidebar open, then closed | Each HUD shows its own session's numbers. It never shows twice or vanishes. |
| M6 | `/theme`: a light theme, then a dark one | All colors follow, and the empty bar stays visible |
| M7 | Restart OpenCode and open an old session | The numbers show without sending anything (A5) |
| M8 | After a few replies | The `Tokens` total ≈ the session total if it is shown anywhere (A1, for information only) |
| M9 | Edit a label in `tui.tsx` while OpenCode runs | It reloads (A9) or needs a restart. Either way: no duplicate HUD and no errors. |
| M10 | Read [LOG] | No `failed to load plugin`, `plugin operation failed` or `Invalid V2 TUI plugin module` for argus |

---

## 13. Risks and rollback

| Risk | Effect | Mitigation |
|------|--------|------------|
| A3: the self-reference does not resolve | The HUD never loads, with a log warning | F1 (root `tui.tsx`, no `exports`) |
| A4: `span style.fg` is unsupported | No colors, or a render error | A row of `<text fg>` segments |
| An existing `cli.json` gets broken by hand-editing | The TUI ignores the config or fails to start | Back it up first: `Copy-Item $f "$f.bak"`. The install line never overwrites an existing file. |
| HUD in the composer takes 5 to 8 rows on short terminals | Less chat space | Use `placement: "sidebar"`. Later: hide when the height is below 22, as the built-in onboarding does. |
| Duplicates the built-in sidebar Context/MCP blocks | Minor visual repetition | Accept. A cli.json `"-opencode.sidebar.context"` entry may disable the built-in one (unverified, V9 `-` prefix). |
| A v2 update renames a slot | Additive claims degrade to the nearest ancestor ([PLG] doc), so the HUD may move but nothing crashes | Re-check `SlotMap` |
| Stray `list` plugin ([LOG] "failed to load plugin target=list" at every start) | Unrelated noise in the log | Open question Q5 |

**Rollback:** remove the argus entry from `C:\Users\pc\.config\opencode\cli.json` (or restore
`cli.json.bak`, or delete the file if this plan created it) and restart. There is no `--pure` in
v2 (V21). `opencode.json` is never touched by route A.

---

## 14. Open questions (default used if there is no answer)

| # | Question | Default |
|---|----------|---------|
| Q1 | Install route: hand-made `cli.json` entry (route A) or `opencode plugin add` + a no-op server entry (route B, unverified)? | A |
| Q2 | Cut the six `showX`, `refreshMs` and `barWidth` options (section 9)? | Cut them |
| Q3 | Context "used": keep `input + cache.read` (old rule) or match the built-in sidebar (`input + output + reasoning + cache.read + cache.write`)? | Keep the old rule. It is the same for local models with no cache writes. |
| Q4 | Sidebar HUD at the top (`prepend`) or under the built-in blocks (`append`)? | `prepend` |
| Q5 | Remove the stray `list` plugin that fails at every start? It is probably in `C:\Users\pc\.opencode\opencode.json`. | Recommend removing it. This plan does not touch it. |
| Q6 | May step 5 create `C:\Users\pc\.config\opencode\cli.json`? | Yes, but only if it does not exist, and only after the user confirms |
| Q7 | Add typed devDeps + `tsconfig.json` for `tsc --noEmit`? | No. The Babel compile check and the manual tests cover it. |
