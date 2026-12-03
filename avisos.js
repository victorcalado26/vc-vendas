/* VC Vendas Smart — avisos no celular (notificações)
   - Aviso 30 min antes e na hora de cada visita, reunião, ligação ou WhatsApp agendado (próximo contato do cliente)
     e de cada lembrete com hora. Compromisso sem hora: aviso às 8h do dia.
   - Resumo do dia de manhã (a partir das 7h30): contatos de hoje e atrasados.
   - Tocar no aviso abre a ficha do cliente.
   - Push (app fechado): a função "avisos" do Supabase confere a agenda a cada 5 min e manda o aviso para o
     celular (configuração: botão "Configurar" na faixa do Início; arquivos em supabase/). Com o push ligado,
     os avisos locais deste aparelho ficam desligados para não repetir.
   - Sem push: com o app aberto (ou em segundo plano), confere a agenda a cada 30 s. */
/* global state, find, isOpen, stageName, today, addDays, openDetail, toast, VCS */
(function () {
'use strict';
const SUP = 'Notification' in window && 'serviceWorker' in navigator;
const K_ENV = 'vc-avisos-env-v1', K_NAO = 'vc-avisos-nao', CACHE = 'vc-avisos', SNAP = './__avisos.json', ENV = './__avisos-env.json';
const ANTES = 30, MANHA = '07:30', DIA = '08:00', K_PUSH = 'vc-push-on', K_PSYNC = 'vc-push-sync', K_PNAO = 'vc-push-nao';
const pushOn = () => { try { return localStorage.getItem(K_PUSH) === '1'; } catch (e) { return false; } };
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
  if (!ligado() || pushOn()) return;          // com push ligado, quem avisa é o servidor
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
/* ---------- push pelo Supabase (avisos com o app fechado) ---------- */
const b64 = s => { const p = '='.repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); };
async function funcao(body) {
  const sb = typeof VCS !== 'undefined' && VCS.client && VCS.client();
  if (!sb || !VCS.session || !VCS.session()) throw new Error('login');
  const { data, error } = await sb.functions.invoke('avisos', { body });
  if (error) { let m = error.message || 'erro'; try { const j = await error.context.json(); if (j && j.erro) m = j.erro; } catch (e) {} const e2 = new Error(m); e2.http = error.context && error.context.status; throw e2; }
  return data || {};
}
async function pushLigar(silencioso) {
  if (!SUP || !('PushManager' in window) || Notification.permission !== 'granted') return false;
  try {
    const { chave } = await funcao({ acao: 'chave' });
    if (!chave) throw new Error('sem chave');
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    try { if (sub && localStorage.getItem('vc-push-chave') && localStorage.getItem('vc-push-chave') !== chave) { await sub.unsubscribe(); sub = null; } } catch (e) {}
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(chave) });
    await funcao({ acao: 'inscrever', sub: sub.toJSON(), aparelho: navigator.userAgent.slice(0, 160) });
    try { localStorage.setItem(K_PUSH, '1'); localStorage.setItem('vc-push-chave', chave); localStorage.setItem(K_PSYNC, hoje()); } catch (e) {}
    return true;
  } catch (e) {
    try { localStorage.removeItem(K_PUSH); } catch (er) {}
    if (!silencioso) toast(e.message === 'login' ? 'Entre no app para ligar os avisos.' : 'Os avisos com o app fechado ainda não estão configurados no Supabase.');
    return false;
  }
}
async function pushTestar() {
  try {
    const r = await funcao({ acao: 'teste' });
    toast(r.ok ? 'Aviso de teste enviado. Pode fechar o app e esperar os próximos.' : 'O servidor não achou este aparelho. Toque em "Ligar e testar" de novo.');
    return !!r.ok;
  } catch (e) { toast('Ainda não funcionou: ' + (e.http === 404 ? 'a função "avisos" não foi publicada.' : e.http === 401 ? 'desligue o "Verify JWT" da função.' : e.message)); return false; }
}
/* tela "Avisos no celular": passo a passo da configuração no Supabase */
async function copiarArq(caminho, nome) {
  try {
    const r = await fetch(caminho + '?v=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error();
    let t = await r.text();
    const url = (window.VC_CONFIG || {}).SUPABASE_URL;
    if (url) t = t.replace(/https:\/\/[a-z0-9]+\.supabase\.co/g, url.replace(/\/+$/, ''));
    await navigator.clipboard.writeText(t);
    toast(nome + ' copiado. Agora cole no Supabase.');
  } catch (e) { toast('Não consegui copiar. Abra o arquivo ' + caminho + ' no GitHub.'); }
}
function painel() {
  let el = document.getElementById('avPainel');
  if (!el) { el = document.createElement('div'); el.id = 'avPainel'; el.className = 'avp'; document.body.appendChild(el); }
  const on = pushOn(), perm = SUP ? Notification.permission : 'denied';
  el.hidden = false;
  el.innerHTML = `<div class="avp-in"><div class="avp-h"><b>Avisos no celular</b><button type="button" class="avx" data-avfechar aria-label="Fechar">✕</button></div><div class="avp-b">
    <div class="avst ${on ? 'ok' : ''}">${on ? '✓ Ligados neste aparelho, mesmo com o app fechado' : perm === 'granted' ? 'Notificações permitidas · falta o push do Supabase' : perm === 'denied' ? 'Notificações bloqueadas no Chrome' : 'Notificações ainda não permitidas'}</div>
    <p>Você recebe: <b>30 min antes e na hora</b> de cada visita, reunião, ligação ou lembrete; <b>7h30</b> o resumo do dia; <b>9h</b> (seg, qua, sex) quem está sem próximo contato; <b>18h</b> os contatos de hoje sem registro.</p>
    ${on ? '' : `<p class="avp-t">Configuração (uma vez só, de preferência no computador, em supabase.com):</p>
    <ol>
      <li><b>SQL Editor</b> › New query › cole o SQL › <b>Run</b>.<br><button type="button" class="btn sm" data-avcopia="sql">Copiar o SQL</button></li>
      <li><b>Edge Functions</b> › Deploy a new function › <b>Via Editor</b>. Nome: <b>avisos</b>. Apague o exemplo, cole o código e clique em <b>Deploy</b>.<br><button type="button" class="btn sm" data-avcopia="fn">Copiar o código da função</button></li>
      <li>Na função <b>avisos</b>, abra <b>Details</b> e desligue <b>Verify JWT</b> (Enforce JWT verification). Salve.</li>
      <li>Volte aqui e toque em <b>Ligar e testar</b>.</li>
    </ol>`}
    ${perm === 'denied' ? '<p class="avp-t">Para liberar: ⋮ do Chrome › Configurações › Configurações do site › Notificações › permita o app.</p>' : ''}
    <div class="avp-acts"><button type="button" class="btn primary" data-avligar>${on ? 'Mandar um teste' : 'Ligar e testar'}</button></div>
  </div></div>`;
}
document.addEventListener('click', async e => {
  const b = e.target.closest && e.target.closest('[data-avpainel],[data-avfechar],[data-avcopia],[data-avligar]'); if (!b) return;
  const d = b.dataset;
  if (d.avpainel !== undefined) painel();
  else if (d.avfechar !== undefined) { const el = document.getElementById('avPainel'); if (el) el.hidden = true; }
  else if (d.avcopia) copiarArq(d.avcopia === 'sql' ? 'supabase/avisos.sql' : 'supabase/functions/avisos/index.ts', d.avcopia === 'sql' ? 'SQL' : 'Código da função');
  else if (d.avligar !== undefined) {
    b.disabled = true; b.textContent = 'Ligando…';
    if (Notification.permission === 'default') { try { await Notification.requestPermission(); } catch (er) {} }
    if (Notification.permission === 'granted' && (pushOn() || await pushLigar(false))) await pushTestar();
    painel(); if (typeof window.renderHome === 'function') window.renderHome();
  }
});
window.avPainel = painel;

async function ativar() {
  if (!SUP) { toast('Este navegador não mostra avisos. Instale o app na tela inicial pelo Chrome.'); return; }
  let p = Notification.permission;
  if (p === 'default') { try { p = await Notification.requestPermission(); } catch (e) { p = 'denied'; } }
  if (p === 'granted') {
    toast('Avisos ligados');
    const push = await pushLigar(true);
    if (push) await pushTestar();
    else mostrar('Avisos ligados', `Com o app aberto você recebe um aviso ${ANTES} min antes de cada compromisso. Para receber com o app fechado, configure o push (faixa no Início).`, 'vc-teste', '');
    periodica(); conferir();
  } else toast('Os avisos foram bloqueados. Para liberar: ⋮ do Chrome › Configurações › Configurações do site › Notificações.');
  if (typeof window.renderHome === 'function') window.renderHome();
}

/* faixa no Início para ligar os avisos */
window.avBanner = () => {
  if (!SUP) return '';
  let nao = 0; try { nao = +localStorage.getItem(K_NAO) || 0; } catch (e) {}
  if (nao && Date.now() - nao < 3 * 864e5) return '';
  if (Notification.permission === 'default') return `<div class="avban"><span class="avic">🔔</span><span class="main"><b>Ativar avisos no celular</b><span>Aviso ${ANTES} min antes de cada visita, reunião e lembrete.</span></span><button type="button" class="btn sm primary" data-avon="1">Ativar</button><button type="button" class="avx" data-avnao="1" aria-label="Agora não">✕</button></div>`;
  if (Notification.permission === 'granted' && !pushOn()) return `<div class="avban"><span class="avic">🔔</span><span class="main"><b>Avisos com o app fechado</b><span>Falta ligar o push no Supabase (uma vez só).</span></span><button type="button" class="btn sm primary" data-avpainel="1">Configurar</button><button type="button" class="avx" data-avnao="1" aria-label="Agora não">✕</button></div>`;
  return '';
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
.avx{border:0;background:none;color:var(--muted);font-size:16px;padding:6px;cursor:pointer}
.avp{position:fixed;inset:0;z-index:160;background:rgba(28,21,23,.45);display:flex;align-items:flex-end;justify-content:center}
.avp[hidden]{display:none}
.avp-in{background:var(--bg,#fff);width:100%;max-width:620px;max-height:92dvh;border-radius:24px 24px 0 0;display:flex;flex-direction:column;overflow:hidden}
.avp-h{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid var(--line,#eee)}
.avp-h b{font:800 17px/1.2 var(--fd,inherit)}
.avp-b{overflow:auto;padding:14px 16px calc(18px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:10px;font-size:14px;color:var(--ink2,#3A3034)}
.avp-b p{margin:0}
.avp-b ol{margin:0;padding-left:20px;display:flex;flex-direction:column;gap:10px}
.avp-b li .btn{margin-top:6px}
.avp-t{font-weight:700;color:var(--ink,#1C1517)}
.avst{border-radius:12px;padding:9px 12px;background:var(--warn-soft,#FFF3DD);color:var(--warn,#8A5A00);font-weight:700}
.avst.ok{background:#E7F6EC;color:#17803D}
.avp-acts{display:flex;gap:8px;flex-wrap:wrap}`;
document.head.appendChild(st);

/* rotina: confere a agenda a cada 30 s, ao voltar para o app e logo depois de carregar */
setInterval(conferir, 30000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') conferir(); });
setTimeout(conferir, 4000);
if (ligado()) periodica();
setTimeout(() => { try { if (ligado() && pushOn() && localStorage.getItem(K_PSYNC) !== hoje()) pushLigar(true); } catch (e) {} }, 8000);
})();
