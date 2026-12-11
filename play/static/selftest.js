// Tablet self-test: replays fixed-work commands through the on-device engine and compares every
// output line with what the PC's own engine binaries printed. Elapsed-time fields and the `evals` counter are masked
// (the tablet build uses a smaller cache, which changes that counter and nothing else).
(async function () {
  const $ = id => document.getElementById(id);
  const log = (html, cls) => { const d = document.createElement('div'); if (cls) d.className = cls; d.innerHTML = html; $('out').appendChild(d); return d; };
  const mask = t => t.split('\n').map(l => l.replace(/\b(ms|choose_ms|elapsed_ms|nps|ms_wall) -?\d+(\.\d+)?/g, '$1 #').replace(/\bevals \d+/g, 'evals #').replace(/"millis":\d+/g, '"millis":#'));   // public beta 3: the team records' times
  let data, module;
  try {
    data = await (await fetch('static/selftest-data.json', { cache: 'no-store' })).json();
    const bytes = await (await fetch('static/hornet2-current.wasm', { cache: 'no-store' })).arrayBuffer();
    module = await WebAssembly.compile(bytes);
    if (crypto && crypto.subtle) {
      const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
      log('Engine file: ' + (h === data.wasm_sha256 ? 'the checked build (' + h.slice(0, 12) + '…)' : '<b>NOT the checked build</b> ' + h.slice(0, 12)), h === data.wasm_sha256 ? 'ok' : 'bad');
    }
  } catch (e) { log('Could not load the engine or the test data: ' + e, 'bad'); return; }
  function proc(argv) {
    const w = new Worker('static/engine-worker.js');
    let seq = 0; const wait = new Map();
    w.onmessage = ev => { const m = ev.data, p = wait.get(m.id); if (!p) return; wait.delete(m.id); m.error !== undefined ? p.reject(new Error(m.error)) : p.resolve(m); };
    w.onerror = ev => { for (const p of wait.values()) p.reject(new Error('worker error: ' + (ev.message || ev))); wait.clear(); };
    const send = msg => new Promise((resolve, reject) => { const id = ++seq; wait.set(id, { resolve, reject }); w.postMessage(Object.assign({ id }, msg)); });
    return { start: () => send({ op: 'start', argv, module }), line: l => send({ op: 'line', line: l }).then(m => m.lines), close: () => w.terminate() };
  }
  async function run(test) {
    const p = proc(test.argv);
    try {
      await p.start();
      let out = '';
      for (const l of test.lines) { const r = await p.line(l); if (r.length) out += r.join('\n') + '\n'; }
      return out;
    } finally { p.close(); }
  }
  let pass = 0, total = 0;
  for (const t of data.tests) {
    const row = log('… ' + t.name);
    const t0 = performance.now();
    try {
      const got = mask(await run(t)), want = mask(t.reference);
      let diff = -1;
      for (let i = 0; i < Math.max(got.length, want.length); i++) if (got[i] !== want[i]) { diff = i; break; }
      total++;
      if (diff < 0) { pass++; row.className = 'ok'; row.textContent = 'SAME  ' + t.name + '  (' + (want.length - 1) + ' lines, ' + Math.round(performance.now() - t0) + ' ms)'; }
      else { row.className = 'bad'; row.textContent = 'DIFFERENT  ' + t.name + ' at line ' + (diff + 1) + ': PC "' + String(want[diff]).slice(0, 140) + '" tablet "' + String(got[diff]).slice(0, 140) + '"'; }
    } catch (e) { total++; row.className = 'bad'; row.textContent = 'FAILED  ' + t.name + ': ' + e; }
  }
  const s = data.speed, row = log('… ' + s.name);
  try {
    const out = await run(s);
    const info = out.split('\n').find(l => l.startsWith('info ')) || '';
    const g = k => Number((info.match(new RegExp('\\b' + k + ' (\\S+)')) || [])[1]);
    const same = mask(out).join('\n') === mask(s.reference).join('\n');
    const pct = Math.round(100 * s.pc_native.ms / g('ms'));
    row.className = same ? 'ok' : 'bad';
    row.textContent = (same ? 'SAME  ' : 'DIFFERENT  ') + s.name + ': this device ' + g('ms') + ' ms, the PC ' + s.pc_native.ms + ' ms → about ' + pct + '% of the PC\'s speed (depth ' + g('depth') + ', ' + g('nodes') + ' positions)';
    total++; if (same) pass++;
  } catch (e) { total++; row.className = 'bad'; row.textContent = 'FAILED  ' + s.name + ': ' + e; }
  const verdict = pass === total ? 'ALL ' + total + ' CHECKS SAME AS THE PC' : pass + ' of ' + total + ' checks same as the PC';
  log('<b>' + verdict + '</b>', pass === total ? 'ok big' : 'bad big');
  document.title = 'Self-test: ' + verdict;
  console.log('HORNET2-SELFTEST ' + verdict);
})();
