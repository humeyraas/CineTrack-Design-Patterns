import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
async function start(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}
async function freePort() {
  const server = createServer();
  const port = await start(server);
  await new Promise(resolve => server.close(resolve));
  return port;
}
async function ready(base, child) {
  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null) throw new Error('CineTrack sunucusu başlamadı.');
    try { if ((await fetch(base + '/api/config')).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  throw new Error('Sunucu başlatılamadı.');
}

test('TMDB kesilince demo kataloğa geçer ve bağlantı düzelince canlı moda döner', { timeout: 16000 }, async () => {
  let offline = true;
  const upstream = createServer((req, res) => {
    if (offline) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Service Unavailable' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (req.url.includes('credits')) res.end(JSON.stringify({ cast: [{ name: 'Test Oyuncu' }] }));
    else res.end(JSON.stringify({ page: 1, total_pages: 2, results: [{ id: 42, media_type: 'movie', title: 'Canlı Film' }] }));
  });
  const upstreamPort = await start(upstream);
  const port = await freePort();
  const base = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['server/server.mjs'], {
    cwd: root,
    env: { ...process.env, PORT: String(port), TMDB_TOKEN: 'test-token', TMDB_API_BASE_URL: 'http://127.0.0.1:' + upstreamPort + '/3' },
    stdio: 'ignore'
  });
  try {
    await ready(base, child);
    const fallback = await (await fetch(base + '/api/search?q=Interstellar')).json();
    assert.equal(fallback.source, 'demo');
    assert.equal(fallback.fallback, true);
    assert.equal(fallback.results[0].title, 'Interstellar');
    assert.equal(fallback.total_pages, 1);
    const cast = await (await fetch(base + '/api/credits?type=movie&id=157336')).json();
    assert.ok(cast.cast.some(person => person.name === 'Anne Hathaway'));

    offline = false;
    const recovered = await (await fetch(base + '/api/search?q=Interstellar')).json();
    assert.equal(recovered.source, 'tmdb');
    assert.equal(recovered.fallback, false);
    assert.equal(recovered.results[0].title, 'Canlı Film');
    const liveCast = await (await fetch(base + '/api/credits?type=movie&id=42')).json();
    assert.equal(liveCast.cast[0].name, 'Test Oyuncu');
  } finally {
    child.kill();
    await new Promise(resolve => upstream.close(resolve));
  }
});
