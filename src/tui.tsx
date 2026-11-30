// v2 TUI plugin entry (OpenCode v2.4.x, @opencode/plugin/tui).
//
// Placement (see PLAN-v2.md §3):
//   - sidebar.content (prepend): HUD at the top of the sidebar. This slot is mounted only
//     while the sidebar is open, so its mount/cleanup is the visibility signal for the
//     default "auto" placement (v2 has no public sidebar-visibility flag).
//   - session.composer.top (append): HUD above the prompt. The host keeps owning the
//     prompt — it is never replaced, in any placement.
//
// Slot input is reactive: read input.sessionID inside the JSX and inside memos, never
// destructure or snapshot it. A claim is exactly one placement key — { append: path, render }.
import { Plugin } from "@opencode/plugin/tui"
import type { Context } from "@opencode/plugin/tui/context"
import { createEffect, createMemo, createSignal, onCleanup, For, Show } from "solid-js"
import type { JSX } from "solid-js"
import {
  readOptions,
  fmtK,
  pct,
  bar,
  fmtElapsed,
  toolTop,
  mcpText,
  colorFor,
  splitTools,
  skillCounts,
  agentEntries,
  tokenTotals,
  lastRequestParts,
} from "./format.js"

const PLUGIN_NAME = "opencode-argus"
const TOOL_MAX = 4
const BAR_WIDTH = 18
const REFRESH_MS = 30000

type Options = ReturnType<typeof readOptions>

// v2 ResolvedTheme (@opencode/theme/tui): one token set driving the whole HUD.
function tokens(theme: Context["theme"]) {
  return {
    text: theme.text.base,
    textMuted: theme.text.muted,
    faint: theme.text.faint,
    info: theme.text.feedback.info.base,
    warning: theme.text.feedback.warning.base,
    success: theme.text.feedback.success.base,
    error: theme.text.feedback.error.base,
  }
}

// Bar/percent color: success < 70, warning 70-89, error >= 90, muted when unknown.
// (colorFor() keeps returning success | warning | error | textMuted; the one-line
// resolve of PLAN-v2 §7.)
function fillFor(theme: Context["theme"], percent: number | undefined) {
  const key = colorFor(percent)
  return key === "textMuted" ? theme.text.muted : theme.text.feedback[key].base
}

function basename(path: string): string {
  const parts = String(path).replace(/[\\/]+$/, "").split(/[\\/]/)
  return parts[parts.length - 1] || ""
}

type ToolRow = { tool: string; status?: string; input?: unknown }

type Snapshot = {
  modelName: string
  folder: string
  elapsed: string
  total: number
  used: number | undefined
  mcpCount: number
  running: { name: string; target: string }[]
  tools: [string, number][]
  skills: [string, number][]
  agents: { running: boolean; name: string; desc: string }[]
  tokens: { in: number; out: number; cache: number; total: number }
  last: { label: string; value: string }[] | null
}

const emptySnap = (total: number): Snapshot => ({
  modelName: "?",
  folder: "",
  elapsed: "—",
  total,
  used: undefined,
  mcpCount: 0,
  running: [],
  tools: [],
  skills: [],
  agents: [],
  tokens: { in: 0, out: 0, cache: 0, total: 0 },
  last: null,
})

// Reads the whole HUD snapshot from the v2 reactive data layer. Never throws — any
// failure renders the empty state instead of breaking the host.
function readSnapshot(context: Context, sessionID: string, opts: Options): Snapshot {
  try {
    const session = context.data.session.get(sessionID)
    let messages = context.data.session.message.list(sessionID) ?? []

    // A revert rewinds the conversation: ignore messages at/after the revert point.
    const revertID = session?.revert?.messageID
    if (revertID) {
      const idx = messages.findIndex((m) => m.id === revertID)
      if (idx >= 0) messages = messages.slice(0, idx)
    }

    const assistant = messages.filter((m) => m.type === "assistant")

    // Active model: last assistant message, else the session, else the prompt's selection.
    const lastMsg = assistant.length ? assistant[assistant.length - 1] : undefined
    const current = context.ui.model.current()
    const ref = lastMsg?.model ?? session?.model
    const providerID = ref?.providerID ?? current?.providerID
    const modelID = ref?.id ?? current?.modelID

    // Limit and label come from the declared model; fall back to the id and contextLimit.
    let total = opts.contextLimit
    let modelName = modelID ?? "?"
    try {
      const models = context.data.location.model.list(session?.location) ?? []
      const info = models.find((m) => m.providerID === providerID && m.id === modelID)
      if (info) {
        if (typeof info.name === "string" && info.name) modelName = info.name
        const lim = info.limit?.context
        if (typeof lim === "number" && Number.isFinite(lim) && lim > 0) total = lim
      }
    } catch {
      // model list unavailable — keep the fallback
    }

    // Used: last assistant message with tokens.input + tokens.cache.read > 0.
    let used: number | undefined
    for (let i = assistant.length - 1; i >= 0; i--) {
      const tok = assistant[i]?.tokens
      if (tok) {
        const u = (tok.input ?? 0) + (tok.cache?.read ?? 0)
        if (u > 0) {
          used = u
          break
        }
      }
    }

    // Tool parts live inside the assistant messages' content[]. Skill parts are dropped
    // here — skills come from skill messages (type === "skill"). Streaming input is a
    // string; toolTarget() and agentEntries() both tolerate it and yield no target/name.
    const tools: ToolRow[] = []
    for (const msg of assistant) {
      for (const item of msg.content ?? []) {
        if (!item || item.type !== "tool") continue
        if (item.name === "skill") continue
        const st = item.state as { status?: string; input?: unknown } | undefined
        tools.push({ tool: item.name, status: st?.status, input: st?.input })
      }
    }

    // Skills: each activation is its own message; group by the activation's skill name.
    const skillRows = messages
      .filter((m) => m.type === "skill")
      .map((m) => ({ tool: "skill", status: "completed", input: { name: m.name } }))

    const { running, done } = splitTools(tools)

    const servers = context.data.location.mcp.server.list(session?.location) ?? []
    const mcpCount = servers.filter((m) => m?.status?.status === "connected").length

    const folder = session?.location?.directory
      ? basename(session.location.directory)
      : context.location?.directory
        ? basename(context.location.directory)
        : ""

    const created = session?.time?.created
    let elapsed = "—"
    if (created !== undefined && created !== null) {
      const createdMs = created < 1e10 ? created * 1000 : created
      elapsed = fmtElapsed(Math.max(0, Date.now() - createdMs))
    }

    return {
      modelName,
      folder,
      elapsed,
      total,
      used,
      mcpCount,
      running,
      tools: toolTop(done, TOOL_MAX).items,
      skills: toolTop(skillCounts(skillRows), Infinity).items,
      agents: agentEntries(tools),
      tokens: tokenTotals(assistant.map((m) => m.tokens)),
      last: lastRequestParts(lastMsg?.tokens),
    }
  } catch {
    return emptySnap(opts.contextLimit)
  }
}

// Renders the HUD. Reads props.input.sessionID inside the memo/JSX, never destructures.
function Hud(props: {
  context: Context
  input: { readonly sessionID: string }
  opts: Options
}): JSX.Element {
  const { context, opts } = props

  const [tick, setTick] = createSignal(0)
  const timer = setInterval(() => setTick((v) => v + 1), REFRESH_MS)
  onCleanup(() => clearInterval(timer))

  const t = () => tokens(context.theme)

  const snap = createMemo<Snapshot>(() => {
    tick()
    return readSnapshot(context, props.input.sessionID, opts)
  })

  const s = () => snap()
  const b = () => bar(s().used, s().total, BAR_WIDTH)
  const percent = () => (s().used === undefined ? undefined : pct(s().used as number, s().total))
  const fill = () => fillFor(context.theme, percent())
  const sep = () => <span style={{ fg: t().textMuted }}> | </span>
  const dot = () => <span style={{ fg: t().textMuted }}> · </span>

  return (
    <box flexDirection="column" gap={0} paddingLeft={1}>
      <text>
        <span style={{ fg: t().info }}>[{s().modelName}]</span>
        {sep()}
        <span style={{ fg: t().warning }}>{s().folder}</span>
        {sep()}
        <span style={{ fg: t().text }}>{s().elapsed}</span>
        {sep()}
        <span style={{ fg: t().textMuted }}>{PLUGIN_NAME}</span>
      </text>
      <text>
        <span style={{ fg: t().textMuted }}>Context </span>
        <span style={{ fg: fill() }}>{b().filled}</span>
        <span style={{ fg: t().faint }}>{b().empty}</span>
        <span style={{ fg: s().used === undefined ? t().textMuted : t().text }}>
          {" "}
          {s().used === undefined ? "?" : fmtK(s().used as number)}
        </span>
        <span style={{ fg: fill() }}>/{fmtK(s().total)}</span>
        <span style={{ fg: fill() }}>{percent() === undefined ? "" : ` ${percent()}%`}</span>
      </text>
      {s().mcpCount > 0 ? (
        <text>
          <span style={{ fg: t().textMuted }}>{mcpText(s().mcpCount)}</span>
        </text>
      ) : null}
      <text>
        {s().running.length === 0 && s().tools.length === 0 ? (
          <span style={{ fg: t().textMuted }}>no tools yet</span>
        ) : null}
        <For each={s().running}>
          {(r, i) => (
            <>
              {i() > 0 ? sep() : null}
              <span style={{ fg: t().warning }}>◐ </span>
              <span style={{ fg: t().info }}>{r.name}</span>
              {r.target ? <span style={{ fg: t().textMuted }}>: {r.target}</span> : null}
            </>
          )}
        </For>
        <For each={s().tools}>
          {([name, n], i) => (
            <>
              {i() > 0 || s().running.length > 0 ? sep() : null}
              <span style={{ fg: t().success }}>✓ </span>
              <span style={{ fg: t().info }}>{name}</span>
              <span style={{ fg: t().textMuted }}> ×{n}</span>
            </>
          )}
        </For>
      </text>
      {s().skills.length > 0 ? (
        <text>
          <For each={s().skills}>
            {([name, n], i) => (
              <>
                {i() > 0 ? sep() : null}
                <span style={{ fg: t().success }}>✓ </span>
                <span style={{ fg: t().textMuted }}>skill: </span>
                <span style={{ fg: t().info }}>{name}</span>
                <span style={{ fg: t().textMuted }}> ×{n}</span>
              </>
            )}
          </For>
        </text>
      ) : null}
      {s().agents.length > 0 ? (
        <text>
          <For each={s().agents}>
            {(a, i) => (
              <>
                {i() > 0 ? sep() : null}
                <span style={{ fg: a.running ? t().warning : t().success }}>{a.running ? "◐ " : "✓ "}</span>
                <span style={{ fg: t().info }}>{a.name}</span>
                {a.desc ? <span style={{ fg: t().textMuted }}>: {a.desc}</span> : null}
              </>
            )}
          </For>
        </text>
      ) : null}
      <text>
        <span style={{ fg: t().textMuted }}>Tokens </span>
        <span style={{ fg: t().text }}>{fmtK(s().tokens.total)}</span>
        <span style={{ fg: t().textMuted }}> (in: </span>
        <span style={{ fg: t().text }}>{fmtK(s().tokens.in)}</span>
        <span style={{ fg: t().textMuted }}>, out: </span>
        <span style={{ fg: t().text }}>{fmtK(s().tokens.out)}</span>
        <span style={{ fg: t().textMuted }}>, cache: </span>
        <span style={{ fg: t().text }}>{fmtK(s().tokens.cache)}</span>
        <span style={{ fg: t().textMuted }}>)</span>
      </text>
      {s().last ? (
        <text>
          <span style={{ fg: t().textMuted }}>last request: </span>
          <For each={s().last ?? []}>
            {(p, i) => (
              <>
                {i() > 0 ? dot() : null}
                <span style={{ fg: t().textMuted }}>{p.label} </span>
                <span style={{ fg: t().text }}>{p.value}</span>
              </>
            )}
          </For>
        </text>
      ) : null}
    </box>
  )
}

const plugin = Plugin.define({
  id: PLUGIN_NAME,
  setup(context) {
    const opts = readOptions(context.options)

    // Per-session sidebar-open counter (PLAN-v2.md §3): a shared boolean would flicker
    // or end false across session switches; the counter keeps each composer honest.
    const [open, setOpen] = createSignal<Record<string, number>>({})
    const bump = (id: string, delta: number) =>
      setOpen((s) => ({ ...s, [id]: (s[id] ?? 0) + delta }))

    // Mounted only while the sidebar is open; the mount/cleanup is the visibility signal.
    const sidebarClaim = () => ({
      prepend: "sidebar.content" as const,
      render: (input: { readonly sessionID: string }) => {
        createEffect(() => {
          const id = input.sessionID
          bump(id, 1)
          onCleanup(() => bump(id, -1))
        })
        return <Hud context={context} input={input} opts={opts} />
      },
    })

    if (opts.placement === "sidebar") {
      context.ui.slot(sidebarClaim())
    } else if (opts.placement === "auto") {
      context.ui.slot(sidebarClaim())
      context.ui.slot({
        append: "session.composer.top",
        render: (input) => (
          <Show when={!(open()[input.sessionID] > 0)}>
            <Hud context={context} input={input} opts={opts} />
          </Show>
        ),
      })
    } else {
      context.ui.slot({
        append: "session.composer.top",
        render: (input) => <Hud context={context} input={input} opts={opts} />,
      })
    }
    // No cleanup returned on purpose: the host disposes claims when the plugin is
    // cleaned up or reloaded (host cleanup calls slots.clear).
  },
})

export default plugin
