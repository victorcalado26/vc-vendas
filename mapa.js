/* VC Vendas Smart — Mapa de clientes, ruas e comércios
   - Mapa detalhado (OpenStreetMap): nome das ruas e dos comércios. Botão de camadas troca para o mapa limpo.
   - Pins da carteira por cor:  azul = em potencial · laranja = em negociação · verde = fechado ·
     vermelho com ❄ = perdido (congelado). ✓ no pin = já visitado.
   - "Comércios da rua": pontos cinza com os comércios cadastrados no OpenStreetMap. Tocar mostra nome, tipo,
     endereço e telefone; o Prospector acha o CNPJ na base da Receita e estima TPV e potencial.
   - "Prospector IA": busca empresas ativas da Receita em volta do centro do mapa e coloca pins ★ (sugestões)
     com TPV estimado, contato, sócios, dor, oferta e mensagem. "Adicionar à carteira" leva tudo para o sistema.
   - Indicações de visita (pins roxos ◆): todo dia útil (ou uma vez por semana) o Prospector escolhe sozinho, ao abrir o app,
     empresas perto do roteiro e dos bairros da carteira, com TPV estimado e ramo. Dá para mandar direto para a agenda.
   - Novo estabelecimento pelo mapa: botão + (usa o GPS) ou toque longo no lugar; depois "Achar CNPJ" busca na Receita.
   - Agente do mapa: lê os relatórios de visita (quem usa Rede, quem travou na RAV/antecipação, na taxa…), cria os
     filtros "Relatórios" do mapa e monta um plano do dia; o Prospector usa isso para escolher e escrever as mensagens.
   - Proposta no pin: taxa de hoje x proposta do concorrente x Getnet, com cálculo em R$; salva na ficha e abre a apresentação.
   - Lupa no topo do mapa: busca por nome ou CNPJ na carteira, nas sugestões, nos comércios do OpenStreetMap, em ruas e na Receita.
   - Minimapa na aba "Mapa" do Início: toque para abrir o mapa; lista as indicações do dia e o plano do agente.
   - Ponto do pin: ponto salvo no cadastro > GPS do check-in > endereço (OpenStreetMap) > centro do bairro.      */
/* global state, CFG, go, closeSheet, esc, ic, toast, find, today, addDays, isOpen, hasGeo, hav, kmTxt, stageName, segName,
   street, waUrl, M, fmtDate, getPos, patchLead, nrm, initials, store, newId, tcase, cnpjMask, cepMask, fmtTel, ppAddr,
   ppBairro, ppPorte, ppDig, PORTE, GN, VCS, SAMPLE, pxItem, pxEmp, pxCnaes, pxNorm, pxTel, pxCel, pxWa, pxMeses, pxSegDe,
   pxLearnTxt, pxPromptFull, pxSaveCache, pxErr, PX, PX_SEG, agOfferTxt, AG_REGRAS, userName */
(function () {
'use strict';

const CENTRO = { lat: -7.2196, lng: -35.8817 };
const LEAF = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/';
const CLU = 'https://cdn.jsdelivr.net/npm/leaflet.markercluster@1.5.3/dist/';
const CATS = [
  ['ind', '◆ Leads novos', '#7C3AED'],
  ['pot', 'Em potencial', '#2563C9'],
  ['neg', 'Em negociação', '#E07800'],
  ['fech', 'Fechados', '#17803D'],
  ['perd', '❄ Perdidos', '#C8102E'],
  ['sug', '★ Sugestões IA', '#2563C9']
];
const COR = Object.fromEntries(CATS.map(c => [c[0], c[2]]));
const UM = { ind: 'Lead novo do Prospector', pot: 'Em potencial', neg: 'Em negociação', fech: 'Cliente fechado', perd: 'Perdido · congelado ❄', sug: 'Sugestão do Prospector IA' };
const PERIODOS = [['tudo', 'Todos os clientes'], ['hoje', 'Visitados hoje'], ['7', 'Visitados em 7 dias'], ['30', 'Visitados em 30 dias'], ['nao', 'Ainda não visitados']];
const PB = { s: -8.4, n: -6.0, w: -38.9, e: -34.7 };
const GELO = '❄︎';
const BASES = {
  elegante: ['Mapa elegante', 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    { maxZoom: 20, maxNativeZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }],
  ruas: ['Ruas e comércios', 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    { maxZoom: 20, maxNativeZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }],
  limpo: ['Mapa simples (Esri)', 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 20, maxNativeZoom: 19, attribution: 'Tiles &copy; <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a>, &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }]
};
const SVG = (d, s) => `<svg width="${s || 22}" height="${s || 22}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC_LOJA = '<path d="M4 9.5 5.5 4h13L20 9.5M4 9.5h16M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M5.5 12v8h13v-8M10 20v-5h4v5"/>';
const IC_CAM = '<path d="M12 3 2.5 8 12 13l9.5-5z"/><path d="M2.5 12.5 12 17.5l9.5-5M2.5 16.5 12 21.5l9.5-5"/>';
const IC_TEL = '<path d="M5 4h3.5l1.6 4-2.2 1.4a11 11 0 0 0 6.7 6.7l1.4-2.2 4 1.6V19a1.5 1.5 0 0 1-1.6 1.5A16.5 16.5 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4z"/>';
const IC_EST = '<path d="m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z"/>';

const MP = {
  map: null, cl: null, me: null, fix: null, built: false, lib: null, fitted: false, tiles: null,
  base: 'elegante',
  on: { ind: true, pot: true, neg: true, fech: true, perd: true, sug: true }, per: 'tudo', seg: '',
  sel: null, pts: new Map(), sem: [], semOpen: false, tRef: 0, geo: { busy: false },
  sug: new Map(), desc: new Set(), pxOpen: false, px: { busy: false, rank: false, ia: {}, onde: '', centro: null, passo: '', err: '', parar: false },
  com: { on: false, layer: null, items: new Map(), boxes: [], busy: false, t: 0, pick: null, msg: '' }, cidade: '',
  ind: { busy: false, msg: '', err: '' }, indTentou: false, mini: null, gq: { fila: [], on: false },
  rel: '', soIds: null, rel2: { busy: false }, plano: { busy: false, data: '', acoes: [] }, lc: null, novo: null, agTentou: false, relTentou: false, pz: null, toque: null, tab: 'resumo', tabId: null
};
const $m = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dig = s => String(s || '').replace(/\D/g, '');
try { const b = localStorage.getItem('vc-mapa-base2'); MP.base = BASES[b] ? b : 'elegante'; } catch (e) {}

/* ---------- cache de endereços já localizados (fica no aparelho) ---------- */
const GKEY = 'vc-geo-cache-v1';
let GC = {};
try { GC = JSON.parse(localStorage.getItem(GKEY) || '{}') || {}; } catch (e) { GC = {}; }
const saveGC = () => { try { localStorage.setItem(GKEY, JSON.stringify(GC)); } catch (e) {} };
const cidadeDe = l => (l.cidade || '').trim() || 'Campina Grande';
const kAddr = l => { const s = street(l); return s ? 'a:' + nrm([s, l.bairro, cidadeDe(l)].filter(Boolean).join(', ')) : ''; };
const kBairro = l => (l.bairro || '').trim() ? 'b:' + nrm(l.bairro) + '|' + nrm(cidadeDe(l)) : '';
const naPB = p => p && p.lat >= PB.s && p.lat <= PB.n && p.lng >= PB.w && p.lng <= PB.e;

/* ---------- sugestões do Prospector (ficam no aparelho) ---------- */
const SKEY = 'vc-mapa-sug-v1';
try {
  const o = JSON.parse(localStorage.getItem(SKEY) || '{}') || {};
  (o.list || []).forEach(s => { if (s && s.d && s.j) MP.sug.set(s.d, s); });
  MP.desc = new Set(o.desc || []);
} catch (e) {}
function saveSug() {
  try { localStorage.setItem(SKEY, JSON.stringify({ list: [...MP.sug.values()].slice(-150), desc: [...MP.desc].slice(-600) })); } catch (e) {}
}
const naCarteira = d => (state.leads || []).find(l => dig(l.cnpj) === d);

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
function indLead(l, vi) {            // cliente que veio das indicações do Prospector e ainda não foi visitado
  if (!l.indicacao || (l.etapa && l.etapa !== 'prospeccao')) return false;
  if ((vi || visita(l)).last) return false;
  return l.indicacao >= addDays(today(), -14);
}
function catDe(l, vi) {
  if (l.etapa === 'fechado') return 'fech';
  if (l.etapa === 'perdido') return 'perd';
  if (indLead(l, vi)) return 'ind';
  return !l.etapa || l.etapa === 'prospeccao' ? 'pot' : 'neg';
}
const indAtiva = x => !!(x && x.ind && x.ind.ate >= today());
function diaUtil(d) { let x = d; for (let i = 0; i < 7; i++) { const w = new Date(x + 'T12:00').getDay(); if (w !== 0 && w !== 6) return x; x = addDays(x, 1); } return d; }
const quandoTxt = d => d === today() ? 'hoje' : d === addDays(today(), 1) ? 'amanhã' : fmtDate(d);
function ramoDe(x) {
  if (x.ia && x.ia.ramo) return x.ia.ramo;
  if (x.seg && segName(x.seg)) return segName(x.seg);
  const c = String(x.j.cnae_fiscal_descricao || '').replace(/^com[eé]rcio varejista (especializado )?(de |do |da |dos |das )?/i, '').split(/[,;]| e /)[0].trim();
  return c ? c[0].toUpperCase() + c.slice(1) : '';
}
function noPeriodo(vi) {
  if (MP.per === 'tudo') return true;
  if (MP.per === 'nao') return !vi.last;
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
function espalha(p, id, f) {          // separa pins do mesmo lugar sempre do mesmo jeito
  let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) | 0;
  const a = (h & 1023) / 1023 * Math.PI * 2, r = (0.0006 + ((h >>> 10) & 255) / 255 * 0.0011) * (f || 1);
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
.mpwrap{position:relative;isolation:isolate;height:calc(100dvh - 292px - env(safe-area-inset-bottom,0px));min-height:430px;border-radius:24px;overflow:hidden;background:var(--surface)}
#mpMap{position:absolute;inset:0;background:#EEF0F2;font-family:var(--f)}
.mpbar{display:flex;gap:8px;flex-wrap:wrap}
.mpsel{flex:1 1 140px;min-width:0;border:0;border-radius:14px;background:var(--surface);padding:9px 12px;font-size:14px;font-weight:600;color:var(--ink2)}
.mpchip i{width:10px;height:10px;border-radius:50%;background:var(--c);display:inline-block;box-sizing:border-box}
.mpchip.sug i{background:#fff;border:2.5px solid var(--c)}
.mpchip[aria-pressed="false"]{opacity:.55}
.mpchip[aria-pressed="true"]{background:var(--ink);color:var(--bg)}
.mpfab{position:absolute;right:12px;top:12px;z-index:1001;display:flex;flex-direction:column;gap:8px}
.mpfab button{width:44px;height:44px;border-radius:14px;border:0;background:var(--bg);color:var(--ink);display:grid;place-items:center;cursor:pointer;box-shadow:0 4px 14px rgba(28,21,23,.18)}
.mpfab button.on{background:#2563C9;color:#fff}
.mpfab button.px{background:#2563C9;color:#fff}
.mpfab button.px.on{background:var(--ink)}
.mpmsg{position:absolute;left:12px;top:66px;right:68px;z-index:1001;background:rgba(255,255,255,.95);border-radius:14px;padding:8px 12px;font-size:12.5px;color:#3A3034;box-shadow:0 4px 14px rgba(28,21,23,.12);width:max-content;max-width:calc(100% - 80px)}
.mpcard{position:absolute;left:10px;right:10px;bottom:10px;z-index:1001;background:var(--bg);border-radius:20px;padding:14px 14px 12px;box-shadow:0 10px 30px rgba(28,21,23,.25);display:flex;flex-direction:column;gap:6px;max-height:calc(100% - 20px);overflow:auto}
.mph{display:flex;align-items:flex-start;gap:10px}
.mph .main{flex:1;min-width:0;display:flex;flex-direction:column}
.mph b{font-size:16px;font-family:var(--fd);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mph .main span{font-size:12.5px;font-weight:700;color:var(--c)}
.mpdot{flex:0 0 12px;height:12px;border-radius:50%;background:var(--c);margin-top:5px;box-sizing:border-box}
.mpdot.sug{background:#fff;border:3px solid var(--c)}
.mpx{flex:0 0 auto;width:32px;height:32px;border-radius:50%;border:0;background:var(--surface);color:var(--ink2);display:grid;place-items:center;cursor:pointer}
.mpsub{font-size:13px;color:var(--muted)}
.mpsub b{color:var(--ink2)}
.mptpv{display:flex;gap:8px;flex-wrap:wrap}
.mptpv div{flex:1 1 120px;background:var(--surface);border-radius:14px;padding:8px 10px;display:flex;flex-direction:column;gap:1px}
.mptpv small{font-size:11.5px;color:var(--muted);font-weight:600}
.mptpv strong{font-size:15px;font-family:var(--fd);color:var(--ink)}
.mpwarn{font-size:12.5px;color:var(--warn);background:var(--warn-soft);border-radius:12px;padding:7px 10px}
.mpmsgtxt{white-space:pre-wrap;background:var(--surface);border-radius:12px;padding:9px 11px;font-size:13.5px}
.mpacts{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}
.mpform{display:flex;flex-direction:column;gap:8px}
.mpform select,.mpform input[type=text]{border:0;border-radius:12px;background:var(--surface);padding:10px 12px;font-size:14px;color:var(--ink);width:100%;box-sizing:border-box}
.mpform label.k{display:flex;gap:8px;align-items:center;font-size:13.5px;color:var(--ink2)}
.mpopt{display:flex;flex-direction:column;gap:6px}
.mpopt button{text-align:left;border:0;border-radius:14px;background:var(--surface);padding:9px 11px;cursor:pointer;color:var(--ink);display:flex;flex-direction:column;gap:1px;font:inherit}
.mpopt button span{font-size:12px;color:var(--muted)}
.mpicon{background:none;border:0}
.mpin{position:relative;width:30px;height:30px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:var(--c);border:2px solid #fff;box-shadow:0 3px 8px rgba(28,21,23,.35);display:grid;place-items:center;box-sizing:border-box}
.mpin b{transform:rotate(45deg);color:#fff;font:700 10px/1 var(--f);letter-spacing:-.02em}
.mpin em{position:absolute;top:-6px;right:-6px;width:15px;height:15px;border-radius:50%;background:#fff;color:#17803D;font:800 10px/15px var(--f);text-align:center;font-style:normal;transform:rotate(45deg);box-shadow:0 1px 4px rgba(28,21,23,.35)}
.mpin.ap{border-style:dashed;opacity:.85}
.mpin.gelo b{font-size:15px;font-weight:400}
.mpin.sug{background:#fff;border:2.5px solid var(--c)}
.mpin.sug b{color:var(--c);font-size:9.5px}
.mpin.sug.alto{background:var(--c)}
.mpin.sug.alto b{color:#fff}
.mpin.sel{width:40px;height:40px;border-width:3px;box-shadow:0 0 0 4px rgba(255,255,255,.7),0 6px 14px rgba(28,21,23,.4)}
.mpin.sel b{font-size:12px}
.mpin.fix{--c:#1C1517;width:42px;height:42px;border-width:3px}
.mclu{width:40px;height:40px;border-radius:50%;background:var(--ink);color:#fff;display:grid;place-items:center;font:700 13px/1 var(--f);border:3px solid #fff;box-shadow:0 4px 12px rgba(28,21,23,.35);box-sizing:border-box}
.mpme{width:18px;height:18px;border-radius:50%;background:#2563C9;border:3px solid #fff;box-shadow:0 0 0 6px rgba(37,99,201,.25);box-sizing:border-box}
.mpcom{position:relative;width:14px;height:14px}
.mpcom i{position:absolute;inset:0;border-radius:50%;background:#fff;border:3px solid #5F6B7A;box-sizing:border-box;box-shadow:0 1px 4px rgba(28,21,23,.3)}
.mpcom.cart i{border-color:var(--c);background:var(--c)}
.mpcom.sel i{inset:-4px;border-width:4px;border-color:#1C1517}
.mpcom span{display:none;position:absolute;left:17px;top:-2px;white-space:nowrap;font:600 11px/1.3 var(--f);color:#1C1517;background:rgba(255,255,255,.92);padding:1px 6px;border-radius:7px;pointer-events:none}
.mplbl .mpcom span{display:block}
.mpcross{position:absolute;left:50%;top:50%;width:120px;height:120px;margin:-60px 0 0 -60px;border-radius:50%;border:2px dashed #2563C9;background:rgba(37,99,201,.08);z-index:1000;pointer-events:none}
.mpcross:after{content:'';position:absolute;left:50%;top:50%;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:#2563C9}
.mpsem .row .t{font-weight:600}
.mpsem .btn{flex:0 0 auto}
.leaflet-container a.btn{color:inherit}
.leaflet-control-attribution{font-size:10px}
.mpsec{background:var(--surface);border-radius:16px;padding:10px 12px;display:flex;flex-direction:column;gap:8px;margin-top:4px}
.mpsec>b{font-size:14px}
.mpsec>span{font-size:12.5px;color:var(--muted)}
.mpfab button.nv{background:var(--ink);color:var(--bg)}
.mpin.novo{--c:#7C3AED}
.mpin.novo b{font-size:22px;font-weight:700}
.mpform textarea{border:0;border-radius:12px;background:var(--surface);padding:10px 12px;font:inherit;font-size:14px;color:var(--ink);width:100%;box-sizing:border-box;resize:vertical}
.mprel{display:flex;gap:6px;align-items:flex-start;font-size:13px;color:var(--ink2);background:var(--surface);border-radius:12px;padding:7px 10px}
.mprel svg{flex:0 0 auto;margin-top:2px}
.mpplano{display:flex;flex-direction:column;gap:8px}
.mpacao{text-align:left;border:0;background:var(--bg);border-radius:14px;padding:10px 12px;display:flex;flex-direction:column;gap:3px;cursor:pointer;font:inherit;color:var(--ink)}
.mpcard .mpacao{background:var(--bg)}
.mpacao b{font-size:14px}
.mpacao span{font-size:13px;color:var(--ink2)}
.mpacao em{font-style:normal;font-size:12.5px;font-weight:700;color:#7C3AED}
.mpsec .card-h{margin:0}
.mpsel[hidden]{display:none}
.mppz{position:fixed;inset:0;z-index:150;background:rgba(28,21,23,.45);display:flex;justify-content:center;align-items:flex-end}
.mppz[hidden]{display:none}
.mppz-in{background:var(--bg);width:100%;max-width:640px;height:94dvh;border-radius:24px 24px 0 0;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 -10px 40px rgba(28,21,23,.25)}
.mppz-h{padding:12px 14px;display:flex;gap:10px;align-items:center;border-bottom:1px solid var(--line)}
.mppz-h .main{display:flex;flex-direction:column;min-width:0}
.mppz-h b{font:700 17px/1.2 var(--fd)}
.mppz-h span{font-size:13px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mppz-b{flex:1;overflow:auto;padding:14px 16px 20px;display:flex;flex-direction:column;gap:14px;-webkit-overflow-scrolling:touch}
.mppz-f{padding:10px 14px calc(10px + env(safe-area-inset-bottom,0px));display:flex;flex-wrap:wrap;gap:8px;border-top:1px solid var(--line);background:var(--bg)}
.mppz-f .btn{flex:1 1 auto}
.mpnovo{position:absolute;right:12px;bottom:26px;z-index:1001;border:0;border-radius:999px;background:#7C3AED;color:#fff;font:700 14px/1 var(--f);padding:12px 16px 12px 12px;display:flex;align-items:center;gap:6px;box-shadow:0 6px 18px rgba(124,58,237,.4);cursor:pointer}
.mpnovo[hidden]{display:none}
.mph .main span.mpcnpj{color:var(--muted);font-weight:600;user-select:all}
.mpinfo{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.mpinfo button{border:0;text-align:left;font:inherit;color:inherit;cursor:pointer;background:var(--surface);border-radius:12px;padding:8px 10px;display:flex;flex-direction:column;gap:1px;min-width:0}
.mpinfo button em{font-style:normal;font-size:12.5px;color:var(--ink2);font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mphead .main{gap:1px}
.mphead b.mpnome{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:18px;line-height:1.2;letter-spacing:-.01em}
.mphead .mpcnpj{font-size:13px}
.mph .main span.mpcri{font-size:12px;color:var(--muted);font-weight:500}
.mped.on{background:var(--ink);color:var(--bg)}
.mpline{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;font-size:12.5px;color:var(--muted)}
.mpline b{color:var(--ink);font-weight:700}
.mpline i{width:3px;height:3px;border-radius:50%;background:var(--muted)}
.mpzap{display:flex;gap:6px}
.mpzap .btn{flex:1;justify-content:center}
.mpzap .mpwa{background:#1FA855;color:#fff;border-color:#1FA855}
.mpedit{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.mpedit label{display:flex;flex-direction:column;gap:2px;background:var(--surface);border-radius:12px;padding:7px 10px;min-width:0}
.mpedit label.full{grid-column:1/-1}
.mpedit small{font-size:11px;color:var(--muted);font-weight:600}
.mpedit input{border:0;background:transparent;font:600 15px/1.3 var(--f);color:var(--ink);padding:2px 0;outline:none;min-width:0;width:100%}
.mpedit label:focus-within{box-shadow:0 0 0 2px #2563C9}
.mplupa{position:absolute;left:12px;top:12px;z-index:1002;width:44px;height:44px;border-radius:14px;border:1px solid rgba(255,255,255,.7);background:rgba(255,255,255,.9);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);color:#1C1517;display:none;place-items:center;cursor:pointer;box-shadow:0 4px 14px rgba(28,21,23,.18)}
.mpwrap.comcard .mplupa{display:grid}
.mpwrap.comcard .mpbusca,.mpwrap.comcard .mpres{display:none}
.mpwrap.comcard .mpcard{max-height:calc(100% - 68px)}
.mpinfo div{background:var(--surface);border-radius:12px;padding:7px 10px;display:flex;flex-direction:column;gap:1px;min-width:0}
.mpinfo small{font-size:11px;color:var(--muted);font-weight:600}
.mpinfo strong{font-size:14px;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mpstatus{display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;color:var(--ink2)}
.mpstatus i{width:9px;height:9px;border-radius:50%;background:var(--c)}
.mptabs{width:100%;margin:2px 0}
.mptabs button{flex:1}
.mppl{display:flex;flex-direction:column;gap:6px}
.mppl div{display:grid;grid-template-columns:1fr auto;gap:0 10px;background:var(--surface);border-radius:12px;padding:8px 11px}
.mppl div.best{box-shadow:inset 0 0 0 2px #17803D}
.mppl span{font-size:13px;font-weight:600;color:var(--ink2)}
.mppl b{font-size:15px;text-align:right}
.mppl em{grid-column:1/-1;font-style:normal;font-size:12.5px;color:var(--muted)}
.mpdores{display:flex;flex-wrap:wrap;gap:6px}
.mpdor{white-space:normal;text-align:left}
.mpdor.sug{outline:1.5px dashed #7C3AED;outline-offset:-3px}
.mpdor[aria-pressed="true"]{background:var(--ink);color:var(--bg)}
.mpsols{display:flex;flex-direction:column;gap:6px}
.mpsols div{background:var(--surface);border-radius:12px;padding:8px 11px;display:flex;flex-direction:column;gap:2px}
.mpsols small{font-size:11.5px;color:var(--muted);font-weight:600}
.mpsols b{font-size:14px}
.mpsols span{font-size:12.5px;color:var(--ink2)}
.mpsols em{font-style:normal;font-size:12.5px;font-weight:700;color:#17803D}
.mpmini{display:flex;flex-direction:column;gap:10px}
.mpmini-map{position:relative;height:270px;border-radius:26px;overflow:hidden;background:#E9EBEE;box-shadow:0 1px 2px rgba(28,21,23,.05),0 14px 34px -16px rgba(28,21,23,.35);isolation:isolate}
#mpMiniMap{position:absolute;inset:0;background:#EEF0F2;cursor:pointer;transition:opacity .5s ease}
.mpmini-map.carregando #mpMiniMap{opacity:0}
.mpmini-map:after{content:'';position:absolute;inset:0;pointer-events:none;z-index:400;background:linear-gradient(180deg,rgba(255,255,255,.55) 0,rgba(255,255,255,0) 32%,rgba(255,255,255,0) 72%,rgba(255,255,255,.35) 100%)}
.mpmini-load,.mpwrap>.mpmini-load{position:absolute;inset:0;z-index:450;display:none;align-items:center;justify-content:center;gap:10px;font-size:13px;font-weight:600;color:#5F555A;background:linear-gradient(100deg,#ECEEF1 30%,#F6F7F9 50%,#ECEEF1 70%);background-size:300% 100%;animation:mpshim 1.4s linear infinite}
.mpmini-map .mpmini-load{padding-right:72px}
.mpmini-load i{width:18px;height:18px;border-radius:50%;border:2.5px solid rgba(28,21,23,.15);border-top-color:#C8102E;animation:mpspin .8s linear infinite}
.carregando>.mpmini-load{display:flex}
.mpmini-map.erro .mpmini-load{display:flex;animation:none}
.mpmini-map.erro .mpmini-load i{display:none}
.mpmini-top{position:absolute;left:12px;top:12px;z-index:500;display:flex;flex-direction:column;gap:1px;color:#1C1517;background:rgba(255,255,255,.78);-webkit-backdrop-filter:blur(14px) saturate(1.4);backdrop-filter:blur(14px) saturate(1.4);border:1px solid rgba(255,255,255,.7);border-radius:16px;padding:8px 12px;box-shadow:0 6px 18px rgba(28,21,23,.12);max-width:calc(100% - 120px);cursor:pointer}
.mpmini-top b{font:800 15px/1.2 var(--fd);letter-spacing:-.02em}
.mpmini-top span{font-size:12px;color:#5F555A;font-weight:600}
.mpmini-open{position:absolute;right:12px;top:12px;z-index:500;width:40px;height:40px;border-radius:14px;border:0;display:grid;place-items:center;color:#fff;background:#1C1517;box-shadow:0 6px 16px rgba(28,21,23,.3);cursor:pointer}
.mpmini-side{position:absolute;right:12px;bottom:14px;z-index:500;display:flex;flex-direction:column;gap:4px;padding:5px;border-radius:18px;background:rgba(255,255,255,.8);-webkit-backdrop-filter:blur(14px) saturate(1.4);backdrop-filter:blur(14px) saturate(1.4);border:1px solid rgba(255,255,255,.7);box-shadow:0 8px 22px rgba(28,21,23,.16)}
.mpmini-side button{border:0;background:transparent;color:#1C1517;border-radius:13px;width:66px;padding:6px 0 5px;display:flex;flex-direction:column;align-items:center;gap:2px;cursor:pointer;font:700 10px/1 var(--f)}
.mpmini-side button.px{background:#2563C9;color:#fff}
.mpmini-side button:active{transform:scale(.94)}
.mpmini-cats{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:2px 2px 4px;overscroll-behavior-x:contain}
.mpmini-cats::-webkit-scrollbar{display:none}
.mpmc{flex:0 0 auto;display:flex;align-items:center;gap:7px;border:0;border-radius:999px;background:var(--surface);color:var(--ink);padding:8px 12px 8px 10px;font:600 13px/1 var(--f);box-shadow:var(--shadow);cursor:pointer;white-space:nowrap}
.mpmc i{width:9px;height:9px;border-radius:50%;background:var(--c);box-shadow:0 0 0 3px color-mix(in srgb,var(--c) 22%,transparent)}
.mpmc b{font-weight:800;color:var(--ink2)}
.mpmc-v{font-size:13px;color:var(--muted);padding:6px 2px}
.mpmd{display:block;width:12px;height:12px;border-radius:50%;background:var(--c);border:2px solid #fff;box-shadow:0 2px 6px rgba(28,21,23,.35);box-sizing:border-box}
.mpmd.ind{width:14px;height:14px;margin:-1px}
.mpmini .leaflet-control-attribution{font-size:8.5px;background:rgba(255,255,255,.6)!important}
.mpmini .leaflet-tile-pane,.mpwrap.elegante .leaflet-tile-pane{filter:grayscale(.3) saturate(.65) brightness(1.05) contrast(.93)}
.mpwrap{box-shadow:0 1px 2px rgba(28,21,23,.05),0 14px 34px -16px rgba(28,21,23,.35)}
.mpwrap.carregando #mpMap{opacity:0}
#mpMap{transition:opacity .5s ease}
.mpfab{gap:3px!important;padding:5px;border-radius:19px;background:rgba(255,255,255,.8);-webkit-backdrop-filter:blur(14px) saturate(1.4);backdrop-filter:blur(14px) saturate(1.4);border:1px solid rgba(255,255,255,.7);box-shadow:0 8px 24px rgba(28,21,23,.18)}
.mpfab button{width:42px!important;height:42px!important;border-radius:13px!important;background:transparent!important;color:#1C1517!important;box-shadow:none!important}
.mpfab button.nv{background:#1C1517!important;color:#fff!important}
.mpfab button.px{background:#2563C9!important;color:#fff!important}
.mpfab button.on{background:#2563C9!important;color:#fff!important}
.mpfab button.px.on{background:#1C1517!important}
.mpfab button:active{transform:scale(.94)}
.mpcard{-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px)}
@keyframes mpshim{0%{background-position:100% 0}100%{background-position:0 0}}
@keyframes mpspin{to{transform:rotate(360deg)}}
@keyframes mppop{0%{transform:scale(0);opacity:0}70%{transform:scale(1.25)}100%{transform:scale(1);opacity:1}}
@keyframes mpdrop{0%{transform:translateY(-16px) rotate(-45deg) scale(.5);opacity:0}100%{transform:rotate(-45deg);opacity:1}}
@keyframes mppulse{0%{transform:scale(.8);opacity:.7}100%{transform:scale(1.9);opacity:0}}
@media (prefers-reduced-motion:no-preference){
.mpmd.entra{animation:mppop .5s cubic-bezier(.2,.9,.3,1.2) var(--d,0ms) both}
.mpmd.ind:before{content:'';position:absolute;inset:-2px;border-radius:50%;background:var(--c);animation:mppulse 2.2s ease-out infinite;z-index:-1}
.mpanim .mpin{animation:mpdrop .5s cubic-bezier(.2,.9,.3,1.3) both}
.mpin.pulse:before{content:'';position:absolute;inset:-3px;border-radius:50% 50% 50% 0;border:2px solid var(--c);animation:mppulse 2.2s ease-out infinite;pointer-events:none}
}
.mpmd{position:relative}
.mpbusca{position:absolute;left:12px;right:70px;top:12px;z-index:1002;display:flex;align-items:center;gap:6px;height:46px;padding:0 6px 0 14px;border-radius:16px;background:rgba(255,255,255,.86);-webkit-backdrop-filter:blur(14px) saturate(1.4);backdrop-filter:blur(14px) saturate(1.4);border:1px solid rgba(255,255,255,.7);box-shadow:0 8px 24px rgba(28,21,23,.16);box-sizing:border-box}
.mpbusca .lupa{color:#5F555A;display:grid;place-items:center}
.mpbusca input{flex:1;min-width:0;border:0;background:transparent;font:500 15px/1.2 var(--f);color:#1C1517;outline:none;padding:0;-webkit-appearance:none;appearance:none}
.mpbusca input::-webkit-search-cancel-button{display:none}
.mpbusca input::placeholder{color:#8A7F84}
.mpbusca:focus-within{background:#fff;box-shadow:0 0 0 2px #2563C9,0 8px 24px rgba(28,21,23,.16)}
.mpqx{width:32px;height:32px;border-radius:10px;border:0;background:rgba(28,21,23,.06);color:#3A3034;display:grid;place-items:center;cursor:pointer}
.mpqx[hidden]{display:none}
.mpres{position:absolute;left:12px;right:12px;top:64px;z-index:1003;max-height:calc(100% - 80px);overflow:auto;background:#fff;border-radius:18px;box-shadow:0 14px 36px rgba(28,21,23,.25);padding:6px;-webkit-overflow-scrolling:touch}
.mpres[hidden]{display:none}
.mpres-g{font-size:11.5px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:#8A7F84;padding:10px 10px 4px}
.mpres-i{display:flex;align-items:center;gap:10px;width:100%;border:0;background:none;text-align:left;padding:9px 10px;border-radius:12px;cursor:pointer;font:inherit;color:#1C1517}
.mpres-i:active,.mpres-i:hover{background:#F4F1F2}
.mpres-i i{flex:0 0 10px;height:10px;border-radius:50%;background:var(--c);box-sizing:border-box}
.mpres-i i.oco{background:#fff;border:2.5px solid var(--c)}
.mpres-i span{display:flex;flex-direction:column;min-width:0}
.mpres-i b{font-size:14.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mpres-i em{font-style:normal;font-size:12.5px;color:#7A6F73;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mpres-w{display:flex;align-items:center;gap:8px;font-size:13px;color:#7A6F73;padding:9px 10px}
.mpres-w i{width:14px;height:14px;border-radius:50%;border:2px solid rgba(28,21,23,.15);border-top-color:#C8102E;animation:mpspin .8s linear infinite}
.mpres-v{font-size:13.5px;color:#7A6F73;padding:14px 12px}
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
      <select class="mpsel" id="mpPer" aria-label="Visitas">${PERIODOS.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>
      <select class="mpsel" id="mpSeg" aria-label="Segmento"></select>
      <select class="mpsel" id="mpRel" aria-label="Filtro dos relatórios"></select>
    </div>
    <div class="mpwrap carregando" id="mpWrap">
      <div class="mpmini-load"><i></i>Carregando o mapa…</div>
      <div id="mpMap" role="region" aria-label="Mapa dos clientes"></div>
      <div class="mpcross" id="mpCross" hidden></div>
      <div class="mpbusca" id="mpBusca" role="search"><span class="lupa">${ic('search', 18)}</span><input id="mpQ" type="search" placeholder="Buscar comércio, cliente, CNPJ ou rua" autocomplete="off" autocapitalize="words" enterkeyhint="search" aria-label="Buscar no mapa"><button type="button" class="mpqx" id="mpQx" aria-label="Limpar busca" hidden>${ic('x', 16)}</button></div>
      <button type="button" class="mplupa" id="mpLupa" aria-label="Buscar comércio, cliente, CNPJ ou rua" title="Buscar">${ic('search', 20)}</button>
      <div class="mpres" id="mpRes" hidden></div>
      <div class="mpmsg" id="mpMsg" hidden></div>
      <div class="mpfab">
        <button type="button" class="nv" id="mpNovo" aria-label="Novo estabelecimento aqui" title="Novo estabelecimento">${ic('plus', 24)}</button>
        <button type="button" class="px" id="mpPx" aria-label="Prospector IA: buscar clientes nesta área" title="Prospector IA">${SVG(IC_EST, 22)}</button>
        <button type="button" id="mpCom" aria-label="Comércios da rua" title="Comércios da rua">${SVG(IC_LOJA, 22)}</button>
        <button type="button" id="mpBase" aria-label="Trocar o tipo de mapa" title="Tipo de mapa">${SVG(IC_CAM, 21)}</button>
        <button type="button" id="mpMe" aria-label="Perto de mim" title="Perto de mim">${ic('target', 22)}</button>
        <button type="button" id="mpAll" aria-label="Ver todos os pins" title="Ver todos">${ic('users', 21)}</button>
      </div>
      <div class="mpcard" id="mpCard" hidden></div>
      <button type="button" class="mpnovo" id="mpNovoPill">${ic('plus', 18)}Novo estabelecimento</button>
    </div>
    <div id="mpSem"></div>`;
  $m('mpPer').addEventListener('change', e => { MP.per = e.target.value; desenhar(); });
  $m('mpSeg').addEventListener('change', e => { MP.seg = e.target.value; desenhar(); });
  $m('mpRel').addEventListener('change', e => { MP.rel = e.target.value; MP.soIds = null; MP.sel = null; desenhar(); verTodos(true); });
  const q = $m('mpQ');
  $m('mpLupa').addEventListener('click', () => {
    if (MP.px.busy) MP.px.parar = true;
    MP.sel = null; MP.com.pick = null; MP.edit = null; MP.pxOpen = false; toqueFim();
    desenhar();
    const w = $m('mpWrap'); if (w) w.classList.remove('comcard');
    q.focus();
  });
  q.addEventListener('input', e => { BUS.fechado = false; buscaDigitou(e.target.value); });
  q.addEventListener('focus', () => { BUS.fechado = false; buscaRes(); });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); BUS.fechado = false; buscaDigitou(q.value, true); } else if (e.key === 'Escape') buscaFechar(true); });
  $m('mpQx').addEventListener('click', () => { buscaFechar(true); buscaRes(); });
  $m('mpNovoPill').addEventListener('click', () => novoIniciar(null, true));
  $m('mpNovo').addEventListener('click', () => { if (MP.novo) { MP.novo.m.setLatLng(MP.map.getCenter()); novoEndereco(); } else novoIniciar(null, true); });
  $m('mpMe').addEventListener('click', pertoDeMim);
  $m('mpAll').addEventListener('click', () => verTodos(true));
  $m('mpBase').addEventListener('click', trocarBase);
  $m('mpCom').addEventListener('click', comToggle);
  $m('mpPx').addEventListener('click', () => { if (MP.px.busy) { toast('O Prospector ainda está trabalhando nesta área'); return; } MP.pxOpen = !MP.pxOpen; if (MP.pxOpen) { fimAjuste(); MP.sel = null; } desenhar(); });
}

function msg(t) { const e = $m('mpMsg'); if (!e) return; e.hidden = !t; e.textContent = t || ''; }

function camada() {
  const L = window.L, b = BASES[MP.base];
  if (MP.tiles) MP.map.removeLayer(MP.tiles);
  MP.tiles = L.tileLayer(b[1], { detectRetina: false, ...b[2] }).addTo(MP.map);
  MP.tiles.bringToBack();
  const w = $m('mpWrap'); if (w) w.classList.toggle('elegante', MP.base === 'elegante');
  MP.tiles.once('load', () => { const x = $m('mpWrap'); if (x) x.classList.remove('carregando'); });
  setTimeout(() => { const x = $m('mpWrap'); if (x) x.classList.remove('carregando'); }, 6000);
  let falhas = 0;                 // se o mapa escolhido não carregar, volta sozinho para o elegante
  MP.tiles.on('tileerror', () => { if (++falhas === 6 && MP.base === 'limpo') { MP.base = 'elegante'; try { localStorage.setItem('vc-mapa-base2', 'elegante'); } catch (e) {} camada(); toast('O outro mapa não carregou. Voltei para o mapa elegante.'); } });
  rotulos();
}
function trocarBase() {
  if (!MP.map) return;
  MP.base = MP.base === 'elegante' ? 'ruas' : MP.base === 'ruas' ? 'limpo' : 'elegante';
  try { localStorage.setItem('vc-mapa-base2', MP.base); } catch (e) {}
  camada(); toast(BASES[MP.base][0]);
}
function rotulos() {            // nome dos comércios em cima dos pontos (o mapa de ruas já escreve os nomes a partir do zoom 18)
  const w = $m('mpWrap'); if (!w || !MP.map) return;
  const z = MP.map.getZoom();
  w.classList.toggle('mplbl', MP.base === 'limpo' ? z >= 17 : z === 17);
}

async function iniciarMapa() {
  if (MP.map) return true;
  try { await lib(); } catch (e) { msg('Não consegui carregar o mapa. Confira a internet e abra de novo.'); return false; }
  const L = window.L;
  if (!$m('mpMap') || MP.map) return !!MP.map;
  MP.map = L.map('mpMap', { zoomControl: false, attributionControl: true, maxZoom: 20 }).setView([CENTRO.lat, CENTRO.lng], 13);
  camada();
  L.control.zoom({ position: 'bottomleft' }).addTo(MP.map);
  MP.map.attributionControl.setPrefix(false);
  MP.cl = L.markerClusterGroup ? L.markerClusterGroup({
    showCoverageOnHover: false, maxClusterRadius: 42, disableClusteringAtZoom: 16, spiderfyOnMaxZoom: true,
    iconCreateFunction: c => L.divIcon({ html: `<div class="mclu">${c.getChildCount()}</div>`, className: 'mpicon', iconSize: [40, 40] })
  }) : L.layerGroup();
  MP.cl.addTo(MP.map);
  MP.com.layer = L.layerGroup().addTo(MP.map);
  MP.map.on('click', e => {
    if ($m('mpRes') && !$m('mpRes').hidden) { buscaFechar(false); return; }
    if (MP.fix) { MP.fix.m.setLatLng(e.latlng); return; }
    if (MP.novo) { MP.novo.m.setLatLng(e.latlng); novoEndereco(); return; }
    if (MP.pxOpen) return;
    if (MP.toque) { toqueFim(); cartao(); return; }
    if (MP.sel) { MP.sel = null; MP.com.pick = null; desenhar(); return; }
    toqueIniciar(e.latlng);        /* toque no mapa vazio: oferece criar um estabelecimento ali */
  });
  MP.map.on('contextmenu', e => { if (MP.fix) return; if (MP.novo) { MP.novo.m.setLatLng(e.latlng); novoEndereco(); return; } novoIniciar(e.latlng, false); });   /* toque longo: novo estabelecimento ali */
  MP.map.on('zoomend', rotulos);
  MP.map.on('moveend', () => { if (MP.com.on) { clearTimeout(MP.com.t); MP.com.t = setTimeout(comBuscar, 700); } });
  msg('');
  return true;
}

function pinIcon(cat, txt, o) {
  o = o || {};
  const s = o.sel ? 40 : 30, a = o.sel ? [20, 48] : [15, 36];
  const cls = ['mpin', o.ap && 'ap', o.sel && 'sel', cat === 'sug' && 'sug', o.alto && 'alto', cat === 'perd' && 'gelo', cat === 'ind' && 'pulse'].filter(Boolean).join(' ');
  return window.L.divIcon({
    html: `<div class="${cls}" style="--c:${COR[cat]}"><b>${esc(txt)}</b>${o.vis ? '<em>✓</em>' : ''}</div>`,
    className: 'mpicon', iconSize: [s, s], iconAnchor: a
  });
}

/* ---------- TPV estimado ---------- */
function tpvNum(s) {
  if (typeof s === 'number') return s;
  const t = String(s || '').toLowerCase().replace(/r\$\s*/g, '');
  const m = t.match(/(\d{1,3}(?:\.\d{3})+|\d+(?:,\d+)?)/); if (!m) return 0;
  let n = +m[1].replace(/\./g, '').replace(',', '.');
  if (/mil|k\b/.test(t) && n < 1000) n *= 1000;
  if (/milh|mi\b/.test(t) && n < 1000) n *= 1e6;
  return Math.round(n);
}
const tpvCurto = n => !n ? '★' : n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '').replace('.', ',') + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : '★';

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
  if (!noPeriodo(x.vi)) return false;
  if (MP.soIds && !MP.soIds.ids.has(x.l.id)) return false;
  if (!relPassa(x.l)) return false;
  return true;
}
function sugs() {             // sugestões que ainda não viraram cliente
  const cart = new Set((state.leads || []).map(l => dig(l.cnpj)).filter(d => d.length === 14));
  let mud = false;
  MP.sug.forEach((x, d) => {
    if (cart.has(d) || MP.desc.has(d)) { MP.sug.delete(d); mud = true; }
    else if (x.ind && x.ind.ate < today()) { delete x.ind; mud = true; }      // indicação vencida vira sugestão comum
  });
  if (mud) saveSug();
  return [...MP.sug.values()].filter(x => !MP.seg || !x.seg || x.seg === MP.seg);
}

function desenhar() {
  if (!MP.built) return;
  const { R, sem } = lista(), todos = [...R, ...sem], S = sugs();
  const SI = S.filter(indAtiva), SC = S.filter(x => !indAtiva(x));
  const cnt = k => todos.filter(x => x.cat === k && (!MP.seg || x.l.segmento === MP.seg) && noPeriodo(x.vi)).length + (k === 'sug' ? SC.length : k === 'ind' ? SI.length : 0);
  $m('mpCats').innerHTML = CATS.map(([k, n, c]) => `<button type="button" class="chip mpchip${k === 'sug' ? ' sug' : ''}" data-mpcat="${k}" aria-pressed="${!!MP.on[k]}" style="--c:${c}"><i></i>${n} <span class="n">${cnt(k)}</span></button>`).join('');
  const segs = [...new Set((state.leads || []).map(l => l.segmento).concat(S.map(x => x.seg)).filter(Boolean))].map(k => [k, segName(k) || k]).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  if (MP.seg && !segs.some(s => s[0] === MP.seg)) MP.seg = '';
  $m('mpSeg').innerHTML = `<option value="">Todos os segmentos</option>` + segs.map(([k, n]) => `<option value="${esc(k)}" ${k === MP.seg ? 'selected' : ''}>${esc(n)}</option>`).join('');
  $m('mpPer').value = MP.per;
  const RO = relOpcoes();
  if (MP.rel && !RO.A.some(a => 'a:' + a[0] === MP.rel) && !RO.Mo.some(m => 'm:' + m[0] === MP.rel)) MP.rel = '';
  $m('mpRel').innerHTML = `<option value="">Relatórios: todos</option>` + (RO.A.length ? `<optgroup label="Maquininha que usa hoje">${RO.A.map(([a, n]) => `<option value="a:${esc(a)}" ${MP.rel === 'a:' + a ? 'selected' : ''}>Usa ${esc(a)} (${n})</option>`).join('')}</optgroup>` : '')
    + (RO.Mo.length ? `<optgroup label="Motivo / objeção">${RO.Mo.map(([k, n, c]) => `<option value="m:${k}" ${MP.rel === 'm:' + k ? 'selected' : ''}>${esc(n)} (${c})</option>`).join('')}</optgroup>` : '');
  $m('mpRel').hidden = !RO.A.length && !RO.Mo.length && !MP.rel;
  if (MP.soIds) $m('mpCats').insertAdjacentHTML('afterbegin', `<button type="button" class="chip mpchip" data-mpsoids aria-pressed="true" style="--c:#7C3AED">${ic('x', 14)}${esc(MP.soIds.titulo)}</button>`);
  const cross = $m('mpCross'); if (cross) cross.hidden = !MP.pxOpen || MP.px.busy;
  const bp = $m('mpPx'); if (bp) bp.classList.toggle('on', MP.pxOpen || MP.px.busy);
  const bc = $m('mpCom'); if (bc) bc.classList.toggle('on', MP.com.on);

  const V = R.filter(x => passa(x) && !(MP.fix && MP.fix.id === x.l.id)), SS = sem.filter(passa);
  const SV = MP.rel || MP.soIds ? [] : [...(MP.on.sug ? SC : []), ...(MP.on.ind ? SI : [])].filter(x => x.p);
  MP.sem = SS;
  const loc = S.filter(x => !x.p && x.geo !== 'miss').length;
  $m('mpCount').textContent = `${V.length + SV.length} no mapa${SS.length ? ` · ${SS.length} sem ponto` : ''}${loc ? ` · ${loc} localizando` : ''}`;
  semLocal();
  if (!MP.map) return;

  const L = window.L;
  MP.cl.clearLayers(); MP.pts = new Map();
  if (MP.sel && !String(MP.sel).startsWith('c:') && !V.some(x => x.l.id === MP.sel) && !SV.some(x => 's:' + x.d === MP.sel) && !(MP.fix && MP.fix.id === MP.sel)) MP.sel = null;
  const mk = V.map(x => {
    const ap = x.p.q === 'endereco' || x.p.q === 'bairro', sel = MP.sel === x.l.id;
    const txt = x.cat === 'perd' ? GELO : x.cat === 'ind' && +x.l.tpv ? tpvCurto(+x.l.tpv) : initials(x.l.nome);
    const m = L.marker([x.p.lat, x.p.lng], {
      icon: pinIcon(x.cat, txt, { ap, sel, vis: !!x.vi.last && x.cat !== 'perd' }), title: x.l.nome, keyboard: true,
      zIndexOffset: sel ? 1000 : x.cat === 'ind' ? 300 : 0, riseOnHover: true
    });
    m.on('click', () => selecionar(x.l.id));
    MP.pts.set(x.l.id, { m, x });
    return m;
  });
  SV.forEach(s => {
    const id = 's:' + s.d, sel = MP.sel === id, n = s.ia && s.ia.tpvMin, cat = indAtiva(s) ? 'ind' : 'sug';
    const m = L.marker([s.p.lat, s.p.lng], {
      icon: pinIcon(cat, tpvCurto(n), { sel, ap: s.p.q === 'rua' || s.p.q === 'aprox', alto: cat === 'sug' && s.ia && s.ia.nivel === 'alto' }), title: nomeJ(s.j), keyboard: true,
      zIndexOffset: sel ? 1000 : cat === 'ind' ? 300 : 200, riseOnHover: true
    });
    m.on('click', () => selecionar(id));
    MP.pts.set(id, { m, x: { s, p: s.p, sug: true } });
    mk.push(m);
  });
  if (MP.cl.addLayers) MP.cl.addLayers(mk); else mk.forEach(m => MP.cl.addLayer(m));
  if (!MP.fitted) {
    MP.fitted = true; verTodos(false);
    const w = $m('mpWrap'); if (w && mk.length) { w.classList.add('mpanim'); setTimeout(() => w.classList.remove('mpanim'), 1400); }
  }
  comDesenhar();
  cartao();
}

function verTodos(anim) {
  if (!MP.map) return;
  const P = [...MP.pts.values()].map(v => [v.x.p.lat, v.x.p.lng]);
  if (!P.length) { MP.map.setView([CENTRO.lat, CENTRO.lng], 13, { animate: anim }); if (anim) toast('Nenhum pin com esses filtros'); return; }
  if (P.length === 1) { MP.map.setView(P[0], 16, { animate: anim }); return; }
  MP.map.fitBounds(window.L.latLngBounds(P), { padding: [36, 36], maxZoom: 16, animate: anim });
}

function centrar(p) {
  if (!p || !MP.map) return;
  const z = Math.max(MP.map.getZoom(), 17), pt = MP.map.project([p.lat, p.lng], z);
  MP.map.setView(MP.map.unproject(pt.add([0, 110]), z), z, { animate: true });   // pin acima do cartão
}
function selecionar(id) {
  if (MP.fix || MP.novo) return;
  toqueFim();
  MP.pxOpen = false; MP.com.pick = null;
  if (MP.sel !== id) MP.edit = null;
  MP.sel = id; desenhar();
  const v = MP.pts.get(id);
  if (v) centrar(v.x.p);
}

/* ---------- cartões ---------- */
const rota = p => 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(p.lat + ',' + p.lng);
const nomeJ = j => tcase(j.nome_fantasia || j.razao_social || '');
function cartao() {
  const el = $m('mpCard'); if (!el) return;
  if ($m('mpPxTermo')) {          // guarda o que já foi digitado no painel do Prospector antes de redesenhar
    MP.px.termo = $m('mpPxTermo').value; MP.px.seg = ($m('mpPxSeg') || {}).value || MP.px.seg;
    MP.px.tel = !!($m('mpPxTel') || {}).checked; MP.px.novas = !!($m('mpPxNovas') || {}).checked;
  }
  const comCard = v => { const w = el.parentElement; if (w) w.classList.toggle('comcard', v); };
  const show = (h, modo) => { el.hidden = false; el.innerHTML = h; el.dataset.modo = modo || ''; pilula(false); comCard(modo !== 'novo' && modo !== 'fix'); };
  const pilula = v => { const b = $m('mpNovoPill'); if (b) b.hidden = !v; };
  if (MP.novo) {                  // formulário do novo estabelecimento: não redesenha para não apagar o que foi digitado
    if (el.dataset.modo !== 'novo' || el.hidden) show(cartaoNovo(), 'novo');
    novoEndTxt();
    return;
  }
  if (MP.fix) {
    const l = find(MP.fix.id);
    return show(`<div class="mph" style="--c:var(--ink)"><span class="mpdot"></span><div class="main"><b>Ajustar ponto${l ? ': ' + esc(l.nome) : ''}</b><span>Arraste o pin ou toque no mapa no lugar certo</span></div><button type="button" class="mpx" data-mpfixno aria-label="Cancelar">${ic('x', 18)}</button></div>
      <div class="mpsub">Esse ponto fica salvo no cadastro e passa a valer para o mapa, as rotas e o Roteirista.</div>
      <div class="mpacts"><button type="button" class="btn sm primary" data-mpfixok>${ic('done', 16)}Salvar ponto</button><button type="button" class="btn sm" data-mpfixgps>${ic('target', 16)}Estou aqui</button><button type="button" class="btn sm" data-mpfixno>Cancelar</button></div>`, 'fix');
  }
  if (MP.pxOpen) return show(cartaoPx());
  if (MP.toque && !MP.sel) return show(`<div class="mph" style="--c:#7C3AED"><span class="mpdot"></span><div class="main"><b>Novo estabelecimento aqui?</b><span>Toque em outro lugar do mapa para mudar o ponto</span></div><button type="button" class="mpx" data-mptoque="nao" aria-label="Cancelar">${ic('x', 18)}</button></div>
    <div class="mpacts"><button type="button" class="btn sm primary" data-mptoque="sim">${ic('plus', 16)}Criar aqui</button><button type="button" class="btn sm" data-mptoque="nao">Cancelar</button></div>`);
  if (MP.sel && String(MP.sel).startsWith('c:')) { const c = MP.com.items.get(MP.sel.slice(2)); if (c) return show(cartaoCom(c)); MP.sel = null; }
  const v = MP.sel && MP.pts.get(MP.sel);
  if (!v) { el.hidden = true; el.innerHTML = ''; el.dataset.modo = ''; pilula(true); comCard(false); MP.edit = null; return; }
  if (v.x.sug) return show(cartaoSug(v.x.s));
  const { l, vi, cat, p } = v.x;
  if (MP.tabId !== l.id) { MP.tabId = l.id; MP.tab = 'resumo'; }
  const r = relDe(l), nd = (l.dores || []).length;
  if (MP.edit === l.id && el.dataset.modo === 'edit:' + l.id && !el.hidden) return;   // editando: não apaga o que foi digitado
  const resp = (l.contato || '').trim() || (l.decisor || '').trim() || String(l.socios || '').split('\n')[0].split(' — ')[0].trim();
  const usa = (l.adquirente || '').trim() || (r && r.adq) || '', conc = (l.concorrente || '').trim();
  const status = cat === 'fech' || cat === 'perd' || cat === 'ind' ? UM[cat] : UM[cat] + ' · ' + stageName(l.etapa);
  const tel = dig(l.telefone), wa = waUrl(l), cri = +l.criado ? new Date(+l.criado).toLocaleDateString('pt-BR') : '';
  const ed = MP.edit === l.id;
  let h = `<div class="mph mphead" style="--c:${COR[cat]}"><span class="mpdot"></span><div class="main">
      <b class="mpnome">${esc(l.nome)}</b>
      <span class="mpcnpj">${dig(l.cnpj) ? 'CNPJ ' + esc(l.cnpj) : 'Sem CNPJ'}</span>
      <span class="mpcri">${cri ? 'Lead criado em ' + cri : 'Data de criação não registrada'}</span>
    </div>
    <button type="button" class="mpx mped${ed ? ' on' : ''}" data-mped="${esc(l.id)}" aria-label="${ed ? 'Cancelar edição' : 'Editar dados'}" title="Editar">${ic('edit', 16)}</button>
    <button type="button" class="mpx" data-mpclose aria-label="Fechar">${ic('x', 18)}</button></div>`;
  if (ed) return show(h + formEdit(l), 'edit:' + l.id);
  h += `<div class="mpinfo">
      <button type="button" data-mped="${esc(l.id)}"><small>TPV</small><strong>${+l.tpv ? real(+l.tpv) + '/mês' : '—'}</strong></button>
      <button type="button" data-mped="${esc(l.id)}"><small>Contato</small><strong>${resp ? esc(resp) : '—'}</strong>${tel ? `<em>${esc(fmtTel(tel))}</em>` : ''}</button>
    </div>
    ${usa || conc ? `<div class="mpline">${usa ? `Usa hoje <b>${esc(usa)}</b>` : ''}${usa && conc ? '<i></i>' : ''}${conc ? `Concorrente <b>${esc(conc)}</b>` : ''}</div>` : ''}
    <div class="mpzap">${wa ? `<a class="btn sm mpwa" href="${wa}" target="_blank" rel="noopener">${ic('chat', 17)}WhatsApp</a><a class="btn sm" href="tel:${tel}">${SVG(IC_TEL, 16)}Ligar</a>`
      : `<button type="button" class="btn sm" data-mped="${esc(l.id)}">${ic('plus', 16)}Adicionar WhatsApp</button>`}</div>
    <div class="mpstatus" style="--c:${COR[cat]}"><i></i>${esc(status)}${l.bairro ? ' · ' + esc(l.bairro) : ''}</div>
    <div class="seg mptabs" role="tablist">${[['resumo', 'Resumo'], ['proposta', 'Proposta'], ['dores', 'Dores' + (nd ? ' (' + nd + ')' : '')]].map(([k, n]) => `<button type="button" role="tab" data-mptab="${k}" aria-pressed="${MP.tab === k}">${n}</button>`).join('')}</div>`;
  if (MP.tab === 'proposta') h += abaProposta(l);
  else if (MP.tab === 'dores') h += abaDores(l, r);
  else h += abaResumo(l, vi, cat, p, r);
  show(h);
}
const numBR = x => {
  x = String(x || '').toLowerCase().trim(); if (!x) return 0;
  const mil = /mil|\dk\b/.test(x); let n = x.replace(/[^\d,.]/g, '');
  n = /,\d{1,2}$/.test(n) ? n.replace(/\./g, '').replace(',', '.') : n.replace(/[.,]/g, '');
  const v = parseFloat(n) || 0; return Math.round(mil ? v * 1000 : v);
};
function formEdit(l) {
  const lista = k => { try { return listOf(k); } catch (e) { return []; } };
  const cmp = (k, rot, val, extra) => `<label class="${extra && extra.full ? 'full' : ''}"><small>${rot}</small><input data-mpe="${k}" value="${esc(val || '')}"${extra && extra.a ? ' ' + extra.a : ''}></label>`;
  return `<div class="mpedit">
      ${cmp('nome', 'Nome da empresa', l.nome, { full: 1, a: 'autocapitalize="words"' })}
      ${cmp('cnpj', 'CNPJ', l.cnpj, { full: 1, a: 'inputmode="numeric" placeholder="00.000.000/0000-00"' })}
      ${cmp('contato', 'Contato', (l.contato || l.decisor || '').trim(), { a: 'autocapitalize="words" placeholder="Nome"' })}
      ${cmp('telefone', 'WhatsApp', l.telefone, { a: 'type="tel" inputmode="tel" placeholder="(83) 9 0000-0000"' })}
      ${cmp('tpv', 'TPV por mês (R$)', +l.tpv ? (+l.tpv).toLocaleString('pt-BR') : '', { full: 1, a: 'inputmode="decimal" placeholder="Ex.: 50.000"' })}
      ${cmp('adquirente', 'Usa hoje', l.adquirente, { a: 'list="mpAdqL" placeholder="Ex.: Stone"' })}
      ${cmp('concorrente', 'Concorrente', l.concorrente, { a: 'list="mpConcL" placeholder="Ex.: Rede"' })}
      <datalist id="mpAdqL">${lista('adq').map(x => `<option value="${esc(x)}">`).join('')}</datalist>
      <datalist id="mpConcL">${lista('conc').map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    </div>
    <div class="mpacts"><button type="button" class="btn sm primary" data-mpedok="${esc(l.id)}">${ic('done', 16)}Salvar</button><button type="button" class="btn sm" data-mped="${esc(l.id)}">Cancelar</button></div>`;
}
function edSalvar(id) {
  const el = $m('mpCard'), v = k => ((el && el.querySelector(`[data-mpe="${k}"]`)) || {}).value || '';
  const nome = v('nome').trim(), c = dig(v('cnpj')), t = dig(v('telefone'));
  if (!nome) { toast('Coloque o nome da empresa'); return; }
  if (c && !cnpjOk(c)) { toast('CNPJ inválido. Confira os números.'); return; }
  if (t && t.length < 10) { toast('Coloque o WhatsApp com DDD'); return; }
  const contato = v('contato').trim(), tpv = numBR(v('tpv')), adq = v('adquirente').trim(), conc = v('concorrente').trim();
  MP.edit = null;
  patchLead(id, u => {
    u.nome = nome; u.cnpj = c ? cnpjMask(c) : ''; u.telefone = t ? fmtTel(t) : ''; u.tpv = tpv;
    if (contato !== (u.contato || u.decisor || '').trim()) u.contato = contato;
    u.adquirente = adq; u.concorrente = conc;
    return u;
  }, 'Dados atualizados');
  cartao();
}
function abaResumo(l, vi, cat, p, r) {
  const lc = MP.lc && MP.lc.id === l.id ? MP.lc : null;
  const vis = vi.last ? `✓ Última visita: ${fmtDate(vi.last)}${vi.n > 1 ? ` · ${vi.n} visitas` : ''}` : 'Ainda sem visita';
  const prox = l.proxData && isOpen(l) ? ` · Próximo contato: ${fmtDate(l.proxData)}${l.proxHora ? ' ' + esc(l.proxHora) : ''}` : '';
  const ap = p.q === 'endereco' ? 'pelo endereço' : p.q === 'bairro' ? 'pelo centro do bairro' : '';
  let rel = '';
  if (r && (r.motivos.length || r.taxa || r.resumo)) {
    const it = [...r.motivos.map(m => '<b>' + esc(MOTN[m]) + '</b>'), r.taxa ? esc(r.taxa) : ''].filter(Boolean).join(' · ');
    rel = `<div class="mprel">${ic('edit', 14)}<span><b>Do relatório:</b> ${it}${r.resumo ? (it ? '<br>' : '') + esc(r.resumo) : ''}</span></div>`;
  }
  let cn = '';
  if (lc && lc.busy) cn = `<div class="thinking"><i></i>Procurando ${esc(l.nome)} na base da Receita…</div>`;
  else if (lc && lc.list) cn = `<div class="mpsub"><b>É alguma destas empresas?</b></div><div class="mpopt">${lc.list.map((x, i) => `<button type="button" data-mplcpick="${i}"><b>${esc(nomeJ(x.j))}</b><span>${esc(ppAddr(x.j))} · CNPJ ${cnpjMask(x.d)}</span></button>`).join('')}</div>`;
  else if (lc && lc.none) cn = `<div class="mpwarn">Não achei "${esc(l.nome)}" na base da Receita. Pode estar com outro nome lá, ou ser informal. Dá para pôr o CNPJ na ficha.</div>`;
  const sub = [segName(l.segmento), street(l)].filter(Boolean).map(esc).join(' · ');
  return `${sub ? `<div class="mpsub">${sub}</div>` : ''}
    <div class="mpsub">${vis}${prox}</div>
    ${cat === 'ind' ? `<div class="mpsub" style="color:${COR.ind}"><b>◆ Indicado pelo Prospector IA</b>${l.proxData ? ' · visita na agenda ' + quandoTxt(l.proxData) : ''}</div>` : ''}
    ${cat === 'perd' && l.motivoPerda ? `<div class="mpsub">Motivo da perda: <b>${esc(l.motivoPerda)}</b></div>` : ''}
    ${rel}
    ${p.q === 'visita' ? `<div class="mpsub">Ponto do GPS do check-in.</div>` : ''}
    ${ap ? `<div class="mpwarn">Ponto aproximado (${ap}). Toque em Ajustar ponto quando estiver no cliente.</div>` : ''}
    ${cn}
    <div class="mpacts">
      <button type="button" class="btn sm primary" data-open="${esc(l.id)}">Abrir ficha</button>
      ${isOpen(l) ? `<button type="button" class="btn sm" data-checkin="${esc(l.id)}">${ic('pin', 16)}Check-in</button>` : ''}
      <a class="btn sm" href="${rota(p)}" target="_blank" rel="noopener">${ic('route', 16)}Como chegar</a>
      ${!dig(l.cnpj) && !(lc && (lc.busy || lc.list)) ? `<button type="button" class="btn sm" data-mplcnpj="${esc(l.id)}">${SVG(IC_EST, 16)}Achar CNPJ</button>` : ''}
      ${r && r.adq && !(l.adquirente || '').trim() ? `<button type="button" class="btn sm" data-mpreladq="${esc(l.id)}">Salvar "${esc(r.adq)}" na ficha</button>` : ''}
      <button type="button" class="btn sm" data-mpfix="${esc(l.id)}">${ic('edit', 16)}Ajustar ponto</button>
    </div>`;
}
function abaProposta(l) {
  let h = '';
  const D = l.propMapa, R = D ? pzConta(D) : null;
  if (R && Object.keys(R.C).length) {
    const ord = Object.keys(R.C).sort((a, b) => R.C[a].total - R.C[b].total);
    h += `<div class="mppl">${ord.map((k, i) => `<div class="${i === 0 && ord.length > 1 ? 'best' : ''}"><span>${esc(R.N[k])}</span><b>${pct(R.C[k].p)}</b><em>${real(R.C[k].total)}/mês</em></div>`).join('')}</div>`;
    if (R.ecoHoje != null) h += R.ecoHoje > 0 ? `<div class="eco">Economia contra hoje: ${real(R.ecoHoje)} por mês · ${real(R.ecoHoje * 12)} por ano</div>` : `<div class="eco neg">A nossa fica ${real(-R.ecoHoje)} por mês mais cara que a de hoje</div>`;
    if (R.ecoConc != null) h += R.ecoConc > 0 ? `<div class="eco">Contra ${esc(D.conc.nome || 'o concorrente')}: ${real(R.ecoConc)} por mês a menos</div>` : `<div class="eco neg">${esc(D.conc.nome || 'O concorrente')} fica ${real(-R.ecoConc)} por mês mais barato</div>`;
    h += `<div class="mpsub">Salva em ${new Date(D.ts || Date.now()).toLocaleDateString('pt-BR')}${R.tpv ? ' · TPV ' + real(R.tpv) + '/mês' : ''}</div>`;
  } else h += `<div class="mpsub">Ainda sem proposta. Monte a comparação: a taxa que ele paga hoje, a proposta do concorrente e a nossa, com o cálculo em reais.</div>`;
  if (l.proposta && l.proposta.ia && l.proposta.ia.titulo) h += `<div class="mprel">${ic('spark', 14)}<span><b>Proposta com IA (${new Date(l.proposta.ts || Date.now()).toLocaleDateString('pt-BR')}):</b> ${esc(l.proposta.ia.titulo)}</span></div>`;
  const tem = !!(D || l.proposta);
  h += `<div class="mpacts"><button type="button" class="btn sm${tem ? '' : ' primary'}" data-mppz="${esc(l.id)}">${D ? ic('edit', 16) + 'Editar comparação' : ic('plus', 16) + 'Montar proposta'}</button>
    ${tem ? `<button type="button" class="btn sm primary" data-mppzl="show:${esc(l.id)}">Apresentar</button>` : ''}
    <button type="button" class="btn sm" data-mppzl="ia:${esc(l.id)}">${ic('spark', 16)}Proposta com IA</button>
    ${D ? `<button type="button" class="btn sm" data-mppzl="copy:${esc(l.id)}">Copiar resumo</button>` : ''}</div>`;
  return h;
}
const MOT_DOR = { rav: 'prazo', taxa: 'taxa', aluguel: 'aluguel', suporte: 'suporte' };
function abaDores(l, r) {
  const sel = new Set(l.dores || []), sug = new Set((r ? r.motivos : []).map(m => MOT_DOR[m]).filter(k => k && !sel.has(k)));
  const o = ofertaGN(l.propMapa ? l.propMapa.our : {}, +l.tpv || 0);
  let h = `<div class="mpsub">Marque o que pesa para esse cliente. As dores entram na proposta com IA e na apresentação.</div>
    <div class="mpdores">${PZ_DORES.map(([k, n]) => `<button type="button" class="chip mpdor${sug.has(k) ? ' sug' : ''}" data-mpdor="${k}" aria-pressed="${sel.has(k)}">${esc(n)}</button>`).join('')}</div>`;
  if (sug.size) h += `<div class="mpsub" style="font-size:12px">As tracejadas apareceram no que você escreveu nos relatórios. Toque para confirmar.</div>`;
  const S = PZ_DORES.filter(([k]) => sel.has(k) && PZ_SOL[k]);
  if (S.length) h += `<div class="mpsols">${S.map(([k, n]) => { const s = PZ_SOL[k](o); return `<div><small>${esc(n)}</small><b>${esc(s[0])}</b><span>${esc(s[1])}</span><em>${esc(s[2])}</em></div>`; }).join('')}</div>`;
  h += `<div class="mpform"><textarea data-mpdorobs="${esc(l.id)}" rows="2" placeholder="Outras dores ou observações (ex.: quer receber no mesmo dia, sócio decide)">${esc(l.doresObs || '')}</textarea></div>
    <div class="mpacts"><button type="button" class="btn sm primary" data-mppzl="ia:${esc(l.id)}">${ic('spark', 16)}Proposta com IA com essas dores</button></div>`;
  return h;
}

/* painel do Prospector IA */
function segOpcoes(sel) {
  const ks = Object.keys(typeof PX_SEG === 'object' ? PX_SEG : {}).map(k => [k, segName(k) || tcase(k)]).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  return `<option value="geral">Comércio em geral (todos os segmentos)</option>` + ks.map(([k, n]) => `<option value="${esc(k)}" ${k === sel ? 'selected' : ''}>${esc(n)}</option>`).join('');
}
function pxRaio() {
  if (MP.px.raio == null) { let v = 0; try { v = +localStorage.getItem('vc-px-raio') || 0; } catch (e) {} MP.px.raio = [0, 1, 2, 3, 5].includes(v) ? v : 0; }
  return MP.px.raio;
}
/* bairros dentro do raio: pontos em volta do centro (OpenStreetMap) + bairros da carteira que caem no círculo */
async function bairrosNoRaio(centro, km, cidade, passo) {
  const B = new Map(), add = (b, d) => { b = (b || '').trim(); if (b && (!B.has(b) || B.get(b) > d)) B.set(b, d); };
  const Cn = centros(), cid = nrm(cidade);
  for (const k in Cn) { const [b, c] = k.slice(2).split('|'); const d = hav(centro, Cn[k]); if (c === cid && d <= km) add(tcase(b), d); }
  const P = [], cos = Math.cos(centro.lat * Math.PI / 180);
  const anel = (r, n, gir) => { for (let i = 0; i < n; i++) { const a = (i / n + gir) * Math.PI * 2; P.push({ lat: centro.lat + Math.sin(a) * r / 111, lng: centro.lng + Math.cos(a) * r / (111 * cos), d: r }); } };
  if (km >= 2) anel(km / 2, 6, 0.08);
  anel(km, km >= 3 ? 10 : 8, 0);
  for (let i = 0; i < P.length; i++) {
    if (MP.px.parar) break;
    passo(`Vendo os bairros até ${km} km daqui (${i + 1}/${P.length})…`);
    const k = 'rv:' + P[i].lat.toFixed(3) + ',' + P[i].lng.toFixed(3);
    let o = GC[k];
    if (!o) { o = await ondeFica(P[i]); if (o) { GC[k] = { bairro: o.bairro, cidade: o.cidade }; saveGC(); } }
    if (o && o.bairro && (!o.cidade || nrm(o.cidade) === cid)) add(o.bairro, P[i].d);
  }
  return [...B.entries()].sort((a, b) => a[1] - b[1]).map(e => e[0]).slice(0, 14);
}
function cartaoPx() {
  const n = MP.sug.size, cf = icfg();
  const head = `<div class="mph" style="--c:#2563C9"><span class="mpdot sug"></span><div class="main"><b>Prospector IA nesta área</b><span>Busca em volta do círculo azul, no centro do mapa</span></div><button type="button" class="mpx" data-mppxno aria-label="Fechar">${ic('x', 18)}</button></div>`;
  if (MP.px.busy) return head + `<div class="thinking"><i></i>${esc(MP.px.passo || 'Trabalhando…')}</div><div class="mpacts"><button type="button" class="btn sm" data-mppxstop>Parar</button></div>`;
  let h = head;
  if (MP.px.err) h += `<div class="mpwarn">${esc(MP.px.err)}</div>`;
  h += `<div class="mpsub">Mova o mapa até a rua ou o bairro. O Prospector pega as empresas ativas da Receita mais perto dali, coloca os pins ★ e estima TPV, ramo, contato e a mensagem.</div>
    <div class="mpform">
      <select id="mpPxSeg" aria-label="Segmento">${segOpcoes(MP.px.seg || MP.seg)}</select>
      <input type="text" id="mpPxTermo" placeholder="ou escreva: oficina, ótica, açaí…" value="${esc(MP.px.termo || '')}" autocomplete="off">
      <select id="mpPxRaio" aria-label="Distância da busca">${[[0, 'Só o bairro do centro do mapa'], [1, 'Até 1 km em volta'], [2, 'Até 2 km em volta'], [3, 'Até 3 km em volta'], [5, 'Até 5 km em volta']].map(([v, t]) => `<option value="${v}" ${pxRaio() === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <label class="k"><input type="checkbox" id="mpPxTel" ${MP.px.tel !== false ? 'checked' : ''}>Só com telefone</label>
      <label class="k"><input type="checkbox" id="mpPxNovas" ${MP.px.novas ? 'checked' : ''}>Abertas nos últimos 12 meses</label>
    </div>
    <div class="mpacts"><button type="button" class="btn sm primary" data-mppxgo>${SVG(IC_EST, 16)}${MP.px.err ? 'Tentar de novo' : 'Buscar nesta área'}</button><button type="button" class="btn sm" data-mppxno>Cancelar</button>
    ${n ? `<button type="button" class="btn sm" data-mpclr>Limpar sugestões (${n})</button>` : ''}</div>
    ${planoHtml(true)}
    <div class="mpsec"><b style="color:${COR.ind}">◆ Leads novos automáticos (Prospector IA)</b>
      <span>O Prospector escolhe sozinho as empresas perto do seu roteiro e dos bairros da sua carteira, estima o TPV e já cria o lead para você. O pin fica roxo ◆ (lead novo) até a primeira visita.</span>
      <div class="mpform">
        <select id="mpIndFreq" aria-label="Quando gerar"><option value="dia" ${cf.freq === 'dia' ? 'selected' : ''}>Todo dia útil (ao abrir o app)</option><option value="2dias" ${cf.freq === '2dias' ? 'selected' : ''}>A cada 2 dias úteis</option><option value="semana" ${cf.freq === 'semana' ? 'selected' : ''}>Uma vez por semana (segunda)</option><option value="off" ${cf.freq === 'off' ? 'selected' : ''}>Desligado</option></select>
        <select id="mpIndN" aria-label="Quantas indicações">${[5, 10, 15, 20].map(k => `<option value="${k}" ${cf.n === k ? 'selected' : ''}>${k} leads ${cf.freq === 'semana' ? 'por semana' : cf.freq === '2dias' ? 'a cada 2 dias' : 'por dia'}</option>`).join('')}</select>
        <select id="mpIndTpv" aria-label="TPV mínimo">${[0, 30000, 50000, 60000, 80000, 100000, 150000].map(v => `<option value="${v}" ${cf.tpvMin === v ? 'selected' : ''}>${v ? 'Só com TPV estimado a partir de ' + TPVF(v) : 'Qualquer TPV (os melhores primeiro)'}</option>`).join('')}</select>
        <label class="k"><input type="checkbox" id="mpIndLead" ${cf.lead ? 'checked' : ''}>Criar o lead na carteira automaticamente</label>
        <label class="k"><input type="checkbox" id="mpIndAg" ${cf.agenda ? 'checked' : ''}>Mandar direto para a agenda como visita</label>
      </div>
      ${MP.ind.busy ? `<div class="thinking"><i></i>${esc(MP.ind.msg)}</div>` : `<div class="mpacts"><button type="button" class="btn sm" data-mpindgo>${SVG(IC_EST, 16)}Gerar leads agora</button></div>`}
      ${MP.ind.err ? `<div class="mpwarn">${esc(MP.ind.err)}</div>` : ''}
    </div>`;
  return h;
}

/* cartão da sugestão ★ ou da indicação ◆ */
function cartaoSug(x) {
  const j = x.j, a = x.ia, busy = MP.px.ia[x.d], m = pxMeses(j.data_inicio_atividade), pk = ppPorte(j), ind = indAtiva(x);
  const tels = [x.web && x.web.whats, x.web && x.web.tel, j.ddd_telefone_1, j.ddd_telefone_2].map(pxTel).filter((t, i, A) => t && A.indexOf(t) === i);
  const cel = tels.map(pxCel).find(Boolean) || '';
  const soc = (j.qsa || []).map(s => tcase(s.nome_socio || '')).filter(Boolean);
  const of = a && a.oferta && GN && GN.offers ? GN.offers.find(o => o.id === a.oferta) : null;
  const nivel = a ? ({ alto: 'potencial alto', medio: 'potencial médio', baixo: 'potencial baixo' }[a.nivel] || 'potencial') + ' · ' + a.potencial + '/100' : (MP.px.rank ? 'analisando…' : 'sem análise ainda');
  const dia = ind && x.ind.dia >= today() ? x.ind.dia : diaUtil(today()), ramo = ramoDe(x);
  let h = `<div class="mph" style="--c:${ind ? COR.ind : COR.sug}"><span class="mpdot${ind ? '' : ' sug'}"></span><div class="main"><b>${esc(nomeJ(j))}</b><span>${ind ? `◆ Indicação de visita para ${quandoTxt(dia)}` : '★ Sugestão do Prospector'} · ${esc(nivel)}</span></div><button type="button" class="mpx" data-mpclose aria-label="Fechar">${ic('x', 18)}</button></div>`;
  h += `<div class="mptpv"><div><small>TPV estimado</small><strong>${a && a.tpv ? esc(a.tpv) : busy || MP.px.rank ? '…' : '—'}</strong></div>${ramo ? `<div><small>Ramo</small><strong>${esc(ramo)}</strong></div>` : ''}<div><small>Porte (Receita)</small><strong>${esc(j.opcao_pelo_mei ? 'MEI' : pk && PORTE[pk] ? PORTE[pk][0] : 'Não informado')}</strong></div></div>`;
  if (j.cnae_fiscal_descricao) h += `<div class="mpsub"><b>${esc(j.cnae_fiscal_descricao)}</b>${m != null ? ` · aberta há ${m >= 24 ? Math.floor(m / 12) + ' anos' : m <= 1 ? '1 mês' : m + ' meses'}` : ''}</div>`;
  if (a && a.sobre) h += `<div class="mpsub">${esc(a.sobre)}${a.horario ? ' · ' + esc(a.horario) : ''}</div>`;
  h += `<div class="mpsub">${esc(ppAddr(j))}<br>CNPJ ${cnpjMask(x.d)}${j.nome_fantasia && j.razao_social ? ' · ' + esc(tcase(j.razao_social)) : ''}</div>`;
  if (soc.length) h += `<div class="mpsub">Responsável: <b>${esc(soc.slice(0, 2).join(', '))}</b></div>`;
  if (tels.length) h += `<div class="mpsub">Contato: ${tels.slice(0, 3).map(t => `<b style="user-select:all">${esc(fmtTel(t))}</b>`).join(' · ')}${x.web && (x.web.whats || x.web.tel) ? '' : ' <span>(da Receita, pode ser do contador)</span>'}</div>`;
  if (x.soc && x.soc.length) h += `<div class="mpacts">${x.soc.map(s => `<a class="btn sm" href="${esc(s.url)}" target="_blank" rel="noopener">${s.net === 'instagram' ? 'Instagram' : 'Facebook'} @${esc(s.h)}</a>`).join('')}</div>`;
  if (a && a.porque) h += `<div class="mpsub"><b>Por quê:</b> ${esc(a.porque)}</div>`;
  if (a && a.dores && a.dores.length) h += `<div class="mpsub"><b>Dor:</b> ${a.dores.slice(0, 2).map(d => esc(d.dor) + (d.sol ? ' → ' + esc(d.sol) : '')).join('; ')}</div>`;
  if (of) h += `<div class="mpsub"><b>Oferta:</b> ${esc(of.tipo + ' ' + of.name)}${a.ofertaPorque ? ' · ' + esc(a.ofertaPorque) : ''}</div>`;
  if (a && a.rapport && a.rapport.length) h += `<div class="mpsub"><b>Para criar conexão:</b> ${esc(a.rapport.slice(0, 2).join(' · '))}</div>`;
  if (a && a.porta) h += `<div class="mpsub"><b>Na porta:</b> “${esc(a.porta)}”</div>`;
  if (a && a.cuidado) h += `<div class="mpwarn">Cuidado: ${esc(a.cuidado)}</div>`;
  if (a && a.msg) h += `<div class="mpmsgtxt">${esc(a.msg)}</div>`;
  if (busy) h += `<div class="thinking"><i></i>Pesquisando Instagram, contato e a história do negócio…</div>`;
  if (x.p && x.p.q === 'aprox') h += `<div class="mpwarn">${x.geo === 'miss' ? 'Não achei o número no mapa. Ponto aproximado: confira o endereço.' : 'Localizando o endereço… o pin ainda vai se ajustar.'}</div>`;
  else if (x.p && x.p.q === 'rua') h += `<div class="mpwarn">Ponto aproximado (pela rua). Confira o número na fachada.</div>`;
  const bAg = `<button type="button" class="btn sm${ind ? ' primary' : ''}" data-mpsag="${x.d}">${ic('cal', 16)}Agendar visita ${quandoTxt(dia)}</button>`;
  const bAdd = `<button type="button" class="btn sm${ind ? '' : ' primary'}" data-mpsadd="${x.d}">${ic('plus', 16)}Adicionar à carteira</button>`;
  h += `<div class="mpacts">${ind ? bAg + bAdd : bAdd + bAg}`;
  if (!busy) h += `<button type="button" class="btn sm" data-mpsia="${x.d}">${ic('spark', 16)}${a && a.full ? 'Pesquisar de novo' : 'Pesquisa completa'}</button>`;
  if (a && a.msg) h += `<button type="button" class="btn sm" data-mpscopy="${x.d}">Copiar mensagem</button>`;
  if (cel) h += `<a class="btn sm" href="${esc(a && a.msg ? pxWa(cel, a.msg) : pxWa(cel))}" target="_blank" rel="noopener">${ic('chat', 16)}WhatsApp</a>`;
  if (x.p) h += `<a class="btn sm" href="${rota(x.p)}" target="_blank" rel="noopener">${ic('route', 16)}Como chegar</a>`;
  h += `<button type="button" class="btn sm" data-mpsdesc="${x.d}" style="color:var(--muted)">Descartar</button></div>`;
  return h;
}

/* ---------- clientes sem nenhum ponto ---------- */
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
  fimAjuste(); MP.pxOpen = false;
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
  MP.map.setView([p.lat, p.lng], 17);
  let best = null, bd = 1e9;
  MP.pts.forEach(v => { if (v.x.sug || !isOpen(v.x.l)) return; const d = hav(p, v.x.p); if (d < bd) { bd = d; best = v; } });
  if (best) toast(`Mais perto: ${best.x.l.nome}, a ${kmTxt(bd)}`);
}

/* ---------- OpenStreetMap: endereços (1 pedido por segundo, para não ser bloqueado) ---------- */
let nomiT = 0;
async function nomi(u) {
  const w = Math.max(0, nomiT + 1100 - Date.now()); nomiT = Date.now() + w; await sleep(w);
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 9000);
  try { return await fetch(u, { signal: ac.signal }); } finally { clearTimeout(t); }
}
async function buscaGeo(q, bairro) {
  const u = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&accept-language=pt-BR&q=' + encodeURIComponent(q);
  try {
    const r = await nomi(u);
    if (!r.ok) return r.status === 429 ? 'pare' : null;
    const j = await r.json(), x = j && j[0]; if (!x) return { miss: 1 };
    const p = { lat: +(+x.lat).toFixed(6), lng: +(+x.lon).toFixed(6) };
    const tipo = x.addresstype || x.type || '';
    const largo = ['city', 'town', 'municipality', 'county', 'state', 'region', 'country', 'state_district'];
    if (!naPB(p) || largo.includes(tipo) || (!bairro && ['suburb', 'neighbourhood', 'quarter', 'city_district'].includes(tipo))) return { miss: 1 };
    p.t = tipo;
    return p;
  } catch (e) { return null; }
}
async function ondeFica(p) {        // rua, bairro, CEP e cidade do centro do mapa
  const u = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=pt-BR&lat=${p.lat}&lon=${p.lng}`;
  try {
    const r = await nomi(u); if (!r.ok) return null;
    const a = ((await r.json()) || {}).address || {};
    return { cep: dig(a.postcode), bairro: a.suburb || a.neighbourhood || a.quarter || a.city_district || '', cidade: a.city || a.town || a.municipality || a.village || '', rua: a.road || '', numero: a.house_number || '' };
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
  MP.geo.busy = true;
  let feitos = 0;
  for (const it of lote) {
    if (state.view !== 'mapa' || MP.px.busy) break;
    msg(`Localizando endereços no mapa: ${feitos + 1} de ${lote.length}`);
    const r = await buscaGeo(it.q, it.b);
    if (r === 'pare') break;
    if (r) { GC[it.k] = r.miss ? { miss: 1, t: Date.now() } : r; saveGC(); if (!r.miss) refresh(); }
    feitos++;
  }
  MP.geo.busy = false; if (!MP.px.busy) msg('');
  refresh();
}

/* ---------- Prospector IA no mapa ---------- */
function promptRank(L, onde) {
  const nome = userName(), pn = nome.split(' ')[0];
  return `Você é o Agente Prospector de ${nome}, vendedor de campo da Getnet (maquininha Get Smart) em Campina Grande (PB).
Ele quer saber em quais destas empresas ativas (base da Receita), na região de ${onde}, vale a pena entrar e quanto cada uma fatura.
${JSON.stringify(L.map(pxEmp))}

Tabela Getnet (Receba Já D2) por faixa de TPV mensal:
${agOfferTxt()}
${AG_REGRAS}

${pxLearnTxt()}

${insightsTxt()}

Para cada empresa:
- "ramo": o ramo de atuação em até 4 palavras, do jeito que se fala na rua (ex.: "Loja de roupas", "Mercadinho", "Oficina mecânica").
- "tpv": faixa estimada do que ela passa por mês em cartão e Pix (TPV), ex.: "R$ 15 a 30 mil". Use porte (MEI fatura no máximo R$ 81 mil por ano, cerca de R$ 6,7 mil por mês), capital social, tempo de casa, atividade e o bairro. É estimativa: seja realista, não otimista.
- "tpvMin": o piso dessa faixa, em reais (só o número).
- "potencial" (0 a 100) e "nivel" ("alto","medio","baixo"): segmento que usa muito cartão, porte, tempo de abertura (negócio novo precisa de maquininha; antigo precisa de motivo para trocar) e o que já deu certo ou errado para ele.
- "porque" (até 20 palavras), "sobre" (o que o negócio vende, até 12 palavras, só o que dá para deduzir da atividade), "oferta" (id da tabela), "dor" (a principal, até 12 palavras),
- "mensagem": WhatsApp curto, até 45 palavras, tom de conversa, em primeira pessoa, assinado por ${pn}, sem prometer o que não está nas regras.
Responda só com JSON: {"itens":[{"cnpj":"","ramo":"","tpv":"","tpvMin":0,"potencial":0,"nivel":"","porque":"","sobre":"","oferta":"","dor":"","mensagem":""}]}`;
}
const IA = () => (typeof SAMPLE !== 'undefined' && SAMPLE) || null;
const comTempo = (p, ms, passo) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => { const e = new Error('demorou demais'); e.passo = passo; no(e); }, ms); })]).finally(() => clearTimeout(t)); };
const temBase = () => typeof VCS !== 'undefined' && VCS && VCS.base;
async function rankIA(L, onde) {
  const S = IA(); L = L.filter(x => !(x.ia && x.ia.tpv));
  if (!S || !L.length) return false;
  const by = new Map(L.map(x => [x.d, x]));
  MP.px.rank = true; cartao();
  let ok = true;
  try {
    for (let i = 0; i < L.length; i += 20) {
      const B = L.slice(i, i + 20);
      const r = await comTempo(S.json(promptRank(B, onde || MP.px.onde || 'Campina Grande'), { modelTier: 'default', maxTokens: 7000 }), 120000, 'IA');
      const T = v => String(v == null ? '' : v).trim();
      (Array.isArray(r && r.itens) ? r.itens : []).forEach(o => {
        const x = by.get(ppDig(o.cnpj)); if (!x) return;
        const ant = x.ia && x.ia.full ? x.ia : null, tpv = T(o.tpv);
        x.ia = ant ? { ...ant, tpv: ant.tpv || tpv, tpvMin: ant.tpvMin || tpvNum(o.tpvMin || tpv), ramo: ant.ramo || T(o.ramo) } : {
          full: false, potencial: Math.max(0, Math.min(100, +o.potencial || 0)), nivel: T(o.nivel), porque: T(o.porque), tpv, tpvMin: tpvNum(o.tpvMin || tpv), ramo: T(o.ramo),
          sobre: T(o.sobre), oferta: T(o.oferta), dores: o.dor ? [{ dor: T(o.dor), sol: '' }] : [], msg: T(o.mensagem), em: Date.now()
        };
        try { pxSaveCache(x); } catch (e) {}
      });
      saveSug(); refresh(); miniAtualizar();
    }
  } catch (e) { ok = false; toast(e && e.passo ? 'A IA demorou demais para responder. Os pins ficam sem o TPV por enquanto.' : typeof pxErr === 'function' ? pxErr(e) : 'Não consegui falar com a IA agora.'); }
  MP.px.rank = false; refresh();
  return ok;
}
async function pesquisaCompleta(d) {
  const x = MP.sug.get(d), S = IA(); if (!x) return;
  if (!S) { toast('A IA ainda não está configurada no Supabase.'); return; }
  MP.px.ia[d] = true; cartao();
  try {
    const r = await S.json(pxPromptFull(x), { modelTier: 'default', web: { max_uses: 5 }, maxTokens: 3000 });
    const T = v => String(v == null ? '' : v).trim();
    const tpv = T(r.tpvEstimado) || (x.ia && x.ia.tpv) || '';
    x.ia = { ramo: (x.ia && x.ia.ramo) || '', full: true, potencial: Math.max(0, Math.min(100, +r.potencial || 0)), nivel: T(r.nivel), porque: T(r.porque), tpv, tpvMin: tpvNum(tpv) || (x.ia && x.ia.tpvMin) || 0,
      oferta: T(r.oferta), ofertaPorque: T(r.ofertaPorque), sobre: T(r.sobre), horario: T(r.horario),
      rapport: (Array.isArray(r.rapport) ? r.rapport : []).map(T).filter(Boolean).slice(0, 3),
      dores: (Array.isArray(r.dores) ? r.dores : []).filter(o => o && o.dor).slice(0, 4).map(o => ({ dor: T(o.dor), sol: T(o.comoAGetnetResolve) })),
      porta: T(r.abordagemPorta), msg: T(r.mensagemWhatsApp),
      objecoes: (Array.isArray(r.objecoes) ? r.objecoes : []).filter(o => o && o.objecao).slice(0, 3).map(o => ({ o: T(o.objecao), r: T(o.resposta) })),
      cuidado: T(r.cuidado), em: Date.now() };
    x.web = { site: T(r.site), whats: T(r.whatsappPublico), tel: T(r.telefonePublico) };
    const soc = [];
    [['instagram', r.instagram], ['facebook', r.facebook]].forEach(([net, url]) => { url = T(url); if (/^https?:\/\/(www\.)?(instagram|facebook)\.com\/[A-Za-z0-9_.\-]+/i.test(url)) soc.push({ net, h: url.replace(/\/+$/, '').split('/').pop(), url, title: '' }); });
    if (soc.length) x.soc = soc;
    saveSug(); try { pxSaveCache(x); } catch (e) {}
  } catch (e) { toast(typeof pxErr === 'function' ? pxErr(e) : 'Não consegui falar com a IA agora.'); }
  delete MP.px.ia[d]; desenhar();
}

async function geoSug(x, centro) {
  const j = x.j, cid = tcase(j.municipio || '') || 'Campina Grande';
  const rua = tcase([j.descricao_tipo_logradouro, j.logradouro].filter(Boolean).join(' ')), bai = tcase(j.bairro || '');
  const num = j.numero && !/^s\/?n$/i.test(j.numero) ? String(j.numero).trim() : '';
  if (!rua) return null;
  const velho = Date.now() - 7 * 864e5, T = [];
  if (num) T.push({ k: 'a:' + nrm([rua + ', ' + num, bai, cid].filter(Boolean).join(', ')), q: [rua + ', ' + num, bai, cid, 'Paraíba'].filter(Boolean).join(', '), casa: true });
  T.push({ k: 'r:' + nrm([rua, bai, cid].filter(Boolean).join(', ')), q: [rua, bai, cid, 'Paraíba'].filter(Boolean).join(', '), casa: false });
  for (const t of T) {
    let r = GC[t.k];
    if (!r || (r.miss && r.t < velho)) {
      r = await buscaGeo(t.q, false);
      if (r === 'pare') return 'pare';
      if (r) { GC[t.k] = r.miss ? { miss: 1, t: Date.now() } : r; saveGC(); }
    }
    if (r && r.lat != null && (!centro || hav(centro, r) < 15)) {
      const exato = t.casa && r.t !== 'road';
      return exato ? { lat: r.lat, lng: r.lng, q: 'endereco' } : { ...espalha(r, x.d, 0.5), q: 'rua' };
    }
  }
  return null;
}

/* fila de endereços: um por vez (o OpenStreetMap aceita 1 por segundo) */
function geoFila(L, centro) {
  L.forEach(x => { if (!MP.gq.fila.some(f => f.x === x)) MP.gq.fila.push({ x, centro }); });
  if (MP.gq.on) return;
  MP.gq.on = true;
  (async () => {
    try {
      while (MP.gq.fila.length) {
        const { x, centro: c } = MP.gq.fila.shift();
        if (!MP.sug.has(x.d) || (x.p && x.p.q !== 'aprox')) continue;
        const p = await geoSug(x, c);
        if (p === 'pare') { MP.gq.fila = []; break; }
        if (p) { x.p = p; delete x.geo; } else x.geo = 'miss';
        saveSug(); refresh(); miniAtualizar();
      }
    } finally { MP.gq.on = false; }
  })();
}

function excluir() { return [...new Set([...(state.leads || []).map(l => dig(l.cnpj)), ...MP.desc, ...MP.sug.keys()].filter(d => d.length === 14))]; }
/* busca na base da Receita em partes (um segmento por vez), com tempo limite; se o bairro não trouxer nada, tenta a cidade */
async function buscarBase(grupos, o) {
  const exc = excluir(), out = new Map();
  const cada = Math.max(4, Math.ceil(o.limite / grupos.length));
  for (const g of grupos) {
    if (o.parar && o.parar()) break;
    const p = { p_cnaes: g.cn || null, p_texto: g.texto || null, p_municipio: o.municipio || null, p_bairros: o.bairros && o.bairros.length ? o.bairros : null,
      p_cep_ref: o.cep || null, p_so_tel: !!o.tel, p_novas_meses: o.novas ? 12 : null, p_porte: null, p_excluir: exc.length ? exc : null, p_limite: cada, p_offset: 0 };
    let rows = await comTempo(VCS.base.buscar(p), 30000, 'base da Receita');
    if (!rows.length && p.p_bairros) rows = await comTempo(VCS.base.buscar({ ...p, p_bairros: null }), 30000, 'base da Receita');
    (rows || []).forEach(r => { const it = pxItem(r, { seg: g.seg || '' }); if (!out.has(it.d)) out.set(it.d, { it, seg: g.seg || '' }); });
  }
  return [...out.values()];
}
function sugDe(it, seg, p) {
  const ca = PX.cache && PX.cache[it.d];
  return { d: it.d, j: it.j, seg: seg || pxSegDe(it.j.cnae) || '', nb: it.nb, ia: ca && ca.ia || null, soc: ca && ca.soc || [], web: ca && ca.web || null, p: p || null, em: Date.now() };
}
/* segmentos que mais fecham na carteira dele (e os que mais usam cartão, para completar) */
function segsAlvo(k) {
  const F = {};
  (state.leads || []).forEach(l => { if (PX_SEG[l.segmento]) F[l.segmento] = (F[l.segmento] || 0) + (l.etapa === 'fechado' ? 3 + (+l.tpv || 0) / 20000 : l.etapa === 'perdido' ? 0 : 1); });
  const S = Object.entries(F).filter(e => e[1] > 0).sort((a, b) => b[1] - a[1]).map(e => e[0]);
  ['mercado', 'restaurante', 'roupas', 'farmacia', 'beleza', 'autopecas', 'padaria'].forEach(s => { if (PX_SEG[s] && !S.includes(s)) S.push(s); });
  return S.slice(0, k || 4);
}
function cidadeTop() {
  const C = {}; (state.leads || []).forEach(l => { const c = (l.cidade || '').trim(); if (c) C[c] = (C[c] || 0) + 1; });
  return (Object.entries(C).sort((a, b) => b[1] - a[1])[0] || ['Campina Grande'])[0];
}

async function pxBuscar() {
  if (MP.px.busy || !MP.map) return;
  const segEl = $m('mpPxSeg'), termo = (($m('mpPxTermo') || {}).value || '').trim();
  const seg = segEl ? segEl.value : 'geral';
  MP.px.seg = seg; MP.px.termo = termo; MP.px.tel = !!($m('mpPxTel') || {}).checked; MP.px.novas = !!($m('mpPxNovas') || {}).checked;
  if (!temBase()) { MP.px.err = 'A base da Receita não está disponível. Confira se você está logado no app.'; cartao(); return; }
  const c = MP.map.getCenter(), centro = { lat: c.lat, lng: c.lng };
  const passo = t => { MP.px.passo = t; cartao(); };
  MP.pxOpen = true; MP.px.busy = true; MP.px.parar = false; MP.px.err = ''; MP.px.centro = centro; desenhar();
  try {
    passo('Vendo qual bairro fica no centro do mapa…');
    const o = await ondeFica(centro) || {};
    const cidade = o.cidade || MP.cidade || cidadeTop(); MP.cidade = cidade;
    MP.px.onde = [o.bairro, cidade].filter(Boolean).join(', ');
    let G;
    if (termo.length >= 3) {
      passo(`Entendendo "${termo}"…`);
      const cn = await comTempo(pxCnaes({ termo, seg: '' }), 20000, 'entender o que procurar');
      G = cn ? [{ cn, seg: '' }] : [{ texto: termo, seg: '' }];
    } else if (seg && seg !== 'geral' && PX_SEG[seg]) G = [{ cn: PX_SEG[seg], seg }];
    else G = segsAlvo(4).map(s => ({ cn: PX_SEG[s], seg: s }));
    if (MP.px.parar) return;
    passo(`Procurando ${termo || (seg !== 'geral' ? segName(seg) || seg : 'comércios')} perto de ${MP.px.onde || cidade} na base da Receita…`);
    const km = pxRaio();
    let bairros = o.bairro ? [o.bairro] : [];
    if (km) { const V = await bairrosNoRaio(centro, km, cidade, passo); bairros = [...new Set([...bairros, ...V])]; if (MP.px.parar) return; }
    if (km && bairros.length > 1) passo(`Procurando em ${bairros.length} bairros até ${km} km: ${bairros.slice(0, 4).join(', ')}${bairros.length > 4 ? '…' : ''}`);
    const R = await buscarBase(G, { municipio: pxNorm(cidade), bairros: bairros.length ? bairros.map(pxNorm) : null, cep: !km && o.cep && o.cep.length === 8 ? o.cep : null,
      tel: MP.px.tel, novas: MP.px.novas, limite: km ? Math.min(60, 20 + km * 10) : 20, parar: () => MP.px.parar });
    if (MP.px.parar) return;
    if (!R.length) { MP.px.err = 'Não achei empresas novas nessa área com esse filtro. Tente outro segmento, desmarque "Só com telefone" ou mova o mapa.'; return; }
    const Cb = centros();
    const novos = R.map(({ it, seg: sg }) => {
      const kb = 'b:' + nrm(ppBairro(it.j.bairro || '')) + '|' + nrm(tcase(it.j.municipio || '') || cidade);
      const x = sugDe(it, sg, km && Cb[kb] ? { ...espalha(Cb[kb], it.d, 1.5), q: 'aprox' } : { ...espalha(centro, it.d, 2.5 + km * 3), q: 'aprox' }); MP.sug.set(x.d, x); return x;
    });
    MP.on.sug = true; saveSug();
    MP.pxOpen = false; MP.px.busy = false; MP.sel = null;
    desenhar();
    MP.map.setView([centro.lat, centro.lng], km >= 3 ? 14 : km ? 15 : Math.max(MP.map.getZoom(), 16));
    toast(`Prospector achou ${novos.length} empresa${novos.length > 1 ? 's' : ''}. Os pins ★ vão se ajustando ao endereço.`);
    geoFila(novos, centro);
    rankIA(novos, MP.px.onde);
  } catch (e) {
    MP.px.err = e && e.passo ? `Demorou demais em: ${e.passo}. Confira a internet e tente de novo.`
      : /empresas_pb|buscar_empresas|does not exist|schema cache/i.test((e && e.message) || '') ? 'A base da Receita ainda não foi carregada no Supabase.'
      : 'Não consegui buscar agora.' + (e && e.message ? ' Detalhe: ' + String(e.message).slice(0, 160) : '');
  } finally {
    MP.px.busy = false;
    if (MP.px.err) MP.pxOpen = true;
    if (MP.px.parar) { MP.px.parar = false; MP.px.err = ''; }
    desenhar();
  }
}

/* adicionar a sugestão à carteira (e, se pedir, já com a visita na agenda) */
function leadBase(o) {
  return Object.assign({ id: newId(), nome: '', cnpj: '', cpf: '', razao: '', socios: '', decisor: '', email: '', contato: '', telefone: '', tpv: 0, etapa: 'prospeccao',
    adquirente: '', concorrente: '', segmento: '', cep: '', rua: '', numero: '', endereco: '', bairro: '', cidade: '', area: '', lat: null, lng: null, mix: {}, taxas: {},
    proxData: '', proxHora: '', proxTipo: '', obs: '', instagram: '', historico: [], criado: Date.now(), atualizado: Date.now() }, o);
}
async function addSug(d, opt) {
  opt = opt || {};
  const x = MP.sug.get(d); if (!x) return null;
  const ja = naCarteira(d); if (ja) { MP.sug.delete(d); saveSug(); if (!opt.quiet) { toast('Esse CNPJ já está na carteira'); MP.sel = ja.id; desenhar(); } return null; }
  const j = x.j, a = x.ia;
  const socios = (j.qsa || []).map(q => q.nome_socio ? tcase(q.nome_socio) + (q.qualificacao_socio ? ` — ${q.qualificacao_socio}` : '') : '').filter(Boolean);
  const rua = tcase([j.descricao_tipo_logradouro, j.logradouro].filter(Boolean).join(' ')), numero = j.numero && !/^s\/?n$/i.test(j.numero) ? String(j.numero) : '', cep = ppDig(j.cep);
  const pk = ppPorte(j), of = a && a.oferta && GN && GN.offers ? GN.offers.find(o => o.id === a.oferta) : null;
  const tel = pxCel(x.web && (x.web.whats || x.web.tel)) || pxTel(x.web && (x.web.whats || x.web.tel)) || pxTel(j.ddd_telefone_1) || pxTel(j.ddd_telefone_2);
  const ramo = ramoDe(x);
  const obs = [ramo ? 'Ramo: ' + ramo : '', j.cnae_fiscal_descricao ? 'Atividade (CNAE): ' + j.cnae_fiscal_descricao : '', pk && PORTE[pk] ? `Porte: ${PORTE[pk][0]}, ${PORTE[pk][1]}` : '',
    a && a.tpv ? `TPV estimado pela IA: ${a.tpv}` : '', a ? `Potencial (IA): ${a.potencial}/100 · ${a.porque}` : '',
    ...(x.soc || []).map(s => (s.net === 'instagram' ? 'Instagram' : 'Facebook') + ': ' + s.url),
    indAtiva(x) || opt.data ? `Indicação de visita do Prospector IA${opt.data ? ' para ' + fmtDate(opt.data) : ''}.` : 'Encontrado no Mapa pelo Prospector IA (base da Receita).'].filter(Boolean).join('\n');
  const exato = x.p && (x.p.q === 'endereco' || x.p.q === 'exato');
  const l = leadBase({ nome: nomeJ(j), cnpj: cnpjMask(d), razao: tcase(j.razao_social || ''), socios: socios.join('\n'),
    decisor: socios[0] ? socios[0].split(' — ')[0] : '', email: String(j.email || '').toLowerCase(), contato: socios[0] ? socios[0].split(' — ')[0].split(' ')[0] : '',
    telefone: fmtTel(tel || ''), tpv: (a && a.tpvMin) || 0, segmento: x.seg || '', cep: cep.length === 8 ? cepMask(cep) : '', rua, numero,
    endereco: rua + (numero ? ', ' + numero : ''), bairro: ppBairro(j.bairro || ''), cidade: tcase(j.municipio || ''),
    lat: exato ? +x.p.lat.toFixed(6) : null, lng: exato ? +x.p.lng.toFixed(6) : null, obs,
    instagram: ((x.soc || []).find(s => s.net === 'instagram') || {}).url || '' });
  if (indAtiva(x) || opt.data) l.indicacao = (x.ind && x.ind.de) || today();
  if (opt.data) { l.proxData = opt.data; l.proxTipo = 'Visita'; }
  if (a) {
    l.potencial = a.potencial;
    l.ia = { texto: [`## Leitura do caso\n${a.porque}${a.sobre ? '\n' + a.sobre : ''}${a.tpv ? '\nTPV estimado: ' + a.tpv : ''}`,
      of ? `## Oferta indicada\n**${of.tipo} ${of.name}**${a.ofertaPorque ? ' — ' + a.ofertaPorque : ''}` : '',
      a.rapport && a.rapport.length ? `## Para criar conexão\n${a.rapport.map(r => '- ' + r).join('\n')}` : '',
      a.dores && a.dores.length ? `## Dores do segmento\n${a.dores.map(o => `- **Dor:** ${o.dor}${o.sol ? ` *Como a Getnet resolve:* ${o.sol}` : ''}`).join('\n')}` : '',
      a.objecoes && a.objecoes.length ? `## Objeções e respostas\n${a.objecoes.map(o => `- **Objeção:** "${o.o}" → ${o.r}`).join('\n')}` : '',
      a.porta ? `## Próximo passo\nNa porta: "${a.porta}"` : '', a.cuidado ? `**Cuidado:** ${a.cuidado}` : '',
      a.msg ? `## Mensagem para WhatsApp\n${a.msg.split('\n').map(t => '> ' + t).join('\n')}` : ''].filter(Boolean).join('\n\n'), em: a.em || Date.now() };
  }
  try {
    await store.save(l);
    MP.sug.delete(d); saveSug();
    if (!opt.quiet) {
      MP.on[catDe(l)] = true; MP.sel = l.id;
      toast(opt.data ? `Visita na agenda ${quandoTxt(opt.data)}: ${l.nome}` : l.nome + ' adicionado à carteira');
      setTimeout(desenhar, 150);
    }
    return l;
  } catch (e) { if (!opt.quiet) toast('Não foi possível salvar'); return null; }
}
function dataDaVisita(x) { return x && x.ind && x.ind.dia >= today() ? x.ind.dia : diaUtil(today()); }
async function agendarTodas() {
  const L = [...MP.sug.values()].filter(indAtiva);
  if (!L.length) { toast('Nenhuma indicação para mandar'); return; }
  let n = 0;
  for (const x of L) { if (await addSug(x.d, { data: dataDaVisita(x), quiet: true })) n++; }
  toast(n ? `${n} visita${n > 1 ? 's' : ''} na agenda` : 'Não foi possível salvar');
  refresh(); miniAtualizar(); homeRefresh();
}

/* ---------- indicações de visita automáticas ---------- */
const ICFG = 'vc-ind-cfg', ILAST = 'vc-ind-last';
function icfg() {
  let o = {}; try { o = JSON.parse(localStorage.getItem(ICFG) || '{}') || {}; } catch (e) {}
  return { freq: ['dia', '2dias', 'semana', 'off'].includes(o.freq) ? o.freq : 'dia', n: [5, 10, 15, 20].includes(+o.n) ? +o.n : 10, agenda: !!o.agenda,
    lead: o.lead !== false, tpvMin: [0, 30000, 50000, 60000, 80000, 100000, 150000].includes(+o.tpvMin) ? +o.tpvMin : 0 };
}
function icfgSet(p) { try { localStorage.setItem(ICFG, JSON.stringify({ ...icfg(), ...p })); } catch (e) {} }
function periodoInd(freq) {
  const t = today(), w = new Date(t + 'T12:00').getDay();
  if (freq === 'semana') {
    const seg = w === 0 ? addDays(t, 1) : w === 6 ? addDays(t, 2) : addDays(t, -(w - 1));
    return { key: 's:' + seg, de: w === 0 || w === 6 ? seg : t, ate: addDays(seg, 4) };
  }
  const d = diaUtil(t);
  if (freq === '2dias') return { key: 'd2:' + d, de: d, ate: diaUtil(addDays(d, 1)) };
  return { key: 'd:' + d, de: d, ate: d };
}
const TPVF = v => v >= 1000 ? 'R$ ' + Math.round(v / 1000) + ' mil' : 'R$ ' + v;
/* onde procurar: bairros do roteiro e da agenda do período; sem roteiro, roda entre os bairros da carteira */
function areasAlvo(per) {
  const B = {}, soma = (b, n) => { b = (b || '').trim(); if (b) B[b] = (B[b] || 0) + n; };
  (state.rot || []).forEach(r => { if (r.data >= per.de && r.data <= per.ate) { const l = find(r.leadId); if (l) soma(l.bairro, 3); } });
  (state.leads || []).forEach(l => { if (isOpen(l) && l.proxData >= per.de && l.proxData <= per.ate) soma(l.bairro, 2); });
  let L = Object.entries(B).sort((a, b) => b[1] - a[1]).map(e => e[0]);
  if (!L.length) {
    const C = {}; (state.leads || []).forEach(l => { const b = (l.bairro || '').trim(); if (b) C[b] = (C[b] || 0) + (l.etapa === 'fechado' ? 2 : 1); });
    const top = Object.entries(C).sort((a, b) => b[1] - a[1]).map(e => e[0]).slice(0, 10);
    if (top.length) { const k = Math.floor(Date.parse(per.de + 'T12:00') / 864e5) % top.length; L = [top[k], top[(k + 1) % top.length]]; }
  }
  if (!L.length) L = ['Centro'];
  return [...new Set(L)].slice(0, 3);
}
async function gerarInd(manual) {
  if (MP.ind.busy) return;
  const cfg = icfg(), per = periodoInd(cfg.freq === 'off' ? 'dia' : cfg.freq);
  if (!temBase()) { if (manual) toast('A base da Receita não está disponível agora.'); return; }
  try { localStorage.setItem(ILAST, per.key); } catch (e) {}
  const bairros = areasAlvo(per), cidade = cidadeTop();
  const st = t => { MP.ind.msg = t; miniAtualizar(); homeRefresh(); if (MP.pxOpen) cartao(); };
  MP.ind = { busy: true, msg: '', err: '' };
  st(`Prospector escolhendo as indicações em ${bairros.join(', ')}…`);
  try {
    const R = await buscarBase(segsAlvo(4).map(s => ({ cn: PX_SEG[s], seg: s })), { municipio: pxNorm(cidade), bairros: bairros.map(pxNorm), tel: true, limite: Math.min(80, Math.max(24, cfg.n * (cfg.tpvMin ? 5 : 3))) });
    if (!R.length) throw Object.assign(new Error('vazio'), { vazio: true });
    const C = R.map(({ it, seg }) => sugDe(it, seg));
    st(`Estimando TPV e ramo de ${C.length} empresas…`);
    await rankIA(C, bairros.join(', ') + ', ' + cidade);
    const porte = { demais: 40, epp: 30, me: 20, mei: 5 };
    const nota = x => x.ia ? x.ia.potencial : (porte[ppPorte(x.j)] || 10) + (x.nb ? 10 : 0);
    let base = C;
    if (cfg.tpvMin) {                 // só empresas com faturamento estimado acima do mínimo
      if (!C.some(x => x.ia && x.ia.tpvMin)) throw Object.assign(new Error('A IA não estimou o TPV agora'), { semIA: true });
      base = C.filter(x => x.ia && x.ia.tpvMin >= cfg.tpvMin);
      if (!base.length) throw Object.assign(new Error('tpv'), { vazio: true, tpv: true, n: C.length });
    }
    const escolha = base.sort((a, b) => (cfg.tpvMin ? (b.ia.tpvMin - a.ia.tpvMin) / 1000 : 0) + nota(b) - nota(a)).slice(0, cfg.n);
    const dias = []; for (let d = per.de; d <= per.ate; d = addDays(d, 1)) { const w = new Date(d + 'T12:00').getDay(); if (w !== 0 && w !== 6) dias.push(d); }
    if (!dias.length) dias.push(per.de);
    escolha.sort((a, b) => String(a.j.bairro || '').localeCompare(String(b.j.bairro || '')));
    const porDia = Math.ceil(escolha.length / dias.length), Cn = centros();
    escolha.forEach((x, i) => {
      x.ind = { de: per.de, ate: per.ate, dia: dias[Math.min(dias.length - 1, Math.floor(i / porDia))], key: per.key };
      const kb = 'b:' + nrm(ppBairro(x.j.bairro || '')) + '|' + nrm(tcase(x.j.municipio || '') || cidade);
      if (Cn[kb]) x.p = { ...espalha(Cn[kb], x.d, 1.5), q: 'aprox' };
      MP.sug.set(x.d, x);
    });
    MP.on.ind = true; saveSug();
    let ag = 0;
    if (cfg.agenda || cfg.lead) {     // cria o lead na carteira (pin roxo ◆ de lead novo até a primeira visita)
      st(`Criando ${escolha.length} leads novos na carteira…`);
      for (const x of escolha) { if (await addSug(x.d, { data: cfg.agenda ? x.ind.dia : '', quiet: true })) ag++; }
      if (typeof localizar === 'function') setTimeout(() => { try { localizar(); } catch (e) {} }, 1500);
    } else geoFila(escolha, null);
    MP.ind = { busy: false, msg: '', err: '', n: escolha.length };
    const fx = cfg.tpvMin ? ` com TPV a partir de ${TPVF(cfg.tpvMin)}` : '';
    toast(cfg.agenda ? `Prospector: ${ag} lead${ag !== 1 ? 's' : ''} novo${ag !== 1 ? 's' : ''}${fx}, já na agenda` : cfg.lead ? `Prospector: ${ag} lead${ag !== 1 ? 's' : ''} novo${ag !== 1 ? 's' : ''}${fx} na carteira (pins roxos ◆)` : `Prospector: ${escolha.length} indicações${fx} no mapa (pins roxos)`);
  } catch (e) {
    try { if (!e.vazio) localStorage.removeItem(ILAST); } catch (_) {}
    MP.ind = { busy: false, msg: '', err: e.semIA ? 'A IA não conseguiu estimar o TPV agora, então não criei leads. Tento de novo na próxima vez que você abrir o app.' : e.tpv ? `Analisei ${e.n} empresas em ${bairros.join(', ')}, mas nenhuma com TPV estimado a partir de ${TPVF(cfg.tpvMin)}. Baixe o TPV mínimo ou tente amanhã em outros bairros.` : e.vazio ? `Não achei empresas novas em ${bairros.join(', ')}. Tente "Gerar indicações agora" depois de montar o roteiro.` : 'Não consegui gerar as indicações agora. Tento de novo na próxima vez que você abrir o app.' };
  }
  miniAtualizar(); refresh(); homeRefresh(); if (MP.pxOpen) cartao();
}
function autoInd() {
  const cfg = icfg(); if (cfg.freq === 'off' || MP.ind.busy || MP.indTentou) return;
  if (!state.ready || state.local) return;
  if (typeof VCS === 'undefined' || !VCS.session || !VCS.session() || !temBase()) return;
  const per = periodoInd(cfg.freq); let last = ''; try { last = localStorage.getItem(ILAST) || ''; } catch (e) {}
  if (last === per.key) return;
  if (cfg.freq === '2dias' && /^d2:/.test(last) && today() < addDays(last.slice(3), 2)) return;   // a cada 2 dias úteis
  if (cfg.freq === 'dia' || cfg.freq === '2dias') { const w = new Date(today() + 'T12:00').getDay(); if (w === 0 || w === 6) return; }
  MP.indTentou = true;
  setTimeout(() => gerarInd(false), 4000);
}

/* ---------- minimapa no Início ---------- */
function indicacoes() {        // indicações ativas: sugestões roxas + clientes indicados ainda não visitados
  const S = sugs().filter(indAtiva).map(x => ({ id: 's:' + x.d, nome: nomeJ(x.j), ramo: ramoDe(x), tpv: x.ia && x.ia.tpv || '', bairro: ppBairro(x.j.bairro || ''), dia: x.ind.dia, pot: x.ia ? x.ia.potencial : 0, ag: false }));
  const L = (state.leads || []).filter(l => indLead(l)).map(l => ({ id: l.id, nome: l.nome, ramo: (/Ramo: (.+)/.exec(l.obs || '') || [])[1] || segName(l.segmento) || '', tpv: +l.tpv ? '~' + M(+l.tpv) : '', bairro: l.bairro || '', dia: l.proxData || l.indicacao, pot: +l.potencial || 0, ag: !!l.proxData }));
  return [...S, ...L].sort((a, b) => String(a.dia).localeCompare(String(b.dia)) || b.pot - a.pot);
}
function miniLista() {
  const I = indicacoes(), soS = I.filter(i => !i.ag).length, hj = I.filter(i => i.dia <= today());
  let h = planoHtml(false);
  if (MP.ind.busy) h += `<div class="thinking"><i></i>${esc(MP.ind.msg || 'Prospector escolhendo as indicações…')}</div>`;
  if (I.length) {
    const V = (hj.length ? hj : I).slice(0, 3);
    h += `<div class="card"><div class="card-h"><h2 style="color:${COR.ind}">◆ Leads novos <span class="count">${I.length}</span></h2>${soS ? '<button type="button" class="lnk" data-mpagtodas>Mandar para a agenda</button>' : ''}</div>
      <div class="list">${V.map(i => `<button type="button" class="row" data-mpind="${esc(i.id)}"><span class="av" style="background:${COR.ind};color:#fff">◆</span><span class="main"><span class="t">${esc(i.nome)}</span><span class="s">${esc([i.ramo, i.tpv ? 'TPV ' + i.tpv : '', i.bairro, i.ag ? 'na agenda ' + quandoTxt(i.dia) : i.dia > today() ? quandoTxt(i.dia) : ''].filter(Boolean).join(' · '))}</span></span>${ic('chev', 18)}</button>`).join('')}</div>
      ${I.length > V.length ? `<button type="button" class="lnk" data-go="mapa">Ver todas no mapa</button>` : ''}</div>`;
  } else if (MP.ind.err) h += `<div class="hint">${esc(MP.ind.err)}</div>`;
  return h;
}
async function miniAtualizar(re) {
  const M0 = MP.mini; if (!M0 || !M0.el.isConnected) return;
  const { R, sem } = lista(), S = sugs().filter(x => indAtiva(x) && x.p), todos = [...R, ...sem];
  const nInd = indicacoes().length, abertos = todos.filter(x => isOpen(x.l)).length;
  const sub = $m('mpMiniSub');
  if (sub) sub.textContent = MP.ind.busy ? 'Prospector trabalhando…' : `${todos.length} cliente${todos.length !== 1 ? 's' : ''} · ${abertos} em aberto`;
  const cnt = k => todos.filter(x => x.cat === k).length + (k === 'ind' ? S.length : 0);
  const ch = $m('mpMiniCats');
  if (ch) ch.innerHTML = CATS.filter(c => c[0] !== 'sug').map(([k, n, c]) => { const q = cnt(k); return q ? `<button type="button" class="mpmc" data-mpminicat="${k}" style="--c:${c}"><i></i>${esc(n.replace(/^[◆❄★] /, ''))}<b>${q}</b></button>` : ''; }).join('')
    || `<span class="mpmc-v">Cadastre clientes para vê-los no mapa</span>`;
  const li = $m('mpMiniInd'); if (li) { li.innerHTML = ''; li.hidden = true; }      /* plano e indicações agora ficam no cartão da Equipe IA */
  if (!M0.map) {
    if (M0.loading) return;
    M0.loading = true;
    try { await lib(); } catch (e) { M0.loading = false; const w = M0.el.querySelector('.mpmini-map'); if (w) w.classList.add('erro'); return; }
    M0.loading = false;
    if (!M0.el.isConnected || M0.map) return;
    const L = window.L;
    M0.map = L.map('mpMiniMap', { zoomControl: false, attributionControl: true, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, tap: false, maxZoom: 18, fadeAnimation: true, zoomAnimation: false })
      .setView([CENTRO.lat, CENTRO.lng], 13);
    M0.map.attributionControl.setPrefix(false);
    const b = BASES.ruas, t = L.tileLayer(b[1], b[2]).addTo(M0.map);
    const pronto = () => { const w = M0.el.querySelector('.mpmini-map'); if (w) w.classList.remove('carregando'); };
    t.once('load', pronto); setTimeout(pronto, 5000);
    M0.layer = L.layerGroup().addTo(M0.map);
    M0.sig = ''; re = true;
  }
  if (re) M0.map.invalidateSize();
  const P = R.map(x => ({ k: x.l.id, cat: x.cat, lat: x.p.lat, lng: x.p.lng })).concat(S.map(x => ({ k: x.d, cat: 'ind', lat: x.p.lat, lng: x.p.lng })));
  const sig = P.map(p => p.k + p.cat + p.lat.toFixed(4) + p.lng.toFixed(4)).join('|');
  if (sig === M0.sig) return;
  const primeira = !M0.sig; M0.sig = sig;
  const L = window.L;
  M0.layer.clearLayers();
  P.sort((a, b) => (a.cat === 'ind') - (b.cat === 'ind')).forEach((p, i) => L.marker([p.lat, p.lng], {
    interactive: false, keyboard: false,
    icon: L.divIcon({ html: `<i class="mpmd${p.cat === 'ind' ? ' ind' : ''}${primeira ? ' entra' : ''}" style="--c:${COR[p.cat]};--d:${Math.min(i, 40) * 18}ms"></i>`, className: 'mpicon', iconSize: [14, 14], iconAnchor: [7, 7] })
  }).addTo(M0.layer));
  const foco = P.filter(p => p.cat === 'ind'), ab = P.filter(p => p.cat !== 'fech' && p.cat !== 'perd');
  const F = (foco.length ? foco : ab.length ? ab : P).map(p => [p.lat, p.lng]);
  if (F.length > 1) M0.map.fitBounds(F, { padding: [34, 34], maxZoom: 15, animate: false });
  else if (F.length) M0.map.setView(F[0], 15, { animate: false });
}
function miniMount() {
  if (!state.ready) return;
  autoInd();
  autoAgente();
  const slot = $m('hmMapa');          // o minimapa mora na aba "Mapa" do Início
  if (!slot) return;
  estilos();
  if (!MP.mini) {
    const el = document.createElement('section'); el.className = 'mpmini'; el.setAttribute('aria-label', 'Mapa da carteira');
    el.innerHTML = `<div class="mpmini-map carregando">
        <div id="mpMiniMap" data-go="mapa" role="button" tabindex="0" aria-label="Abrir o mapa"></div>
        <div class="mpmini-top" data-go="mapa"><b>Sua carteira no mapa</b><span id="mpMiniSub"></span></div>
        <button type="button" class="mpmini-open" data-go="mapa" aria-label="Abrir o mapa em tela cheia">${SVG('<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>', 18)}</button>
        <div class="mpmini-side" role="group" aria-label="Ações do mapa">
          <button type="button" data-mpminiact="busca" aria-label="Buscar comércio ou cliente">${ic('search', 19)}<span>Buscar</span></button>
          <button type="button" data-mpminiact="perto" aria-label="Perto de mim">${ic('target', 19)}<span>Perto</span></button>
          <button type="button" data-mpminiact="px" class="px" aria-label="Prospectar nesta área">${SVG(IC_EST, 19)}<span>Prospectar</span></button>
          <button type="button" data-mpminiact="novo" aria-label="Novo estabelecimento">${ic('plus', 19)}<span>Novo</span></button>
        </div>
        <div class="mpmini-load"><i></i>Carregando o mapa…</div>
      </div>
      <div class="mpmini-cats" id="mpMiniCats" role="group" aria-label="Filtrar e abrir o mapa"></div>
      <div id="mpMiniInd"></div>`;
    MP.mini = { el, map: null, layer: null, sig: '' };
  }
  const re = MP.mini.el.parentNode !== slot;
  if (re) slot.appendChild(MP.mini.el);
  miniAtualizar(re);
}
window.mpIndCount = () => { try { return indicacoes().length; } catch (e) { return 0; } };
/* conteúdo das abas "Plano do mapa" e "Indicações" do cartão Equipe IA, no Início */
function homeRefresh() { clearTimeout(MP.tHome); MP.tHome = setTimeout(() => { if (state.view === 'home' && typeof window.renderHome === 'function') window.renderHome(); }, 250); }
function indRow(i) {
  return `<button type="button" class="row" data-mpind="${esc(i.id)}"><span class="av" style="background:${COR.ind};color:#fff">◆</span><span class="main"><span class="t">${esc(i.nome)}</span><span class="s">${esc([i.ramo, i.tpv ? 'TPV ' + i.tpv : '', i.bairro, i.ag ? 'na agenda ' + quandoTxt(i.dia) : i.dia > today() ? quandoTxt(i.dia) : ''].filter(Boolean).join(' · '))}</span></span>${ic('chev', 18)}</button>`;
}
window.mpPlanoHome = () => {
  const P = MP.plano, A = P.data === today() ? P.acoes || [] : [];
  let h = '';
  if (MP.rel2.busy) h += `<div class="thinking"><i></i>Lendo ${MP.rel2.n || ''} relatórios de visita…</div>`;
  else if (P.busy) h += `<div class="thinking"><i></i>Montando o plano de hoje com base nos seus relatórios…</div>`;
  if (A.length) h += `<div class="mpplano">${A.slice(0, 3).map((a, i) => `<button type="button" class="mpacao" data-mpacao="${i}"><b>${esc(a.titulo)}</b><span>${esc(a.texto)}</span>${a.filtro || a.ids.length ? '<em>Ver no mapa ›</em>' : ''}</button>`).join('')}</div>`;
  else if (!P.busy && !MP.rel2.busy) h += `<div class="hint">O agente lê o que você escreve nos relatórios (quem usa Rede, quem travou na RAV ou na taxa…) e monta as ações do dia no mapa. Roda sozinho uma vez por dia útil.</div>`;
  if (!P.busy && !MP.rel2.busy) h += `<button type="button" class="lnk" data-mpplanogo style="align-self:flex-start">${A.length ? 'Refazer o plano' : 'Montar o plano agora'}</button>`;
  return h;
};
window.mpIndHome = () => {
  const I = indicacoes(), soS = I.filter(i => !i.ag).length, hj = I.filter(i => i.dia <= today()), V = (hj.length ? hj : I).slice(0, 3);
  let h = '';
  if (MP.ind.busy) h += `<div class="thinking"><i></i>${esc(MP.ind.msg || 'Prospector escolhendo as indicações…')}</div>`;
  if (I.length) h += `<div class="list">${V.map(indRow).join('')}</div><div class="iaacts">${soS ? `<button type="button" class="btn sm primary" data-mpagtodas>${ic('cal', 16)}Mandar para a agenda</button>` : ''}<button type="button" class="btn sm" data-mpminicat="ind">${ic('pin', 16)}Ver no mapa (${I.length})</button></div>`;
  else if (!MP.ind.busy) h += `<div class="hint">${esc(MP.ind.err || 'O Prospector escolhe sozinho empresas para visitar perto do seu roteiro, com TPV estimado e ramo.')}</div><button type="button" class="btn sm" data-mpindgo style="align-self:flex-start">${SVG(IC_EST, 16)}Gerar indicações agora</button>`;
  return h;
};
(function () {                 // depois de cada desenho do Início, recoloca o minimapa abaixo do resumo
  const orig = window.renderHome;
  if (typeof orig !== 'function' || orig.__mp) return;
  const novo = function () { const r = orig.apply(this, arguments); try { miniMount(); } catch (e) { console.error(e); } return r; };
  novo.__mp = true; window.renderHome = novo;
})();

/* ---------- comércios da rua (OpenStreetMap) ---------- */
// servidores públicos do OpenStreetMap (Overpass). Andam sobrecarregados em 2026: tenta vários, começa pelo último que respondeu
const OVP = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const OVP_OK = 'vc-ovp-ok', CKEY = 'vc-comercios-v1', CDIAS = 21;
/* comércios já baixados ficam guardados no aparelho: a rua abre na hora e não depende do servidor estar livre */
const boxTem = (b, s, w, n, e) => b[0] <= s && b[1] <= w && b[2] >= n && b[3] >= e;
try {
  const o = JSON.parse(localStorage.getItem(CKEY) || '{}') || {}, lim = Date.now() - CDIAS * 864e5;
  (o.boxes || []).forEach(b => { if (Array.isArray(b) && b[4] > lim) MP.com.boxes.push(b); });
  (o.items || []).forEach(c => { if (c && c.id && c.p) MP.com.items.set(c.id, c); });
} catch (e) {}
function comSalvar() {
  const its = [...MP.com.items.values()].slice(-2500), bx = MP.com.boxes.slice(-60);
  for (let i = 0; i < 3; i++) {
    try { localStorage.setItem(CKEY, JSON.stringify({ boxes: bx.slice(i * 20), items: its.slice(i * 800) })); return; } catch (e) {}
  }
}
async function ovpPedir(q) {
  let pri = ''; try { pri = localStorage.getItem(OVP_OK) || ''; } catch (e) {}
  const L0 = OVP.includes(pri) ? [pri, ...OVP.filter(u => u !== pri)] : OVP;
  for (let volta = 0; volta < 2; volta++) {
    for (const u of L0) {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 22000);
      try {
        const r = await fetch(u, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ac.signal });
        if (!r.ok) continue;                       // 429 / 504 / 406: servidor cheio, vai para o próximo
        const j = await r.json();
        if (!j || !Array.isArray(j.elements)) continue;
        if (!j.elements.length && j.remark && /timed out|runtime error/i.test(j.remark)) continue;
        try { localStorage.setItem(OVP_OK, u); } catch (e) {}
        return j;
      } catch (e) { } finally { clearTimeout(t); }
    }
    if (volta === 0) { msg('Servidor do mapa cheio, tentando de novo…'); await sleep(4000); if (!MP.com.on) return null; }
  }
  return null;
}
const TIPO = {
  supermarket: 'Supermercado', convenience: 'Mercadinho / conveniência', bakery: 'Padaria', butcher: 'Açougue', clothes: 'Loja de roupas', shoes: 'Calçados',
  hairdresser: 'Salão / barbearia', beauty: 'Estética', hardware: 'Ferragens', doityourself: 'Material de construção', car_repair: 'Oficina', car_parts: 'Autopeças',
  mobile_phone: 'Celulares', electronics: 'Eletrônicos', furniture: 'Móveis', jewelry: 'Joalheria', optician: 'Ótica', pet: 'Pet shop', cosmetics: 'Cosméticos',
  gift: 'Presentes', florist: 'Floricultura', alcohol: 'Bebidas', beverages: 'Bebidas', variety_store: 'Variedades', greengrocer: 'Hortifrúti', kiosk: 'Banca / quiosque',
  stationery: 'Papelaria', books: 'Livraria', toys: 'Brinquedos', sports: 'Esportes', bicycle: 'Bicicletas', motorcycle: 'Motos', tyres: 'Pneus', car: 'Veículos',
  computer: 'Informática', mall: 'Shopping', department_store: 'Loja de departamento', general: 'Armazém', fabric: 'Tecidos', bed: 'Colchões', perfumery: 'Perfumaria',
  chemist: 'Drogaria', confectionery: 'Doceria', ice_cream: 'Sorveteria', restaurant: 'Restaurante', cafe: 'Café / lanchonete', fast_food: 'Lanchonete', bar: 'Bar',
  pub: 'Bar', pharmacy: 'Farmácia', fuel: 'Posto', dentist: 'Dentista', clinic: 'Clínica', doctors: 'Consultório', veterinary: 'Veterinário', marketplace: 'Feira / mercado',
  car_wash: 'Lava-jato', fitness_centre: 'Academia', tailor: 'Costureira', laundry: 'Lavanderia', copyshop: 'Copiadora / gráfica', houseware: 'Utilidades', paint: 'Tintas',
  bag: 'Bolsas', boutique: 'Boutique', farm: 'Produtos agropecuários', frozen_food: 'Congelados', deli: 'Delicatessen', seafood: 'Peixaria', wine: 'Adega', tobacco: 'Tabacaria'
};
function comTipo(t) { const v = t.shop || t.amenity || t.craft || t.leisure || ''; return TIPO[v] || (v ? tcase(v.replace(/_/g, ' ')) : 'Comércio'); }
function comEnd(t) { return [[t['addr:street'], t['addr:housenumber']].filter(Boolean).join(', '), t['addr:suburb'] || t['addr:neighbourhood']].filter(Boolean).join(' · '); }

function comToggle() {
  if (!MP.map) return;
  MP.com.on = !MP.com.on;
  if (!MP.com.on) { MP.com.layer.clearLayers(); if (MP.sel && String(MP.sel).startsWith('c:')) MP.sel = null; desenhar(); return; }
  desenhar();
  if (MP.map.getZoom() < 15) { toast('Mostrando os comércios da rua. Aproxime o mapa para ver os pontos.'); MP.map.setZoom(15); return; }
  comBuscar();
}
async function comBuscar() {
  if (!MP.com.on || !MP.map || MP.com.busy) return;
  if (MP.map.getZoom() < 15) { msg('Aproxime o mapa para ver os comércios da rua'); setTimeout(() => { if (!MP.px.busy && !MP.geo.busy) msg(''); }, 2500); return; }
  const vb = MP.map.getBounds();
  if (MP.com.boxes.some(b => boxTem(b, vb.getSouth(), vb.getWest(), vb.getNorth(), vb.getEast()))) { comDesenhar(); return; }
  comDesenhar();                     // mostra logo o que já está guardado enquanto busca o resto
  const b = vb.pad(0.15), box = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()], bb = box.map(v => v.toFixed(5)).join(',');
  const q = `[out:json][timeout:20];(nwr["shop"](${bb});nwr["amenity"~"^(restaurant|cafe|fast_food|bar|pub|pharmacy|ice_cream|fuel|dentist|clinic|doctors|veterinary|marketplace|car_wash)$"](${bb});nwr["craft"~"^(bakery|confectionery|tailor|optician|car_repair)$"](${bb});nwr["leisure"="fitness_centre"](${bb}););out center tags 700;`;
  MP.com.busy = true; msg('Carregando os comércios da rua…');
  const j = await ovpPedir(q);
  if (j) {
    j.elements.forEach(e => {
      const lat = e.lat != null ? e.lat : e.center && e.center.lat, lng = e.lon != null ? e.lon : e.center && e.center.lon;
      if (lat == null || !e.tags) return;
      MP.com.items.set(e.type[0] + e.id, { id: e.type[0] + e.id, p: { lat, lng }, t: e.tags });
    });
    box.push(Date.now()); MP.com.boxes.push(box); comSalvar(); MP.com.falhas = 0;
  }
  MP.com.busy = false;
  if (!MP.px.busy && !MP.geo.busy) msg('');
  const perto = [...MP.com.items.values()].some(c => vb.contains([c.p.lat, c.p.lng]));
  if (!j) {
    const f = MP.com.falhas = (MP.com.falhas || 0) + 1;
    if (f <= 3) {                                                    // até 3 novas tentativas sozinho
      toast(perto ? 'Servidor do mapa cheio: mostrando os comércios já guardados. Tento de novo sozinho.' : 'O servidor do mapa está cheio agora. Vou tentar de novo sozinho em alguns segundos.');
      clearTimeout(MP.com.t); MP.com.t = setTimeout(comBuscar, 15000 * f);
    } else { MP.com.falhas = 0; toast('O servidor do mapa continua cheio. Mexa no mapa daqui a pouco que eu busco de novo.'); }
  } else if (!perto) toast('O OpenStreetMap ainda não tem comércios cadastrados aqui.');
  comDesenhar();
}
function comLead(c) {             // esse comércio já é da carteira? (mesmo nome a menos de 80 m)
  const n = nrm(c.t.name || ''); if (n.length < 3) return null;
  let best = null;
  MP.pts.forEach(v => {
    if (v.x.sug) return;
    const ln = nrm(v.x.l.nome || '');
    if ((ln.includes(n) || n.includes(ln)) && ln.length >= 3 && hav(c.p, v.x.p) < 0.08) best = v.x;
  });
  return best;
}
function comDesenhar() {
  if (!MP.map || !MP.com.layer) return;
  MP.com.layer.clearLayers();
  if (!MP.com.on || MP.map.getZoom() < 15) return;
  const L = window.L, vb = MP.map.getBounds().pad(0.3);
  MP.com.items.forEach(c => {
    if (!vb.contains([c.p.lat, c.p.lng])) return;
    const lx = comLead(c), sel = MP.sel === 'c:' + c.id, nome = c.t.name || comTipo(c.t);
    const m = L.marker([c.p.lat, c.p.lng], {
      icon: L.divIcon({ html: `<div class="mpcom${lx ? ' cart' : ''}${sel ? ' sel' : ''}" style="--c:${lx ? COR[lx.cat] : '#5F6B7A'}"><i></i><span>${esc(nome)}</span></div>`, className: 'mpicon', iconSize: [14, 14], iconAnchor: [7, 7] }),
      title: nome, keyboard: true, zIndexOffset: sel ? 900 : -100
    });
    m.on('click', () => { if (MP.fix) return; MP.pxOpen = false; MP.com.pick = null; MP.sel = 'c:' + c.id; desenhar(); centrar(c.p); });
    MP.com.layer.addLayer(m);
  });
}
function cartaoCom(c) {
  const t = c.t, nome = t.name || '', lx = comLead(c);
  const tel = t.phone || t['contact:phone'] || t['contact:whatsapp'] || t.mobile || '';
  const insta = t['contact:instagram'] || t.instagram || '', site = t.website || t['contact:website'] || '';
  const end = comEnd(t), pk = MP.com.pick;
  let h = `<div class="mph" style="--c:${lx ? COR[lx.cat] : '#5F6B7A'}"><span class="mpdot"></span><div class="main"><b>${esc(nome || comTipo(t))}</b><span>${esc(comTipo(t))}${lx ? ' · na carteira' : ''}</span></div><button type="button" class="mpx" data-mpclose aria-label="Fechar">${ic('x', 18)}</button></div>`;
  if (end) h += `<div class="mpsub">${esc(end)}</div>`;
  if (tel) h += `<div class="mpsub">Telefone: <b style="user-select:all">${esc(tel)}</b></div>`;
  if (t.opening_hours) h += `<div class="mpsub">Horário: ${esc(t.opening_hours)}</div>`;
  if (insta || site) h += `<div class="mpacts">${insta ? `<a class="btn sm" href="${esc(/^https?:/.test(insta) ? insta : 'https://instagram.com/' + insta.replace(/^@/, ''))}" target="_blank" rel="noopener">Instagram</a>` : ''}${site ? `<a class="btn sm" href="${esc(/^https?:/.test(site) ? site : 'https://' + site)}" target="_blank" rel="noopener">Site</a>` : ''}</div>`;
  if (lx) {
    return h + `<div class="mpacts"><button type="button" class="btn sm primary" data-open="${esc(lx.l.id)}">Abrir ficha de ${esc(lx.l.nome)}</button><a class="btn sm" href="${rota(c.p)}" target="_blank" rel="noopener">${ic('route', 16)}Como chegar</a></div>`;
  }
  if (pk && pk.busy) h += `<div class="thinking"><i></i>Procurando ${esc(nome)} na base da Receita…</div>`;
  else if (pk && pk.list && pk.list.length) {
    h += `<div class="mpsub"><b>É alguma destas empresas?</b></div><div class="mpopt">${pk.list.map((x, i) => `<button type="button" data-mpcpick="${i}"><b>${esc(nomeJ(x.j))}</b><span>${esc(ppAddr(x.j))} · CNPJ ${cnpjMask(x.d)}</span></button>`).join('')}</div>`;
  } else if (pk && pk.none) h += `<div class="mpwarn">Não achei "${esc(nome)}" na base da Receita da Paraíba. Pode estar com outro nome na Receita, ou ser informal.</div>`;
  h += `<div class="mpacts">`;
  if (nome && !(pk && (pk.busy || pk.list))) h += `<button type="button" class="btn sm primary" data-mpccnpj>${SVG(IC_EST, 16)}Achar CNPJ e potencial</button>`;
  h += `<button type="button" class="btn sm" data-mpcadd>${ic('plus', 16)}Adicionar${nome ? ' sem CNPJ' : ''}</button><a class="btn sm" href="${rota(c.p)}" target="_blank" rel="noopener">${ic('route', 16)}Como chegar</a></div>`;
  return h + `<div class="mpsub" style="font-size:11.5px">Dados do OpenStreetMap, podem estar desatualizados.</div>`;
}
async function comCnpj() {
  const id = MP.sel && String(MP.sel).startsWith('c:') ? MP.sel.slice(2) : null, c = id && MP.com.items.get(id);
  if (!c || !c.t.name) return;
  if (!(typeof VCS !== 'undefined' && VCS && VCS.base)) { toast('A base da Receita não está disponível agora.'); return; }
  MP.com.pick = { id, busy: true }; cartao();
  try {
    const cidade = c.t['addr:city'] || MP.cidade || 'Campina Grande';
    const rows = await VCS.base.buscar({ p_cnaes: null, p_texto: c.t.name, p_municipio: pxNorm(cidade) || null, p_bairros: null, p_cep_ref: null,
      p_so_tel: false, p_novas_meses: null, p_porte: null, p_excluir: null, p_limite: 8, p_offset: 0 });
    if (MP.sel !== 'c:' + id) return;
    const tok = nrm(c.t.name).split(/\s+/).filter(w => w.length > 2), rua = nrm(c.t['addr:street'] || ''), num = String(c.t['addr:housenumber'] || '');
    const L = (rows || []).map(r => pxItem(r, {})).map(x => {
      const j = x.j, nm = nrm((j.nome_fantasia || '') + ' ' + (j.razao_social || '')), lg = nrm(j.logradouro || '');
      x.sc = tok.filter(w => nm.includes(w)).length * 2 + (rua && lg && (rua.includes(lg) || lg.includes(rua.replace(/^(rua|avenida|av|travessa)\s+/, ''))) ? 3 : 0) + (num && String(j.numero || '') === num ? 2 : 0);
      return x;
    }).filter(x => x.sc >= 2).sort((a, b) => b.sc - a.sc);
    if (L.length && (L.length === 1 || L[0].sc - L[1].sc >= 3) && L[0].sc >= 4) { MP.com.pick = null; virarSug(L[0], c); return; }
    MP.com.pick = L.length ? { id, list: L.slice(0, 4) } : { id, none: true };
  } catch (e) { MP.com.pick = null; toast('Não consegui buscar agora. Confira a internet e tente de novo.'); }
  cartao();
}
function virarSug(it, c) {
  const ja = naCarteira(it.d);
  if (ja) { toast('Esse CNPJ já está na carteira'); MP.sel = ja.id; MP.com.pick = null; desenhar(); return; }
  const ca = PX.cache && PX.cache[it.d];
  const soc = [];
  const ig = c.t['contact:instagram'] || c.t.instagram;
  if (ig) { const url = /^https?:/.test(ig) ? ig : 'https://instagram.com/' + ig.replace(/^@/, ''); soc.push({ net: 'instagram', h: url.replace(/\/+$/, '').split('/').pop(), url, title: '' }); }
  const tel = dig(c.t.phone || c.t['contact:phone'] || c.t['contact:whatsapp'] || c.t.mobile || '').replace(/^55(?=\d{10,11}$)/, '');
  const x = { d: it.d, j: it.j, seg: pxSegDe(it.j.cnae) || '', ia: ca && ca.ia || null, soc: ca && ca.soc && ca.soc.length ? ca.soc : soc,
    web: ca && ca.web || (tel ? { tel, whats: '', site: c.t.website || '' } : null), p: { lat: c.p.lat, lng: c.p.lng, q: 'exato' }, em: Date.now() };
  MP.sug.set(x.d, x); saveSug();
  MP.on.sug = true; MP.com.pick = null; MP.sel = 's:' + x.d;
  MP.px.onde = MP.px.onde || MP.cidade || 'Campina Grande';
  desenhar(); centrar(x.p);
  rankIA([x]);
}
async function comAdd() {
  const id = MP.sel && String(MP.sel).startsWith('c:') ? MP.sel.slice(2) : null, c = id && MP.com.items.get(id);
  if (!c) return;
  const t = c.t, nome = t.name || prompt('Nome do estabelecimento:', comTipo(t));
  if (!nome) return;
  const tel = dig(t.phone || t['contact:phone'] || t['contact:whatsapp'] || t.mobile || '').replace(/^55(?=\d{10,11}$)/, '');
  const insta = t['contact:instagram'] || t.instagram || '';
  const l = leadBase({ nome: String(nome).trim(), telefone: fmtTel(tel), rua: t['addr:street'] || '', numero: t['addr:housenumber'] || '',
    endereco: [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(', '), bairro: t['addr:suburb'] ? ppBairro(t['addr:suburb']) : '',
    cidade: t['addr:city'] || MP.cidade || 'Campina Grande', cep: dig(t['addr:postcode']).length === 8 ? cepMask(dig(t['addr:postcode'])) : '',
    lat: +c.p.lat.toFixed(6), lng: +c.p.lng.toFixed(6), instagram: insta ? (/^https?:/.test(insta) ? insta : 'https://instagram.com/' + insta.replace(/^@/, '')) : '',
    obs: ['Tipo: ' + comTipo(t), t.opening_hours ? 'Horário: ' + t.opening_hours : '', 'Encontrado no Mapa (comércios da rua, OpenStreetMap).'].filter(Boolean).join('\n') });
  try { await store.save(l); MP.on.pot = true; MP.sel = l.id; MP.com.pick = null; toast(l.nome + ' adicionado à carteira (pin azul)'); setTimeout(desenhar, 150); }
  catch (e) { toast('Não foi possível salvar'); }
}

function toqueIniciar(p) {
  toqueFim();
  const m = window.L.marker(p, { interactive: false, zIndexOffset: 1900, icon: window.L.divIcon({ html: '<div class="mpin fix novo ap"><b>+</b></div>', className: 'mpicon', iconSize: [42, 42], iconAnchor: [21, 51] }) }).addTo(MP.map);
  MP.toque = { m, p: { lat: p.lat, lng: p.lng } };
  cartao();
}
function toqueFim() { if (!MP.toque) return; try { MP.map.removeLayer(MP.toque.m); } catch (e) {} MP.toque = null; }
/* ---------- novo estabelecimento pelo mapa (botão + ou toque longo no mapa) ---------- */
function novoIniciar(p, gps) {
  if (!MP.map) return;
  fimAjuste(); novoFim(); toqueFim(); MP.pxOpen = false; MP.sel = null; MP.com.pick = null;
  const c = p || MP.map.getCenter();
  const m = window.L.marker(c, {
    draggable: true, zIndexOffset: 2000, autoPan: true,
    icon: window.L.divIcon({ html: '<div class="mpin fix novo"><b>+</b></div>', className: 'mpicon', iconSize: [42, 42], iconAnchor: [21, 51] })
  }).addTo(MP.map);
  MP.novo = { m, end: null, endTxt: 'Procurando o endereço…', t: 0 };
  m.on('dragend', novoEndereco);
  MP.map.setView(c, Math.max(MP.map.getZoom(), 17));
  desenhar();
  novoEndereco();
  if (gps) novoGps();
  const w = $m('mpWrap'); if (w && w.getBoundingClientRect().top < 0) w.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
async function novoGps() {
  toast('Pegando sua localização…');
  const p = await getPos();
  if (!MP.novo) return;
  if (!p) { toast('Não consegui sua localização. Arraste o pin até o lugar.'); return; }
  MP.novo.m.setLatLng([p.lat, p.lng]); MP.map.setView([p.lat, p.lng], 18); novoEndereco();
}
function novoEndTxt(t) { if (MP.novo && t != null) MP.novo.endTxt = t; const e = $m('mpNvEnd'); if (e && MP.novo) e.textContent = MP.novo.endTxt; }
function novoEndereco() {
  if (!MP.novo) return;
  clearTimeout(MP.novo.t); MP.novo.end = null; novoEndTxt('Procurando o endereço…');
  MP.novo.t = setTimeout(async () => {
    const n = MP.novo; if (!n) return;
    const g = n.m.getLatLng(), o = await ondeFica({ lat: g.lat, lng: g.lng });
    if (MP.novo !== n) return;
    const g2 = n.m.getLatLng(); if (g2.lat !== g.lat || g2.lng !== g.lng) return;     // o pin mudou enquanto procurava
    n.end = o;
    novoEndTxt(o && (o.rua || o.bairro) ? [[o.rua, o.numero].filter(Boolean).join(', '), o.bairro, o.cidade].filter(Boolean).join(' · ') : 'Não achei o endereço aqui. Você completa depois na ficha.');
  }, 500);
}
function novoFim() {
  if (!MP.novo) return;
  try { MP.map.removeLayer(MP.novo.m); } catch (e) {}
  clearTimeout(MP.novo.t); MP.novo = null;
}
function cartaoNovo() {
  const adqs = [...new Set([...(typeof DEF !== 'undefined' && DEF.adq || []), ...(CFG.adq || [])].map(a => String(a || '').trim()).filter(Boolean))];
  const segs = segGroups().map(([p, t, a]) => `<optgroup label="${esc(t)}">${a.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('')}</optgroup>`).join('');
  return `<div class="mph" style="--c:var(--ink)"><span class="mpdot"></span><div class="main"><b>Novo estabelecimento</b><span>Arraste o pin ou toque no mapa no lugar certo</span></div><button type="button" class="mpx" data-mpnvno aria-label="Cancelar">${ic('x', 18)}</button></div>
    <div class="mpsub" id="mpNvEnd"></div>
    <div class="mpform">
      <input type="text" id="mpNvNome" placeholder="Nome do estabelecimento" autocomplete="off" enterkeyhint="next">
      <select id="mpNvSeg" aria-label="Segmento"><option value="">Segmento</option>${segs}</select>
      <input type="tel" id="mpNvTel" placeholder="Telefone ou WhatsApp" inputmode="tel" autocomplete="off">
      <select id="mpNvAdq" aria-label="Maquininha que usa hoje"><option value="">Usa hoje: não sei</option>${adqs.map(a => `<option value="${esc(a)}">Usa hoje: ${esc(a)}</option>`).join('')}</select>
      <select id="mpNvEtapa" aria-label="Etapa">${ETAPAS.filter(e => e[0] !== 'perdido').map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('')}</select>
      <textarea id="mpNvObs" rows="2" placeholder="Como foi? Ex.: usa Rede, acha a RAV cara, dono volta sexta"></textarea>
      <label class="k"><input type="checkbox" id="mpNvVis" checked>Estou visitando agora (registra a visita)</label>
    </div>
    <div class="mpacts"><button type="button" class="btn sm primary" data-mpnvok>${ic('done', 16)}Salvar no mapa</button><button type="button" class="btn sm" data-mpnvgps>${ic('target', 16)}Estou aqui</button><button type="button" class="btn sm" data-mpnvno>Cancelar</button></div>`;
}
async function novoSalvar() {
  if (!MP.novo) return;
  const val = id => (($m(id) || {}).value || '').trim();
  const nome = val('mpNvNome');
  if (!nome) { toast('Escreva o nome do estabelecimento'); const e = $m('mpNvNome'); if (e) e.focus(); return; }
  const g = MP.novo.m.getLatLng(), o = MP.novo.end || {}, obs = val('mpNvObs'), vis = !!($m('mpNvVis') || {}).checked;
  const n = new Date(), h = String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0'), d = today();
  const lat = +g.lat.toFixed(6), lng = +g.lng.toFixed(6);
  const l = leadBase({ nome, segmento: val('mpNvSeg'), telefone: fmtTel(dig(val('mpNvTel'))), adquirente: val('mpNvAdq'), etapa: val('mpNvEtapa') || 'prospeccao',
    lat, lng, rua: o.rua || '', numero: o.numero || '', endereco: [o.rua, o.numero].filter(Boolean).join(', '), bairro: o.bairro ? ppBairro(o.bairro) : '',
    cidade: o.cidade || cidadeTop(), cep: o.cep && o.cep.length === 8 ? cepMask(o.cep) : '', obs,
    historico: [{ d, t: (vis ? `Visita às ${h} (cadastrado pelo mapa)` : 'Cadastrado pelo mapa') + (obs ? ': ' + obs : '') }],
    visitas: vis ? [{ d, h, lat, lng }] : [] });
  const btn = document.querySelector('[data-mpnvok]'); if (btn) btn.disabled = true;
  try {
    await store.save(l);
    novoFim(); MP.on[catDe(l)] = true; MP.rel = ''; MP.soIds = null; MP.sel = l.id;
    toast(nome + ' salvo no mapa');
    setTimeout(desenhar, 150);
  } catch (e) { if (btn) btn.disabled = false; toast('Não foi possível salvar'); }
}

/* achar o CNPJ de um cliente sem CNPJ (pelo nome, na base da Receita) */
async function leadCnpj(id) {
  const l = find(id); if (!l) return;
  if (!temBase()) { toast('A base da Receita não está disponível agora.'); return; }
  MP.lc = { id, busy: true }; cartao();
  try {
    const cep = dig(l.cep);
    const rows = await comTempo(VCS.base.buscar({ p_cnaes: null, p_texto: l.nome, p_municipio: pxNorm(cidadeDe(l)) || null, p_bairros: null, p_cep_ref: cep.length === 8 ? cep : null,
      p_so_tel: false, p_novas_meses: null, p_porte: null, p_excluir: null, p_limite: 8, p_offset: 0 }), 30000, 'base da Receita');
    const L = (rows || []).map(r => pxItem(r, {})).filter(x => !naCarteira(x.d)).slice(0, 5);
    MP.lc = L.length ? { id, list: L } : { id, none: true };
  } catch (e) { MP.lc = null; toast(e && e.passo ? 'A base da Receita demorou demais. Tente de novo.' : 'Não consegui buscar agora.'); }
  cartao();
}
async function leadCnpjPick(i) {
  const pk = MP.lc, it = pk && pk.list && pk.list[i]; if (!it) return;
  const j = it.j, pkk = ppPorte(j);
  const socios = (j.qsa || []).map(q => q.nome_socio ? tcase(q.nome_socio) + (q.qualificacao_socio ? ` — ${q.qualificacao_socio}` : '') : '').filter(Boolean);
  const cep = ppDig(j.cep), tel = pxTel(j.ddd_telefone_1) || pxTel(j.ddd_telefone_2);
  MP.lc = null;
  await patchLead(pk.id, u => {
    u.cnpj = cnpjMask(it.d); u.razao = tcase(j.razao_social || '');
    if (!u.socios && socios.length) u.socios = socios.join('\n');
    if (!u.decisor && socios[0]) u.decisor = socios[0].split(' — ')[0];
    if (!u.email && j.email) u.email = String(j.email).toLowerCase();
    if (!u.telefone && tel) u.telefone = fmtTel(tel);
    if (!u.cep && cep.length === 8) u.cep = cepMask(cep);
    if (!u.rua && j.logradouro) { u.rua = tcase([j.descricao_tipo_logradouro, j.logradouro].filter(Boolean).join(' ')); u.numero = u.numero || (j.numero && !/^s\/?n$/i.test(j.numero) ? String(j.numero) : ''); u.endereco = u.rua + (u.numero ? ', ' + u.numero : ''); }
    if (!u.bairro && j.bairro) u.bairro = ppBairro(j.bairro);
    if (!u.segmento) u.segmento = pxSegDe(j.cnae) || '';
    u.obs = [u.obs, j.cnae_fiscal_descricao ? 'Atividade (CNAE): ' + j.cnae_fiscal_descricao : '', pkk && PORTE[pkk] ? `Porte: ${PORTE[pkk][0]}, ${PORTE[pkk][1]}` : ''].filter(Boolean).join('\n');
    return u;
  }, 'CNPJ salvo na ficha');
  desenhar();
}

/* ---------- leitura dos relatórios de visita ---------- */
const MOT = [
  ['rav', 'Antecipação / RAV', /antecip|\brav\b|mesmo dia|\bd\s?\+?\s?0\b|receb\w* na hora|receb\w* no dia/i],
  ['taxa', 'Taxa alta (MDR)', /\btaxas?\b|\bmdr\b|\bcaro\b|cara demais|mais barat|pre[cç]o/i],
  ['aluguel', 'Aluguel da máquina', /aluguel|mensalidade/i],
  ['fidelidade', 'Contrato / fidelidade', /fidelidade|contrato|multa/i],
  ['banco', 'Banco / domicílio', /domic[ií]lio|gerente do banco|conta (?:no|na|do|da) (?:banco|itau|itaú|bb|caixa|bradesco)/i],
  ['suporte', 'Suporte / atendimento', /suporte|atendimento|assist[eê]ncia|bobina|m[aá]quina (?:quebr|trav)/i],
  ['decisor', 'Dono / decisor ausente', /dono n[aã]o|decisor|s[oó]cio n[aã]o|n[aã]o estava|voltar outro dia/i],
  ['interesse', 'Sem interesse', /sem interesse|n[aã]o (?:quis|quer|tem interesse)|satisfeit/i]
];
const MOTN = Object.fromEntries(MOT.map(m => [m[0], m[1]]));
const MOT_PERDA = { 'Taxa / preço': 'taxa', 'Prazo de recebimento': 'rav', 'Contrato ou fidelidade com o atual': 'fidelidade', 'Decisor não aprovou': 'decisor', 'Não quis trocar de maquininha': 'interesse', 'Sem interesse no momento': 'interesse' };
const ADQ_RX = [['Rede', /\bredecard\b|\brede\s*(?:itau|itaú)\b|(?:usa|usam|com a|na|da|pela|maquininha da|m[aá]quina da|cliente da|trabalha com a)\s+rede\b/i], ['Cielo', /cielo/i], ['Stone', /\bstone\b/i], ['Ton', /\bton\b|\btonzinha/i],
  ['PagBank', /pag ?bank|pag ?seguro|moderninha/i], ['Mercado Pago', /mercado ?pago/i], ['SumUp', /sum ?up/i], ['InfinitePay', /infinite ?pay|infinitepay/i], ['Safra', /safra ?pay|\bsafra\b/i],
  ['Getnet', /getnet/i], ['Sicredi', /sicredi/i], ['Vero', /\bvero\b/i], ['C6 Pay', /\bc6\b/i]];
const AUTO_OBS = /^(Ramo|Atividade \(CNAE\)|Porte|TPV estimado|Potencial \(IA\)|Instagram|Facebook|Indicação de visita|Encontrado no Mapa|Tipo|Horário):?/i;
const RKEY = 'vc-mapa-rel-v1';
let REL = {};
try { REL = JSON.parse(localStorage.getItem(RKEY) || '{}') || {}; } catch (e) { REL = {}; }
const saveREL = () => { try { localStorage.setItem(RKEY, JSON.stringify(REL)); } catch (e) {} };
const hs = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h.toString(36); };
function relTexto(l) {
  const H = (l.historico || []).map(h => String(h && h.t || '').trim()).filter(t => t && !/^Check-in de visita às/i.test(t) && !/^Proposta montada/i.test(t)).slice(-6);
  const obs = String(l.obs || '').split('\n').map(s => s.trim()).filter(s => s && !AUTO_OBS.test(s)).join(' ').slice(0, 400);
  return [l.motivoPerda ? 'Motivo da perda: ' + l.motivoPerda : '', l.concorrente ? 'Concorrente citado: ' + l.concorrente : '', obs, ...H].filter(Boolean).join('\n');
}
const RXM = new Map();
function relRegex(l, txt, h) {
  const k = l.id + '|' + h; if (RXM.has(k)) return RXM.get(k);
  const sem = txt.replace(/^Concorrente citado: .*$/m, '');
  let adq = ''; for (const [n, rx] of ADQ_RX) if (rx.test(sem)) { adq = n; break; }
  const mot = MOT.filter(m => m[2].test(sem.replace(/^Motivo da perda: .*$/m, ''))).map(m => m[0]);
  if (MOT_PERDA[l.motivoPerda]) mot.push(MOT_PERDA[l.motivoPerda]);
  const tx = (sem.match(/(?:rav|antecipa\w*|taxa|mdr|cr[eé]dito|d[eé]bito|d\s?\+?\s?0)[^.\n%]{0,25}?\d+(?:[.,]\d+)?\s*%/i) || [])[0] || '';
  const r = { adq, motivos: [...new Set(mot)], taxa: tx.slice(0, 50) };
  RXM.set(k, r); return r;
}
function relDe(l) {
  const txt = relTexto(l);
  if (!txt && !(l.adquirente || '').trim()) return null;
  const h = hs(txt), c = REL[l.id], ok = c && c.h === h && c.ia;
  const r = ok ? c : relRegex(l, txt, h);
  return { adq: (l.adquirente || '').trim() || r.adq || '', motivos: r.motivos || [], taxa: r.taxa || '', resumo: ok ? c.resumo || '' : '', ia: !!ok };
}
function relPendentes() {
  return (state.leads || []).map(l => ({ l, t: relTexto(l) })).filter(o => o.t.length >= 12 && !(REL[o.l.id] && REL[o.l.id].h === hs(o.t) && REL[o.l.id].ia));
}
async function relIA(manual) {
  const S = IA(); if (!S || MP.rel2.busy) return;
  const P = relPendentes().slice(0, 75);
  if (!P.length) { if (manual) toast('Os relatórios já estão lidos'); return; }
  const adqs = [...new Set([...(typeof DEF !== 'undefined' && DEF.adq || []), ...(CFG.adq || []), ...ADQ_RX.map(a => a[0])])];
  MP.rel2 = { busy: true, n: P.length }; if (MP.pxOpen) cartao(); miniAtualizar(); homeRefresh();
  try {
    for (let i = 0; i < P.length; i += 25) {
      const B = P.slice(i, i + 25);
      const prompt = `Você lê os relatórios de visita de ${userName()}, vendedor de maquininha da Getnet, e organiza cada cliente para o mapa.
Clientes (JSON):
${JSON.stringify(B.map(o => ({ id: o.l.id, nome: o.l.nome, etapa: stageName(o.l.etapa), adquirenteCadastrada: o.l.adquirente || '', relatos: o.t.split('\n') })))}

Para cada cliente responda:
- "adq": a adquirente/maquininha que o cliente usa hoje, uma destas: ${adqs.join(', ')}; ou "" se o relato não disser. Só ponha "Rede" quando for a adquirente Rede (Itaú), não "rede de lojas" nem "rede social". "Concorrente citado" é quem fez proposta, não a que ele usa.
- "motivos": lista com os códigos do que travou ou preocupa o cliente: rav (antecipação, receber no mesmo dia, RAV), taxa (taxa/MDR alta, preço), aluguel, fidelidade (contrato, multa), banco (domicílio bancário, gerente do banco), suporte, decisor (dono ausente, sócio decide), interesse (não quer trocar). Lista vazia se não houver.
- "taxa": taxa ou condição que o cliente citou, ex.: "RAV 1,9% na Rede", até 8 palavras, ou "".
- "resumo": até 15 palavras: o que aconteceu e o próximo passo.
Responda só com JSON: {"itens":[{"id":"","adq":"","motivos":[],"taxa":"","resumo":""}]}`;
      const r = await comTempo(S.json(prompt, { modelTier: 'default', maxTokens: 4000 }), 120000, 'IA');
      const T = v => String(v == null ? '' : v).trim();
      const by = new Map(B.map(o => [o.l.id, o]));
      (Array.isArray(r && r.itens) ? r.itens : []).forEach(o => {
        const b = by.get(T(o.id)); if (!b) return;
        const adq = adqs.find(a => a.toLowerCase() === T(o.adq).toLowerCase()) || '';
        const mot = (Array.isArray(o.motivos) ? o.motivos : []).map(m => T(m).toLowerCase()).filter(m => MOTN[m]);
        if (MOT_PERDA[b.l.motivoPerda] && !mot.includes(MOT_PERDA[b.l.motivoPerda])) mot.push(MOT_PERDA[b.l.motivoPerda]);
        REL[b.l.id] = { h: hs(b.t), ia: true, adq, motivos: [...new Set(mot)], taxa: T(o.taxa).slice(0, 60), resumo: T(o.resumo).slice(0, 140) };
      });
      saveREL(); refresh();
    }
  } catch (e) { if (manual) toast('Não consegui ler os relatórios agora.'); }
  MP.rel2 = { busy: false }; refresh(); miniAtualizar(); homeRefresh(); if (MP.pxOpen) cartao();
}
function relOpcoes() {
  const A = {}, Mo = {};
  (state.leads || []).forEach(l => { const r = relDe(l); if (!r) return; if (r.adq) A[r.adq] = (A[r.adq] || 0) + 1; r.motivos.forEach(m => { Mo[m] = (Mo[m] || 0) + 1; }); });
  return { A: Object.entries(A).sort((a, b) => b[1] - a[1]), Mo: MOT.filter(m => Mo[m[0]]).map(m => [m[0], m[1], Mo[m[0]]]) };
}
function relPassa(l) {
  if (!MP.rel) return true;
  const r = relDe(l); if (!r) return false;
  const v = MP.rel.slice(2);
  return MP.rel[0] === 'a' ? r.adq === v : r.motivos.includes(v);
}
function insights() {
  const A = {}, Mo = {}, T = [];
  (state.leads || []).forEach(l => {
    const r = relDe(l); if (!r) return;
    if (r.adq) A[r.adq] = (A[r.adq] || 0) + 1;
    r.motivos.forEach(m => { const o = Mo[MOTN[m]] = Mo[MOTN[m]] || { clientes: 0, perdidos: 0, adquirentes: {} }; o.clientes++; if (l.etapa === 'perdido') o.perdidos++; if (r.adq) o.adquirentes[r.adq] = (o.adquirentes[r.adq] || 0) + 1; });
    if (r.taxa) T.push((r.adq && !r.taxa.toLowerCase().includes(r.adq.toLowerCase()) ? r.adq + ': ' : '') + r.taxa);
  });
  return { maquininhaQueUsamHoje: A, motivosEObjecoes: Mo, taxasCitadas: T.slice(0, 10) };
}
function insightsTxt() {
  const I = insights();
  if (!Object.keys(I.maquininhaQueUsamHoje).length && !Object.keys(I.motivosEObjecoes).length) return '';
  return `O QUE OS RELATÓRIOS DE VISITA DELE MOSTRAM (use para escolher e para a mensagem; ex.: se muitos travam na antecipação, destaque o Receba Já e a taxa de antecipação; se muitos usam uma adquirente, compare com ela sem inventar a taxa dela):
${JSON.stringify(I)}`;
}

/* ---------- Agente do mapa: plano do dia a partir dos relatórios ---------- */
const PKEY = 'vc-mapa-plano-v1';
try { const o = JSON.parse(localStorage.getItem(PKEY) || 'null'); if (o && o.data) MP.plano = { busy: false, data: o.data, acoes: o.acoes || [] }; } catch (e) {}
async function gerarPlano(manual) {
  const S = IA(); if (!S) { if (manual) toast('A IA ainda não está configurada no Supabase.'); return; }
  if (MP.plano.busy) return;
  MP.plano = { ...MP.plano, busy: true }; miniAtualizar(); homeRefresh(); if (MP.pxOpen) cartao();
  const t = today(), dias = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  try {
    const C = (state.leads || []).filter(l => l.etapa !== 'fechado').map(l => {
      const r = relDe(l) || { adq: '', motivos: [], taxa: '', resumo: '' }, vi = visita(l);
      return { id: l.id, nome: l.nome, bairro: l.bairro || '', segmento: segName(l.segmento) || '', etapa: stageName(l.etapa), adquirente: r.adq, motivos: r.motivos.map(m => MOTN[m]),
        taxaCitada: r.taxa, resumo: r.resumo, tpv: +l.tpv || 0, ultimaVisita: vi.last || '', proximoContato: l.proxData || '', _p: (r.motivos.length ? 2 : 0) + (r.adq ? 1 : 0) + (l.etapa === 'perdido' ? 1 : 0) };
    }).sort((a, b) => b._p - a._p).slice(0, 60).map(({ _p, ...o }) => o);
    const I = indicacoes().slice(0, 10).map(i => ({ nome: i.nome, ramo: i.ramo, tpv: i.tpv, bairro: i.bairro }));
    const prompt = `Você é o Agente do Mapa de ${userName()}, vendedor de campo da Getnet (maquininha Get Smart) em Campina Grande (PB). Hoje é ${dias[new Date(t + 'T12:00').getDay()]}, ${t}.
Ele escreve relatórios das visitas. Use o que os relatórios mostram para montar o plano de prospecção de hoje no mapa.

Tabela Getnet (Receba Já D2):
${agOfferTxt()}
${AG_REGRAS}

${insightsTxt()}

Clientes em aberto e perdidos (JSON):
${JSON.stringify(C)}

Indicações de visita de hoje do Prospector: ${JSON.stringify(I)}

Dê de 3 a 4 ações práticas para hoje, do tipo: recuperar clientes que travaram na antecipação/RAV levando o Receba Já; visitar quem usa uma adquirente específica e reclamou de taxa; voltar em quem pediu retorno ou estava sem o dono; aproveitar as indicações perto desses clientes. Use só o que está nos dados; não invente taxa da concorrência nem condição fora da tabela.
Para cada ação: "titulo" (até 8 palavras), "texto" (até 30 palavras: o que fazer e o argumento), "filtro" ("a:" + nome da adquirente, ou "m:" + código entre rav, taxa, aluguel, fidelidade, banco, suporte, decisor, interesse; ou "" se não couber), "ids" (até 8 ids dos clientes citados).
Responda só com JSON: {"acoes":[{"titulo":"","texto":"","filtro":"","ids":[]}]}`;
    const r = await comTempo(S.json(prompt, { modelTier: 'default', maxTokens: 2500 }), 120000, 'IA');
    const T = v => String(v == null ? '' : v).trim(), ids = new Set((state.leads || []).map(l => l.id));
    const A = (Array.isArray(r && r.acoes) ? r.acoes : []).slice(0, 4).map(a => {
      const f = T(a.filtro);
      return { titulo: T(a.titulo).slice(0, 80), texto: T(a.texto).slice(0, 240), filtro: /^a:.+/.test(f) || /^m:(rav|taxa|aluguel|fidelidade|banco|suporte|decisor|interesse)$/.test(f) ? f : '',
        ids: (Array.isArray(a.ids) ? a.ids : []).map(T).filter(i => ids.has(i)).slice(0, 8) };
    }).filter(a => a.titulo);
    MP.plano = { busy: false, data: t, acoes: A };
    try { localStorage.setItem(PKEY, JSON.stringify({ data: t, acoes: A })); } catch (e) {}
  } catch (e) { MP.plano = { ...MP.plano, busy: false }; if (manual) toast('O agente não conseguiu montar o plano agora. Tente de novo.'); }
  miniAtualizar(); refresh(); homeRefresh(); if (MP.pxOpen) cartao();
}
function autoAgente() {
  if (MP.agTentou || !IA() || !state.ready || state.local) return;
  const w = new Date(today() + 'T12:00').getDay();
  if (w === 0 || w === 6 || MP.plano.data === today()) return;
  if ((state.leads || []).length < 3) return;
  MP.agTentou = true;
  setTimeout(async () => { await relIA(false); await gerarPlano(false); }, 7000);
}
function planoHtml(noMapa) {
  const P = MP.plano, A = P.data === today() ? P.acoes || [] : [];
  if (!A.length && !P.busy && !MP.rel2.busy && !noMapa) return '';
  let h = `<div class="${noMapa ? 'mpsec' : 'card'}"><div class="card-h"><h2>${ic('spark', 18)}Agente do mapa · hoje</h2>${!P.busy && !MP.rel2.busy ? `<button type="button" class="lnk" data-mpplanogo>${A.length ? 'Refazer' : 'Montar plano'}</button>` : ''}</div>`;
  if (MP.rel2.busy) h += `<div class="thinking"><i></i>Lendo ${MP.rel2.n || ''} relatórios de visita…</div>`;
  else if (P.busy) h += `<div class="thinking"><i></i>Montando o plano de hoje com base nos seus relatórios…</div>`;
  if (A.length) h += `<div class="mpplano">${A.map((a, i) => `<button type="button" class="mpacao" data-mpacao="${i}"><b>${esc(a.titulo)}</b><span>${esc(a.texto)}</span>${a.filtro || a.ids.length ? `<em>Ver no mapa ›</em>` : ''}</button>`).join('')}</div>`;
  else if (noMapa && !P.busy && !MP.rel2.busy) h += `<div class="mpsub">O agente lê o que você escreve nos relatórios (quem usa Rede, quem travou na RAV ou na taxa…) e monta as ações do dia. Roda sozinho uma vez por dia útil.</div>`;
  return h + '</div>';
}
function aplicarAcao(i, abrir) {
  const a = (MP.plano.acoes || [])[i]; if (!a) return;
  MP.rel = a.filtro && !a.ids.length ? a.filtro : '';
  MP.soIds = a.ids.length ? { ids: new Set(a.ids), titulo: a.titulo } : null;
  MP.on = { ind: true, pot: true, neg: true, fech: true, perd: true, sug: true }; MP.per = 'tudo'; MP.seg = '';
  MP.pxOpen = false; MP.sel = null; MP.fitted = false;
  if (abrir) go('mapa'); else { desenhar(); verTodos(true); }
}

/* ---------- proposta e comparação no pin (hoje x concorrente x Getnet), salva na ficha ---------- */
const pnum = v => { const x = parseFloat(String(v == null ? '' : v).replace(/\s/g, '').replace('%', '').replace(',', '.')); return isFinite(x) ? x : null; };
function preal(v) {           // R$ digitado: "30.000", "30000", "1.234,56"
  let s = String(v == null ? '' : v).replace(/[^\d,.]/g, '');
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/[.,]/g, '');
  return +s || 0;
}
const real = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const pct = v => v == null ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
const MDR0 = () => ({ deb: '', av: '', p6: '', p12: '' });
const sv = v => v == null || v === '' ? '' : String(v).replace('.', ',');
function ofertaGN(S, tpv) {
  if (S.offer) { const o = GN.offers.find(x => x.id === S.offer); if (o) return o; }
  return GN.offers.find(x => x.id === (tpv < 30000 ? 'pj10' : tpv < 40000 ? 'pj30' : tpv < 60000 ? 'pj40' : 'pj60')) || GN.offers[0];
}
function taxaLado(S, m, tpv, set) {
  if (S.modo === 'gn') return gnRate(ofertaGN(S, tpv), set || S.set || 'promo', m);
  const n = m === 'deb' ? 0 : +m;
  const base = m === 'deb' ? pnum(S.mdr.deb) : n === 1 ? pnum(S.mdr.av) : n <= 6 ? pnum(S.mdr.p6) : (pnum(S.mdr.p12) != null ? pnum(S.mdr.p12) : pnum(S.mdr.p6));
  if (base == null) return null;
  const rav = pnum(S.rav); if (m === 'deb' || !S.ant || !rav) return base;
  return +((1 - (1 - base / 100) * (1 - rav / 100 * (n + 1) / 2)) * 100).toFixed(2);
}
function calcLado(S, D, set) {
  const tpv = preal(D.tpv), np = String(D.np || '3');
  const sh = [['deb', pnum(D.mix.deb) || 0], ['1', pnum(D.mix.av) || 0], [np, pnum(D.mix.parc) || 0]].filter(x => x[1] > 0);
  const r = { deb: taxaLado(S, 'deb', tpv, set), av: taxaLado(S, '1', tpv, set), parc: taxaLado(S, np, tpv, set) };
  let w = 0, s = 0; const miss = [];
  sh.forEach(([m, x]) => { const t = taxaLado(S, m, tpv, set); if (t == null) miss.push(m); else { w += x * t; s += x; } });
  if (!s) return { vazio: true, r };
  const p = w / s, alug = preal(S.alug), taxa = tpv * p / 100;
  return { p, taxa, alug, total: taxa + alug, r, miss, tpv };
}
function pzIni(l) {
  if (l.propMapa) { const o = JSON.parse(JSON.stringify(l.propMapa)); delete o.v; delete o.ts; return o; }
  const T = l.taxas || {}, fin = t => t ? { deb: sv(t.deb), av: sv(t['1']), p6: sv(t['6'] != null ? t['6'] : t['3'] != null ? t['3'] : t['2']), p12: sv(t['12'] != null ? t['12'] : t['10']) } : MDR0();
  const mx = l.mix || {}, tot = MODS.reduce((a, [m]) => a + (+mx[m] || 0), 0);
  let mix = { deb: '30', av: '40', parc: '30' }, np = '3';
  if (tot > 0) { let pr = 0, bv = -1; MODS.forEach(([m]) => { if (m !== 'deb' && m !== '1') { const v = +mx[m] || 0; pr += v; if (v > bv) { bv = v; np = m; } } }); mix = { deb: String(+mx.deb || 0), av: String(+mx['1'] || 0), parc: String(pr) }; }
  const temProp = T.prop && Object.values(T.prop).some(v => v != null && v !== '');
  return { cli: { adq: l.adquirente || '', mdr: fin(T.atual), rav: '', ant: false, alug: '' }, conc: { nome: l.concorrente || '', mdr: fin(T.conc), rav: '', ant: false, alug: '' },
    our: { modo: temProp ? 'mdr' : 'gn', offer: '', set: 'promo', mdr: fin(T.prop), rav: '', ant: false, alug: '0' }, tpv: l.tpv ? String(l.tpv) : '', mix, np };
}
function pzAbrir(id) {
  const l = find(id); if (!l) return;
  MP.pz = { id, D: pzIni(l), mud: false };
  estilos();
  let el = $m('mpPz');
  if (!el) { el = document.createElement('div'); el.id = 'mpPz'; el.className = 'mppz'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); document.body.appendChild(el); }
  el.hidden = false;
  el.innerHTML = `<div class="mppz-in"><div class="mppz-h"><button type="button" class="iconbtn2" data-mppzx aria-label="Fechar">${ic('left', 22)}</button><div class="main"><b>Proposta e comparação</b><span>${esc(l.nome)}${l.bairro ? ' · ' + esc(l.bairro) : ''}</span></div></div>
    <div class="mppz-b" id="mpPzB"></div>
    <div class="mppz-f"><button type="button" class="btn primary" data-mppzsave>${ic('done', 18)}Salvar na ficha</button><button type="button" class="btn" data-mppzshow>Apresentar</button><button type="button" class="btn" data-mppzia>${ic('spark', 16)}Proposta com IA</button><button type="button" class="btn" data-mppzcopy>Copiar resumo</button></div></div>`;
  pzCorpo();
  document.body.style.overflow = 'hidden';
}
function pzFechar(perguntar) {
  if (perguntar && MP.pz && MP.pz.mud && !confirm('Sair sem salvar a proposta?')) return;
  const el = $m('mpPz'); if (el) el.hidden = true;
  document.body.style.overflow = '';
  MP.pz = null;
}
function pzCorpo() {
  const P = MP.pz; if (!P) return;
  const D = P.D, adqs = [...new Set([...(typeof DEF !== 'undefined' && DEF.adq || []), ...(CFG.adq || []), D.cli.adq, D.conc.nome].map(a => String(a || '').trim()).filter(Boolean))];
  const inp = (path, label, val, ph, cls) => `<label class="field${cls ? ' ' + cls : ''}"><span>${label}</span><input inputmode="decimal" data-mpz="${path}" value="${esc(val == null ? '' : val)}" placeholder="${ph || '%'}"></label>`;
  const mdr = (k, S) => `<div class="cpgrid">${inp(k + '.mdr.deb', 'MDR débito', S.mdr.deb)}${inp(k + '.mdr.av', 'MDR crédito à vista', S.mdr.av)}${inp(k + '.mdr.p6', 'MDR 2x a 6x', S.mdr.p6)}${inp(k + '.mdr.p12', 'MDR 7x a 12x', S.mdr.p12, 'igual 2–6x')}${inp(k + '.rav', 'RAV (% ao mês)', S.rav)}${inp(k + '.alug', 'Aluguel (R$/mês)', S.alug, 'R$')}</div>
    <label class="keep"><input type="checkbox" data-mpz="${k}.ant" ${S.ant ? 'checked' : ''}>Recebe antecipado (aplica a RAV)</label>`;
  const sel = (path, lab, v) => `<label class="field"><span>${lab}</span><select data-mpz="${path}"><option value="">Não sei</option>${adqs.map(a => `<option ${a === v ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></label>`;
  const o = ofertaGN(D.our, preal(D.tpv));
  let h = `<div class="cpside" style="border-top:0;padding-top:0"><div class="cphead"><h3>Volume do cliente</h3></div>
    <div class="cpgrid"><label class="field" style="grid-column:1/-1"><span>TPV mensal (R$)</span><input inputmode="decimal" data-mpz="tpv" value="${esc(D.tpv)}" placeholder="Ex.: 30000"></label>
    ${inp('mix.deb', 'Débito %', D.mix.deb, '%')}${inp('mix.av', 'À vista %', D.mix.av, '%')}${inp('mix.parc', 'Parcelado %', D.mix.parc, '%')}
    <label class="field"><span>Parcelas mais comuns</span><select data-mpz="np">${Array.from({ length: 11 }, (_, i) => String(i + 2)).map(n => `<option ${n === String(D.np) ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div></div>
    <div class="cpside"><div class="cphead"><h3>Cliente hoje</h3></div>${sel('cli.adq', 'Maquininha que usa hoje', D.cli.adq)}${mdr('cli', D.cli)}
      <div class="hint">Se você só tem a taxa final do extrato (já com antecipação), coloque no MDR e deixe "Recebe antecipado" desmarcado.</div></div>
    <div class="cpside"><div class="cphead"><h3>Proposta do concorrente</h3></div>${sel('conc.nome', 'Concorrente', D.conc.nome)}${mdr('conc', D.conc)}</div>
    <div class="cpside"><div class="cphead"><h3>Nossa proposta (Getnet)</h3><div class="seg"><button type="button" data-mppzmode="gn" aria-pressed="${D.our.modo === 'gn'}">Tabela Getnet</button><button type="button" data-mppzmode="mdr" aria-pressed="${D.our.modo === 'mdr'}">Taxa negociada</button></div></div>`;
  if (D.our.modo === 'gn') h += `<label class="field"><span>Oferta</span><select data-mpz="our.offer"><option value="">Pela faixa do TPV (${esc(o.tipo + ' ' + o.name)})</option>${GN.offers.map(x => `<option value="${x.id}" ${D.our.offer === x.id ? 'selected' : ''}>${esc(x.tipo + ' ' + x.name)}</option>`).join('')}</select></label>
    ${o.fixed ? '' : `<div class="seg" style="align-self:flex-start"><button type="button" data-mppzset="promo" aria-pressed="${D.our.set !== 'after'}">Promocional · 6 meses</button><button type="button" data-mppzset="after" aria-pressed="${D.our.set === 'after'}">Após 6 meses</button></div>`}
    <div class="cpgrid">${inp('our.alug', 'Aluguel (R$/mês)', D.our.alug, 'R$')}</div><div class="hint">Receba Já D2: a taxa da tabela já inclui o recebimento em 2 dias.</div>`;
  else h += mdr('our', D.our);
  h += `</div><div class="cpside"><div class="cphead"><h3>Resultado</h3></div><div id="mpPzR"></div></div>`;
  $m('mpPzB').innerHTML = h;
  pzRes();
}
function pzNomes(D) {
  const o = ofertaGN(D.our, preal(D.tpv));
  return { cli: 'Cliente hoje' + (D.cli.adq ? ' · ' + D.cli.adq : ''), conc: 'Concorrente' + (D.conc.nome ? ' · ' + D.conc.nome : ''),
    our: D.our.modo === 'gn' ? `Getnet ${o.name}${o.fixed ? '' : D.our.set === 'after' ? ' · após 6 meses' : ' · promocional'}` : 'Getnet · negociada' };
}
function pzConta(D) {
  const N = pzNomes(D), C = {};
  ['cli', 'conc', 'our'].forEach(k => { const c = calcLado(D[k], D); if (!c.vazio) C[k] = c; });
  const tpv = preal(D.tpv);
  const eco = k => C[k] && C.our ? C[k].total - C.our.total : null;
  const depois = D.our.modo === 'gn' && D.our.set !== 'after' && !ofertaGN(D.our, tpv).fixed ? calcLado(D.our, D, 'after') : null;
  return { N, C, tpv, ecoHoje: eco('cli'), ecoConc: eco('conc'), depois: depois && !depois.vazio ? depois : null };
}
function pzRes() {
  const el = $m('mpPzR'), P = MP.pz; if (!el || !P) return;
  const D = P.D, R = pzConta(D), K = Object.keys(R.C);
  if (!R.tpv) { el.innerHTML = '<div class="alert">Coloque o TPV mensal para calcular em reais.</div>'; return; }
  if (!K.length) { el.innerHTML = '<div class="alert">Preencha as taxas para comparar.</div>'; return; }
  const ord = K.slice().sort((a, b) => R.C[a].total - R.C[b].total);
  let h = `<div class="rank">${ord.map((k, i) => { const c = R.C[k], tag = ord.length > 1 ? (i === 0 ? 'mais barata' : i === ord.length - 1 ? 'mais cara' : '') : '';
    return `<div class="rk ${ord.length > 1 && i === 0 ? 'best' : ord.length > 1 && i === ord.length - 1 ? 'worst' : ''}"><span class="t">${esc(R.N[k])}${tag ? ' · ' + tag : ''}</span><span class="p">${pct(c.p)}</span><span class="c">${real(c.total)} por mês${c.alug ? ` (${real(c.alug)} de aluguel)` : ''}</span></div>`; }).join('')}</div>`;
  const ln = (v, lab) => v == null ? '' : Math.abs(v) < 1 ? `<div class="eco">${lab}: mesmo custo</div>` : v > 0 ? `<div class="eco">${lab}: economia de ${real(v)} por mês · ${real(v * 12)} por ano</div>` : `<div class="eco neg">${lab}: a nossa fica ${real(-v)} por mês mais cara</div>`;
  h += ln(R.ecoHoje, 'Getnet x hoje') + ln(R.ecoConc, 'Getnet x concorrente');
  if (R.depois && R.C.cli) { const v = R.C.cli.total - (R.depois.total); h += `<div class="hint">Depois dos 6 meses: ${pct(R.depois.p)} · ${v >= 0 ? 'economia de ' + real(v) : real(-v) + ' a mais'} por mês contra hoje.</div>`; }
  const miss = K.filter(k => R.C[k].miss.length);
  if (miss.length) h += `<div class="hint">Falta taxa de alguma modalidade em: ${miss.map(k => esc(R.N[k])).join(', ')}. Essa parte ficou fora da média.</div>`;
  const np = String(D.np || '3'), rows = [['deb', 'Débito'], ['av', 'Crédito à vista'], ['parc', 'Crédito ' + np + 'x']];
  h += `<div class="cmpt"><table><thead><tr><th>Modalidade</th>${K.map(k => `<th>${esc(R.N[k].split(' · ')[0])}</th>`).join('')}</tr></thead><tbody>${rows.map(([m, n]) => {
    const v = K.map(k => R.C[k].r[m]), def = v.filter(x => x != null), mn = def.length > 1 ? Math.min(...def) : null;
    return `<tr><td>${n}</td>${v.map(x => `<td class="${x != null && x === mn ? 'min' : ''}">${pct(x)}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>`;
  el.innerHTML = h;
}
function pzResumoTxt(l, D) {
  const R = pzConta(D), N = R.N;
  return [`*Comparação de taxas${l ? ' – ' + l.nome : ''}*`, R.tpv ? `Faturamento: ${real(R.tpv)}/mês` : '',
    ...['cli', 'conc', 'our'].filter(k => R.C[k]).map(k => `${N[k]}: ${pct(R.C[k].p)} · ${real(R.C[k].total)}/mês`),
    R.ecoHoje > 0 ? `Economia com a Getnet: ${real(R.ecoHoje)} por mês (${real(R.ecoHoje * 12)} por ano)` : '',
    R.ecoConc > 0 ? `Contra o concorrente: ${real(R.ecoConc)} por mês a menos` : '',
    D.our.modo === 'gn' && !ofertaGN(D.our, R.tpv).fixed && D.our.set !== 'after' ? 'Taxa promocional nos primeiros 6 meses.' : ''].filter(Boolean).join('\n');
}
async function pzSalvar(quieto) {
  const P = MP.pz; if (!P) return null;
  const D = P.D, R = pzConta(D), tpv = preal(D.tpv), np = String(D.np || '3');
  const lado = S => { const o = {}; MODS.forEach(([m]) => { const t = taxaLado(S, m, tpv); if (t != null) o[m] = t; }); return Object.keys(o).length ? o : null; };
  let salvo = null;
  try {
    await patchLead(P.id, u => {
      u.propMapa = { v: 1, ts: Date.now(), ...JSON.parse(JSON.stringify(D)) };
      if (tpv) u.tpv = tpv;
      const mx = {}; MODS.forEach(([m]) => { mx[m] = 0; }); mx.deb = pnum(D.mix.deb) || 0; mx['1'] = pnum(D.mix.av) || 0; mx[np] = pnum(D.mix.parc) || 0; u.mix = mx;
      u.taxas = u.taxas || {};
      [['atual', D.cli], ['conc', D.conc], ['prop', D.our]].forEach(([k, S]) => { const t = lado(S); if (t) u.taxas[k] = t; });
      if (D.cli.adq) u.adquirente = D.cli.adq;
      if (D.conc.nome) u.concorrente = D.conc.nome;
      const e = R.ecoHoje != null && R.ecoHoje > 0 ? `: economia de ${real(R.ecoHoje)} por mês` : R.ecoConc != null && R.ecoConc > 0 ? `: ${real(R.ecoConc)} por mês abaixo do concorrente` : '';
      u.historico = [...(u.historico || []), { d: today(), t: 'Proposta e comparação salvas pelo mapa' + e }].slice(-40);
      salvo = u; return u;
    }, quieto ? undefined : 'Proposta salva na ficha');
    if (MP.pz) MP.pz.mud = false;
  } catch (e) { toast('Não foi possível salvar'); return null; }
  refresh();
  return salvo;
}
function pzResumoPin(l) {      // linha do cartão do pin
  const D = l.propMapa; if (!D) return '';
  const R = pzConta(D); if (!R.C.our) return '';
  const it = [`Getnet ${pct(R.C.our.p)}`, R.C.cli ? `hoje ${pct(R.C.cli.p)}` : '', R.C.conc ? `${esc(D.conc.nome || 'concorrente')} ${pct(R.C.conc.p)}` : ''].filter(Boolean).join(' · ');
  const e = R.ecoHoje > 0 ? ` → economia de ${real(R.ecoHoje)}/mês` : '';
  return `<div class="mprel">${ic('spark', 14)}<span><b>Proposta (${new Date(D.ts || Date.now()).toLocaleDateString('pt-BR')}):</b> ${it}${e}</span></div>`;
}
async function pzApresentar(ia) {
  const P = MP.pz; if (!P) return;
  const l = await pzSalvar(true); if (!l) return;
  pzFechar(false);
  pzLead(l, ia ? 'ia' : 'show');
}
function pzLead(l, modo) {
  if (typeof l === 'string') l = find(l);
  if (!l) return;
  if (modo === 'copy') { if (l.propMapa) navigator.clipboard.writeText(pzResumoTxt(l, l.propMapa)).then(() => toast('Resumo copiado. Cole no WhatsApp.'), () => toast('Não consegui copiar')); return; }
  const D = l.propMapa, oid = D && D.our && D.our.modo === 'gn' ? ofertaGN(D.our, preal(D.tpv)).id : '';
  const base = { ...pzFromLead(l), offer: oid, dores: (l.dores || []).slice(), obs: l.doresObs || '' };
  if (modo === 'ia') { pzOpen(l.id, base); return; }
  const usarIA = l.proposta && l.proposta.ia && (!D || (l.proposta.ts || 0) >= (D.ts || 0));
  const inp = usarIA ? l.proposta.inp : base;
  try { PZ.inp = JSON.parse(JSON.stringify(inp)); } catch (e) {}
  pzShow(inp, usarIA ? l.proposta.ia : null, l.id);
}

/* ---------- busca (lupa): carteira, sugestões, comércios do mapa, OpenStreetMap e base da Receita ---------- */
const BUS = { q: '', t: 0, osm: null, rec: null, busyO: false, busyR: false, seq: 0 };
function buscaLocal(q) {
  const n = nrm(q), d = dig(q), R = { L: [], S: [], C: [] };
  if (n.length < 2 && d.length < 4) return R;
  const tem = s => nrm(s || '').includes(n);
  (state.leads || []).forEach(l => {
    if (R.L.length >= 6) return;
    if (tem(l.nome) || tem(l.razao) || (d.length >= 4 && dig(l.cnpj).includes(d)) || tem(l.contato) || tem(l.decisor)) R.L.push(l);
  });
  MP.sug.forEach(x => { if (R.S.length < 4 && (tem(nomeJ(x.j)) || tem(x.j.razao_social) || (d.length >= 4 && x.d.includes(d)))) R.S.push(x); });
  MP.com.items.forEach(c => { if (R.C.length < 5 && c.t.name && tem(c.t.name)) R.C.push(c); });
  return R;
}
async function buscaOSM(q, seq) {
  const b = MP.map.getBounds(), c = MP.map.getCenter(), pad = 0.12;
  const vb = [Math.min(b.getWest(), c.lng - pad), Math.max(b.getNorth(), c.lat + pad), Math.max(b.getEast(), c.lng + pad), Math.min(b.getSouth(), c.lat - pad)].map(v => v.toFixed(4)).join(',');
  const u = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&addressdetails=1&extratags=1&countrycodes=br&accept-language=pt-BR&bounded=1&viewbox=${vb}&q=${encodeURIComponent(q)}`;
  try {
    const r = await nomi(u); if (!r.ok) return [];
    const J = await r.json();
    return (J || []).map(x => {
      const a = x.address || {}, e = x.extratags || {}, com = ['shop', 'amenity', 'craft', 'office', 'leisure', 'tourism', 'healthcare'].includes(x.category);
      const t = { name: x.name || '', 'addr:street': a.road || '', 'addr:housenumber': a.house_number || '', 'addr:suburb': a.suburb || a.neighbourhood || '', 'addr:city': a.city || a.town || '',
        phone: e.phone || e['contact:phone'] || '', 'contact:whatsapp': e['contact:whatsapp'] || '', opening_hours: e.opening_hours || '', website: e.website || e['contact:website'] || '', 'contact:instagram': e['contact:instagram'] || '' };
      if (com) t[x.category === 'healthcare' ? 'amenity' : x.category] = x.type;
      return { com, id: String(x.osm_type || 'n')[0] + x.osm_id, p: { lat: +x.lat, lng: +x.lon }, t, nome: x.name || String(x.display_name || '').split(',')[0], end: String(x.display_name || '').split(',').slice(x.name ? 1 : 0, 4).join(',').trim(), tipo: com ? comTipo(t) : x.addresstype === 'road' ? 'Rua' : 'Lugar' };
    });
  } catch (e) { return []; }
}
async function buscaRec(q) {
  if (!temBase()) return [];
  const d = dig(q);
  try {
    const exc = (state.leads || []).map(l => dig(l.cnpj)).filter(x => x.length === 14);
    const rows = await comTempo(VCS.base.buscar({ p_cnaes: null, p_texto: d.length === 14 ? d : q, p_municipio: d.length === 14 ? null : pxNorm(MP.cidade || cidadeTop()) || null, p_bairros: null, p_cep_ref: null,
      p_so_tel: false, p_novas_meses: null, p_porte: null, p_excluir: exc.length ? exc : null, p_limite: 6, p_offset: 0 }), 20000, 'base da Receita');
    return (rows || []).map(r => pxItem(r, {}));
  } catch (e) { return []; }
}
function buscaDigitou(v, ja) {
  BUS.q = v.trim(); clearTimeout(BUS.t);
  const x = $m('mpQx'); if (x) x.hidden = !BUS.q;
  BUS.osm = null; BUS.rec = null; BUS.busyO = BUS.busyR = false;
  if (BUS.q.length < 2) { buscaRes(); return; }
  buscaRes();
  if (BUS.q.length < 3) return;
  BUS.t = setTimeout(buscaRemota, ja ? 0 : 700);
}
async function buscaRemota() {
  const q = BUS.q, seq = ++BUS.seq; if (!q || q.length < 3 || !MP.map) return;
  BUS.busyO = BUS.busyR = true; buscaRes();
  buscaRec(q).then(R => { if (seq !== BUS.seq) return; BUS.rec = R; BUS.busyR = false; buscaRes(); });
  const O = await buscaOSM(q, seq); if (seq !== BUS.seq) return;
  BUS.osm = O; BUS.busyO = false; buscaRes();
}
function buscaRes() {
  const el = $m('mpRes'); if (!el) return;
  if (!BUS.q || BUS.q.length < 2 || BUS.fechado) { el.hidden = true; el.innerHTML = ''; return; }
  const L = buscaLocal(BUS.q), grp = (t, it) => it ? `<div class="mpres-g">${t}</div>${it}` : '';
  const row = (k, cor, nome, sub, oco) => `<button type="button" class="mpres-i" data-mpres="${k}"><i style="--c:${cor}"${oco ? ' class="oco"' : ''}></i><span><b>${esc(nome)}</b>${sub ? `<em>${esc(sub)}</em>` : ''}</span></button>`;
  let h = '';
  h += grp('Na sua carteira', L.L.map(l => { const c = catDe(l); return row('L:' + l.id, COR[c], l.nome, [UM[c], l.bairro, dig(l.cnpj) ? l.cnpj : ''].filter(Boolean).join(' · ')); }).join(''));
  h += grp('Sugestões do Prospector', L.S.map(x => row('S:' + x.d, indAtiva(x) ? COR.ind : COR.sug, nomeJ(x.j), [ramoDe(x), tcase(x.j.bairro || '')].filter(Boolean).join(' · '), !indAtiva(x))).join(''));
  const vistos = new Set(L.C.map(c => c.id));
  const O = (BUS.osm || []).filter(o => o.nome && !vistos.has(o.id));
  h += grp('Comércios e lugares', [...L.C.map(c => row('C:' + c.id, '#5F6B7A', c.t.name, [comTipo(c.t), comEnd(c.t)].filter(Boolean).join(' · '))),
    ...O.map((o, i) => row('N:' + i, o.com ? '#5F6B7A' : '#9AA3AD', o.nome, [o.tipo, o.end].filter(Boolean).join(' · '), !o.com))].join(''));
  if (BUS.busyO) h += `<div class="mpres-w"><i></i>Procurando no mapa…</div>`;
  h += grp('Na Receita (CNPJ)', (BUS.rec || []).map((x, i) => row('R:' + i, '#C8102E', nomeJ(x.j), [x.j.cnae_fiscal_descricao, tcase(x.j.bairro || ''), cnpjMask(x.d)].filter(Boolean).join(' · '), true)).join(''));
  if (BUS.busyR) h += `<div class="mpres-w"><i></i>Procurando na base da Receita…</div>`;
  if (!h) h = BUS.q.length < 3 ? `<div class="mpres-v">Continue digitando…</div>` : `<div class="mpres-v">Nada encontrado para "${esc(BUS.q)}". Tente outro nome, o CNPJ ou a rua.</div>`;
  el.innerHTML = h; el.hidden = false;
}
function buscaFechar(limpar) {
  BUS.fechado = true; const el = $m('mpRes'); if (el) el.hidden = true;
  const i = $m('mpQ'); if (i) { i.blur(); if (limpar) { i.value = ''; BUS.q = ''; const x = $m('mpQx'); if (x) x.hidden = true; } }
}
async function buscaEscolher(k) {
  const tipo = k[0], v = k.slice(2);
  buscaFechar(false);
  MP.rel = ''; MP.soIds = null; MP.pxOpen = false; novoFim(); toqueFim(); fimAjuste();
  if (tipo === 'L') {
    const l = find(v); if (!l) return;
    MP.on[catDe(l)] = true; MP.seg = ''; MP.per = 'tudo';
    desenhar();
    if (MP.pts.has(v)) { selecionar(v); MP.map.setView([MP.pts.get(v).x.p.lat, MP.pts.get(v).x.p.lng], Math.max(MP.map.getZoom(), 17)); }
    else { toast(l.nome + ' ainda não tem ponto no mapa. Marque o lugar.'); ajustar(v); }
  } else if (tipo === 'S') {
    const x = MP.sug.get(v); if (!x) return;
    MP.on[indAtiva(x) ? 'ind' : 'sug'] = true; MP.seg = '';
    if (!x.p) { toast('Localizando o endereço…'); const p = await geoSug(x, null); x.p = p && p !== 'pare' ? p : { ...espalha(MP.map.getCenter(), x.d), q: 'aprox' }; saveSug(); }
    desenhar(); selecionar('s:' + v);
  } else if (tipo === 'C' || tipo === 'N') {
    let c;
    if (tipo === 'C') c = MP.com.items.get(v);
    else {
      const o = (BUS.osm || [])[+v]; if (!o) return;
      if (!o.com) { MP.map.setView([o.p.lat, o.p.lng], 17); toast(o.nome); return; }
      c = MP.com.items.get(o.id) || { id: o.id, p: o.p, t: o.t }; MP.com.items.set(c.id, c);
    }
    if (!c) return;
    MP.com.on = true; MP.com.pick = null;
    MP.map.setView([c.p.lat, c.p.lng], Math.max(MP.map.getZoom(), 18));
    MP.sel = 'c:' + c.id; desenhar(); centrar(c.p);
  } else if (tipo === 'R') {
    const it = (BUS.rec || [])[+v]; if (!it) return;
    const ja = naCarteira(it.d); if (ja) return buscaEscolher('L:' + ja.id);
    let x = MP.sug.get(it.d);
    if (!x) { x = sugDe(it, pxSegDe(it.j.cnae) || ''); MP.sug.set(x.d, x); }
    MP.on.sug = true;
    if (!x.p || x.p.q === 'aprox') {
      toast('Localizando o endereço na Receita…');
      const p = await geoSug(x, null);
      x.p = p && p !== 'pare' ? p : { ...espalha(MP.map.getCenter(), x.d), q: 'aprox' };
      if (!p || p === 'pare') x.geo = 'miss';
    }
    saveSug(); desenhar(); selecionar('s:' + x.d);
    MP.map.setView([x.p.lat, x.p.lng], Math.max(MP.map.getZoom(), 17));
    rankIA([x], MP.cidade || cidadeTop());
  }
}

/* ---------- eventos ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-mpcat],[data-mpclose],[data-mped],[data-mpedok],[data-mpver],[data-mpfix],[data-mpfixok],[data-mpfixno],[data-mpfixgps],[data-mpsem],[data-mppxgo],[data-mppxno],[data-mppxstop],[data-mpclr],[data-mpsadd],[data-mpsag],[data-mpsia],[data-mpscopy],[data-mpsdesc],[data-mpccnpj],[data-mpcpick],[data-mpcadd],[data-mpindgo],[data-mpagtodas],[data-mpind],[data-mpnvok],[data-mpnvno],[data-mpnvgps],[data-mplcnpj],[data-mplcpick],[data-mpreladq],[data-mpplanogo],[data-mpacao],[data-mpsoids],[data-mppz],[data-mppzx],[data-mppzsave],[data-mppzshow],[data-mppzia],[data-mppzcopy],[data-mppzmode],[data-mppzset],[data-mptab],[data-mppzl],[data-mpdor],[data-mptoque],[data-mpminicat],[data-mpminiact],[data-mpres]');
  if (!b) return;
  const d = b.dataset;
  if (d.mpcat) { MP.on[d.mpcat] = !MP.on[d.mpcat]; desenhar(); }
  else if (d.mpclose !== undefined) { MP.sel = null; MP.com.pick = null; MP.edit = null; desenhar(); }
  else if (d.mpedok) edSalvar(d.mpedok);
  else if (d.mped) { MP.edit = MP.edit === d.mped ? null : d.mped; const c = $m('mpCard'); if (c) c.dataset.modo = ''; cartao(); if (MP.edit && c) c.scrollTop = 0; }
  else if (d.mpfixok !== undefined) salvarPonto();
  else if (d.mpfixgps !== undefined) gpsAjuste();
  else if (d.mpfixno !== undefined) { fimAjuste(); desenhar(); }
  else if (d.mpsem !== undefined) { MP.semOpen = !MP.semOpen; semLocal(); }
  else if (d.mppxgo !== undefined) pxBuscar();
  else if (d.mppxno !== undefined) { if (MP.px.busy) MP.px.parar = true; MP.pxOpen = false; MP.px.err = ''; desenhar(); }
  else if (d.mppxstop !== undefined) { MP.px.parar = true; MP.px.passo = 'Parando…'; cartao(); }
  else if (d.mpclr !== undefined) { if (confirm('Tirar do mapa todas as sugestões e indicações do Prospector?')) { MP.sug.clear(); saveSug(); MP.pxOpen = false; desenhar(); miniAtualizar(); } }
  else if (d.mpsadd) addSug(d.mpsadd);
  else if (d.mpsag) { const x = MP.sug.get(d.mpsag); if (x) addSug(d.mpsag, { data: dataDaVisita(x) }); }
  else if (d.mpsia) pesquisaCompleta(d.mpsia);
  else if (d.mpscopy) { const x = MP.sug.get(d.mpscopy); if (x && x.ia && x.ia.msg) navigator.clipboard.writeText(x.ia.msg).then(() => toast('Mensagem copiada'), () => toast('Não consegui copiar')); }
  else if (d.mpsdesc) { MP.desc.add(d.mpsdesc); MP.sug.delete(d.mpsdesc); saveSug(); MP.sel = null; toast('Descartado. O Prospector não vai mostrar de novo.'); desenhar(); miniAtualizar(); }
  else if (d.mpccnpj !== undefined) comCnpj();
  else if (d.mpcpick !== undefined) { const pk = MP.com.pick, c = pk && MP.com.items.get(pk.id), it = pk && pk.list && pk.list[+d.mpcpick]; if (c && it) virarSug(it, c); }
  else if (d.mpcadd !== undefined) comAdd();
  else if (d.mpindgo !== undefined) gerarInd(true);
  else if (d.mpagtodas !== undefined) agendarTodas();
  else if (d.mpind) { MP.rel = ''; MP.soIds = null; MP.on.ind = true; MP.per = 'tudo'; MP.seg = ''; MP.pxOpen = false; MP.foco = d.mpind; MP.sel = d.mpind; go('mapa'); }
  else if (d.mpnvok !== undefined) novoSalvar();
  else if (d.mpnvno !== undefined) { novoFim(); desenhar(); }
  else if (d.mpnvgps !== undefined) novoGps();
  else if (d.mplcnpj) leadCnpj(d.mplcnpj);
  else if (d.mplcpick !== undefined) leadCnpjPick(+d.mplcpick);
  else if (d.mpreladq) { const r = relDe(find(d.mpreladq) || {}); if (r && r.adq) patchLead(d.mpreladq, u => { u.adquirente = r.adq; return u; }, 'Adquirente salva na ficha'); }
  else if (d.mpplanogo !== undefined) (async () => { await relIA(false); await gerarPlano(true); })();
  else if (d.mpacao !== undefined) aplicarAcao(+d.mpacao, !b.closest('#v_mapa'));
  else if (d.mpsoids !== undefined) { MP.soIds = null; desenhar(); verTodos(true); }
  else if (d.mpres) buscaEscolher(d.mpres);
  else if (d.mptab) { MP.tab = d.mptab; cartao(); }
  else if (d.mpminicat) { Object.keys(MP.on).forEach(k => { MP.on[k] = k === d.mpminicat; }); MP.rel = ''; MP.soIds = null; MP.per = 'tudo'; MP.seg = ''; MP.sel = null; MP.pxOpen = false; MP.fitted = false; go('mapa'); }
  else if (d.mpminiact) { MP.acao = d.mpminiact; MP.rel = ''; MP.soIds = null; MP.sel = null; MP.pxOpen = false; go('mapa'); }
  else if (d.mppzl) { const k = d.mppzl.indexOf(':'); pzLead(d.mppzl.slice(k + 1), d.mppzl.slice(0, k)); }
  else if (d.mpdor) { const id = MP.sel, l = find(id); if (l) { const S = new Set(l.dores || []); if (S.has(d.mpdor)) S.delete(d.mpdor); else S.add(d.mpdor); patchLead(id, u => { u.dores = PZ_DORES.map(x => x[0]).filter(k => S.has(k)); return u; }).then(() => cartao()); } }
  else if (d.mptoque !== undefined) { const t = MP.toque; toqueFim(); if (d.mptoque === 'sim' && t) novoIniciar(t.p, false); else cartao(); }
  else if (d.mppz) pzAbrir(d.mppz);
  else if (d.mppzx !== undefined) pzFechar(true);
  else if (d.mppzsave !== undefined) pzSalvar(false);
  else if (d.mppzshow !== undefined) pzApresentar(false);
  else if (d.mppzia !== undefined) pzApresentar(true);
  else if (d.mppzcopy !== undefined) { const l = MP.pz && find(MP.pz.id); if (MP.pz) navigator.clipboard.writeText(pzResumoTxt(l, MP.pz.D)).then(() => toast('Resumo copiado. Cole no WhatsApp.'), () => toast('Não consegui copiar')); }
  else if (d.mppzmode && MP.pz) { MP.pz.D.our.modo = d.mppzmode; MP.pz.mud = true; pzCorpo(); }
  else if (d.mppzset && MP.pz) { MP.pz.D.our.set = d.mppzset; MP.pz.mud = true; pzCorpo(); }
  else if (d.mpfix) ajustar(d.mpfix);
  else if (d.mpver) { try { closeSheet('sDetail'); } catch (err) {} window.mpFoco(d.mpver); go('mapa'); }
});
function pzSetCampo(t) {
  const P = MP.pz; if (!P || !t.dataset.mpz) return false;
  const k = t.dataset.mpz.split('.'); let o = P.D;
  for (let i = 0; i < k.length - 1; i++) { o[k[i]] = o[k[i]] || {}; o = o[k[i]]; }
  o[k[k.length - 1]] = t.type === 'checkbox' ? t.checked : t.value;
  P.mud = true; return true;
}
document.addEventListener('focusout', e => {      // "outras dores": salva ao sair do campo
  const t = e.target; if (!t || !t.dataset || !t.dataset.mpdorobs) return;
  const id = t.dataset.mpdorobs, v = t.value.trim(), l = find(id);
  if (l && (l.doresObs || '') !== v) patchLead(id, u => { u.doresObs = v; return u; });
});
document.addEventListener('input', e => { const t = e.target; if (t && t.dataset && t.dataset.mpz && t.tagName === 'INPUT' && t.type !== 'checkbox' && pzSetCampo(t)) pzRes(); });
document.addEventListener('change', e => {
  const t = e.target, id = t && t.id;
  if (t && t.dataset && t.dataset.mpz && (t.tagName === 'SELECT' || t.type === 'checkbox')) { if (pzSetCampo(t)) { if (t.dataset.mpz === 'our.offer') pzCorpo(); else pzRes(); } return; }
  if (id === 'mpIndFreq') { icfgSet({ freq: t.value }); MP.indTentou = false; cartao(); }
  else if (id === 'mpIndN') icfgSet({ n: +t.value });
  else if (id === 'mpIndAg') icfgSet({ agenda: t.checked });
  else if (id === 'mpIndLead') icfgSet({ lead: t.checked });
  else if (id === 'mpIndTpv') icfgSet({ tpvMin: +t.value });
  else if (id === 'mpPxRaio') { MP.px.raio = +t.value || 0; try { localStorage.setItem('vc-px-raio', String(MP.px.raio)); } catch (e) {} }
});

/* ---------- ligações com o app ---------- */
function refresh() {
  clearTimeout(MP.tRef);
  MP.tRef = setTimeout(() => { if (state.view === 'mapa' && !MP.fix) desenhar(); else if (state.view === 'home') miniAtualizar(); }, 120);
}
window.mpOpen = async function () {
  montar();
  desenhar();
  const ok = await iniciarMapa();
  if (!ok) return;
  setTimeout(() => { if (MP.map) MP.map.invalidateSize(); }, 60);
  setTimeout(() => { if (MP.map) MP.map.invalidateSize(); }, 450);
  desenhar();
  if (MP.acao) {
    const a = MP.acao; MP.acao = null;
    setTimeout(() => { if (a === 'perto') pertoDeMim(); else if (a === 'novo') novoIniciar(null, true); else if (a === 'px') { MP.pxOpen = true; fimAjuste(); desenhar(); } else if (a === 'busca') { const i = $m('mpQ'); if (i) i.focus(); } }, 120);
  }
  if (MP.foco) { const id = MP.foco; MP.foco = null; MP.fitted = true; setTimeout(() => { if (MP.pts.has(id)) selecionar(id); else if (!String(id).startsWith('s:')) ajustar(id); }, 80); }
  localizar();
  if (!MP.relTentou) { MP.relTentou = true; setTimeout(() => relIA(false), 5000); }
  /* sugestões salvas que ainda não ganharam ponto */
  const falta = [...MP.sug.values()].filter(x => (!x.p || x.p.q === 'aprox') && x.geo !== 'miss');
  if (falta.length) geoFila(falta, null);
};
window.mpRefresh = refresh;
window.mpFoco = function (id) {          // abre o mapa já no pin do cliente (botão da ficha)
  const l = find(id); if (!l) return;
  const cat = catDe(l);
  MP.on[cat] = true; if (MP.seg && l.segmento !== MP.seg) MP.seg = ''; MP.per = 'tudo';
  fimAjuste(); novoFim(); MP.rel = ''; MP.soIds = null; MP.pxOpen = false; MP.foco = id; MP.sel = id;
};
setTimeout(() => { try { if (state.view === 'home') miniMount(); } catch (e) {} }, 0);
})();
