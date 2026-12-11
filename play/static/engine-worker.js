/* Hornet2 engine worker. One Web Worker = one engine "process": it holds its own instance
   of hornet2-current.wasm and answers the worker protocol of CONTRACT.md.

   page -> worker  { id, op: 'start', argv: [...], module }   module: a compiled WebAssembly.Module
                   (or `bytes`: ArrayBuffer, where a module cannot be posted)
                   reply { id, ok: true } or { id, error }
   page -> worker  { id, op: 'line', line }
                   reply { id, lines: [...] } or { id, error }

   The worker never fetches anything. A trap (the engine crashed) is reported as { id, error }; the instance is
   then dropped and every later request gets the same error, so the page discards the worker. */
'use strict';
(function () {
  var exp = null;            // the instance's exports once started
  var failed = null;         // why this process can no longer answer
  var begun = false;
  var enc = new TextEncoder(), dec = new TextDecoder();
  var queue = Promise.resolve();

  // h_start / h_line take UTF-8 text and return the length of the reply text, which h_output() points at.
  // The view on memory is made after the call: memory may have grown, which replaces the buffer.
  function call(fn, text) {
    var bytes = enc.encode(text);
    var ptr = exp.h_alloc(bytes.length);
    new Uint8Array(exp.memory.buffer, ptr, bytes.length).set(bytes);
    var n = fn(ptr, bytes.length);
    var out = dec.decode(new Uint8Array(exp.memory.buffer, exp.h_output(), n));
    exp.h_free(ptr, bytes.length);
    return out;
  }

  function reason(e) { return String(e && e.message !== undefined ? e.message : e); }

  function crashed(e) {
    exp = null;
    failed = 'the engine stopped: ' + reason(e);
    return failed;
  }

  function start(m) {
    if (begun) throw new Error('this process was already started');
    begun = true;
    if (!Array.isArray(m.argv) || !m.argv.length) throw new Error('no program named');
    var imports = { hornet: { monotonic_ms: function () { return performance.now(); } } };
    var ready = m.module
      ? WebAssembly.instantiate(m.module, imports)                                   // a Module gives the Instance
      : WebAssembly.instantiate(m.bytes, imports).then(function (r) { return r.instance; });
    return ready.then(function (instance) {
      exp = instance.exports;
      var out;
      try { out = call(exp.h_start, m.argv.join('\n')); } catch (e) { throw new Error(crashed(e)); }
      if (out !== 'ok') {
        exp = null;
        failed = out.replace(/^error ?/, '') || 'the engine refused to start';
        throw new Error(failed);
      }
    }, function (e) {
      failed = 'the engine could not be loaded: ' + reason(e);
      throw new Error(failed);
    });
  }

  function line(m) {
    if (failed) throw new Error(failed);
    if (!exp) throw new Error('process not started');
    var out;
    try { out = call(exp.h_line, String(m.line)); } catch (e) { throw new Error(crashed(e)); }
    return out === '' ? [] : out.split('\n');
  }

  self.onmessage = function (ev) {
    var m = ev.data || {};
    // Requests are answered strictly in the order they arrive (start is asynchronous).
    queue = queue.then(function () {
      if (m.op === 'start') return start(m).then(function () { self.postMessage({ id: m.id, ok: true }); });
      if (m.op === 'line') { self.postMessage({ id: m.id, lines: line(m) }); return undefined; }
      throw new Error('unknown request');
    }).then(undefined, function (e) {
      self.postMessage({ id: m.id, error: reason(e) });
    });
  };
})();
