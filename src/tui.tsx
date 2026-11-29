// Slot renderer signature, checked against the installed types (plan step 2, assumption A2 holds):
//   @opentui/core   plugins/types.d.ts      SlotRenderer = (ctx: Readonly<TContext>, props: TProps) => TNode
//   @opentui/solid  src/plugins/slot.d.ts   SolidPlugin = Plugin<JSX.Element, TSlots, TContext>
//   @opencode-ai/plugin tui.d.ts            TuiSlotContext = { theme: TuiTheme }
//                                           session_prompt props = { session_id, visible?, disabled?, on_submit?, ref? }
//                                           sidebar_content props = { session_id }
// So a renderer is (ctx, props) => JSX. This file ignores ctx and reads colors from api.theme.current.
// Read props.x inside JSX and never destructure, so values stay reactive.
import { createSignal, createMemo, onCleanup, For, Show } from "solid-js"
import type { TuiPluginModule, TuiPluginApi, TuiHostSlotMap, TuiThemeCurrent } from "@opencode-ai/plugin/tui"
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

type ThemeToken = "success" | "warning" | "error" | "textMuted"
type Msg = ReturnType<TuiPluginApi["state"]["session"]["messages"]>[number]
type AssistantMsg = Extract<Msg, { role: "assistant" }>
const isAssistant = (m: Msg | undefined): m is AssistantMsg => m?.role === "assistant"

function basename(path: string): string {
  const parts = String(path).replace(/[\\/]+$/, "").split(/[\\/]/)
  return parts[parts.length - 1] || ""
}

type ToolRow = { tool: string; status?: string; input?: Record<string, unknown> }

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

const plugin: TuiPluginModule = {
  id: PLUGIN_NAME,
  tui: async (api, options) => {
    const opts = readOptions(options)

    // The sidebar_content slot is only mounted while the sidebar is open. Use that
    // as the visibility signal so "auto" can move the HUD without a host API flag.
    const [sidebarOpen, setSidebarOpen] = createSignal(false)

    // Refresh timers of every mounted HUD. Each HUD clears its own on cleanup;
    // plugin dispose clears whatever is still running.
    const timers = new Set<ReturnType<typeof setInterval>>()
    api.lifecycle.onDispose(() => {
      for (const t of timers) clearInterval(t)
      timers.clear()
      setSidebarOpen(false)
    })

    const tokenFor = (percent: number | undefined): TuiThemeCurrent[ThemeToken] =>
      api.theme.current[colorFor(percent) as ThemeToken]

    const renderHud = (props: TuiHostSlotMap["session_prompt"], withPrompt: boolean, sidebarSlot = false) => {
      if (sidebarSlot) {
        setSidebarOpen(true)
        onCleanup(() => setSidebarOpen(false))
      }

      const t = () => api.theme.current
      const [tick, setTick] = createSignal(0)
      const timer = setInterval(() => setTick((v) => v + 1), opts.refreshMs)
      timers.add(timer)
      onCleanup(() => {
        clearInterval(timer)
        timers.delete(timer)
      })

      const snap = createMemo<Snapshot>(() => {
        tick()
        try {
          const sessionID = props.session_id
          const session = sessionID ? api.state.session.get(sessionID) : undefined
          const messages: ReadonlyArray<Msg> = sessionID ? api.state.session.messages(sessionID) : []
          const assistant = messages.filter(isAssistant)

          const lastMsg = assistant.length ? assistant[assistant.length - 1] : undefined
          const modelID = lastMsg?.modelID ?? session?.model?.id
          const providerID = lastMsg?.providerID ?? session?.model?.providerID
          const provider = providerID ? api.state.provider.find((p) => p.id === providerID) : undefined
          const modelObj = modelID ? provider?.models?.[modelID] : undefined
          const modelName = modelObj?.name ?? modelID ?? "?"
          const limit = modelObj?.limit?.context
          const total = typeof limit === "number" && Number.isFinite(limit) && limit > 0 ? limit : opts.contextLimit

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

          const tools: ToolRow[] = []
          for (const msg of assistant) {
            for (const part of api.state.part(msg.id) ?? []) {
              if (part?.type === "tool" && typeof part.tool === "string") {
                tools.push({ tool: part.tool, status: part.state?.status, input: part.state?.input })
              }
            }
          }
          const { running, done } = splitTools(tools)

          const mcpCount = (api.state.mcp() ?? []).filter((m) => m && m.status === "connected").length

          const dir = api.state.path?.directory
          const folder = dir ? basename(dir) : ""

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
            skills: toolTop(skillCounts(tools), Infinity).items,
            agents: agentEntries(tools),
            tokens: tokenTotals(assistant.map((m) => m.tokens)),
            last: lastRequestParts(lastMsg?.tokens),
          }
        } catch {
          return emptySnap(opts.contextLimit)
        }
      })

      // Accessors (s(), b(), percent()) keep every JSX expression reactive.
      const hud = () => {
        const s = () => snap()
        const b = () => bar(s().used, s().total, opts.barWidth)
        const percent = () => (s().used === undefined ? undefined : pct(s().used as number, s().total))
        const fill = () => tokenFor(percent())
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
              <span style={{ fg: t().borderSubtle }}>{b().empty}</span>
              <span style={{ fg: s().used === undefined ? t().textMuted : t().text }}> {s().used === undefined ? "?" : fmtK(s().used as number)}</span>
              <span style={{ fg: fill() }}>/{fmtK(s().total)}</span>
              <span style={{ fg: fill() }}>{percent() === undefined ? "" : ` ${percent()}%`}</span>
            </text>
            {s().mcpCount > 0 && opts.showMCP ? (
              <text>
                <span style={{ fg: t().textMuted }}>{mcpText(s().mcpCount)}</span>
              </text>
            ) : null}
            {opts.showTools ? (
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
            ) : null}
            {opts.showSkills && s().skills.length > 0 ? (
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
            {opts.showAgents && s().agents.length > 0 ? (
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
            {opts.showTokens ? (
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
            ) : null}
            {opts.showLastRequest && s().last ? (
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

      if (!withPrompt) return hud()

      const promptHud = () =>
        opts.placement === "auto" ? (
          <Show when={!sidebarOpen()}>{() => hud()}</Show>
        ) : (
          hud()
        )

      return (
        <box flexDirection="column" gap={0}>
          <api.ui.Prompt
            sessionID={props.session_id}
            visible={props.visible}
            disabled={props.disabled}
            onSubmit={props.on_submit}
            ref={props.ref}
            right={<api.ui.Slot name="session_prompt_right" session_id={props.session_id} />}
          />
          {promptHud()}
        </box>
      )
    }

    if (opts.placement === "sidebar") {
      api.slots.register({
        slots: {
          sidebar_content: (_ctx, props) => renderHud(props, false),
        },
      })
    } else if (opts.placement === "auto") {
      api.slots.register({
        slots: {
          session_prompt: (_ctx, props) => renderHud(props, true),
          sidebar_content: (_ctx, props) => renderHud(props, false, true),
        },
      })
    } else {
      api.slots.register({
        slots: {
          session_prompt: (_ctx, props) => renderHud(props, true),
        },
      })
    }
  },
}

export default plugin
