/* VC Vendas Smart — ponte com o Supabase
   Substitui o banco do Claude (window.claude.use) por um banco no Supabase,
   com login por e-mail/senha, tempo real, painel da equipe e importação de backup. */
(function(){
'use strict';
const CFG_ = window.VC_CONFIG || {};
const configured = !!(CFG_.SUPABASE_URL && /^https:\/\//.test(CFG_.SUPABASE_URL) && CFG_.SUPABASE_ANON_KEY && !/COLE_AQUI/.test(CFG_.SUPABASE_ANON_KEY));
const KEEP = 'vcs-keep';
const keep = () => { try { return localStorage.getItem(KEEP) !== '0'; } catch (e) { return true; } };
const storage = {
  getItem: k => { try { return (keep() ? localStorage : sessionStorage).getItem(k); } catch (e) { return null; } },
  setItem: (k, v) => { try { (keep() ? localStorage : sessionStorage).setItem(k, v); } catch (e) {} },
  removeItem: k => { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch (e) {} }
};

let sb = null, session = null, perfil = null;
let authResolve; const authed = new Promise(r => authResolve = r);
let checkedResolve; const checked = new Promise(r => checkedResolve = r);

const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
const me = () => session && session.user.id;
const isAdmin = () => !!perfil && perfil.papel === 'admin';
const rid = () => 'x_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const toastSafe = m => { try { window.toast && window.toast(m); } catch (e) {} };

if (configured && window.supabase && window.supabase.createClient) {
  sb = window.supabase.createClient(CFG_.SUPABASE_URL, CFG_.SUPABASE_ANON_KEY, {
    auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  sb.auth.onAuthStateChange((ev, s) => {
    if (ev === 'PASSWORD_RECOVERY') setTimeout(recovery, 400);
    if (ev === 'SIGNED_OUT') { session = null; return; }
    if (s && !session) onSession(s);
    else if (s) session = s;
  });
  sb.auth.getSession().then(({ data }) => {
    if (data && data.session && !session) return onSession(data.session);
  }).catch(() => {}).finally(() => checkedResolve());
} else {
  checkedResolve();
}

async function onSession(s) {
  session = s;
  try {
    const { data } = await sb.from('perfis').select('*').eq('id', s.user.id).maybeSingle();
    perfil = data || { papel: 'equipe' };
  } catch (e) { perfil = { papel: 'equipe' }; }
  if (!isAdmin()) { const g = document.getElementById('v_gestor'); if (g) g.remove(); }
  try { sb.from('acessos').insert({ usuario: s.user.id, email: s.user.email, aparelho: navigator.userAgent.slice(0, 180) }).then(() => {}, () => {}); } catch (e) {}
  startRealtime();
  authResolve();
}

async function recovery() {
  const p = prompt('Digite a nova senha (mínimo 6 caracteres):');
  if (!p) return;
  if (p.length < 6) { alert('A senha precisa de pelo menos 6 caracteres.'); return; }
  const { error } = await sb.auth.updateUser({ password: p });
  alert(error ? 'Não foi possível trocar a senha: ' + error.message : 'Senha atualizada.');
  try { history.replaceState(null, '', location.pathname); } catch (e) {}
}

/* ---------------- banco (no formato que o dashboard já usa) ---------------- */
const cache = {};   // colecao -> Map(id -> dados)
const loaded = {};  // colecao -> Promise
const subs = {};    // colecao -> Set({col,id,cb})

function load(col) {
  if (!loaded[col]) {
    loaded[col] = sb.from('docs').select('id,dados').eq('espaco', me()).eq('colecao', col).then(({ data, error }) => {
      if (error) throw error;
      const m = new Map(); (data || []).forEach(r => m.set(r.id, r.dados));
      const prev = cache[col]; if (prev) prev.forEach((v, k) => { if (!m.has(k) && prev.__pend && prev.__pend.has(k)) m.set(k, v); });
      cache[col] = m;
    });
    loaded[col].catch(() => { loaded[col] = null; });
  }
  return loaded[col];
}
function colSnap(col) {
  const m = cache[col] || new Map();
  const docs = [...m].map(([id, d]) => ({ id, exists: true, data: () => clone(d) }));
  return { docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f) };
}
function docSnap(col, id) {
  if (col === 'painel' && id === 'resumo') return { id, exists: !!painel, data: () => clone(painel) };
  const d = (cache[col] || new Map()).get(id);
  return { id, exists: d !== undefined, data: () => clone(d) };
}
function fire(s) { try { s.cb(s.id == null ? colSnap(s.col) : docSnap(s.col, s.id)); } catch (e) { console.error(e); } }
function emit(col) { (subs[col] || []).forEach(fire); }
function subscribe(col, id, cb, err) {
  const s = { col, id, cb };
  (subs[col] = subs[col] || new Set()).add(s);
  if (col === 'painel' && id === 'resumo') { painelCalc(); return () => subs[col].delete(s); }
  load(col).then(() => fire(s)).catch(e => { err && err({ code: e.code || 'erro', message: e.message }); });
  return () => subs[col].delete(s);
}
async function write(col, id, dados) {
  await load(col).catch(() => {});
  const m = cache[col] = cache[col] || new Map();
  (m.__pend = m.__pend || new Set()).add(id);
  m.set(id, dados); emit(col);
  const { error } = await sb.from('docs').upsert({ espaco: me(), colecao: col, id, dados, atualizado_em: new Date().toISOString() });
  m.__pend.delete(id);
  if (error) { toastSafe('Não foi possível salvar na nuvem. Confira a internet.'); throw error; }
}
async function remove(col, id) {
  const m = cache[col]; if (m) { m.delete(id); emit(col); }
  const { error } = await sb.from('docs').delete().match({ espaco: me(), colecao: col, id });
  if (error) { toastSafe('Não foi possível apagar na nuvem.'); throw error; }
}
function docRef(col, id) {
  return {
    id, path: col + '/' + id,
    onSnapshot(cb, err) { return subscribe(col, id, cb, err); },
    async get() { await load(col); return docSnap(col, id); },
    async set(data, opts) {
      const base = opts && opts.merge ? ((cache[col] || new Map()).get(id) || {}) : {};
      return write(col, id, clone({ ...base, ...data }));
    },
    update(data) { return this.set(data, { merge: true }); },
    delete() { return remove(col, id); }
  };
}
function colRef(col) {
  return {
    id: col,
    doc(id) { return docRef(col, id || rid()); },
    onSnapshot(cb, err) { return subscribe(col, null, cb, err); },
    async get() { await load(col); return colSnap(col); },
    async add(data) { const r = docRef(col, rid()); await r.set(data); return r; }
  };
}
const split = p => { const a = String(p).split('/').filter(Boolean); return [a[0], a.slice(1).join('/')]; };
const db = {
  collection: p => colRef(split(p)[0]),
  doc: p => { const [c, i] = split(p); return docRef(c, i); }
};

/* ---------------- tempo real ---------------- */
let rtOn = false;
function startRealtime() {
  if (rtOn) return; rtOn = true;
  sb.channel('vcs-docs').on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, p => {
    const r = (p.new && p.new.espaco) ? p.new : p.old; if (!r || !r.colecao) return;
    if (r.espaco === me()) {
      const m = cache[r.colecao]; if (!m) return;
      if (p.eventType === 'DELETE') { if (!m.has(r.id)) return; m.delete(r.id); }
      else { if (m.__pend && m.__pend.has(r.id)) return; m.set(r.id, p.new.dados); }
      emit(r.colecao);
    } else if (isAdmin() && (r.colecao === 'leads' || r.colecao === 'vendas')) painelSoon();
  }).subscribe();
}

/* ---------------- painel da equipe (só administrador) ---------------- */
let painel = null, painelT = null;
function painelSoon() { clearTimeout(painelT); painelT = setTimeout(painelCalc, 1500); }
async function painelCalc() {
  if (!isAdmin()) return;
  try {
    const { data: eq } = await sb.from('perfis').select('id,vaga,nome,email').in('vaga', ['e1', 'e2']);
    const equipes = {};
    for (const p of eq || []) {
      const { data } = await sb.from('docs').select('colecao,id,dados').eq('espaco', p.id).in('colecao', ['leads', 'vendas']);
      const L = [], V = [];
      (data || []).forEach(r => (r.colecao === 'leads' ? L : V).push({ ...r.dados, id: r.id }));
      equipes[p.vaga] = typeof window.teamStats === 'function' ? window.teamStats(L, V) : null;
    }
    painel = { equipes, atualizado: Date.now() };
    emit('painel');
  } catch (e) { console.error(e); }
}

/* ---------------- downloads ---------------- */
const MIME = { csv: 'text/csv;charset=utf-8', json: 'application/json', png: 'image/png', pdf: 'application/pdf', txt: 'text/plain;charset=utf-8', html: 'text/html' };
const downloads = {
  async save({ filename, data }) {
    const ext = String(filename || '').split('.').pop().toLowerCase();
    const blob = data instanceof Blob ? data : new Blob([ext === 'csv' && typeof data === 'string' ? '﻿' + data : data], { type: MIME[ext] || 'application/octet-stream' });
    const u = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = u; a.download = filename || 'arquivo'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  }
};

/* ---------------- importar backup do Claude ---------------- */
async function importBackup(obj) {
  if (!obj || obj.app !== 'vc-vendas-smart') throw new Error('Este arquivo não é um backup do VC Vendas Smart.');
  const rows = [];
  const now = new Date().toISOString();
  for (const [col, list] of Object.entries(obj.colecoes || {}))
    for (const d of list || []) { if (!d || !d.id) continue; const { id, ...rest } = d; rows.push({ espaco: me(), colecao: col, id: String(id), dados: rest, atualizado_em: now }); }
  for (const [path, dados] of Object.entries(obj.docs || {})) {
    if (!dados) continue; const [c, i] = split(path); const x = clone(dados);
    if (c === 'config' && i === 'listas') delete x.auth; // o login agora é o do Supabase
    rows.push({ espaco: me(), colecao: c, id: i, dados: x, atualizado_em: now });
  }
  for (let k = 0; k < rows.length; k += 200) {
    const { error } = await sb.from('docs').upsert(rows.slice(k, k + 200));
    if (error) throw error;
  }
  return rows.length;
}
/* planilha "Exportar carteira" (CSV com ;) -> clientes */
function parseCsv(t) {
  t = t.replace(/^﻿/, ''); const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ';') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
async function importCsv(text) {
  const rows = parseCsv(text); const H = rows.shift() || [];
  const ix = n => H.indexOf(n); const g = (r, n) => { const i = ix(n); return i < 0 ? '' : String(r[i] || '').trim(); };
  if (ix('Estabelecimento') < 0) throw new Error('Esta planilha não é a "Exportar carteira" do VC Vendas Smart.');
  const num = v => { if (!v) return null; const x = parseFloat(String(v).replace(/\./g, '').replace(',', '.')); return isFinite(x) ? x : null; };
  const pct = v => { if (!v) return null; const x = parseFloat(String(v).replace(',', '.')); return isFinite(x) ? x : null; };
  /* global ETAPAS, segGroups, store */
  const etapa = n => { try { const f = ETAPAS.find(e => e[1] === n); return f ? f[0] : 'prospeccao'; } catch (e) { return 'prospeccao'; } };
  const seg = n => { if (!n) return ''; try { for (const gr of segGroups()) { const f = gr[2].find(x => x[1] === n); if (f) return f[0]; } } catch (e) {} return ''; };
  let n = 0; const now = Date.now();
  for (const r of rows) {
    const nome = g(r, 'Estabelecimento'); if (!nome) continue;
    const rua = g(r, 'Rua'), numero = g(r, 'Número');
    const l = { id: 'l_' + now.toString(36) + Math.random().toString(36).slice(2, 8), nome, contato: g(r, 'Contato'), telefone: g(r, 'Telefone'), tpv: num(g(r, 'TPV mensal')),
      etapa: etapa(g(r, 'Etapa')), segmento: seg(g(r, 'Segmento')), adquirente: g(r, 'Adquirente atual'), concorrente: g(r, 'Concorrente'), cep: g(r, 'CEP'),
      rua, numero, endereco: [rua, numero].filter(Boolean).join(', '), bairro: g(r, 'Bairro'), cidade: g(r, 'Cidade'), area: g(r, 'Área da rota'),
      taxaAtual: pct(g(r, 'Custo efetivo atual %')), taxaProp: pct(g(r, 'Custo efetivo proposta %')),
      proxData: g(r, 'Próximo contato'), proxHora: g(r, 'Hora'), proxTipo: g(r, 'Tipo'), obs: g(r, 'Observações'),
      lat: pct(g(r, 'Latitude')), lng: pct(g(r, 'Longitude')), cnpj: g(r, 'CNPJ'), cpf: g(r, 'CPF'), razao: g(r, 'Razão social'),
      socios: g(r, 'Sócios').replace(/ \| /g, '\n'), decisor: g(r, 'Decisor'), email: g(r, 'E-mail'),
      criado: now, atualizado: now, historico: [], mix: {}, taxas: { atual: {}, conc: {}, prop: {} } };
    await store.save(l); n++;
  }
  return n;
}
function pickImport() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,.csv,application/json,text/csv';
  inp.onchange = async () => {
    const f = inp.files && inp.files[0]; if (!f) return;
    try {
      const txt = await f.text();
      if (/\.csv$/i.test(f.name) || !/^\s*[{[]/.test(txt.replace(/^﻿/, ''))) {
        const c = await importCsv(txt); alert(c + ' clientes importados da planilha.'); return;
      }
      const n = await importBackup(JSON.parse(txt));
      alert(n + ' registros importados. O app vai recarregar.'); location.reload();
    } catch (e) { alert('Não foi possível importar: ' + (e.message || e)); }
  };
  inp.click();
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-act="importar"]'); if (!b) return;
  e.preventDefault(); e.stopPropagation(); pickImport();
}, true);

/* ---------------- IA (função "ia" no Supabase, com a chave da Anthropic guardada lá) ---------------- */
function parseJson(t) {
  t = String(t || '').replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(t); } catch (e) {}
  const a = Math.min(...['{', '['].map(c => { const i = t.indexOf(c); return i < 0 ? Infinity : i; }));
  const b = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
  if (a === Infinity || b <= a) return undefined;
  try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { return undefined; }
}
function makeSample() {
  async function invoke(body, signal) {
    const { data } = await sb.auth.getSession();
    const tok = data && data.session && data.session.access_token;
    if (!tok) { const e = new Error('sessão'); e.code = 'session_expired'; throw e; }
    let r;
    try {
      r = await fetch(CFG_.SUPABASE_URL.replace(/\/$/, '') + '/functions/v1/ia', {
        method: 'POST', signal, body: JSON.stringify(body),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok, apikey: CFG_.SUPABASE_ANON_KEY }
      });
    } catch (e) { const x = new Error(e.message); x.code = e.name === 'AbortError' ? 'cancelled' : 'erro'; throw x; }
    if (!r.ok) {
      let j = {}; try { j = await r.json(); } catch (e) {}
      const x = new Error(j.message || ('HTTP ' + r.status));
      x.code = j.code || (r.status === 429 ? 'rate_limited' : r.status === 404 ? 'sampling_disabled' : 'erro');
      throw x;
    }
    return r;
  }
  const toMsgs = p => Array.isArray(p) ? p : [{ role: 'user', content: String(p) }];
  const S = async function (prompt, opts) {
    opts = opts || {};
    const stream = typeof opts.onText === 'function' && !opts.web;
    const r = await invoke({ messages: toMsgs(prompt), tier: opts.modelTier, stream, web: opts.web, system: opts.system }, opts.signal);
    if (!stream) { const d = await r.json(); if (opts.onText) try { opts.onText({ text: d.text }); } catch (e) {} return { text: d.text || '', truncated: !!d.truncated, fontes: d.fontes || [] }; }
    const reader = r.body.getReader(), dec = new TextDecoder(); let buf = '', text = '', stop = '';
    try {
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true }); let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
          const line = chunk.split('\n').find(l => l.startsWith('data:')); if (!line) continue;
          let ev; try { ev = JSON.parse(line.slice(5)); } catch (e) { continue; }
          if (ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta') { text += ev.delta.text; try { opts.onText({ text }); } catch (e) {} }
          else if (ev.type === 'message_delta' && ev.delta) stop = ev.delta.stop_reason || stop;
          else if (ev.type === 'error') { const x = new Error((ev.error && ev.error.message) || 'erro'); x.code = /overload|rate/i.test((ev.error && ev.error.type) || '') ? 'rate_limited' : 'erro'; x.text = text; throw x; }
        }
      }
    } catch (e) { if (e.name === 'AbortError') { const x = new Error('cancelado'); x.code = 'cancelled'; x.text = text; throw x; } throw e; }
    return { text, truncated: stop === 'max_tokens' };
  };
  S.json = async function (prompt, opts) {
    opts = opts || {};
    const r = await invoke({ messages: toMsgs(prompt), tier: opts.modelTier, json: true, web: opts.web, system: opts.system, max_tokens: opts.maxTokens }, opts.signal);
    const d = await r.json(); const v = parseJson(d.text);
    if (v === undefined) { const x = new Error('Resposta sem JSON'); x.code = 'empty'; throw x; }
    return v;
  };
  return S;
}

/* ---------------- base da Receita ---------------- */
const base = {
  async buscar(p) {
    const { data, error } = await sb.rpc('buscar_empresas', p);
    if (error) throw error; return data || [];
  },
  async cnaes(texto) {
    const { data, error } = await sb.rpc('buscar_cnaes', { p_texto: texto });
    if (error) throw error; return data || [];
  },
  async info() {
    const { data } = await sb.from('base_info').select('*').eq('id', 1).maybeSingle();
    return data || null;
  }
};

/* ---------------- API pública ---------------- */
window.VCS = {
  configured, client: () => sb, session: () => session, email: () => session && session.user.email,
  isAdmin, perfil: () => perfil, checked, authed,
  async signIn(email, pw, keepOn) {
    if (!sb) throw new Error('config');
    try { localStorage.setItem(KEEP, keepOn ? '1' : '0'); } catch (e) {}
    const { data, error } = await sb.auth.signInWithPassword({ email: String(email).trim(), password: pw });
    if (error) throw error;
    if (data.session && !session) await onSession(data.session);
    return data;
  },
  async signOut() { try { await sb.auth.signOut(); } catch (e) {} },
  async resetPassword(email) {
    const { error } = await sb.auth.resetPasswordForEmail(String(email).trim(), { redirectTo: location.origin + location.pathname });
    if (error) throw error;
  },
  async changePassword(oldPw, newPw) {
    const { error: e1 } = await sb.auth.signInWithPassword({ email: session.user.email, password: oldPw });
    if (e1) { const x = new Error('old'); x.code = 'old'; throw x; }
    const { error } = await sb.auth.updateUser({ password: newPw });
    if (error) throw error;
  },
  pickImport, importCsv, importBackup, base, parseJson
};
let SAMPLE_ = null;

window.claude = {
  async use(name) {
    if (name === 'downloads') return downloads;
    if (name === 'sample') {
      if (CFG_.IA === false || !sb) return null;
      await authed;
      return SAMPLE_ || (SAMPLE_ = makeSample());
    }
    if (name !== 'db') return null;
    await checked;
    if (!sb) {
      setTimeout(() => {
        const s = document.getElementById('lkSub');
        if (s) s.textContent = 'Falta configurar o Supabase: abra o arquivo config.js no GitHub e cole a Project URL e a anon key.';
      }, 50);
      return new Promise(() => {});
    }
    if (!session) setTimeout(() => { try { window.lockShow && window.lockShow('login'); } catch (e) {} }, 0);
    await authed;
    return db;
  }
};
})();
