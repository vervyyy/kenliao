/* 啃料 service worker
 * - 页面 / library.js：先上网取最新（这样新素材一推上去就能看到），没网才用缓存
 * - 音频 mp3：听过一次就存下来，之后离线也能播；支持 iOS Safari 的分段(Range)请求
 */
const SHELL = 'kenliao-shell-v1';
const AUDIO = 'kenliao-audio-v1';
const SHELL_FILES = ['./', 'index.html', 'library.js', 'manifest.webmanifest', 'icons/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k !== SHELL && k !== AUDIO).map(k => caches.delete(k))
  )).then(() => self.clients.claim()));
});

async function networkFirst(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    return (await cache.match(req, { ignoreSearch: true })) || (await cache.match('index.html')) || Response.error();
  }
}

async function audioFromCache(req) {
  const cache = await caches.open(AUDIO);
  const key = req.url;
  let full = await cache.match(key);
  if (!full) {
    const res = await fetch(key);               // 不带 Range，取整个文件再存
    if (!res.ok) return res;
    await cache.put(key, res.clone());
    full = res;
  }
  const range = req.headers.get('range');
  if (!range) return full;
  const buf = await full.arrayBuffer();
  const m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  const size = buf.byteLength;
  let start = m[1] ? parseInt(m[1], 10) : 0;
  let end = m[2] ? parseInt(m[2], 10) : size - 1;
  if (!m[1] && m[2]) { start = size - parseInt(m[2], 10); end = size - 1; }
  end = Math.min(end, size - 1);
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': 'audio/mpeg',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;     // 字典发音等外部请求不管
  if (url.pathname.endsWith('.mp3')) { e.respondWith(audioFromCache(req)); return; }
  e.respondWith(networkFirst(req));
});
