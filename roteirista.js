/* VC Vendas Smart — Agente Roteirista
   Monta a semana de segunda a sexta com no mínimo 15 visitas por dia, saindo do Centro:
   - clientes qualificados (contato feito, proposta, negociação) e indicações primeiro
   - completa com prospects da carteira e, se faltar, com empresas da base da Receita nos bairros do dia
   - um dia por área, visitas na ordem da rota, horário estimado e almoço
   - visitas não feitas nos dias que passaram vão para os próximos dias
   - "Abordagem com IA" em cada visita do roteiro                                                     */
/* global state, CFG, store, esc, ic, toast, go, find, today, addDays, isOpen, hasGeo, hav, areaCor, rwAreas, rwId,
   RW, renderRoteiro, weekStart, wkLabel, DIAS, DIA3, fmtDate, stageName, segName, openSheet, closeSheet, SAMPLE,
   VCS, PX_SEG, pxNorm, tcase, userName, AG_REGRAS, SEM_AREA */
(function () {
'use strict';

const CENTRO = { lat: -7.2196, lng: -35.8817 };
const INI = 8 * 60, ALMOCO = 12 * 60;
const COMIDA = new Set(['restaurante', 'padaria', 'sorvete']);       // evita entre 11h e 14h
const SEG_PADRAO = ['mercado', 'autopecas', 'beleza', 'roupas', 'construcao', 'pet', 'farmacia'];
const TIPO = { q: 'Qualificado', i: 'Indicação', p: 'Prospect' };
const RT = { mon: null, plan: null, busy: false, msg: '', trocar: true };

/* ---------- ajustes (salvos no config do app) ---------- */
const cfg = () => { const c = CFG.rt || {}; return { per: c.per || 15, minP: c.minP != null ? c.minP : 4, zonas: c.zonas || {} }; };
async function setCfg(p) { CFG.rt = { ...cfg(), ...p }; try { await store.saveCfg(CFG); } catch (e) {} }

/* ---------- utilitários ---------- */
const kmEntre = (a, b) => hav(a, b) * 1.35;                 // linha reta -> ruas
const minutos = k => Math.round(k / 22 * 60 + 4);           // 22 km/h na cidade + estacionar
const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const areaDe = l => ((l && l.area) || '').trim() || SEM_AREA;
const tipoDe = l => (l.indicadoPor || '').trim() && ['prospeccao', 'contato'].includes(l.etapa) ? 'i' : l.etapa === 'prospeccao' ? 'p' : 'q';
const duracao = x => x.tipo === 'q' ? (x.etapa === 'negociacao' ? 30 : 25) : x.tipo === 'i' ? 25 : 15;

function aprendizado() {          // taxa de fechamento por segmento, a partir da carteira
  const L = {};
  (state.leads || []).forEach(l => { if (!l.segmento || !['fechado', 'perdido'].includes(l.etapa)) return;
    const o = L[l.segmento] || (L[l.segmento] = { v: 0, f: 0 }); o.v++; if (l.etapa === 'fechado') o.f++; });
  return L;
}
function nota(l, L) {
  const t = today(), atraso = l.proxData && l.proxData < t ? Math.min(15, (new Date(t) - new Date(l.proxData)) / 864e5) : 0;
  let s;
  if (l.etapa === 'negociacao') s = 60; else if (l.etapa === 'proposta') s = 45; else if (l.etapa === 'contato') s = 30; else s = 10;
  if (tipoDe(l) === 'i') s += 20;
  s += Math.min((+l.tpv || 0) / 2000, 30) + atraso * 2;
  const o = L[l.segmento]; if (o && o.v) s += o.f / o.v * 20;
  return s;
}

/* posição: GPS da ficha; sem GPS, o meio dos clientes do mesmo bairro */
function centros() {
  const B = {};
  (state.leads || []).filter(hasGeo).forEach(l => { const k = pxNorm(l.bairro || ''); if (!k) return;
    const o = B[k] || (B[k] = { lat: 0, lng: 0, n: 0 }); o.lat += +l.lat; o.lng += +l.lng; o.n++; });
  for (const k in B) B[k] = { lat: B[k].lat / B[k].n, lng: B[k].lng / B[k].n };
  return B;
}
const posDe = (x, B) => x.lead && hasGeo(x.lead) ? { lat: +x.lead.lat, lng: +x.lead.lng } : B[pxNorm(x.bairro || '')] || null;

/* ordem pela proximidade a partir do Centro, sem restaurante na hora do almoço */
function rota(L, B) {
  const com = L.filter(x => posDe(x, B)), sem = L.filter(x => !posDe(x, B));
  const out = []; let p = CENTRO, t = INI, almoco = false;
  while (com.length) {
    let bi = 0, bv = 1e9;
    com.forEach((x, i) => { const m = minutos(kmEntre(p, posDe(x, B))); let a = t + m; if (!almoco && a >= ALMOCO) a += 60;
      const v = m + (COMIDA.has(x.seg) && a >= 660 && a < 840 ? 500 : 0) + (x.fix ? -3 : 0); if (v < bv) { bv = v; bi = i; } });
    const x = com.splice(bi, 1)[0], k = kmEntre(p, posDe(x, B)); t += minutos(k);
    if (!almoco && t >= ALMOCO) { x.almoco = hm(t); t += 60; almoco = true; }
    x.hora = hm(t); x.km = k; t += duracao(x); p = posDe(x, B); out.push(x);
  }
  sem.sort((a, b) => (a.bairro || '~').localeCompare(b.bairro || '~', 'pt-BR')).forEach(x => {
    t += 12; if (!almoco && t >= ALMOCO) { x.almoco = hm(t); t += 60; almoco = true; } x.hora = hm(t); x.km = null; t += duracao(x); out.push(x); });
  return { L: out, fim: hm(t), km: out.reduce((s, x) => s + (x.km || 0), 0) };
}

/* áreas de cada dia: o que você escolheu; o resto o agente distribui pelo volume de clientes */
function zonas(cands) {
  const z = { ...cfg().zonas }, cont = {};
  cands.forEach(l => { const a = areaDe(l); cont[a] = (cont[a] || 0) + 1; });
  const carga = [0, 0, 0, 0, 0];
  Object.entries(z).forEach(([a, d]) => { carga[d] += cont[a] || 0; });
  Object.keys(cont).filter(a => z[a] == null && a !== SEM_AREA).sort((a, b) => cont[b] - cont[a]).forEach(a => {
    const d = carga.indexOf(Math.min(...carga)); z[a] = d; carga[d] += cont[a]; });
  return z;
}

/* ---------- montagem da semana ---------- */
async function montar() {
  if (RT.busy) return;
  if (!state.ready) { toast('Espere a carteira carregar'); return; }
  RT.busy = true; RT.msg = ''; RT.plan = null; render();
  try { RT.plan = await planejar(); } catch (e) { RT.msg = 'Não consegui montar a semana agora. Tente de novo.'; }
  RT.busy = false; render();
}

async function planejar() {
  const { per, minP } = cfg(), mon = RT.mon, t = today(), L = aprendizado(), B = centros();
  const dias = Array.from({ length: 5 }, (_, i) => addDays(mon, i)), uteis = dias.filter(d => d >= t);
  if (!uteis.length) return { mon, dias: [], aviso: 'Essa semana já passou.' };
  const semana = state.rot.filter(x => dias.includes(x.data));
  const trocaveis = new Set(RT.trocar ? semana.filter(x => x.rt && !x.visitado && x.data >= t).map(x => x.id) : []);
  const atrasados = semana.filter(x => !x.visitado && x.data < t);             // passam para os próximos dias
  const ficam = semana.filter(x => x.data >= t && !trocaveis.has(x.id));
  const ocupado = new Set([...ficam, ...atrasados].map(x => x.leadId).filter(Boolean));
  const cands = (state.leads || []).filter(l => isOpen(l) && !ocupado.has(l.id));
  const Z = zonas(cands);
  const usados = new Set();
  const mk = (l, extra) => ({ lead: l, leadId: l.id, nome: l.nome, bairro: l.bairro || '', area: (l.area || '').trim(), seg: l.segmento || '',
    etapa: l.etapa, tipo: tipoDe(l), ...extra });
  const D = uteis.map(d => ({ d, i: dias.indexOf(d), L: [] }));

  // 1) o que já está no roteiro e fica
  D.forEach(x => ficam.filter(r => r.data === x.d).forEach(r => { const l = r.leadId ? find(r.leadId) : null;
    x.L.push({ ...(l ? mk(l) : { nome: r.nome, bairro: r.bairro, area: r.area, tipo: r.tipo || 'p', seg: '' }), rot: r, fixo: true }); }));
  // 2) não visitados de dias que passaram: vão para o dia da área deles (ou o mais vazio)
  atrasados.forEach(r => { const l = r.leadId ? find(r.leadId) : null, a = l ? areaDe(l) : (r.area || SEM_AREA);
    const alvo = D.find(x => x.i === Z[a]) || D.slice().sort((p, q) => p.L.length - q.L.length)[0];
    alvo.L.push({ ...(l ? mk(l) : { nome: r.nome, bairro: r.bairro, area: r.area, tipo: r.tipo || 'p', seg: '' }), rot: r, veio: r.data }); if (l) usados.add(l.id); });
  // 3) contato já marcado para um dia da semana
  cands.filter(l => uteis.includes(l.proxData)).forEach(l => { const x = D.find(y => y.d === l.proxData); x.L.push(mk(l, { fix: true })); usados.add(l.id); });

  // 4) completa cada dia com a área dele
  const livres = () => cands.filter(l => !usados.has(l.id));
  for (const x of D) {
    const naArea = l => Z[areaDe(l)] === x.i;
    const quentes = livres().filter(l => naArea(l) && tipoDe(l) !== 'p').sort((a, b) => nota(b, L) - nota(a, L));
    const prosp = livres().filter(l => naArea(l) && tipoDe(l) === 'p').sort((a, b) => nota(b, L) - nota(a, L));
    const pega = (arr, n) => arr.slice(0, Math.max(0, n)).forEach(l => { x.L.push(mk(l)); usados.add(l.id); });
    pega(quentes, per - minP - x.L.length);
    pega(prosp, per - x.L.length);
    pega(quentes.filter(l => !usados.has(l.id)), per - x.L.length);
  }
  // 5) dias de áreas sem clientes suficientes: qualificados "Sem área" e prospects mais perto do dia
  for (const x of D) {
    if (x.L.length >= per) continue;
    const g = x.L.map(y => posDe(y, B)).filter(Boolean), c = g.length ? { lat: g.reduce((s, p) => s + p.lat, 0) / g.length, lng: g.reduce((s, p) => s + p.lng, 0) / g.length } : CENTRO;
    const dist = l => { const p = posDe({ lead: l, bairro: l.bairro }, B); return p ? kmEntre(c, p) : 99; };
    livres().filter(l => areaDe(l) === SEM_AREA || Z[areaDe(l)] == null).sort((a, b) => (tipoDe(a) === 'p') - (tipoDe(b) === 'p') || dist(a) - dist(b))
      .slice(0, per - x.L.length).forEach(l => { x.L.push(mk(l)); usados.add(l.id); });
  }
  // 6) ainda falta? empresas da base da Receita nos bairros do dia
  let aviso = '';
  const faltam = D.filter(x => x.L.length < per);
  if (faltam.length && VCS && VCS.base && VCS.configured) {
    const cnpjs = (state.leads || []).map(l => String(l.cnpj || '').replace(/\D/g, '')).filter(s => s.length === 14);
    const segs = Object.entries(L).filter(([, o]) => o.f).sort((a, b) => b[1].f / b[1].v - a[1].f / a[1].v).map(([k]) => k).filter(k => PX_SEG[k]);
    const cnaes = [...new Set((segs.length ? segs.slice(0, 4) : SEG_PADRAO).flatMap(k => PX_SEG[k] || []))];
    for (const x of faltam) {
      const bairros = Object.entries(x.L.reduce((o, y) => { const b = pxNorm(y.bairro || ''); if (b) o[b] = (o[b] || 0) + 1; return o; }, {}))
        .sort((a, b) => b[1] - a[1]).map(a => a[0]).slice(0, 6);
      if (!bairros.length) continue;
      try {
        const rows = await VCS.base.buscar({ p_cnaes: cnaes, p_texto: null, p_municipio: 'campina grande', p_bairros: bairros, p_cep_ref: null, p_so_tel: false,
          p_novas_meses: null, p_porte: null, p_excluir: cnpjs.length ? cnpjs : null, p_limite: (per - x.L.length) * 2, p_offset: 0 });
        rows.slice(0, per - x.L.length).forEach(r => { cnpjs.push(String(r.cnpj));
          const area = x.L.find(y => pxNorm(y.bairro || '') === pxNorm(r.bairro || ''))?.area || '';
          const seg = Object.keys(PX_SEG).find(k => PX_SEG[k].includes(+r.cnae)) || '';
          x.L.push({ nome: tcase(r.nome || r.razao || 'Empresa'), bairro: tcase(r.bairro || ''), area, seg, tipo: 'p', receita: true,
            cnpj: String(r.cnpj), tel: r.tel1 || '', obs: [r.cnae_desc ? tcase(r.cnae_desc) : '', r.tel1 || ''].filter(Boolean).join(' · ') }); });
      } catch (e) { aviso = 'A base da Receita não respondeu; alguns dias ficaram abaixo da meta.'; break; }
    }
  }
  D.forEach(x => { const r = rota(x.L, B); x.L = r.L; x.fim = r.fim; x.km = r.km; });
  const curtos = D.filter(x => x.L.length < per);
  if (curtos.length && !aviso) aviso = `${curtos.map(x => DIA3[x.i]).join(', ')} ficou abaixo de ${per} visitas: faltam clientes nessas áreas. Cadastre prospects ou indicações nelas, ou mude as áreas dos dias.`;
  return { mon, D, aviso, sai: [...trocaveis].map(id => state.rot.find(x => x.id === id)).filter(Boolean) };
}

/* ---------- colocar no roteiro ---------- */
async function aplicar() {
  const P = RT.plan; if (!P || !P.D) return; RT.busy = true; render();
  const novos = new Set(); let n = 0;
  for (const x of P.D) for (let k = 0; k < x.L.length; k++) {
    const v = x.L[k], base = v.rot ? { ...v.rot } : { id: rwId(), leadId: v.leadId || null, nome: v.nome, bairro: v.bairro, area: v.area, visitado: false, visitadoEm: '', obs: v.obs || '', ordem: Date.now() + n };
    const it = { ...base, data: x.d, seq: k + 1, hora: v.hora, tipo: v.tipo, rt: v.rot ? !!v.rot.rt : true };
    if (v.cnpj) it.cnpj = v.cnpj; if (v.tel) it.tel = v.tel;
    if (v.veio) it.veio = v.veio;
    novos.add(it.id); n++;
    const i = state.rot.findIndex(y => y.id === it.id); if (i >= 0) state.rot[i] = it; else state.rot.push(it);
    try { await store.saveRot(it); } catch (e) {}
  }
  for (const r of P.sai) if (!novos.has(r.id)) { state.rot = state.rot.filter(y => y.id !== r.id); try { await store.removeRot(r.id); } catch (e) {} }
  RT.busy = false; RT.plan = null; closeSheet('sRoteirista');
  RW.mon = P.mon; renderRoteiro(); go('roteiro'); toast(`Semana montada: ${n} visitas`);
}

/* ---------- tela ---------- */
function render() {
  const el = document.getElementById('rtBody'); if (!el) return;
  const c = cfg(), cur = weekStart(today()), prox = addDays(cur, 7);
  const areas = [...new Set([...rwAreas(), ...(state.leads || []).map(l => (l.area || '').trim())])].filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const Z = zonas((state.leads || []).filter(isOpen));
  let h = `<div class="chips"><button type="button" class="chip" data-rtwk="${cur}" aria-pressed="${RT.mon === cur}">Esta semana</button><button type="button" class="chip" data-rtwk="${prox}" aria-pressed="${RT.mon === prox}">Próxima · ${esc(wkLabel(prox))}</button></div>
    <div class="rtstep"><span>Visitas por dia</span><button type="button" data-rtst="per" data-v="-1" aria-label="Menos visitas">−</button><b>${c.per}</b><button type="button" data-rtst="per" data-v="1" aria-label="Mais visitas">+</button></div>
    <div class="rtstep"><span>Prospects novos por dia, no mínimo</span><button type="button" data-rtst="minP" data-v="-1" aria-label="Menos prospects">−</button><b>${c.minP}</b><button type="button" data-rtst="minP" data-v="1" aria-label="Mais prospects">+</button></div>
    <details class="rtz"><summary>Área de cada dia</summary><div class="hint">Toque no dia de cada área. As que você não marcar, o agente distribui pelo volume de clientes.</div>
    ${areas.length ? areas.map(a => `<div class="rtzr"><span><span class="dot" style="--ac:${areaCor(a)}"></span>${esc(a)}</span><span class="rtzb">${DIA3.map((d, k) => `<button type="button" data-rtz="${esc(a)}" data-rtzd="${k}" aria-pressed="${Z[a] === k}" class="${c.zonas[a] === k ? 'fix' : ''}">${d}</button>`).join('')}</span></div>`).join('')
      : '<div class="hint">Nenhuma área cadastrada. Coloque a área da rota na ficha dos clientes para o agente separar os dias.</div>'}</details>
    <label class="rtchk"><input type="checkbox" id="rtTrocar" ${RT.trocar ? 'checked' : ''}> Refazer o que o Roteirista já colocou nessa semana (o que você colocou à mão fica)</label>
    <button type="button" class="btn primary" data-rtgo="1" ${RT.busy ? 'disabled' : ''}>${ic('spark', 18)}${RT.plan ? 'Montar de novo' : 'Montar a semana'}</button>`;
  if (RT.busy) h += '<div class="thinking"><i></i>Montando a semana…</div>';
  if (RT.msg) h += `<div class="cepmsg warn">${esc(RT.msg)}</div>`;
  const P = RT.plan;
  if (P && !RT.busy) {
    if (P.aviso) h += `<div class="cepmsg warn">${esc(P.aviso)}</div>`;
    const tot = (P.D || []).reduce((s, x) => s + x.L.length, 0), cnt = t => (P.D || []).reduce((s, x) => s + x.L.filter(y => y.tipo === t).length, 0);
    if (tot) h += `<div class="rtsum"><div><b>${tot}</b><span>visitas</span></div><div><b>${cnt('q')}</b><span>qualificados</span></div><div><b>${cnt('i')}</b><span>indicações</span></div><div><b>${cnt('p')}</b><span>prospects</span></div></div>`;
    (P.D || []).forEach(x => {
      const ar = [...new Set(x.L.map(y => y.area).filter(Boolean))];
      h += `<div class="card rtd"><div class="card-h"><h2>${DIAS[x.i]} <span class="dt">${fmtDate(x.d)}</span></h2><span class="small muted">${x.L.length} visitas · ~${Math.round(x.km)} km · fim ~${x.fim}</span></div>
        ${ar.length ? `<div class="small muted">${esc(ar.join(', '))}</div>` : ''}
        <div class="rtl">${x.L.map((y, k) => (y.almoco ? `<div class="rtal"><b>${y.almoco}</b>Almoço</div>` : '') +
          `<div class="rtv" style="--ac:${areaCor(y.area)}"><b class="rth">${y.hora}</b><span class="rtn">${k + 1}</span><span class="rtt"><span class="t">${esc(y.nome)}</span><span class="s">${esc([y.bairro, y.tipo === 'q' ? stageName(y.etapa) : '', y.receita ? 'base da Receita' : '', y.veio ? 'veio de ' + DIA3[(new Date(y.veio + 'T12:00').getDay() + 6) % 7] : '', y.fix ? 'contato marcado' : ''].filter(Boolean).join(' · '))}</span></span><span class="pill rtp-${y.tipo}">${TIPO[y.tipo]}</span></div>`).join('')}</div></div>`;
    });
    if (tot) h += `<div class="foot"><button type="button" class="lnk" data-rtno="1" style="color:var(--muted)">Descartar</button><button type="button" class="btn primary" data-rtok="1">Colocar no roteiro</button></div>`;
  }
  el.innerHTML = h;
}

function abrir() { if (!RT.mon) RT.mon = RW.mon && RW.mon >= weekStart(today()) ? RW.mon : weekStart(today()); render(); openSheet('sRoteirista'); }

/* ---------- abordagem com IA na visita ---------- */
const IA = { busy: false, ctl: null };
window.rtIaPrep = function (id) {
  const el = document.getElementById('riIA'); if (!el) return;
  const it = state.rot.find(x => x.id === id); if (!it) { el.innerHTML = ''; return; }
  el.innerHTML = SAMPLE ? `<button type="button" class="btn sm" data-rtia="${esc(id)}">${ic('spark', 16)}Abordagem com IA</button><div class="rtia" id="rtIaOut" hidden></div>` : '';
};
async function abordagem(id) {
  const it = state.rot.find(x => x.id === id), out = document.getElementById('rtIaOut'); if (!it || !out || !SAMPLE || IA.busy) return;
  const l = it.leadId ? find(it.leadId) : null;
  const dados = l ? { estabelecimento: l.nome, segmento: segName(l.segmento), bairro: l.bairro, etapa: stageName(l.etapa), tpv_mensal: l.tpv || null,
    maquininha_atual: l.adquirente || null, concorrente: l.concorrente || null, contato: l.contato || null, indicado_por: l.indicadoPor || null, obs: l.obs || null,
    historico: (l.historico || []).slice(-3).map(h => ({ data: h.d, nota: h.t })) }
    : { estabelecimento: it.nome, bairro: it.bairro, atividade: it.obs || null, tipo: 'prospect novo, nunca visitado' };
  IA.busy = true; out.hidden = false; out.textContent = 'Pensando…'; IA.ctl = new AbortController();
  const prompt = `Você ajuda ${userName()}, consultor de maquininhas em Campina Grande (PB), na visita de hoje. Escreva a abordagem em português do Brasil, no máximo 7 linhas curtas, sem markdown:
1) abertura (se houver indicação, cite quem indicou; se houver histórico, retome o que ficou combinado);
2) duas perguntas para descobrir a dor;
3) o argumento principal ligado à dor do segmento;
4) a objeção mais provável e a resposta;
5) o próximo passo para pedir no fim da visita.
${AG_REGRAS}
Não invente taxas nem condições fora dessas regras.
Visita: ${JSON.stringify(dados)}`;
  try { const r = await SAMPLE(prompt, { signal: IA.ctl.signal, cache: false, modelTier: 'quick', onText: ({ text }) => { out.textContent = text; } }); out.textContent = r.text; }
  catch (e) { out.textContent = 'A IA não respondeu agora. Tente de novo daqui a pouco.'; }
  IA.busy = false;
}

/* ---------- montagem da tela ---------- */
function init() {
  const css = document.createElement('style');
  css.textContent = `.rtgo{width:100%;justify-content:center}
.rtstep{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.rtstep span{flex:1 1 160px}
.rtstep button{width:44px;height:44px;border-radius:12px;border:0;background:var(--surface);font-size:20px;cursor:pointer}.rtstep b{min-width:26px;text-align:center;font-size:18px}
.rtz summary{cursor:pointer;font-weight:700;padding:10px 0}.rtzr{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid var(--line)}
.rtzr>span:first-child{display:flex;align-items:center;gap:8px;min-width:0}.rtzb{display:flex;gap:4px;flex:none}
.rtzb button{width:40px;height:40px;border-radius:10px;border:1px solid var(--line);background:var(--bg);font-size:12.5px;font-weight:700;cursor:pointer;color:var(--muted)}
.rtzb button[aria-pressed=true]{background:var(--surface2);color:var(--ink)}.rtzb button.fix{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.rtchk{display:flex;gap:10px;align-items:flex-start;font-size:14px;color:var(--ink2)}.rtchk input{width:20px;height:20px;margin-top:1px;flex:none}
.rtsum{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.rtsum div{background:var(--surface);border-radius:12px;padding:10px;display:flex;flex-direction:column}
.rtsum b{font-size:22px;font-family:var(--fd)}.rtsum span{font-size:12px;color:var(--muted)}
.rtd{display:flex;flex-direction:column;gap:6px}.rtl{display:flex;flex-direction:column}
.rtv{display:grid;grid-template-columns:46px 24px minmax(0,1fr) auto;gap:8px;align-items:center;padding:8px 0 8px 8px;border-left:3px solid var(--ac);border-top:1px solid var(--line)}
.rth{font-variant-numeric:tabular-nums;font-size:14px}.rtn{width:22px;height:22px;border-radius:50%;background:var(--surface2);display:grid;place-items:center;font-size:11px;font-weight:700}
.rtt{display:flex;flex-direction:column;min-width:0}.rtt .t{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rtt .s{font-size:12.5px;color:var(--muted)}
.rtal{padding:6px 0 6px 11px;font-size:13px;color:var(--muted);border-top:1px solid var(--line)}.rtal b{margin-right:16px;font-variant-numeric:tabular-nums}
.pill.rtp-q{background:var(--ink);color:var(--bg)}.pill.rtp-i{background:var(--accent-soft);color:var(--accent-ink)}
.rwi .rwhr{font-weight:700;font-variant-numeric:tabular-nums;margin-right:6px;color:var(--ink)}
.rtia{white-space:pre-wrap;background:var(--surface);border-radius:12px;padding:12px 14px;font-size:14.5px;margin-top:8px}`;
  document.head.appendChild(css);
  const w = document.createElement('div');
  w.className = 'sheet-wrap'; w.id = 'sRoteirista'; w.hidden = true;
  w.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="rtT"><div class="grab"></div>
    <div class="sh"><h2 id="rtT">Roteirista</h2><button class="closebtn" data-close="sRoteirista" aria-label="Fechar">${ic('x', 20)}</button></div>
    <div class="hint">Monta a semana saindo do Centro: qualificados e indicações primeiro, prospects para completar, um dia por área e as visitas na ordem da rota.</div>
    <div id="rtBody" style="display:flex;flex-direction:column;gap:12px"></div></div>`;
  document.body.appendChild(w);
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-rtopen],[data-rtgo],[data-rtok],[data-rtno],[data-rtwk],[data-rtst],[data-rtz],[data-rtia]'); if (!b) return; const d = b.dataset;
    if (d.rtopen) abrir();
    else if (d.rtgo) montar();
    else if (d.rtok) aplicar();
    else if (d.rtno) { RT.plan = null; render(); }
    else if (d.rtwk) { RT.mon = d.rtwk; RT.plan = null; render(); }
    else if (d.rtst) { const c = cfg(), v = +d.v; if (d.rtst === 'per') setCfg({ per: Math.max(15, Math.min(25, c.per + v)) }); else setCfg({ minP: Math.max(0, Math.min(10, c.minP + v)) }); RT.plan = null; render(); }
    else if (d.rtz) { const z = { ...cfg().zonas }, k = +d.rtzd; if (z[d.rtz] === k) delete z[d.rtz]; else z[d.rtz] = k; setCfg({ zonas: z }); RT.plan = null; render(); }
    else if (d.rtia) abordagem(d.rtia);
  });
  document.addEventListener('change', e => { if (e.target && e.target.id === 'rtTrocar') RT.trocar = e.target.checked; });
}
init();
})();
