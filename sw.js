// VC Vendas Smart: guarda o app no aparelho para abrir rápido.
// Ao publicar uma versão nova, troque o número abaixo.
const VERSAO = 'vc-v18';
const ARQUIVOS = ['./', 'index.html', 'config.js', 'vcs.js', 'prospector.js', 'cnpj-nome.js', 'roteirista.js', 'mapa.js', 'avisos.js', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => Promise.all(ARQUIVOS.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO && k !== 'vc-avisos').map(k => caches.delete(k)))).then(() => self.clients.claim()));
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

// ---------- avisos no celular ----------
// tocar no aviso: abre o app na ficha do cliente
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const lead = (e.notification.data || {}).lead || '';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) { if ('focus' in c) { if (lead) c.postMessage({ tipo: 'abrirLead', lead }); return c.focus(); } }
    return self.clients.openWindow('./' + (lead ? '?lead=' + encodeURIComponent(lead) : ''));
  }));
});
// com o app fechado: o Android acorda o app de vez em quando e os avisos saem da cópia da agenda guardada
const AV_CACHE = 'vc-avisos', AV_SNAP = './__avisos.json', AV_ENV = './__avisos-env.json', AV_ANTES = 30;
const avPad = n => String(n).padStart(2, '0');
const avQuando = (d, h) => { const [y, m, dd] = d.split('-').map(Number), [hh, mi] = (h || '00:00').split(':').map(Number); return new Date(y, m - 1, dd, hh || 0, mi || 0).getTime(); };
async function avConferir() {
  const c = await caches.open(AV_CACHE), r = await c.match(AV_SNAP); if (!r) return;
  const S = await r.json(), re = await c.match(AV_ENV), env = re ? await re.json() : {};
  const agora = Date.now(), t = new Date(agora), d0 = `${t.getFullYear()}-${avPad(t.getMonth() + 1)}-${avPad(t.getDate())}`, hm = `${avPad(t.getHours())}:${avPad(t.getMinutes())}`;
  const sair = [];
  if (S.resumo && S.dia === d0 && hm >= '07:30' && !env[S.resumo.id]) sair.push({ k: S.resumo.id, titulo: S.resumo.titulo, corpo: S.resumo.corpo, tag: S.resumo.id, lead: '' });
  (S.ev || []).forEach(e => {
    if (e.hora) {
      const ts = avQuando(e.data, e.hora);
      if (agora >= ts - AV_ANTES * 60000 && agora < ts && !env[e.id + ':a'] && !env[e.id + ':n']) sair.push({ k: e.id + ':a', titulo: `Em ${Math.max(1, Math.round((ts - agora) / 60000))} min: ${e.titulo}`, corpo: `${e.hora}${e.corpo ? ' · ' + e.corpo : ''}`, tag: e.id, lead: e.lead });
      else if (agora >= ts && agora < ts + 3600000 && !env[e.id + ':n']) sair.push({ k: e.id + ':n', titulo: `Agora: ${e.titulo}`, corpo: `${e.hora}${e.corpo ? ' · ' + e.corpo : ''}`, tag: e.id, lead: e.lead });
    } else if (e.data === d0 && hm >= '08:00' && !env[e.id + ':d']) sair.push({ k: e.id + ':d', titulo: `Hoje: ${e.titulo}`, corpo: e.corpo || 'Sem horário marcado', tag: e.id, lead: e.lead });
  });
  for (const s of sair.slice(0, 5)) {
    try { await self.registration.showNotification(s.titulo, { body: s.corpo, tag: s.tag, icon: 'icon-192.png', badge: 'icon-192.png', vibrate: [120, 60, 120], data: { lead: s.lead }, lang: 'pt-BR' }); env[s.k] = agora; } catch (e) {}
  }
  if (sair.length) await c.put(AV_ENV, new Response(JSON.stringify(env), { headers: { 'Content-Type': 'application/json' } }));
}
self.addEventListener('periodicsync', e => { if (e.tag === 'vc-avisos') e.waitUntil(avConferir()); });
// push do Supabase (função "avisos"): mostra o aviso mesmo com o app fechado
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (er) { d = { titulo: 'VC Vendas Smart', corpo: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'VC Vendas Smart', {
    body: d.corpo || '', tag: d.tag || undefined, icon: 'icon-192.png', badge: 'icon-192.png', vibrate: [120, 60, 120], data: { lead: d.lead || '' }, lang: 'pt-BR'
  }));
});
