// VC Vendas Smart: guarda o app no aparelho para abrir rápido.
// Ao publicar uma versão nova, troque o número abaixo.
const VERSAO = 'vc-v11';
const ARQUIVOS = ['./', 'index.html', 'config.js', 'vcs.js', 'prospector.js', 'cnpj-nome.js', 'roteirista.js', 'mapa.js', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => Promise.all(ARQUIVOS.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.endsWith('supabase.co') || url.hostname.endsWith('supabase.in')) return; // dados: sempre da internet
  const appFile = url.origin === location.origin;
  if (!appFile && !url.hostname.endsWith('jsdelivr.net')) return;
  // arquivos do app: tenta a internet (versão mais nova) e cai no que está guardado se estiver sem sinal
  // arquivos do app: pergunta ao servidor se mudou (sem usar a cópia velha do navegador), para a versão nova aparecer logo
  const rede = !appFile ? fetch(req) : req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(req, { cache: 'no-cache' });
  e.respondWith(rede.then(r => {
    if (r && r.ok) { const c = r.clone(); caches.open(VERSAO).then(x => x.put(req, c)); }
    return r;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
