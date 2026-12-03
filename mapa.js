/* VC Vendas Smart — Mapa de clientes
   Um pin por cliente da carteira, com cor por situação:
   - Visitados (check-in ou visita marcada no roteiro), Novos leads (prospecção sem visita),
     Em andamento (contato, proposta ou negociação sem visita), Fechados e Perdidos.
   - Ponto do pin: ponto salvo no cadastro > GPS do check-in > endereço (OpenStreetMap) > centro do bairro.
   - Tocar no pin abre o cartão com ficha, check-in, rota, WhatsApp e "Ajustar ponto" (salva o ponto exato).
   - "Perto de mim" mostra onde você está e o cliente em aberto mais perto.                                  */
/* global state, CFG, go, closeSheet, esc, ic, toast, find, today, addDays, isOpen, hasGeo, hav, kmTxt, stageName, segName,
   street, mapsUrl, waUrl, M, fmtDate, getPos, patchLead, nrm, initials */
(function () {
'use strict';

const CENTRO = { lat: -7.2196, lng: -35.8817 };
const LEAF = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/';
const CLU = 'https://cdn.jsdelivr.net/npm/leaflet.markercluster@1.5.3/dist/';
const CATS = [
  ['vis', 'Visitados', '#17803D'],
  ['novo', 'Novos leads', '#C8102E'],
  ['and', 'Em andamento', '#E07800'],
  ['fech', 'Fechados', '#2563C9'],
  ['perd', 'Perdidos', '#8A7F83']
];
const COR = Object.fromEntries(CATS.map(c => [c[0], c[2]]));
const NOME = Object.fromEntries(CATS.map(c => [c[0], c[1]]));
const UM = { vis: 'Visitado', novo: 'Novo lead', and: 'Em andamento', fech: 'Fechado', perd: 'Perdido' };
const PERIODOS = [['tudo', 'Visitas: todas'], ['hoje', 'Visitas: hoje'], ['7', 'Visitas: 7 dias'], ['30', 'Visitas: 30 dias']];
const PB = { s: -8.4, n: -6.0, w: -38.9, e: -34.7 };

const MP = {
  map: null, cl: null, me: null, fix: null, built: false, lib: null, fitted: false,
  on: { vis: true, novo: true, and: true, fech: true, perd: false }, per: 'tudo', seg: '',
  sel: null, pts: new Map(), sem: [], semOpen: false, tRef: 0, geo: { busy: false, feitos: 0, total: 0 }
};
const $m = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- cache de endereços já localizados (fica no aparelho) ---------- */
const GKEY = 'vc-geo-cache-v1';
let GC = {};
try { GC = JSON.parse(localStorage.getItem(GKEY) || '{}') || {}; } catch (e) { GC = {}; }
const saveGC = () => { try { localStorage.setItem(GKEY, JSON.stringify(GC)); } catch (e) {} };
const cidadeDe = l => (l.cidade || '').trim() || 'Campina Grande';
const kAddr = l => { const s = street(l); return s ? 'a:' + nrm([s, l.bairro, cidadeDe(l)].filter(Boolean).join(', ')) : ''; };
const kBairro = l => (l.bairro || '').trim() ? 'b:' + nrm(l.bairro) + '|' + nrm(cidadeDe(l)) : '';
const naPB = p => p && p.lat >= PB.s && p.lat <= PB.n && p.lng >= PB.w && p.lng <= PB.e;

/* ---------- situação de cada cliente ---------- */
function visita(l) {
  let last = '', pos = null, n = 0;
  (l.visitas || []).forEach(v => {
    n++; if (v.d && v.d >= last) last = v.d;
    if (v.lat != null && v.lng != null && v.lat !== '' && v.lng !== '') pos = { lat: +v.lat, lng: +v.lng };
  });
  (state.rot || []).forEach(x => {
    if (x.leadId === l.id && x.visitado) { const d = x.data || today(); if (!(l.visitas || []).some(v => v.d === d)) n++; if (d > last) last = d; }
  });
  return { last, pos, n };
}
function catDe(l, vi) {
  if (l.etapa === 'fechado') return 'fech';
  if (l.etapa === 'perdido') return 'perd';
  if (vi.last) return 'vis';
  return l.etapa === 'prospeccao' ? 'novo' : 'and';
}
function noPeriodo(vi) {
  if (MP.per === 'tudo') return true;
  if (!vi.last) return false;
  const t = today();
  if (MP.per === 'hoje') return vi.last === t;
  return vi.last >= addDays(t, -(+MP.per - 1)) && vi.last <= t;
}

/* centro de cada bairro, a partir dos clientes com ponto exato (e dos bairros localizados) */
function centros() {
  const B = {};
  (state.leads || []).forEach(l => {
    const vi = visita(l), p = hasGeo(l) ? { lat: +l.lat, lng: +l.lng } : vi.pos;
    const k = kBairro(l); if (!p || !k || !naPB(p)) return;
    const o = B[k] || (B[k] = { lat: 0, lng: 0, n: 0 }); o.lat += p.lat; o.lng += p.lng; o.n++;
  });
  const R = {};
  for (const k in B) R[k] = { lat: B[k].lat / B[k].n, lng: B[k].lng / B[k].n };
  for (const k in GC) if (k.startsWith('b:') && GC[k].lat != null && !R[k]) R[k] = { lat: GC[k].lat, lng: GC[k].lng };
  return R;
}
function espalha(p, id) {          // separa pins do mesmo bairro (~150 m) sempre do mesmo jeito
  let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) | 0;
  const a = (h & 1023) / 1023 * Math.PI * 2, r = 0.0006 + ((h >>> 10) & 255) / 255 * 0.0011;
  return { lat: p.lat + Math.sin(a) * r, lng: p.lng + Math.cos(a) * r };
}
function pontoDe(l, vi, C) {
  if (hasGeo(l)) return { lat: +l.lat, lng: +l.lng, q: 'exato' };
  if (vi.pos) return { ...vi.pos, q: 'visita' };
  const ka = kAddr(l); if (ka && GC[ka] && GC[ka].lat != null) return { lat: GC[ka].lat, lng: GC[ka].lng, q: 'endereco' };
  const kb = kBairro(l); if (kb && C[kb]) return { ...espalha(C[kb], l.id), q: 'bairro' };
  return null;
}

/* ---------- biblioteca do mapa (Leaflet), carregada só quando abre o mapa ---------- */
function css(h) {
  return new Promise(ok => {
    if (document.querySelector(`link[href="${h}"]`)) return ok();
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = h; l.onload = ok; l.onerror = ok; document.head.appendChild(l);
  });
}
function js(s) {
  return new Promise((ok, no) => { const e = document.createElement('script'); e.src = s; e.onload = ok; e.onerror = no; document.head.appendChild(e); });
}
function lib() {
  if (MP.lib) return MP.lib;
  MP.lib = (async () => {
    await Promise.all([css(LEAF + 'leaflet.css'), css(CLU + 'MarkerCluster.css')]);
    if (!window.L || !window.L.map) await js(LEAF + 'leaflet.js');
    if (!window.L.markerClusterGroup) { try { await js(CLU + 'leaflet.markercluster.js'); } catch (e) {} }
  })().catch(e => { MP.lib = null; throw e; });
  return MP.lib;
}

/* ---------- estilos ---------- */
function estilos() {
  if ($m('mpCss')) return;
  const s = document.createElement('style'); s.id = 'mpCss';
  s.textContent = `
.mpwrap{position:relative;isolation:isolate;height:calc(100dvh - 292px - env(safe-area-inset-bottom,0px));min-height:380px;border-radius:24px;overflow:hidden;background:var(--surface)}
#mpMap{position:absolute;inset:0;background:#EEF0F2;font-family:var(--f)}
.mpbar{display:flex;gap:8px;flex-wrap:wrap}
.mpsel{flex:1 1 140px;min-width:0;border:0;border-radius:14px;background:var(--surface);padding:9px 12px;font-size:14px;font-weight:600;color:var(--ink2)}
.mpchip i{width:10px;height:10px;border-radius:50%;background:var(--c);display:inline-block}
.mpchip[aria-pressed="false"]{opacity:.55}
.mpchip[aria-pressed="true"]{background:var(--ink);color:var(--bg)}
.mpfab{position:absolute;right:12px;top:12px;z-index:1001;display:flex;flex-direction:column;gap:8px}
.mpfab button{width:44px;height:44px;border-radius:14px;border:0;background:var(--bg);color:var(--ink);display:grid;place-items:center;cursor:pointer;box-shadow:0 4px 14px rgba(28,21,23,.18)}
.mpfab button.on{background:#2563C9;color:#fff}
.mpmsg{position:absolute;left:12px;top:12px;right:68px;z-index:1001;background:rgba(255,255,255,.94);border-radius:14px;padding:8px 12px;font-size:12.5px;color:var(--ink2);box-shadow:0 4px 14px rgba(28,21,23,.12);width:max-content;max-width:calc(100% - 80px)}
.mpcard{position:absolute;left:10px;right:10px;bottom:10px;z-index:1001;background:var(--bg);border-radius:20px;padding:14px 14px 12px;box-shadow:0 10px 30px rgba(28,21,23,.25);display:flex;flex-direction:column;gap:6px;max-height:calc(100% - 20px);overflow:auto}
.mph{display:flex;align-items:flex-start;gap:10px}
.mph .main{flex:1;min-width:0;display:flex;flex-direction:column}
.mph b{font-size:16px;font-family:var(--fd);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mph .main span{font-size:12.5px;font-weight:700;color:var(--c)}
.mpdot{flex:0 0 12px;height:12px;border-radius:50%;background:var(--c);margin-top:5px}
.mpx{flex:0 0 auto;width:32px;height:32px;border-radius:50%;border:0;background:var(--surface);color:var(--ink2);display:grid;place-items:center;cursor:pointer}
.mpsub{font-size:13px;color:var(--muted)}
.mpwarn{font-size:12.5px;color:var(--warn);background:var(--warn-soft);border-radius:12px;padding:7px 10px}
.mpacts{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}
.mpicon{background:none;border:0}
.mpin{width:30px;height:30px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:var(--c);border:2px solid #fff;box-shadow:0 3px 8px rgba(28,21,23,.35);display:grid;place-items:center;box-sizing:border-box}
.mpin b{transform:rotate(45deg);color:#fff;font:700 10px/1 var(--f);letter-spacing:-.02em}
.mpin.ap{border-style:dashed;opacity:.8}
.mpin.sel{width:40px;height:40px;border-width:3px;box-shadow:0 0 0 4px rgba(255,255,255,.7),0 6px 14px rgba(28,21,23,.4)}
.mpin.sel b{font-size:12px}
.mpin.fix{--c:#1C1517;width:42px;height:42px;border-width:3px}
.mclu{width:40px;height:40px;border-radius:50%;background:var(--ink);color:#fff;display:grid;place-items:center;font:700 13px/1 var(--f);border:3px solid #fff;box-shadow:0 4px 12px rgba(28,21,23,.35);box-sizing:border-box}
.mpme{width:18px;height:18px;border-radius:50%;background:#2563C9;border:3px solid #fff;box-shadow:0 0 0 6px rgba(37,99,201,.25);box-sizing:border-box}
.mpsem .row .t{font-weight:600}
.mpsem .btn{flex:0 0 auto}
.leaflet-container a.btn{color:inherit}
.leaflet-control-attribution{font-size:10px}
@media (min-width:721px){.mpwrap{height:calc(100vh - 300px)}}
`;
  document.head.appendChild(s);
}

/* ---------- tela ---------- */
function montar() {
  const v = $m('v_mapa'); if (!v || MP.built) return;
  MP.built = true; estilos();
  v.innerHTML = `
    <div class="vh" style="justify-content:flex-start"><button type="button" class="iconbtn2" data-go="home" aria-label="Voltar ao Início">${ic('left', 22)}</button><h1>Mapa</h1><span class="small muted" id="mpCount" style="margin-left:auto"></span></div>
    <div class="chips" id="mpCats" role="group" aria-label="Mostrar no mapa"></div>
    <div class="mpbar">
      <select class="mpsel" id="mpPer" aria-label="Período das visitas">${PERIODOS.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>
      <select class="mpsel" id="mpSeg" aria-label="Segmento"></select>
    </div>
    <div class="mpwrap" id="mpWrap">
      <div id="mpMap" role="region" aria-label="Mapa dos clientes"></div>
      <div class="mpmsg" id="mpMsg" hidden></div>
      <div class="mpfab">
        <button type="button" id="mpMe" aria-label="Perto de mim" title="Perto de mim">${ic('target', 22)}</button>
        <button type="button" id="mpAll" aria-label="Ver todos os pins" title="Ver todos">${ic('users', 21)}</button>
      </div>
      <div class="mpcard" id="mpCard" hidden></div>
    </div>
    <div id="mpSem"></div>`;
  $m('mpPer').addEventListener('change', e => { MP.per = e.target.value; desenhar(); });
  $m('mpSeg').addEventListener('change', e => { MP.seg = e.target.value; desenhar(); });
  $m('mpMe').addEventListener('click', pertoDeMim);
  $m('mpAll').addEventListener('click', () => verTodos(true));
}

function msg(t) { const e = $m('mpMsg'); if (!e) return; e.hidden = !t; e.textContent = t || ''; }

async function iniciarMapa() {
  if (MP.map) return true;
  msg('Carregando o mapa…');
  try { await lib(); } catch (e) { msg('Não consegui carregar o mapa. Confira a internet e abra de novo.'); return false; }
  const L = window.L;
  if (!$m('mpMap') || MP.map) return !!MP.map;
  MP.map = L.map('mpMap', { zoomControl: false, attributionControl: true }).setView([CENTRO.lat, CENTRO.lng], 13);
  L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
    subdomains: 'abcd', maxZoom: 20, detectRetina: false,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>'
  }).addTo(MP.map);
  L.control.zoom({ position: 'bottomleft' }).addTo(MP.map);
  MP.map.attributionControl.setPrefix(false);
  MP.cl = L.markerClusterGroup ? L.markerClusterGroup({
    showCoverageOnHover: false, maxClusterRadius: 42, disableClusteringAtZoom: 17, spiderfyOnMaxZoom: true,
    iconCreateFunction: c => L.divIcon({ html: `<div class="mclu">${c.getChildCount()}</div>`, className: 'mpicon', iconSize: [40, 40] })
  }) : L.layerGroup();
  MP.cl.addTo(MP.map);
  MP.map.on('click', e => {
    if (MP.fix) { MP.fix.m.setLatLng(e.latlng); return; }
    if (MP.sel) { MP.sel = null; cartao(); desenhar(); }
  });
  msg('');
  return true;
}

function pinIcon(cat, txt, ap, sel) {
  const s = sel ? 40 : 30, a = sel ? [20, 48] : [15, 36];
  return window.L.divIcon({
    html: `<div class="mpin${ap ? ' ap' : ''}${sel ? ' sel' : ''}" style="--c:${COR[cat]}"><b>${esc(txt)}</b></div>`,
    className: 'mpicon', iconSize: [s, s], iconAnchor: a
  });
}

/* filtros, contagens e pins */
function lista() {
  const C = centros(), R = [], sem = [];
  (state.leads || []).forEach(l => {
    const vi = visita(l), cat = catDe(l, vi), p = pontoDe(l, vi, C);
    const x = { l, vi, cat, p };
    if (p) R.push(x); else sem.push(x);
  });
  return { R, sem };
}
function passa(x) {
  if (!MP.on[x.cat]) return false;
  if (MP.seg && x.l.segmento !== MP.seg) return false;
  if (x.cat === 'vis' && !noPeriodo(x.vi)) return false;
  return true;
}

function desenhar() {
  if (!MP.built) return;
  const { R, sem } = lista(), todos = [...R, ...sem];
  const cnt = k => todos.filter(x => x.cat === k && (!MP.seg || x.l.segmento === MP.seg) && (k !== 'vis' || noPeriodo(x.vi))).length;
  $m('mpCats').innerHTML = CATS.map(([k, n, c]) => `<button type="button" class="chip mpchip" data-mpcat="${k}" aria-pressed="${!!MP.on[k]}" style="--c:${c}"><i></i>${n} <span class="n">${cnt(k)}</span></button>`).join('');
  const segs = [...new Set((state.leads || []).map(l => l.segmento).filter(Boolean))].map(k => [k, segName(k) || k]).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  if (MP.seg && !segs.some(s => s[0] === MP.seg)) MP.seg = '';
  $m('mpSeg').innerHTML = `<option value="">Todos os segmentos</option>` + segs.map(([k, n]) => `<option value="${esc(k)}" ${k === MP.seg ? 'selected' : ''}>${esc(n)}</option>`).join('');
  $m('mpPer').value = MP.per;

  const V = R.filter(x => passa(x) && !(MP.fix && MP.fix.id === x.l.id)), S = sem.filter(passa);
  MP.sem = S;
  $m('mpCount').textContent = `${V.length} no mapa${S.length ? ` · ${S.length} sem ponto` : ''}`;
  semLocal();
  if (!MP.map) return;

  const L = window.L;
  MP.cl.clearLayers(); MP.pts = new Map();
  if (MP.sel && !V.some(x => x.l.id === MP.sel) && !(MP.fix && MP.fix.id === MP.sel)) { MP.sel = null; }
  const mk = V.map(x => {
    const ap = x.p.q === 'endereco' || x.p.q === 'bairro';
    const m = L.marker([x.p.lat, x.p.lng], {
      icon: pinIcon(x.cat, initials(x.l.nome), ap, MP.sel === x.l.id), title: x.l.nome, keyboard: true,
      zIndexOffset: MP.sel === x.l.id ? 1000 : 0, riseOnHover: true
    });
    m.on('click', () => selecionar(x.l.id));
    MP.pts.set(x.l.id, { m, x });
    return m;
  });
  if (MP.cl.addLayers) MP.cl.addLayers(mk); else mk.forEach(m => MP.cl.addLayer(m));
  if (!MP.fitted) { MP.fitted = true; verTodos(false); }
  cartao();
}

function verTodos(anim) {
  if (!MP.map) return;
  const P = [...MP.pts.values()].map(v => [v.x.p.lat, v.x.p.lng]);
  if (!P.length) { MP.map.setView([CENTRO.lat, CENTRO.lng], 13, { animate: anim }); if (anim) toast('Nenhum pin com esses filtros'); return; }
  if (P.length === 1) { MP.map.setView(P[0], 16, { animate: anim }); return; }
  MP.map.fitBounds(window.L.latLngBounds(P), { padding: [36, 36], maxZoom: 16, animate: anim });
}

function selecionar(id) {
  if (MP.fix) return;
  MP.sel = id; desenhar();
  const v = MP.pts.get(id);
  if (v && MP.map) {
    const z = Math.max(MP.map.getZoom(), 16), pt = MP.map.project([v.x.p.lat, v.x.p.lng], z);
    MP.map.setView(MP.map.unproject(pt.add([0, 90]), z), z, { animate: true });   // pin acima do cartão
  }
}

/* ---------- cartão do pin ---------- */
const rota = p => 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(p.lat + ',' + p.lng);
function cartao() {
  const el = $m('mpCard'); if (!el) return;
  if (MP.fix) {
    const l = find(MP.fix.id);
    el.hidden = false;
    el.innerHTML = `<div class="mph" style="--c:var(--ink)"><span class="mpdot"></span><div class="main"><b>Ajustar ponto${l ? ': ' + esc(l.nome) : ''}</b><span>Arraste o pin ou toque no mapa no lugar certo</span></div><button type="button" class="mpx" data-mpfixno aria-label="Cancelar">${ic('x', 18)}</button></div>
      <div class="mpsub">Esse ponto fica salvo no cadastro e passa a valer para o mapa, as rotas e o Roteirista.</div>
      <div class="mpacts"><button type="button" class="btn sm primary" data-mpfixok>${ic('done', 16)}Salvar ponto</button><button type="button" class="btn sm" data-mpfixgps>${ic('target', 16)}Estou aqui</button><button type="button" class="btn sm" data-mpfixno>Cancelar</button></div>`;
    return;
  }
  const v = MP.sel && MP.pts.get(MP.sel);
  if (!v) { el.hidden = true; el.innerHTML = ''; return; }
  const { l, vi, cat, p } = v.x, wa = waUrl(l);
  const sub = [segName(l.segmento), l.bairro, l.tpv ? M(l.tpv) + '/mês' : ''].filter(Boolean).map(esc).join(' · ');
  const vis = vi.last ? `Última visita: ${fmtDate(vi.last)}${vi.n > 1 ? ` · ${vi.n} visitas` : ''}` : 'Ainda sem visita';
  const prox = l.proxData && isOpen(l) ? ` · Próximo contato: ${fmtDate(l.proxData)}${l.proxHora ? ' ' + esc(l.proxHora) : ''}` : '';
  const ap = p.q === 'endereco' ? 'pelo endereço' : p.q === 'bairro' ? 'pelo centro do bairro' : '';
  el.hidden = false;
  el.innerHTML = `<div class="mph" style="--c:${COR[cat]}"><span class="mpdot"></span><div class="main"><b>${esc(l.nome)}</b><span>${cat === 'fech' || cat === 'perd' ? UM[cat] : UM[cat] + ' · ' + esc(stageName(l.etapa))}</span></div><button type="button" class="mpx" data-mpclose aria-label="Fechar">${ic('x', 18)}</button></div>
    ${sub ? `<div class="mpsub">${sub}</div>` : ''}
    <div class="mpsub">${vis}${prox}</div>
    ${p.q === 'visita' ? `<div class="mpsub">Ponto do GPS do check-in.</div>` : ''}
    ${ap ? `<div class="mpwarn">Ponto aproximado (${ap}). Toque em Ajustar ponto quando estiver no cliente.</div>` : ''}
    <div class="mpacts">
      <button type="button" class="btn sm primary" data-open="${esc(l.id)}">Abrir ficha</button>
      ${isOpen(l) ? `<button type="button" class="btn sm" data-checkin="${esc(l.id)}">${ic('pin', 16)}Check-in</button>` : ''}
      <a class="btn sm" href="${rota(p)}" target="_blank" rel="noopener">${ic('route', 16)}Como chegar</a>
      ${wa ? `<a class="btn sm" href="${wa}" target="_blank" rel="noopener">${ic('chat', 16)}WhatsApp</a>` : ''}
      <button type="button" class="btn sm" data-mpfix="${esc(l.id)}">${ic('edit', 16)}Ajustar ponto</button>
    </div>`;
}

/* clientes sem nenhum ponto */
function semLocal() {
  const el = $m('mpSem'); if (!el) return;
  const S = MP.sem;
  if (!S.length) { el.innerHTML = ''; return; }
  const ver = MP.semOpen ? S.slice(0, 40) : [];
  el.innerHTML = `<div class="card mpsem"><div class="card-h"><h2>${ic('pin', 18)}Sem ponto no mapa</h2><button type="button" class="lnk" data-mpsem>${MP.semOpen ? 'Esconder' : `Ver ${S.length}`}</button></div>
    <div class="hint">Sem endereço nem bairro no cadastro. Toque em "Marcar" e coloque o pin no lugar certo, ou faça o check-in quando visitar.</div>
    ${ver.length ? `<div class="list">${ver.map(x => `<div class="row" style="cursor:default"><span class="av s-${esc(x.l.etapa)}">${esc(initials(x.l.nome))}</span><span class="main"><span class="t">${esc(x.l.nome)}</span><span class="s">${esc(UM[x.cat])}${x.l.segmento ? ' · ' + esc(segName(x.l.segmento)) : ''}</span></span><button type="button" class="btn sm" data-mpfix="${esc(x.l.id)}">Marcar</button></div>`).join('')}</div>${S.length > 40 ? `<div class="hint">Mostrando 40 de ${S.length}.</div>` : ''}` : ''}
  </div>`;
}

/* ---------- ajustar o ponto do cliente ---------- */
function ajustar(id) {
  if (!MP.map || !find(id)) return;
  fimAjuste();
  const v = MP.pts.get(id), c = v ? [v.x.p.lat, v.x.p.lng] : MP.map.getCenter();
  MP.sel = id;
  if (v) MP.cl.removeLayer(v.m);
  const m = window.L.marker(c, {
    draggable: true, zIndexOffset: 2000, autoPan: true,
    icon: window.L.divIcon({ html: '<div class="mpin fix"><b>' + ic('pin', 16) + '</b></div>', className: 'mpicon', iconSize: [42, 42], iconAnchor: [21, 51] })
  }).addTo(MP.map);
  MP.fix = { id, m };
  MP.map.setView(c, Math.max(MP.map.getZoom(), 17));
  cartao();
  const w = $m('mpWrap'); if (w && w.getBoundingClientRect().top < 0) w.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function fimAjuste() {
  if (!MP.fix) return;
  try { MP.map.removeLayer(MP.fix.m); } catch (e) {}
  MP.fix = null;
}
async function salvarPonto() {
  if (!MP.fix) return;
  const id = MP.fix.id, g = MP.fix.m.getLatLng();
  const lat = +g.lat.toFixed(6), lng = +g.lng.toFixed(6);
  if (!naPB({ lat, lng }) && !confirm('Esse ponto fica fora da Paraíba. Salvar mesmo assim?')) return;
  fimAjuste(); MP.sel = id;
  await patchLead(id, u => { u.lat = lat; u.lng = lng; return u; }, 'Ponto do cliente salvo');
  desenhar();
}
async function gpsAjuste() {
  if (!MP.fix) return;
  toast('Pegando sua localização…');
  const p = await getPos();
  if (!p) { toast('Não consegui sua localização. Libere a localização para o app e tente de novo.'); return; }
  if (!MP.fix) return;
  MP.fix.m.setLatLng([p.lat, p.lng]); MP.map.setView([p.lat, p.lng], 18);
}

/* ---------- perto de mim ---------- */
async function pertoDeMim() {
  if (!MP.map) return;
  const b = $m('mpMe'); b.classList.add('on'); toast('Pegando sua localização…');
  const p = await getPos();
  if (!p) { b.classList.remove('on'); toast('Não consegui sua localização. Libere a localização para o app e tente de novo.'); return; }
  const L = window.L;
  if (MP.me) MP.me.setLatLng([p.lat, p.lng]);
  else MP.me = L.marker([p.lat, p.lng], { icon: L.divIcon({ html: '<div class="mpme"></div>', className: 'mpicon', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false, zIndexOffset: 1500 }).addTo(MP.map);
  MP.sel = null; cartao(); desenhar();
  MP.map.setView([p.lat, p.lng], 16);
  let best = null, bd = 1e9;
  MP.pts.forEach(v => { if (!isOpen(v.x.l)) return; const d = hav(p, v.x.p); if (d < bd) { bd = d; best = v; } });
  if (best) toast(`Mais perto: ${best.x.l.nome}, a ${kmTxt(bd)}`);
}

/* ---------- localizar endereços (OpenStreetMap, 1 por segundo) ---------- */
async function buscaGeo(q, bairro) {
  const u = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&accept-language=pt-BR&q=' + encodeURIComponent(q);
  try {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 8000);
    const r = await fetch(u, { signal: ac.signal }); clearTimeout(t);
    if (!r.ok) return r.status === 429 ? 'pare' : null;
    const j = await r.json(), x = j && j[0]; if (!x) return { miss: 1 };
    const p = { lat: +(+x.lat).toFixed(6), lng: +(+x.lon).toFixed(6) };
    const tipo = x.addresstype || x.type || '';
    const largo = ['city', 'town', 'municipality', 'county', 'state', 'region', 'country', 'state_district'];
    if (!naPB(p) || largo.includes(tipo) || (!bairro && ['suburb', 'neighbourhood', 'quarter', 'city_district'].includes(tipo))) return { miss: 1 };
    return p;
  } catch (e) { return null; }
}
async function localizar() {
  if (MP.geo.busy) return;
  const C = centros(), fila = [], vistos = new Set(), velho = Date.now() - 7 * 864e5;
  const precisa = k => k && !vistos.has(k) && !(GC[k] && (GC[k].lat != null || (GC[k].miss && GC[k].t > velho)));
  (state.leads || []).forEach(l => {
    const vi = visita(l);
    if (hasGeo(l) || vi.pos) return;
    const ka = kAddr(l), kb = kBairro(l);
    if (ka && GC[ka] && GC[ka].lat != null) return;
    if (precisa(ka)) { vistos.add(ka); fila.push({ k: ka, q: [street(l), l.bairro, cidadeDe(l), 'Paraíba'].filter(Boolean).join(', '), b: false }); }
    if (kb && !C[kb] && precisa(kb)) { vistos.add(kb); fila.push({ k: kb, q: [l.bairro, cidadeDe(l), 'Paraíba'].join(', '), b: true }); }
  });
  if (!fila.length) return;
  fila.sort((a, b) => (a.b === b.b ? 0 : a.b ? -1 : 1));       // bairros primeiro: todo mundo ganha um ponto rápido
  const lote = fila.slice(0, 60);
  MP.geo = { busy: true, feitos: 0, total: lote.length };
  for (const it of lote) {
    if (state.view !== 'mapa') break;
    msg(`Localizando endereços no mapa: ${MP.geo.feitos + 1} de ${lote.length}`);
    const r = await buscaGeo(it.q, it.b);
    if (r === 'pare') break;
    if (r) { GC[it.k] = r.miss ? { miss: 1, t: Date.now() } : r; saveGC(); if (!r.miss) refresh(); }
    MP.geo.feitos++;
    await sleep(1100);
  }
  MP.geo.busy = false; msg('');
  refresh();
}

/* ---------- eventos ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-mpcat],[data-mpclose],[data-mpver],[data-mpfix],[data-mpfixok],[data-mpfixno],[data-mpfixgps],[data-mpsem]');
  if (!b) return;
  const d = b.dataset;
  if (d.mpcat) { MP.on[d.mpcat] = !MP.on[d.mpcat]; desenhar(); }
  else if (d.mpclose !== undefined) { MP.sel = null; desenhar(); }
  else if (d.mpfixok !== undefined) salvarPonto();
  else if (d.mpfixgps !== undefined) gpsAjuste();
  else if (d.mpfixno !== undefined) { fimAjuste(); desenhar(); }
  else if (d.mpsem !== undefined) { MP.semOpen = !MP.semOpen; semLocal(); }
  else if (d.mpfix) ajustar(d.mpfix);
  else if (d.mpver) { try { closeSheet('sDetail'); } catch (err) {} window.mpFoco(d.mpver); go('mapa'); }
});

/* ---------- ligações com o app ---------- */
function refresh() {
  clearTimeout(MP.tRef);
  MP.tRef = setTimeout(() => { if (state.view === 'mapa' && !MP.fix) desenhar(); }, 120);
}
window.mpOpen = async function () {
  montar();
  desenhar();
  const ok = await iniciarMapa();
  if (!ok) return;
  setTimeout(() => { if (MP.map) MP.map.invalidateSize(); }, 60);
  setTimeout(() => { if (MP.map) MP.map.invalidateSize(); }, 450);
  desenhar();
  if (MP.foco) { const id = MP.foco; MP.foco = null; MP.fitted = true; setTimeout(() => { if (MP.pts.has(id)) selecionar(id); else ajustar(id); }, 80); }
  localizar();
};
window.mpRefresh = refresh;
window.mpFoco = function (id) {          // abre o mapa já no pin do cliente (botão da ficha)
  const l = find(id); if (!l) return;
  const cat = catDe(l, visita(l));
  MP.on[cat] = true; if (MP.seg && l.segmento !== MP.seg) MP.seg = ''; if (cat === 'vis') MP.per = 'tudo';
  fimAjuste(); MP.foco = id; MP.sel = id;
};
})();
