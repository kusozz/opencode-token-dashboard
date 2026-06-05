/** @jsxImportSource @opentui/solid */
import { createMemo, createResource, createSignal, Show, For } from "solid-js"
import type { TuiPlugin, TuiPluginApi, TuiPluginModule } from "@opencode-ai/plugin/tui"
import { homedir } from "node:os"
import { join } from "node:path"

const fmt = (n: number): string =>
  n >= 1_000_000 ? (n / 1_000_000).toFixed(2) + "M"
  : n >= 1_000 ? (n / 1_000).toFixed(1) + "K"
  : String(n)

const fmtTrim = (n: number): string => { const s = fmt(n); return s.endsWith(".0") ? s.slice(0, -2) : s }

const $ = (c: number): string => {
  if (c === 0) return "$0"
  if (c >= 1) return "$" + c.toFixed(2)
  if (c >= 0.01) return "$" + c.toFixed(4)
  return "$" + c.toFixed(6)
}

const padR = (s: string, n: number): string => s.length < n ? " ".repeat(n - s.length) + s : s.slice(0, n)
const padL = (s: string, n: number): string => s.length < n ? s + " ".repeat(n - s.length) : s.slice(0, n)

const shortModel = (m: string): string => {
  try {
    const x = JSON.parse(m)
    const n = x.id.replace(/^[^-]+-/, "")
    return x.variant && x.variant !== "default" ? n + "(" + x.variant + ")" : n
  } catch { return m.split("-").pop() ?? m }
}

const zh = () => (process.env.LANG ?? "").startsWith("zh")

const L = () => zh()
  ? { title: "Token 用量", in: "输入", out: "输出", cache: "缓存", req: "条", t: { today: "今日", "7d": "7天", "30d": "30天" } }
  : { title: "Token Usage", in: "Input", out: "Output", cache: "Cache", req: "req", t: { today: "Today", "7d": "7d", "30d": "30d" } }

const TABS = ["today", "7d", "30d"] as const
type Range = (typeof TABS)[number]

const DB = process.env.OPENCODE_DB ?? join(homedir(), ".local", "share", "opencode", "opencode.db")

async function query(sql: string): Promise<any[]> {
  const { $ } = await import("bun")
  return JSON.parse((await $`sqlite3 ${DB} -json ${sql}`.quiet()).stdout.toString())
}

async function fetchStats() {
  const [totals, todayByModel, weekByModel, monthByModel, todayMsgs, weekMsgs, monthMsgs] = await Promise.all([
    query(`SELECT COALESCE(SUM(tokens_input),0) tokens_input, COALESCE(SUM(tokens_output),0) tokens_output, COALESCE(SUM(tokens_reasoning),0) tokens_reasoning, COALESCE(SUM(tokens_cache_read),0) tokens_cache_read, COALESCE(SUM(cost),0) cost, COUNT(*) session_count FROM session`),
    query(`SELECT s.model, COUNT(*) sessions, COALESCE(SUM(s.tokens_input),0) tokens_input, COALESCE(SUM(s.tokens_output),0) tokens_output, COALESCE(SUM(s.tokens_reasoning),0) tokens_reasoning, COALESCE(SUM(s.tokens_cache_read),0) cache_read, COALESCE(SUM(s.cost),0) cost FROM session s WHERE date(s.time_created/1000,'unixepoch')=date('now') GROUP BY s.model ORDER BY SUM(s.tokens_input) DESC`),
    query(`SELECT s.model, COUNT(*) sessions, COALESCE(SUM(s.tokens_input),0) tokens_input, COALESCE(SUM(s.tokens_output),0) tokens_output, COALESCE(SUM(s.tokens_reasoning),0) tokens_reasoning, COALESCE(SUM(s.tokens_cache_read),0) cache_read, COALESCE(SUM(s.cost),0) cost FROM session s WHERE s.time_created>=unixepoch('now','-7 days')*1000 GROUP BY s.model ORDER BY SUM(s.tokens_input) DESC`),
    query(`SELECT s.model, COUNT(*) sessions, COALESCE(SUM(s.tokens_input),0) tokens_input, COALESCE(SUM(s.tokens_output),0) tokens_output, COALESCE(SUM(s.tokens_reasoning),0) tokens_reasoning, COALESCE(SUM(s.tokens_cache_read),0) cache_read, COALESCE(SUM(s.cost),0) cost FROM session s WHERE s.time_created>=unixepoch('now','-30 days')*1000 GROUP BY s.model ORDER BY SUM(s.tokens_input) DESC`),
    query(`SELECT COUNT(*) c FROM message WHERE session_id IN (SELECT id FROM session WHERE date(time_created/1000,'unixepoch')=date('now'))`),
    query(`SELECT COUNT(*) c FROM message WHERE session_id IN (SELECT id FROM session WHERE time_created>=unixepoch('now','-7 days')*1000)`),
    query(`SELECT COUNT(*) c FROM message WHERE session_id IN (SELECT id FROM session WHERE time_created>=unixepoch('now','-30 days')*1000)`),
  ])
  return { totals: totals[0], todayByModel, weekByModel, monthByModel, todayMessages: todayMsgs[0]?.c ?? 0, weekMessages: weekMsgs[0]?.c ?? 0, monthMessages: monthMsgs[0]?.c ?? 0, updatedAt: Date.now() }
}

let _setRange: ((r: Range) => void) | null = null

function SidebarCard(p: { api: TuiPluginApi; id: string }) {
  const t = () => p.api.theme.current
  const sess = createMemo(() => p.api.state.session.get(p.id))
  const tk = () => sess()?.tokens
  const [range, setRange] = createSignal<Range>("today")
  _setRange = setRange

  const [all] = createResource(async () => {
    try { return await fetchStats() }
    catch { return null }
  })

  const mdl = createMemo(() => {
    const d = all()
    if (!d) return []
    const r = range()
    const src = r === "today" ? d.todayByModel : r === "7d" ? d.weekByModel : d.monthByModel
    return (src ?? []).filter((x: any) => (x.tokens_input ?? 0) > 0)
  })

  const totalMdl = createMemo(() => mdl().reduce((s: number, x: any) => s + (x.tokens_input ?? 0), 0))

  const summaryObj = createMemo(() => {
    const d = all()
    if (!d) return { msgs: 0, tok: 0, output: 0, cacheRead: 0, cost: 0 }
    const m = mdl()
    return {
      msgs: range() === "today" ? (d.todayMessages ?? 0) : range() === "7d" ? (d.weekMessages ?? 0) : (d.monthMessages ?? 0),
      tok: m.reduce((s: number, x: any) => s + (x.tokens_input ?? 0), 0),
      output: m.reduce((s: number, x: any) => s + (x.tokens_output ?? 0), 0),
      cacheRead: m.reduce((s: number, x: any) => s + (x.cache_read ?? 0), 0),
      cost: m.reduce((s: number, x: any) => s + (x.cost ?? 0), 0),
    }
  })

  const colors = () => [t().primary, t().accent, t().success, t().warning, t().secondary, t().danger]

  return (
    <box backgroundColor={t().backgroundPanel} flexDirection="column" gap={0} grow={1}>
      <text fg={t().accent}><b>{L().title}</b></text>
      <Show when={tk()}>
        <text>
          <span style={{ fg: t().text }}>{L().in} {fmtTrim(tk()!.input)}</span>
          {" / "}
          <span style={{ fg: t().primary }}>{L().out} {fmtTrim(tk()!.output)}</span>
        </text>
        <text>
          <span style={{ fg: t().success }}>
             {L().cache} {tk()!.cache.read > 0 ? (tk()!.cache.read / (tk()!.input + tk()!.cache.read) * 100).toFixed(1) + "%" : "0%"}
          </span>
          {" / "}
          <span style={{ fg: t().warning }}>{$(sess()!.cost ?? 0)}</span>
        </text>
      </Show>
      <text fg={t().textMuted}>
        <span style={{ fg: range() === "today" ? t().accent : t().textMuted }}>{L().t.today}</span>
        {" | "}
        <span style={{ fg: range() === "7d" ? t().accent : t().textMuted }}>{L().t["7d"]}</span>
        {" | "}
        <span style={{ fg: range() === "30d" ? t().accent : t().textMuted }}>{L().t["30d"]}</span>
      </text>
      <Show when={summaryObj().tok > 0}>
        <text fg={t().textMuted}>{summaryObj().msgs} {L().req} · {fmtTrim(summaryObj().tok)} · {$(summaryObj().cost)}</text>
      </Show>
      <Show when={mdl().length > 0}>
        <text fg={t().textMuted}>
          {mdl().map((x: any, i: number) => {
            const c = colors()[i % 6] as any
            return <span style={{ fg: c }}>{"\u2588".repeat(Math.max(1, Math.round((x.tokens_input ?? 0) / totalMdl() * 29)))}</span>
          })}
        </text>
      </Show>
      <For each={mdl()}>
        {(x: any, i: () => number) => {
          const c = colors()[i() % 6] as any
          const pct = totalMdl() > 0 ? (x.tokens_input ?? 0) / totalMdl() : 0
          const pStr = pct * 100 < 1 && pct * 100 > 0 ? "<1" : (pct * 100).toFixed(0)
          return (
            <text fg={t().textMuted}>
              <span style={{ fg: c }}>*</span> {padL(shortModel(x.model ?? ""), 14)} {padR(pStr + "%", 4)} {padR(fmtTrim(x.tokens_input ?? 0), 7)}
            </text>
          )
        }}
      </For>
    </box>
  )
}

const tui: TuiPlugin = async (api) => {
  api.keymap.registerLayer({
    commands: [
      { name: "token-dashboard.tab-today", title: "Today", category: "Token Dashboard", namespace: "palette", run() { _setRange?.("today") } },
      { name: "token-dashboard.tab-7d", title: "7 Days", category: "Token Dashboard", namespace: "palette", run() { _setRange?.("7d") } },
      { name: "token-dashboard.tab-30d", title: "30 Days", category: "Token Dashboard", namespace: "palette", run() { _setRange?.("30d") } },
    ],
  })
  api.slots.register({
    order: 50,
    slots: {
      sidebar_content(_ctx, props) { return <SidebarCard api={api} id={props.session_id} /> },
    },
  })
}

export default { id: "token-dashboard", tui } satisfies TuiPluginModule
