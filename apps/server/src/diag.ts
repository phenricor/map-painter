// GET /diag: a page with nothing to wait for (no fonts, no styles, no scripts from elsewhere) that measures, on the
// device that opens it, how long each file of the game takes to arrive. For "the page stays white on the phone".
/** `assets`: the build's files, from the server (the worker is not in the page's html) */
export const diagHtml = (assets: string[]) => `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Map Painter — diagnóstico</title>
<style>body{font:14px/1.5 system-ui,sans-serif;margin:16px;background:#ece4d2;color:#2b2117}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style>
</head><body><h1 style="font-size:18px">Diagnóstico da conexão</h1><pre id="out">A página chegou. Medindo…</pre>
<script>
(function () {
  var out = document.getElementById('out');
  var t0 = performance.now();
  function line(s) { out.textContent += '\\n' + s; }
  function sec() { return ((performance.now() - t0) / 1000).toFixed(1) + ' s'; }
  line('Navegador: ' + navigator.userAgent);
  line('Contexto seguro: ' + (window.isSecureContext ? 'sim' : 'não'));
  function get(label, url) {
    var s = performance.now();
    line('… ' + label);
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      var enc = r.headers.get('content-encoding') || 'sem compressão';
      if (!r.body || !r.body.getReader) return r.text().then(function (t) { return { r: r, n: t.length, text: t, enc: enc }; });
      var reader = r.body.getReader(), n = 0, chunks = [];
      function pump() {
        return reader.read().then(function (x) {
          if (x.done) return;
          n += x.value.length; chunks.push(x.value);
          return pump();
        });
      }
      return pump().then(function () {
        var all = new Uint8Array(n), o = 0;
        chunks.forEach(function (c) { all.set(c, o); o += c.length; });
        return { r: r, n: n, text: new TextDecoder().decode(all), enc: enc };
      });
    }).then(function (x) {
      line('✓ ' + label + ': ' + x.r.status + ', ' + (x.n / 1024).toFixed(0) + ' KB (' + x.enc + ') em ' + ((performance.now() - s) / 1000).toFixed(1) + ' s');
      return x.text;
    }, function (e) {
      line('✗ ' + label + ': ' + (e && e.message ? e.message : e) + ' depois de ' + ((performance.now() - s) / 1000).toFixed(1) + ' s');
      return '';
    });
  }
  get('página do jogo', '/').then(function () {
    var urls = ${JSON.stringify(assets.map((a) => "/assets/" + a))};
    var chain = Promise.resolve();
    urls.forEach(function (u) { chain = chain.then(function () { return get(u, u); }); });
    return chain.then(function () { return get('lista de saves', '/api/saves'); }).then(function (t) {
      try {
        var list = JSON.parse(t);
        if (list.length) {
          var last = list.slice().sort(function (a, b) { return a.updatedAt < b.updatedAt ? 1 : -1; })[0];
          return get('save mais recente (' + last.id + ')', '/api/saves/' + last.id);
        }
      } catch (e) {}
    });
  }).then(function () {
    try {
      var w = new Worker(URL.createObjectURL(new Blob(['postMessage(1)'], { type: 'text/javascript' })));
      w.onmessage = function () { line('✓ worker funciona'); };
      w.onerror = function (e) { line('✗ worker: ' + (e.message || 'erro')); };
    } catch (e) { line('✗ worker: ' + e.message); }
    line('Fim, em ' + sec() + '.');
  });
})();
</script></body></html>`;
