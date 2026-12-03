/* VC Vendas Smart — avisos no celular (notificações)
   - Aviso 30 min antes e na hora de cada visita, reunião, ligação ou WhatsApp agendado (próximo contato do cliente)
     e de cada lembrete com hora. Compromisso sem hora: aviso às 8h do dia.
   - Resumo do dia de manhã (a partir das 7h30): contatos de hoje e atrasados.
   - Tocar no aviso abre a ficha do cliente.
   - Com o app aberto (ou em segundo plano), confere a agenda a cada 30 s. Com o app fechado, o Android
     acorda o app de vez em quando (sincronização periódica) e o aviso sai pelo service worker, a partir da
     cópia da agenda guardada no aparelho. Avisos com hora exata e app fechado precisam de push pelo servidor. */
/* global state, find, isOpen, stageName, today, addDays, openDetail, toast */
(function () {
'use strict';
const SUP = 'Notification' in window && 'serviceWorker' in navigator;
const K_ENV = 'vc-avisos-env-v1', K_NAO = 'vc-avisos-nao', CACHE = 'vc-avisos', SNAP = './__avisos.json', ENV = './__avisos-env.json';
const ANTES = 30, MANHA = '07:30', DIA = '08:00';
let ENVIADOS = {};
try { ENVIADOS = JSON.parse(localStorage.getItem(K_ENV) || '{}') || {}; } catch (e) { ENVIADOS = {}; }
const salvarEnv = () => {
  const lim = Date.now() - 4 * 864e5;
  for (const k in ENVIADOS) if (ENVIADOS[k] < lim) delete ENVIADOS[k];
  try { localStorage.setItem(K_ENV, JSON.stringify(ENVIADOS)); } catch (e) {}
  if (window.caches) caches.open(CACHE).then(c => c.put(ENV, new Response(JSON.stringify(ENVIADOS), { headers: { 'Content-Type': 'application/json' } }))).catch(() => {});
};
const ligado = () => SUP && Notification.permission === 'granted';
const pad = n => String(n).padStart(2, '0');
const hoje = () => (typeof today === 'function' ? today() : new Date().toISOString().slice(0, 10));
const quando = (d, h) => { const [y, m, dd] = d.split('-').map(Number), [hh, mi] = (h || '00:00').split(':').map(Number); return new Date(y, m - 1, dd, hh || 0, mi || 0).getTime(); };

/* agenda dos próximos 7 dias: próximo contato dos clientes + lembretes */
function eventos() {
  if (!state || !state.ready) return [];
  const t = hoje(), lim = typeof addDays === 'function' ? addDays(t, 7) : t, E = [];
  (state.leads || []).forEach(l => {
    if (!l.proxData || l.proxData < t || l.proxData > lim || (typeof isOpen === 'function' && !isOpen(l))) return;
    const hora = /^\d{2}:\d{2}$/.test(l.proxHora || '') ? l.proxHora : '';
    E.push({ id: 'l:' + l.id + ':' + l.proxData + ':' + hora, lead: l.id, data: l.proxData, hora,
      titulo: `${l.proxTipo || 'Contato'} · ${l.nome}`, corpo: [l.contato || l.decisor, l.bairro, typeof stageName === 'function' ? stageName(l.etapa) : ''].filter(Boolean).join(' · ') });
  });
  (state.rems || []).forEach(r => {
    if (r.feito || !r.data || r.data < t || r.data > lim) return;
    const hora = /^\d{2}:\d{2}$/.test(r.hora || '') ? r.hora : '';
    E.push({ id: 'r:' + r.id + ':' + r.data + ':' + hora, lead: r.lead || '', data: r.data, hora, titulo: 'Lembrete', corpo: r.texto || '' });
  });
  return E;
}
function resumoManha() {
  const t = hoje(), L = (state.leads || []).filter(l => typeof isOpen !== 'function' || isOpen(l));
  const hj = L.filter(l => l.proxData === t).length, at = L.filter(l => l.proxData && l.proxData < t).length;
  if (!hj && !at) return null;
  return { id: 'm:' + t, titulo: 'Seu dia no VC Vendas Smart', corpo: [hj ? `${hj} contato${hj > 1 ? 's' : ''} para hoje` : '', at ? `${at} atrasado${at > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ') + '. Toque para abrir.' };
}
/* o que deve sair agora (mesma regra usada pelo service worker) */
function devidos(E, agora, env) {
  const S = [], t = new Date(agora), d0 = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`, hm = `${pad(t.getHours())}:${pad(t.getMinutes())}`;
  E.forEach(e => {
    if (e.hora) {
      const ts = quando(e.data, e.hora);
      if (agora >= ts - ANTES * 60000 && agora < ts && !env[e.id + ':a'] && !env[e.id + ':n']) S.push({ k: e.id + ':a', e, titulo: `Em ${Math.max(1, Math.round((ts - agora) / 60000))} min: ${e.titulo}`, corpo: `${e.hora}${e.corpo ? ' · ' + e.corpo : ''}` });
      else if (agora >= ts && agora < ts + 60 * 60000 && !env[e.id + ':n']) S.push({ k: e.id + ':n', e, titulo: `Agora: ${e.titulo}`, corpo: `${e.hora}${e.corpo ? ' · ' + e.corpo : ''}` });
    } else if (e.data === d0 && hm >= DIA && !env[e.id + ':d']) S.push({ k: e.id + ':d', e, titulo: `Hoje: ${e.titulo}`, corpo: e.corpo || 'Sem horário marcado' });
  });
  return S;
}
async function mostrar(titulo, corpo, tag, lead) {
  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification(titulo, { body: corpo, tag, icon: 'icon-192.png', badge: 'icon-192.png', vibrate: [120, 60, 120], data: { lead: lead || '' }, lang: 'pt-BR' });
    return true;
  } catch (e) {
    try { new Notification(titulo, { body: corpo, tag, icon: 'icon-192.png' }); return true; } catch (e2) { return false; }
  }
}
let ultimoSnap = '';
async function guardarAgenda(E, resumo) {          // cópia da agenda para o service worker avisar com o app fechado
  if (!window.caches) return;
  const j = JSON.stringify({ ev: E, resumo, dia: hoje() });
  if (j === ultimoSnap) return; ultimoSnap = j;
  try { const c = await caches.open(CACHE); await c.put(SNAP, new Response(j, { headers: { 'Content-Type': 'application/json' } })); } catch (e) {}
}
async function conferir() {
  if (!state || !state.ready) return;
  const E = eventos(), R = resumoManha();
  guardarAgenda(E, R);
  if (!ligado()) return;
  try {             // junta o que o service worker já avisou com o app fechado
    if (window.caches) { const c = await caches.open(CACHE), r = await c.match(ENV); if (r) Object.assign(ENVIADOS, await r.json()); }
  } catch (e) {}
  const agora = Date.now(), hm = new Date().toTimeString().slice(0, 5);
  let mudou = false;
  if (R && hm >= MANHA && !ENVIADOS[R.id]) { if (await mostrar(R.titulo, R.corpo, R.id, '')) { ENVIADOS[R.id] = agora; mudou = true; } }
  for (const s of devidos(E, agora, ENVIADOS).slice(0, 5)) {
    if (await mostrar(s.titulo, s.corpo, s.e.id, s.e.lead)) { ENVIADOS[s.k] = agora; mudou = true; }
  }
  if (mudou) salvarEnv();
}
async function periodica() {
  try {
    const reg = await navigator.serviceWorker.ready;
    if (!reg.periodicSync) return;
    const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
    if (st.state === 'granted') await reg.periodicSync.register('vc-avisos', { minInterval: 60 * 60 * 1000 });
  } catch (e) {}
}
async function ativar() {
  if (!SUP) { toast('Este navegador não mostra avisos. Instale o app na tela inicial pelo Chrome.'); return; }
  let p = Notification.permission;
  if (p === 'default') { try { p = await Notification.requestPermission(); } catch (e) { p = 'denied'; } }
  if (p === 'granted') {
    toast('Avisos ligados');
    mostrar('Avisos ligados', `Você vai receber um aviso ${ANTES} min antes de cada visita, reunião e lembrete com hora, e o resumo do dia de manhã.`, 'vc-teste', '');
    periodica(); conferir();
  } else toast('Os avisos foram bloqueados. Para liberar: ⋮ do Chrome › Configurações › Configurações do site › Notificações.');
  if (typeof window.renderHome === 'function') window.renderHome();
}

/* faixa no Início para ligar os avisos */
window.avBanner = () => {
  if (!SUP || Notification.permission !== 'default') return '';
  let nao = 0; try { nao = +localStorage.getItem(K_NAO) || 0; } catch (e) {}
  if (nao && Date.now() - nao < 3 * 864e5) return '';
  return `<div class="avban"><span class="avic">🔔</span><span class="main"><b>Ativar avisos no celular</b><span>Aviso ${ANTES} min antes de cada visita, reunião e lembrete.</span></span><button type="button" class="btn sm primary" data-avon="1">Ativar</button><button type="button" class="avx" data-avnao="1" aria-label="Agora não">✕</button></div>`;
};
window.avAtivar = ativar;
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-avon],[data-avnao]'); if (!b) return;
  if (b.dataset.avon) ativar();
  else { try { localStorage.setItem(K_NAO, String(Date.now())); } catch (er) {} if (typeof window.renderHome === 'function') window.renderHome(); }
});

/* abrir a ficha pelo aviso */
function abrirLead(id) {
  if (!id) return;
  let n = 0;
  const tenta = () => { if (state && state.ready && typeof find === 'function' && find(id)) { try { openDetail(id); } catch (e) {} } else if (n++ < 40) setTimeout(tenta, 500); };
  tenta();
}
if (SUP) {
  navigator.serviceWorker.addEventListener('message', ev => { const d = ev.data || {}; if (d.tipo === 'abrirLead') abrirLead(d.lead); });
  try { const u = new URL(location.href), id = u.searchParams.get('lead'); if (id) { abrirLead(id); u.searchParams.delete('lead'); history.replaceState(null, '', u.pathname + (u.search || '') + u.hash); } } catch (e) {}
}

/* estilos da faixa */
const st = document.createElement('style');
st.textContent = `.avban{display:flex;align-items:center;gap:10px;background:var(--surface2,#F1ECEE);border-radius:16px;padding:10px 10px 10px 12px}
.avban .avic{font-size:20px}
.avban .main{flex:1;display:flex;flex-direction:column;min-width:0}
.avban b{font-size:14px}
.avban .main span{font-size:12.5px;color:var(--muted)}
.avx{border:0;background:none;color:var(--muted);font-size:16px;padding:6px;cursor:pointer}`;
document.head.appendChild(st);

/* rotina: confere a agenda a cada 30 s, ao voltar para o app e logo depois de carregar */
setInterval(conferir, 30000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') conferir(); });
setTimeout(conferir, 4000);
if (ligado()) periodica();
})();
