export function fmtK(n) {
  if (n < 1000) return String(n);
  if (n < 1_000_000) {
    const k = Math.round(n / 1000);
    if (k >= 1000) return trimM(n / 1e6);
    return `${k}k`;
  }
  return trimM(n / 1e6);
}

function trimM(v) {
  const s = v.toFixed(1);
  return s.endsWith('.0') ? `${parseInt(s, 10)}M` : s + 'M';
}

export function pct(used, total) {
  if (!Number.isFinite(total) || total <= 0) return 0;
  return Math.round((used / total) * 100);
}

export function bar(used, total, width) {
  const known = Number.isFinite(used);
  const ratio = known && total > 0 ? Math.min(1, used / total) : 0;
  const filledCount = known ? Math.round(width * ratio) : 0;
  return {
    filled: '█'.repeat(filledCount),
    empty: '░'.repeat(width - filledCount),
    ratio,
  };
}

export function fmtElapsed(ms) {
  const totalMinutes = Math.floor(ms / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return `${minutes}m`;
  return `${hours}h ${minutes}m`;
}

export function contextText(used, total) {
  const totalStr = fmtK(total);
  if (!Number.isFinite(used)) return `?/${totalStr}`;
  return `${fmtK(used)}/${totalStr} ${pct(used, total)}%`;
}

// Tool counts sorted by count (desc), then name. Returns the first `max` and how many are left.
export function toolTop(countsMap, max = 4) {
  const entries = (countsMap instanceof Map ? [...countsMap.entries()] : Object.entries(countsMap || {})).filter(
    ([, n]) => n > 0,
  );
  entries.sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]));
  const items = entries.slice(0, max);
  return { items, more: entries.length - items.length };
}

export function mcpText(n) {
  return n === 1 ? '1 MCP' : `${n} MCPs`;
}

// Returns a theme token name (see plan 5.4). Pass the rounded percent shown on screen.
export function colorFor(percent) {
  if (!Number.isFinite(percent)) return 'textMuted';
  if (percent < 70) return 'success';
  if (percent < 90) return 'warning';
  return 'error';
}

// Collapses whitespace. Cuts to `max` characters, keeping the end, with a leading "..." when cut.
export function clip(text, max) {
  const s = String(text).replace(/\s+/g, ' ').trim();
  return s.length > max ? '...' + s.slice(-(max - 3)) : s;
}

const TARGET_KEYS = ['filePath', 'path', 'pattern', 'command', 'url', 'query', 'name'];

// The first string input that names what a tool works on, or '' when there is none.
export function toolTarget(input) {
  const key = TARGET_KEYS.find((k) => input && typeof input[k] === 'string' && input[k].trim());
  return key ? clip(input[key], 30) : '';
}

const isRunning = (status) => status === 'running' || status === 'pending';
const finite0 = (v) => (Number.isFinite(v) ? v : 0);

// parts: [{ tool, status, input }] in chronological order. Skill and task parts have their own lines.
// Returns running tools (with target) and a Map of finished tool counts.
export function splitTools(parts) {
  const running = [];
  const done = new Map();
  for (const p of parts) {
    if (!p || p.tool === 'skill' || p.tool === 'task') continue;
    if (isRunning(p.status)) running.push({ name: p.tool, target: toolTarget(p.input) });
    else done.set(p.tool, (done.get(p.tool) ?? 0) + 1);
  }
  return { running, done };
}

// Skill uses grouped by input.name.
export function skillCounts(parts) {
  const counts = new Map();
  for (const p of parts) {
    if (p?.tool !== 'skill') continue;
    const name = typeof p.input?.name === 'string' && p.input.name ? p.input.name : '?';
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
}

// Subagent (task) calls in order: every running one, plus the last `max` finished ones.
export function agentEntries(parts, max = 4) {
  const tasks = parts.filter((p) => p?.tool === 'task');
  const finished = tasks.filter((p) => !isRunning(p.status)).slice(-max);
  return tasks
    .filter((p) => isRunning(p.status) || finished.includes(p))
    .map((p) => ({
      running: isRunning(p.status),
      name: typeof p.input?.subagent_type === 'string' ? p.input.subagent_type : '?',
      desc: typeof p.input?.description === 'string' ? clip(p.input.description, 40) : '',
    }));
}

// Sums input, output and cache (read + write) over a list of token objects.
export function tokenTotals(tokenList) {
  let input = 0;
  let output = 0;
  let cache = 0;
  for (const t of tokenList) {
    input += finite0(t?.input);
    output += finite0(t?.output);
    cache += finite0(t?.cache?.read) + finite0(t?.cache?.write);
  }
  return { in: input, out: output, cache, total: input + output + cache };
}

// Labelled, short-formatted breakdown of one request, or null when there are no token counters.
export function lastRequestParts(tok) {
  if (!tok) return null;
  const n = finite0(tok.input);
  const w = finite0(tok.cache?.write);
  const r = finite0(tok.cache?.read);
  return [
    { label: 'prompt', value: fmtK(n + w + r) },
    { label: 'new', value: fmtK(n) },
    { label: 'cache write', value: fmtK(w) },
    { label: 'cache read', value: fmtK(r) },
    { label: 'out', value: fmtK(finite0(tok.output)) },
  ];
}

const DEFAULTS = {
  contextLimit: 200000,
  barWidth: 18,
  showTools: true,
  showMCP: true,
  showSkills: true,
  showAgents: true,
  showTokens: true,
  showLastRequest: true,
  refreshMs: 30000,
  placement: 'auto',
};

function num(v, min, max, allowFloat = false) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
  if (v < min || v > max) return undefined;
  if (!allowFloat && !Number.isInteger(v)) return undefined;
  return v;
}

const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);

export function readOptions(raw) {
  const raw_ = raw && typeof raw === 'object' ? raw : {};
  const contextLimit = num(raw_.contextLimit, 1, Infinity);
  const barWidth = num(raw_.barWidth, 4, 60);
  const refreshMs = num(raw_.refreshMs, 1000, Infinity);
  return {
    contextLimit: contextLimit ?? DEFAULTS.contextLimit,
    barWidth: barWidth ?? DEFAULTS.barWidth,
    showTools: bool(raw_.showTools, DEFAULTS.showTools),
    showMCP: bool(raw_.showMCP, DEFAULTS.showMCP),
    showSkills: bool(raw_.showSkills, DEFAULTS.showSkills),
    showAgents: bool(raw_.showAgents, DEFAULTS.showAgents),
    showTokens: bool(raw_.showTokens, DEFAULTS.showTokens),
    showLastRequest: bool(raw_.showLastRequest, DEFAULTS.showLastRequest),
    refreshMs: refreshMs ?? DEFAULTS.refreshMs,
    placement:
      raw_.placement === 'prompt' || raw_.placement === 'sidebar' || raw_.placement === 'auto'
        ? raw_.placement
        : DEFAULTS.placement,
  };
}
