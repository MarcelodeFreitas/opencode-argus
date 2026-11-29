import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fmtK, pct, bar, fmtElapsed, contextText, toolTop, mcpText, readOptions, colorFor,
  clip, toolTarget, splitTools, skillCounts, agentEntries, tokenTotals, lastRequestParts,
} from '../src/format.js';

test('fmtK: plain int under 1000', () => {
  assert.equal(fmtK(999), '999');
  assert.equal(fmtK(512), '512');
});

test('fmtK: k format rounds and caps at M', () => {
  assert.equal(fmtK(1000), '1k');
  assert.equal(fmtK(1499), '1k');
  assert.equal(fmtK(1500), '2k');
  assert.equal(fmtK(32768), '33k');
  assert.equal(fmtK(999_600), '1M');
});

test('fmtK: M format', () => {
  assert.equal(fmtK(1_000_000), '1M');
  assert.equal(fmtK(1_250_000), '1.3M');
  assert.equal(fmtK(2_000_000), '2M');
});

test('pct: rounds half up', () => {
  assert.equal(pct(1, 200), 1);
  assert.equal(pct(249, 1000), 25);
  assert.equal(pct(2490, 200000), 1);
});

test('contextText: filled context', () => {
  assert.equal(contextText(24000, 200000), '24k/200k 12%');
  assert.equal(contextText(512, 32768), '512/33k 2%');
  assert.equal(contextText(1_300_000, 2_000_000), '1.3M/2M 65%');
});

test('contextText: empty and over limit', () => {
  assert.equal(contextText(0, 200000), '0/200k 0%');
  assert.equal(contextText(210000, 200000), '210k/200k 105%');
});

test('contextText: unknown used shows ?', () => {
  assert.equal(contextText(undefined, 200000), '?/200k');
  assert.equal(contextText(undefined, 32768), '?/33k');
});

test('bar: filled/empty strings', () => {
  const r = bar(24000, 200000, 18);
  assert.equal(r.filled, '█'.repeat(2));
  assert.equal(r.empty, '░'.repeat(16));
  assert.equal(r.ratio, 0.12);

  const r2 = bar(150000, 200000, 18);
  assert.equal(r2.filled, '█'.repeat(14));
  assert.equal(r2.empty, '░'.repeat(4));
});

test('bar: unknown used gives empty filled, all empty chars', () => {
  const r = bar(undefined, 200000, 18);
  assert.equal(r.filled, '');
  assert.equal(r.empty, '░'.repeat(18));
  assert.equal(r.ratio, 0);
});

test('bar: over limit caps the fill at 100%', () => {
  const r = bar(210000, 200000, 18);
  assert.equal(r.filled, '█'.repeat(18));
  assert.equal(r.empty, '');
  assert.equal(r.ratio, 1);
  assert.equal(bar(0, 200000, 18).filled, '');
  assert.equal(bar(0, 200000, 18).empty, '░'.repeat(18));
});

test('fmtElapsed', () => {
  assert.equal(fmtElapsed(0), '0m');
  assert.equal(fmtElapsed(57 * 60e3), '57m');
  assert.equal(fmtElapsed(65 * 60e3), '1h 5m');
  assert.equal(fmtElapsed(3 * 3600e3), '3h 0m');
});

test('mcpText', () => {
  assert.equal(mcpText(1), '1 MCP');
  assert.equal(mcpText(3), '3 MCPs');
});

test('readOptions: invalid values fall back to defaults', () => {
  const r = readOptions({ contextLimit: 'big', barWidth: 2 });
  assert.equal(r.contextLimit, 200000);
  assert.equal(r.barWidth, 18);
});

test('readOptions: undefined gives all defaults', () => {
  const r = readOptions(undefined);
  assert.deepEqual(r, {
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
  });
});

test('readOptions: valid values pass through', () => {
  const r = readOptions({
    contextLimit: 32768, barWidth: 10, showTools: false, showMCP: false, showSkills: false,
    showAgents: false, showTokens: false, showLastRequest: false, refreshMs: 5000, placement: 'auto',
  });
  assert.equal(r.contextLimit, 32768);
  assert.equal(r.barWidth, 10);
  assert.equal(r.showTools, false);
  assert.equal(r.showMCP, false);
  assert.equal(r.showSkills, false);
  assert.equal(r.showAgents, false);
  assert.equal(r.showTokens, false);
  assert.equal(r.showLastRequest, false);
  assert.equal(r.refreshMs, 5000);
  assert.equal(r.placement, 'auto');
});

test('readOptions: placement accepts all three values', () => {
  assert.equal(readOptions({ placement: 'auto' }).placement, 'auto');
  assert.equal(readOptions({ placement: 'prompt' }).placement, 'prompt');
  assert.equal(readOptions({ placement: 'sidebar' }).placement, 'sidebar');
});

test('readOptions: non-boolean show flags fall back to true', () => {
  const r = readOptions({ showSkills: 'no', showAgents: 0, showTokens: null, showLastRequest: 'yes' });
  assert.equal(r.showSkills, true);
  assert.equal(r.showAgents, true);
  assert.equal(r.showTokens, true);
  assert.equal(r.showLastRequest, true);
});

test('readOptions: out-of-range values fall back', () => {
  assert.equal(readOptions({ barWidth: 61 }).barWidth, 18);
  assert.equal(readOptions({ barWidth: 4 }).barWidth, 4);
  assert.equal(readOptions({ refreshMs: 500 }).refreshMs, 30000);
  assert.equal(readOptions({ contextLimit: 0 }).contextLimit, 200000);
  assert.equal(readOptions({ contextLimit: 4096.5 }).contextLimit, 200000);
  assert.equal(readOptions({ placement: 'left' }).placement, 'auto');
  assert.equal(readOptions({ showTools: 'yes' }).showTools, true);
});

test('colorFor: thresholds at 70 and 90', () => {
  assert.equal(colorFor(0), 'success');
  assert.equal(colorFor(69), 'success');
  assert.equal(colorFor(70), 'warning');
  assert.equal(colorFor(89), 'warning');
  assert.equal(colorFor(90), 'error');
  assert.equal(colorFor(105), 'error');
  assert.equal(colorFor(undefined), 'textMuted');
});

test('bar and contextText: zero used', () => {
  assert.equal(bar(0, 200000, 18).filled, '');
  assert.equal(bar(0, 200000, 18).empty, '░'.repeat(18));
  assert.equal(contextText(0, 200000), '0/200k 0%');
});

test('toolTop: returns the top entries and the count left over', () => {
  const r = toolTop({ a: 6, b: 5, c: 4, d: 3, e: 2, f: 1 });
  assert.deepEqual(r.items.map(([name]) => name), ['a', 'b', 'c', 'd']);
  assert.equal(r.more, 2);
});

test('toolTop: ties sort by name, and a Map works', () => {
  assert.deepEqual(toolTop({ zebra: 3, alpha: 3, mid: 3 }, 2), { items: [['alpha', 3], ['mid', 3]], more: 1 });
  assert.deepEqual(toolTop(new Map([['bash', 6], ['read', 1]])).items, [['bash', 6], ['read', 1]]);
});

test('clip: short text is kept, long text keeps its end', () => {
  assert.equal(clip('  a \n b  ', 30), 'a b');
  assert.equal(clip('abcdefghij', 6), '...hij');
  assert.equal(clip('abcdefghij', 6).length, 6);
});

test('toolTarget: empty input gives empty string', () => {
  assert.equal(toolTarget(undefined), '');
  assert.equal(toolTarget({}), '');
  assert.equal(toolTarget({ filePath: '   ' }), '');
});

test('toolTarget: first key wins and a long path is cut to 30 with leading ...', () => {
  const longPath = 'C:\\Users\\pc\\Documents\\GitHub\\opencode-argus\\src\\deeply\\nested\\file.js';
  const t = toolTarget({ pattern: 'x', filePath: longPath });
  assert.equal(t, '...' + longPath.slice(-27));
  assert.equal(t.length, 30);
  assert.equal(toolTarget({ pattern: '*.js', command: 'ls' }), '*.js');
});

test('splitTools: running tool with a long path, and finished tools counted', () => {
  const longPath = 'C:\\Users\\pc\\Documents\\GitHub\\opencode-argus\\src\\deeply\\nested\\file.js';
  const r = splitTools([
    { tool: 'read', status: 'completed', input: { filePath: 'a.js' } },
    { tool: 'read', status: 'completed', input: { filePath: 'b.js' } },
    { tool: 'read', status: 'running', input: { filePath: longPath } },
    { tool: 'skill', status: 'completed', input: { name: 'pdf' } },
    { tool: 'task', status: 'running', input: { subagent_type: 'explore' } },
  ]);
  assert.deepEqual(r.running, [{ name: 'read', target: '...' + longPath.slice(-27) }]);
  assert.deepEqual([...r.done], [['read', 2]]);
});

test('splitTools: empty input', () => {
  const r = splitTools([]);
  assert.deepEqual(r.running, []);
  assert.equal(r.done.size, 0);
});

test('skillCounts: skill uses grouped by name', () => {
  const m = skillCounts([
    { tool: 'skill', status: 'completed', input: { name: 'pdf' } },
    { tool: 'skill', status: 'completed', input: { name: 'docx' } },
    { tool: 'skill', status: 'completed', input: { name: 'pdf' } },
    { tool: 'read', status: 'completed', input: { name: 'ignored' } },
  ]);
  assert.deepEqual([...m], [['pdf', 2], ['docx', 1]]);
});

test('skillCounts: empty input', () => {
  assert.equal(skillCounts([]).size, 0);
});

test('agentEntries: running ones always, last 4 finished ones', () => {
  const task = (i, status) => ({ tool: 'task', status, input: { subagent_type: `t${i}`, description: `job ${i}` } });
  const parts = [task(1, 'completed'), task(2, 'completed'), task(3, 'completed'), task(4, 'completed'), task(5, 'completed'), task(6, 'running')];
  const r = agentEntries(parts);
  assert.deepEqual(r.map((e) => e.name), ['t2', 't3', 't4', 't5', 't6']);
  assert.equal(r[4].running, true);
  assert.equal(r[0].running, false);
  assert.equal(r[0].desc, 'job 2');
});

test('agentEntries: empty input and missing input fields', () => {
  assert.deepEqual(agentEntries([]), []);
  assert.deepEqual(agentEntries([{ tool: 'task', status: 'completed', input: {} }]), [
    { running: false, name: '?', desc: '' },
  ]);
});

test('tokenTotals: empty input gives zeros', () => {
  assert.deepEqual(tokenTotals([]), { in: 0, out: 0, cache: 0, total: 0 });
  assert.deepEqual(tokenTotals([undefined, {}]), { in: 0, out: 0, cache: 0, total: 0 });
});

test('tokenTotals: under 1k, and sums cache read + write', () => {
  const r = tokenTotals([{ input: 300, output: 100, cache: { read: 50, write: 62 } }]);
  assert.deepEqual(r, { in: 300, out: 100, cache: 112, total: 512 });
  assert.equal(fmtK(r.total), '512');
});

test('tokenTotals: over 1M', () => {
  const r = tokenTotals([
    { input: 1_200_000, output: 0, cache: { read: 1_000_000, write: 0 } },
    { input: 0, output: 0, cache: { read: 0, write: 0 } },
  ]);
  assert.equal(r.total, 2_200_000);
  assert.equal(fmtK(r.total), '2.2M');
});

test('lastRequestParts: no tokens gives null', () => {
  assert.equal(lastRequestParts(undefined), null);
});

test('lastRequestParts: under 1k and out labels', () => {
  const parts = lastRequestParts({ input: 512, output: 40, cache: { read: 0, write: 0 } });
  assert.deepEqual(parts, [
    { label: 'prompt', value: '512' },
    { label: 'new', value: '512' },
    { label: 'cache write', value: '0' },
    { label: 'cache read', value: '0' },
    { label: 'out', value: '40' },
  ]);
});

test('lastRequestParts: over 1M, prompt is new + cache write + cache read', () => {
  const parts = lastRequestParts({ input: 1_200_000, output: 2000, cache: { read: 600_000, write: 0 } });
  assert.equal(parts[0].value, '1.8M');
  assert.equal(parts[1].value, '1.2M');
  assert.equal(parts[3].value, '600k');
  assert.equal(parts[4].value, '2k');
});
