/* VC Vendas Smart — Prospector com a base da Receita (Paraíba) + IA
   - Busca empresas ativas por segmento (CNAE), cidade, bairro, CEP, porte e abertura recente
   - IA ranqueia o potencial, indica a oferta Getnet, as dores, o gancho de rapport e a mensagem de WhatsApp
   - Procura Instagram, Facebook e contato público do estabelecimento
   - Aprende com as perdas, as objeções registradas e o seu 👍/👎 nas sugestões                      */
/* global state, CFG, store, SAMPLE, esc, tcase, norm2, fmtTel, cnpjMask, cepMask, newId, ic, toast, go, md,
   listOf, segName, segGroups, userName, agOfferTxt, AG_REGRAS, GN, PORTE, ppAddr, ppBairro, ppPorte, ppInCart,
   ppDig, ppKeep, ppMsg, ppMapLinks, stageName, today, addDays, ETAPAS, VCS */

/* ---------- segmentos do app -> atividades (CNAE) ---------- */
const PX_SEG = {
  mercado: [4711301, 4711302, 4712100, 4729699, 4729602],
  padaria: [4721102, 1091102, 5611203, 4721104],
  restaurante: [5611201, 5611204, 5611205, 5620104, 5620102],
  acougue: [4722901, 4722902, 4724500],
  sorvete: [1053800, 5611203],
  pet: [4789004, 9609208, 7500100],
  beleza: [9602501, 9602502, 4772500],
  roupas: [4781400, 4755503, 4755502],
  calcados: [4782201, 4782202],
  construcao: [4744001, 4744099, 4744005, 4742300, 4741500, 4744003, 4744006, 4744004, 4743100],
  veiculos: [4511101, 4511102, 4541203, 4541204],
  autopecas: [4530703, 4530705, 4520001, 4520002, 4520003, 4520004, 4520005, 4520006, 4520007, 4541206, 4543900],
  eletronicos: [4751201, 4752100, 9511800, 9512600, 4753900],
  moveis: [4754701, 4754702, 4754703, 4753900],
  joias: [4783101, 4783102, 4774100],
  saude: [8630503, 8630504, 8640202, 8650004, 8630501, 8630502, 8650003],
  farmacia: [4771701, 4771702, 4771703],
  posto: [4731800, 4729602]
};
/* palavras do dia a dia -> CNAE (a descrição oficial nem sempre usa a palavra que o vendedor usa) */
const PX_SIN = [
  [/oficina|mec[aâ]nic/, [4520001, 4520002, 4520003, 4520004, 4520007, 4543900]],
  [/borrachar/, [4520006]], [/lava.?jato|lavagem/, [4520005]], [/auto.?pe[cç]|pe[cç]as/, [4530703, 4541206]],
  [/pneu/, [4530705]], [/moto/, [4541203, 4541204, 4541206, 4543900]],
  [/mercad|mercear|supermerc|armaz[eé]m/, [4711301, 4711302, 4712100]], [/conveni[eê]ncia/, [4729602]],
  [/padaria|confeitar/, [4721102, 1091102]], [/lanchonete|lanche|salgad|a[cç]a[ií]/, [5611203]],
  [/restaurante|marmit|self/, [5611201, 5620104]], [/\bbar\b|bares|boteco|espetinho/, [5611204, 5611205]],
  [/a[cç]ougue|carne/, [4722901]], [/peixar/, [4722902]], [/hortifr|verdur|fruta/, [4724500]],
  [/sorvet/, [1053800]], [/doce|bombon|chocolat/, [4721104]], [/bebida|distribuidora/, [4723700, 4635402]],
  [/pet|ra[cç][aã]o|veterin/, [4789004, 9609208, 7500100]],
  [/sal[aã]o|cabelei|barbear|manicure|unha/, [9602501]], [/est[eé]tica|sobrancelha|depila/, [9602502]],
  [/cosm[eé]t|perfum/, [4772500]], [/roupa|moda|boutique|confec/, [4781400]], [/cal[cç]ad|sapat/, [4782201]],
  [/material de constru|constru[cç][aã]o|ferrag/, [4744001, 4744099, 4744005]], [/el[eé]tric/, [4742300]],
  [/tinta/, [4741500]], [/vidra[cç]/, [4743100]], [/m[oó]ve(l|is)|colch/, [4754701, 4754702]],
  [/eletrodom/, [4753900]], [/inform[aá]tica|computador/, [4751201, 9511800]], [/celular|telefon/, [4752100, 9512600]],
  [/[oó]tica|[oó]culos/, [4774100]], [/joia|joalh|rel[oó]gi/, [4783101, 4783102]],
  [/farm[aá]cia|drogar/, [4771701, 4771702]], [/posto|combust/, [4731800]],
  [/academia|crossfit/, [9313100]], [/dentist|odonto/, [8630504]], [/cl[ií]nica|consult[oó]rio/, [8630503, 8630501]],
  [/laborat/, [8640202]], [/fisioter/, [8650004]], [/hotel|pousada/, [5510801, 5590601]],
  [/papelar|livrar/, [4761003, 4761001]], [/floricult|flor/, [4789002]], [/brinquedo/, [4763601]],
  [/bicicleta/, [4763603]], [/armarinho|aviament/, [4755502]], [/cama.*mesa|enxoval/, [4755503]],
  [/lavanderia/, [9601701]], [/gr[aá]fica/, [1813001, 1813099]], [/escola|col[eé]gio|curso/, [8513900, 8520100, 8599604, 8599699]],
  [/auto.?escola/, [8599601]], [/ve[ií]culo|carro|concession/, [4511101, 4511102]], [/g[aá]s/, [4784900]]
];

const PX = { info: null, offset: 0, total: 0, fb: {}, cache: {}, busyIa: {}, rank: false, licBusy: false, db: null };
const pxNorm = s => norm2(s).replace(/\s+/g, ' ');
const pxTel = t => { t = String(t || '').replace(/\D/g, ''); return t.length >= 10 ? t : ''; };
const pxCel = t => { t = pxTel(t); return t.length === 11 && t[2] === '9' ? t : ''; };
const pxWa = (tel, msg) => { const c = pxCel(tel); return c ? 'https://wa.me/55' + c + (msg ? '?text=' + encodeURIComponent(msg) : '') : ''; };
const pxMeses = d => { if (!d) return null; const [y, m] = d.split('-').map(Number); const n = new Date(); return (n.getFullYear() - y) * 12 + (n.getMonth() + 1 - m); };

/* ---------- linha da base -> formato usado pelo app ---------- */
function pxItem(r, q) {
  const porte = r.mei ? null : r.porte === 1 ? 'MICRO EMPRESA' : r.porte === 3 ? 'EMPRESA DE PEQUENO PORTE' : r.porte === 5 ? 'DEMAIS' : '';
  return {
    d: String(r.cnpj), base: true, nb: !!r.no_bairro, seg: q.seg || '', area: q.area || '', soc: [],
    j: {
      razao_social: r.razao || '', nome_fantasia: r.nome || '', cnae_fiscal_descricao: r.cnae_desc || '', cnae: r.cnae,
      descricao_situacao_cadastral: 'ATIVA', porte, opcao_pelo_mei: !!r.mei, simples: !!r.simples, capital_social: r.capital,
      descricao_tipo_logradouro: r.tipo_log || '', logradouro: r.logradouro || '', numero: r.numero || '', complemento: r.complemento || '',
      bairro: r.bairro || '', municipio: r.municipio || '', uf: 'PB', cep: r.cep || '',
      ddd_telefone_1: r.tel1 || '', ddd_telefone_2: r.tel2 || '', email: r.email || '', matriz: r.matriz,
      qsa: String(r.socios || '').split(' | ').filter(Boolean).map(s => { const [n, q] = s.split(' — '); return { nome_socio: n, qualificacao_socio: q || '' }; }),
      data_inicio_atividade: r.abertura || ''
    }
  };
}

/* ---------- busca ---------- */
async function pxCnaes(q) {
  if (q.seg && PX_SEG[q.seg]) return PX_SEG[q.seg];
  const t = pxNorm(q.termo);
  if (!t) return null;
  const out = new Set();
  PX_SIN.forEach(([re, cs]) => { if (re.test(t)) cs.forEach(c => out.add(c)); });
  if (!out.size && t.length >= 4) { try { (await VCS.base.cnaes(t)).forEach(x => out.add(x.codigo)); } catch (e) {} }
  return out.size ? [...out] : null;
}
function pxQuery() {
  const v = id => (document.getElementById(id) || {}).value || '';
  const ck = id => !!(document.getElementById(id) || {}).checked;
  return {
    termo: v('ppTermo').trim(), bairro: v('ppBairro').trim(), cidade: v('ppCidade').trim() || 'Campina Grande', seg: v('ppSeg'), area: v('ppArea'),
    cep: v('pxCep').replace(/\D/g, ''), tel: ck('pxTel'), novas: ck('pxNovas'), fora: ck('pxFora'), bairros: null
  };
}
window.ppSearch = async function (more, preset) {
  if (state.pp.busy) return;
  const q = more && state.pp.q ? state.pp.q : (preset || pxQuery());
  if (!q.seg && q.termo.length < 3 && !q.bairros) { toast('Escolha um segmento ou escreva o que procurar (ex.: oficina)'); return; }
  if (!more) { state.pp.list = []; state.pp.seen = []; PX.offset = 0; PX.total = 0; }
  state.pp.q = q; state.pp.busy = true;
  ppMsg(more ? 'Buscando mais empresas na base…' : `Procurando ${q.termo || segName(q.seg) || 'empresas'}${q.bairro ? ' no ' + q.bairro : ''} na base da Receita…`);
  try {
    const cn = await pxCnaes(q);
    const texto = !cn && q.termo ? q.termo : (q.termo && !q.seg ? q.termo : null);
    const exc = q.fora !== false ? state.leads.map(l => ppDig(l.cnpj)).filter(d => d.length === 14) : null;
    const bairros = q.bairros || (q.bairro ? [pxNorm(q.bairro)] : null);
    const rows = await VCS.base.buscar({
      p_cnaes: cn, p_texto: texto, p_municipio: pxNorm(q.cidade) || null, p_bairros: bairros,
      p_cep_ref: q.cep && q.cep.length === 8 ? q.cep : null, p_so_tel: !!q.tel, p_novas_meses: q.novas ? 12 : null,
      p_porte: null, p_excluir: exc && exc.length ? exc : null, p_limite: 40, p_offset: PX.offset
    });
    PX.total = rows.length ? +rows[0].total : (more ? PX.total : 0);
    PX.offset += rows.length;
    rows.forEach(r => { const x = pxItem(r, q); const c = PX.cache[x.d]; if (c) { x.ia = c.ia; x.soc = c.soc || []; x.web = c.web; } state.pp.list.push(x); });
    state.pp.busy = false; ppKeep();
    if (!rows.length) ppMsg(more ? 'Não há mais empresas nessa busca.' : 'Nenhuma empresa ativa encontrada. Tente outro termo, tire o bairro ou confira o nome da cidade.', true);
    else ppMsg(`${PX.total.toLocaleString('pt-BR')} empresa${PX.total > 1 ? 's' : ''} ativa${PX.total > 1 ? 's' : ''} em ${tcase(q.cidade)}${q.bairros ? ' nos bairros das suas visitas' : q.bairro ? ', começando pelo ' + q.bairro : ''}. Mostrando ${state.pp.list.length}.`);
  } catch (e) {
    state.pp.busy = false;
    ppMsg(/empresas_pb|buscar_empresas|does not exist|schema cache/i.test(e.message || '') ? 'A base da Receita ainda não foi carregada no Supabase. Rode o robô "Base da Receita" no GitHub (veja o passo a passo).' : 'Não consegui buscar agora. Confira a internet e tente de novo.', true);
  }
};

/* ---------- aprendizado (perdas, objeções, 👍/👎 e lições) ---------- */
const PX_OBJ = /taxa|caro|pre[cç]o|prazo|d0|d\+?0|mesmo dia|aluguel|s[oó]cio|pensar|contrato|banco|j[aá] tenho|n[aã]o quer|fidel|maquin|stone|cielo|rede|pagbank|ton|mercado pago|infinite/i;
function pxLearn() {
  const L = state.leads || [];
  const bySeg = {};
  L.forEach(l => { const s = segName(l.segmento) || 'sem segmento'; const o = bySeg[s] = bySeg[s] || { fechados: 0, perdidos: 0, abertos: 0, tpvFechado: 0 };
    if (l.etapa === 'fechado') { o.fechados++; o.tpvFechado += +l.tpv || 0; } else if (l.etapa === 'perdido') o.perdidos++; else o.abertos++; });
  const perdas = L.filter(l => l.etapa === 'perdido').sort((a, b) => (b.perdidoEm || 0) - (a.perdidoEm || 0)).slice(0, 15).map(l => ({
    segmento: segName(l.segmento) || '', motivo: l.motivoPerda || '', tpv: +l.tpv || null, adquirente: l.adquirente || '',
    nota: String(((l.historico || []).slice(-1)[0] || {}).t || l.obs || '').slice(0, 140) }));
  const objecoes = [];
  L.forEach(l => (l.historico || []).forEach(h => { if (h && h.t && PX_OBJ.test(h.t)) objecoes.push({ d: h.d, segmento: segName(l.segmento) || '', etapa: stageName(l.etapa), t: String(h.t).slice(0, 140) }); }));
  objecoes.sort((a, b) => String(b.d).localeCompare(String(a.d)));
  const fb = Object.values(PX.fb).sort((a, b) => (b.em || 0) - (a.em || 0)).slice(0, 25).map(f => ({ empresa: f.nome, segmento: f.cnae, voto: f.voto > 0 ? 'boa sugestão' : 'sugestão ruim', motivo: f.motivo || '' }));
  return { licoes: (CFG.licoes || []).slice(0, 15), resultadosPorSegmento: bySeg, ultimasPerdas: perdas, objecoesRegistradas: objecoes.slice(0, 14), avaliacoesDoProspector: fb };
}
function pxLearnTxt() {
  return `O QUE ESTE VENDEDOR JÁ APRENDEU (use para não repetir erros; respeite as lições como regras):
${JSON.stringify(pxLearn())}`;
}

/* ---------- prompts ---------- */
function pxEmp(x) {
  const j = x.j, m = pxMeses(j.data_inicio_atividade);
  return { cnpj: x.d, nome: tcase(j.nome_fantasia || j.razao_social), razao: tcase(j.razao_social), atividade: j.cnae_fiscal_descricao,
    porte: j.opcao_pelo_mei ? 'MEI (fatura até R$ 81 mil/ano)' : (PORTE[ppPorte(j)] || [''])[0], simplesNacional: !!j.simples, capitalSocial: j.capital_social || null,
    abertaHaMeses: m, endereco: ppAddr(j), temTelefone: !!pxTel(j.ddd_telefone_1), celular: !!pxCel(j.ddd_telefone_1) || !!pxCel(j.ddd_telefone_2),
    socios: (j.qsa || []).map(s => s.nome_socio).slice(0, 3) };
}
function pxPromptRank(L) {
  return `Você é o Agente Prospector de ${userName()}, vendedor de campo da Getnet (maquininha Get Smart) em Campina Grande (PB).
Empresas ativas da base da Receita (JSON):
${JSON.stringify(L.map(pxEmp))}

Tabela Getnet (Receba Já D2) por faixa de TPV mensal:
${agOfferTxt()}
${AG_REGRAS}

${pxLearnTxt()}

Dê nota de potencial (0 a 100) para cada empresa considerando: segmento que aceita muito cartão, porte (MEI fatura pouco; ME e EPP mais), tempo de abertura (negócio novo precisa de maquininha; antigo já tem e precisa de motivo para trocar), parcelado longo ou muito débito/Pix, e o que já deu certo ou errado para este vendedor.
Para cada uma: "cnpj", "potencial" (0-100), "nivel" ("alto","medio","baixo"), "porque" (até 20 palavras), "oferta" (id da tabela), "dor" (a principal, até 12 palavras), "mensagem" (WhatsApp curto, até 45 palavras, tom de conversa, assinado por ${userName().split(' ')[0]}, sem prometer o que não está nas regras).
Responda só com JSON: {"itens":[{"cnpj":"","potencial":0,"nivel":"","porque":"","oferta":"","dor":"","mensagem":""}]}`;
}
function pxPromptFull(x) {
  const e = pxEmp(x);
  return `Você é o Agente Prospector de ${userName()}, vendedor de campo da Getnet (maquininha Get Smart) em Campina Grande (PB).
Empresa (dados da Receita):
${JSON.stringify({ ...e, cnpj: cnpjMask(x.d), telefoneReceita: fmtTel(x.j.ddd_telefone_1 || ''), email: x.j.email || '' })}

1) PESQUISE na web o estabelecimento "${e.nome}" em ${tcase(x.j.municipio)} (${tcase(x.j.bairro)}): perfil no Instagram e no Facebook, site, Google Maps, avaliações, telefone ou WhatsApp público, horário, o que vende, novidades (inauguração, reforma, promoção, conquista). Confira se é o mesmo endereço/bairro; se não tiver certeza, deixe o campo vazio.
2) Monte a abordagem de venda.

Tabela Getnet (Receba Já D2) por faixa de TPV mensal:
${agOfferTxt()}
${AG_REGRAS}

${pxLearnTxt()}

Responda só com JSON:
{"potencial":0,"nivel":"alto|medio|baixo","porque":"até 30 palavras",
"tpvEstimado":"faixa em R$/mês, ex.: R$ 15 a 30 mil (estimativa)","oferta":"id da tabela","ofertaPorque":"até 20 palavras",
"instagram":"url ou vazio","facebook":"url ou vazio","site":"url ou vazio","whatsappPublico":"número ou vazio","telefonePublico":"número ou vazio",
"sobre":"o que o negócio faz e vende, até 30 palavras","horario":"se achar",
"rapport":["2 a 3 ganchos de conversa genuínos tirados do que você achou (post recente, produto, conquista, bairro, tempo de casa)"],
"dores":[{"dor":"","comoAGetnetResolve":""}],
"abordagemPorta":"frase de abertura na visita, até 30 palavras",
"mensagemWhatsApp":"mensagem personalizada de até 70 palavras, natural, cite 1 gancho de rapport, assinada por ${userName().split(' ')[0]}",
"objecoes":[{"objecao":"","resposta":""}],
"cuidado":"o que evitar com este cliente segundo as lições e perdas anteriores, ou vazio"}`;
}
function pxPromptLicoes() {
  return `Você é o coach de vendas de ${userName()}, vendedor de maquininhas Getnet em Campina Grande (PB).
Dados reais dele (perdas, objeções, avaliações das sugestões do prospector e lições atuais):
${JSON.stringify(pxLearn())}

Escreva de 4 a 8 lições práticas e específicas para não perder mais vendas e prospectar melhor (ex.: "Não prospectar quem exige D0: ainda não temos", "Em móveis, levar a conta do 10x impressa"). Mantenha as lições atuais que ainda valem. Cada lição com até 18 palavras, baseada nos dados.
Responda só com JSON: {"licoes":["..."]}`;
}

/* ---------- IA ---------- */
const PX_ERR = { rate_limited: 'Limite de uso da IA atingido por agora. Tente daqui a pouco.', sampling_disabled: 'A IA ainda não está configurada no Supabase (chave da Anthropic).', session_expired: 'Sua sessão expirou. Entre de novo.', empty: 'A IA não devolveu uma resposta completa. Tente de novo.' };
const pxErr = e => (e && PX_ERR[e.code]) || 'Não consegui falar com a IA agora. Tente de novo.';
function pxSoc(x, r) {
  const s = [];
  const add = (net, url) => { url = String(url || '').trim(); if (!/^https?:\/\/(www\.)?(instagram|facebook)\.com\/[A-Za-z0-9_.\-]+/i.test(url)) return;
    const h = url.replace(/\/+$/, '').split('/').pop(); if (!s.some(o => o.url.toLowerCase() === url.toLowerCase())) s.push({ net, h, url, title: '' }); };
  add('instagram', r.instagram); add('facebook', r.facebook);
  return s.length ? s : (x.soc || []);
}
async function pxSaveCache(x) {
  PX.cache[x.d] = { ia: x.ia || null, soc: x.soc || [], web: x.web || null, em: Date.now() };
  try { if (PX.db) await PX.db.collection('prospector_ia').doc(x.d).set(JSON.parse(JSON.stringify(PX.cache[x.d]))); } catch (e) {}
}
async function pxAnalisar(i) {
  const x = state.pp.list[+i]; if (!x) return;
  if (!SAMPLE) { toast(PX_ERR.sampling_disabled); return; }
  PX.busyIa[x.d] = true; ppRender();
  try {
    const r = await SAMPLE.json(pxPromptFull(x), { modelTier: 'default', web: { max_uses: 5 }, maxTokens: 3000 });
    const S = v => String(v ?? '').trim();
    x.ia = { full: true, potencial: Math.max(0, Math.min(100, +r.potencial || 0)), nivel: S(r.nivel), porque: S(r.porque), tpv: S(r.tpvEstimado),
      oferta: S(r.oferta), ofertaPorque: S(r.ofertaPorque), sobre: S(r.sobre), horario: S(r.horario),
      rapport: (Array.isArray(r.rapport) ? r.rapport : []).map(S).filter(Boolean).slice(0, 3),
      dores: (Array.isArray(r.dores) ? r.dores : []).filter(d => d && d.dor).slice(0, 4).map(d => ({ dor: S(d.dor), sol: S(d.comoAGetnetResolve) })),
      porta: S(r.abordagemPorta), msg: S(r.mensagemWhatsApp),
      objecoes: (Array.isArray(r.objecoes) ? r.objecoes : []).filter(o => o && o.objecao).slice(0, 3).map(o => ({ o: S(o.objecao), r: S(o.resposta) })),
      cuidado: S(r.cuidado), em: Date.now() };
    x.web = { site: S(r.site), whats: S(r.whatsappPublico), tel: S(r.telefonePublico) };
    x.soc = pxSoc(x, r);
    await pxSaveCache(x); ppKeep();
  } catch (e) { toast(pxErr(e)); }
  delete PX.busyIa[x.d]; ppRender();
}
async function pxRanquear() {
  if (!SAMPLE) { toast(PX_ERR.sampling_disabled); return; }
  const L = state.pp.list.filter(x => !(x.ia && x.ia.full) && !ppInCart(x.d)).slice(0, 15);
  if (!L.length) { toast('Nada novo para ranquear'); return; }
  PX.rank = true; ppRender();
  try {
    const r = await SAMPLE.json(pxPromptRank(L), { modelTier: 'default', maxTokens: 5000 });
    const S = v => String(v ?? '').trim();
    (Array.isArray(r && r.itens) ? r.itens : []).forEach(o => {
      const x = state.pp.list.find(y => y.d === ppDig(o.cnpj)); if (!x || (x.ia && x.ia.full)) return;
      x.ia = { full: false, potencial: Math.max(0, Math.min(100, +o.potencial || 0)), nivel: S(o.nivel), porque: S(o.porque), oferta: S(o.oferta), dores: o.dor ? [{ dor: S(o.dor), sol: '' }] : [], msg: S(o.mensagem), em: Date.now() };
      pxSaveCache(x);
    });
    state.pp.list.sort((a, b) => ((b.ia ? b.ia.potencial : -1) - (a.ia ? a.ia.potencial : -1)));
    ppKeep(); toast('Empresas ordenadas pelo potencial');
  } catch (e) { toast(pxErr(e)); }
  PX.rank = false; ppRender();
}
async function pxVoto(i, v) {
  const x = state.pp.list[+i]; if (!x) return;
  let motivo = '';
  if (v < 0) { motivo = prompt('O que estava errado nessa sugestão? (ex.: já tem Getnet, fechou, não aceita cartão, fatura pouco)') || ''; }
  const f = { cnpj: x.d, nome: tcase(x.j.nome_fantasia || x.j.razao_social), cnae: x.j.cnae_fiscal_descricao || '', voto: v, motivo: motivo.slice(0, 200), em: Date.now() };
  PX.fb[x.d] = f; ppRender();
  try { if (PX.db) await PX.db.collection('prospector_fb').doc(x.d).set(f); toast(v > 0 ? 'Valeu! O prospector vai buscar mais como esse.' : 'Anotado. O prospector vai evitar sugestões assim.'); } catch (e) {}
}
async function pxLicoesIA() {
  if (!SAMPLE) { toast(PX_ERR.sampling_disabled); return; }
  PX.licBusy = true; pxLicRender();
  try {
    const r = await SAMPLE.json(pxPromptLicoes(), { modelTier: 'default' });
    const L = (Array.isArray(r && r.licoes) ? r.licoes : []).map(s => String(s).trim()).filter(Boolean).slice(0, 10);
    if (!L.length) throw { code: 'empty' };
    CFG.licoes = L; await store.saveCfg(CFG); toast('Lições atualizadas');
  } catch (e) { toast(pxErr(e)); }
  PX.licBusy = false; pxLicRender();
}

/* ---------- tela ---------- */
const PX_NIVEL = { alto: ['Potencial alto', 's-fechado'], medio: ['Potencial médio', 's-proposta'], baixo: ['Potencial baixo', 's-perdido'] };
function pxIaHtml(x, i) {
  const a = x.ia, busy = PX.busyIa[x.d];
  if (busy) return `<div class="thinking"><i></i>Pesquisando o negócio e montando a abordagem…</div>`;
  if (!a) return '';
  const of = GN.offers.find(o => o.id === a.oferta);
  const tel = pxCel(x.web && (x.web.whats || x.web.tel)) || pxCel(x.j.ddd_telefone_1) || pxCel(x.j.ddd_telefone_2);
  const wa = a.msg && tel ? pxWa(tel, a.msg) : '';
  const fb = PX.fb[x.d];
  let h = `<div class="pxia">`;
  h += `<div class="small"><b>${a.potencial}/100</b> · ${esc(a.porque)}</div>`;
  if (of || a.tpv) h += `<div class="small">${of ? `<b>Oferta:</b> ${esc(of.tipo + ' ' + of.name)}${a.ofertaPorque ? ' · ' + esc(a.ofertaPorque) : ''}` : ''}${a.tpv ? `<br><b>TPV estimado:</b> ${esc(a.tpv)}` : ''}</div>`;
  if (a.sobre) h += `<div class="small"><b>O negócio:</b> ${esc(a.sobre)}${a.horario ? ' · ' + esc(a.horario) : ''}</div>`;
  if (a.rapport && a.rapport.length) h += `<div class="small"><b>Para criar conexão:</b><ul class="pxul">${a.rapport.map(r => `<li>${esc(r)}</li>`).join('')}</ul></div>`;
  if (a.dores && a.dores.length) h += `<div class="small"><b>Dores:</b><ul class="pxul">${a.dores.map(d => `<li>${esc(d.dor)}${d.sol ? ` → <span class="muted">${esc(d.sol)}</span>` : ''}</li>`).join('')}</ul></div>`;
  if (a.porta) h += `<div class="small"><b>Na porta:</b> “${esc(a.porta)}”</div>`;
  if (a.objecoes && a.objecoes.length) h += `<div class="small"><b>Se ele disser:</b><ul class="pxul">${a.objecoes.map(o => `<li>“${esc(o.o)}” → ${esc(o.r)}</li>`).join('')}</ul></div>`;
  if (a.cuidado) h += `<div class="small" style="color:var(--warn,#9a5b00)"><b>Cuidado:</b> ${esc(a.cuidado)}</div>`;
  if (a.msg) h += `<div class="pxmsg">${esc(a.msg)}</div><div class="pplinks"><button type="button" class="btn sm" data-pxcopy="${i}">Copiar mensagem</button>${wa ? `<a class="btn sm primary" href="${esc(wa)}" target="_blank" rel="noopener">${ic('chat', 16)}Enviar no WhatsApp</a>` : ''}</div>`;
  h += `<div class="pxvote small muted">Essa sugestão foi boa? <button type="button" class="lnk" data-pxvote="${i}:1" aria-pressed="${fb && fb.voto > 0}">👍</button><button type="button" class="lnk" data-pxvote="${i}:-1" aria-pressed="${fb && fb.voto < 0}">👎</button>${fb && fb.motivo ? ' · ' + esc(fb.motivo) : ''}</div>`;
  return h + `</div>`;
}
window.ppRender = function () {
  const el = document.getElementById('ppRes'); if (!el) return; const P = state.pp; let h = '';
  if (P.busy) h += `<div class="card"><div class="thinking"><i></i>${esc(P.msg)}</div></div>`;
  else if (P.msg) h += `<div class="${P.warn ? 'notice' : 'okline'}" style="${P.warn ? '' : 'padding:0 2px'}">${esc(P.msg)}</div>`;
  if (P.list.length) {
    const cnt = {}; P.list.forEach(x => { const k = ppPorte(x.j) || 'nd'; cnt[k] = (cnt[k] || 0) + 1; });
    h += `<div class="foot" style="padding:0;gap:8px;justify-content:flex-start;flex-wrap:wrap"><button type="button" class="btn sm primary" data-pxrank="1"${PX.rank ? ' disabled' : ''}>${ic('spark', 16)}${PX.rank ? 'Ranqueando…' : 'Ranquear com IA'}</button><span class="small muted">A IA dá nota de potencial, oferta, dor e mensagem para até 15 empresas.</span></div>`;
    h += `<div class="small muted" style="margin-bottom:-4px">Filtrar por porte (Receita)</div><div class="chips" style="flex-wrap:wrap"><button type="button" class="chip" data-ppporte="" aria-pressed="${!P.porte}">Todos <span class="n">${P.list.length}</span></button>${Object.keys(PORTE).filter(k => cnt[k]).map(k => `<button type="button" class="chip" data-ppporte="${k}" aria-pressed="${P.porte === k}">${PORTE[k][0]} <span class="n">${cnt[k]}</span></button>`).join('')}</div>`;
  }
  P.list.forEach((x, i) => {
    if (P.porte && ppPorte(x.j) !== P.porte) return;
    const j = x.j, pk = ppPorte(j), cart = ppInCart(x.d), addr = ppAddr(j), m = pxMeses(j.data_inicio_atividade);
    const tels = [j.ddd_telefone_1, j.ddd_telefone_2].map(pxTel).filter(Boolean);
    const mp = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent((tcase(j.nome_fantasia || j.razao_social)) + ', ' + addr);
    const nv = x.ia && PX_NIVEL[x.ia.nivel];
    const soc = (j.qsa || []).map(s => s.nome_socio).filter(Boolean);
    h += `<div class="card pp"><div class="card-h" style="align-items:flex-start"><h2 style="flex-direction:column;align-items:flex-start;gap:2px">${esc(tcase(j.nome_fantasia || j.razao_social))}${j.nome_fantasia ? `<span class="small muted" style="font-family:var(--f);font-weight:500">${esc(tcase(j.razao_social))}</span>` : ''}</h2></div>
      <div class="ppm">${[nv ? `<span class="pill ${nv[1]}">${nv[0]} · ${x.ia.potencial}</span>` : '', x.nb ? '<span class="pill s-contato">No bairro</span>' : '', m != null && m <= 12 ? `<span class="pill s-proposta">Aberta há ${m <= 1 ? '1 mês' : m + ' meses'}</span>` : '', pk ? `<span class="pill">${PORTE[pk][0]}</span>` : '', cart ? '<span class="pill s-proposta">Já na carteira</span>' : ''].join('')}</div>
      ${j.cnae_fiscal_descricao ? `<div class="small" style="color:var(--ink2)">${esc(j.cnae_fiscal_descricao)}</div>` : ''}
      <div class="small muted">${esc(addr)} · CNPJ ${cnpjMask(x.d)}${j.data_inicio_atividade ? ' · desde ' + esc(String(j.data_inicio_atividade).slice(0, 4)) : ''}</div>
      ${soc.length ? `<div class="small">Sócios: ${esc(soc.map(tcase).join(', '))}</div>` : ''}
      ${tels.length ? `<div class="small">Telefone na Receita: ${tels.map(t => `<b style="user-select:all">${esc(fmtTel(t))}</b>${pxCel(t) ? ` <a href="${pxWa(t)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}`).join(' · ')} <span class="muted">(pode ser do contador)</span></div>` : ''}
      ${j.email ? `<div class="small muted">E-mail na Receita: ${esc(j.email)}</div>` : ''}
      ${x.web && (x.web.whats || x.web.tel || x.web.site) ? `<div class="small">${x.web.whats ? `WhatsApp público: <b>${esc(x.web.whats)}</b> ` : ''}${x.web.tel ? `Telefone público: <b>${esc(x.web.tel)}</b> ` : ''}${x.web.site ? `<a href="${esc(x.web.site)}" target="_blank" rel="noopener">Site</a>` : ''}</div>` : ''}
      <div class="pplinks">${(x.soc || []).map(s => `<a class="btn sm" href="${esc(s.url)}" target="_blank" rel="noopener">${s.net === 'instagram' ? 'Instagram' : 'Facebook'} @${esc(s.h)}</a>`).join('')}<a class="btn sm" href="${mp}" target="_blank" rel="noopener">Ver no mapa</a>${!PX.busyIa[x.d] ? `<button type="button" class="btn sm${x.ia && x.ia.full ? '' : ' primary'}" data-pxia="${i}">${ic('spark', 16)}${x.ia && x.ia.full ? 'Analisar de novo' : 'Analisar com IA + Instagram'}</button>` : ''}</div>
      ${pxIaHtml(x, i)}
      <div class="foot" style="padding-top:2px"><button type="button" class="lnk" data-ppdrop="${i}" style="color:var(--muted)">Descartar</button>${cart ? `<button type="button" class="btn sm" data-open="${cart.id}">Abrir ficha</button>` : `<button type="button" class="btn sm primary" data-ppadd="${i}">${ic('plus', 16)}Adicionar à carteira</button>`}</div></div>`;
  });
  if (P.list.length && !P.busy) h += `<div class="foot"><button type="button" class="lnk" data-ppclear="1" style="color:var(--muted)">Limpar resultados</button>${PX.offset < PX.total ? `<button type="button" class="btn" data-ppmore="1">Mostrar mais</button>` : ''}</div>`;
  if (!P.list.length && !P.busy && !P.msg) h = `<div class="card"><div class="empty"><b>Encontre clientes novos na base da Receita</b><span>Escolha o segmento (ou escreva, ex.: oficina) e a cidade. Use o bairro ou o CEP para ficar perto de onde você roda.</span></div></div>`;
  el.innerHTML = h;
};

/* adicionar à carteira, levando a análise da IA e as redes */
window.ppAdd = async function (i) {
  const x = state.pp.list[+i]; if (!x) return; if (ppInCart(x.d)) { toast('Esse CNPJ já está na carteira'); ppRender(); return; }
  const j = x.j, a = x.ia;
  const socios = (j.qsa || []).map(q => q.nome_socio ? tcase(q.nome_socio) + (q.qualificacao_socio ? ` — ${q.qualificacao_socio}` : '') : '').filter(Boolean);
  const rua = tcase([j.descricao_tipo_logradouro, j.logradouro].filter(Boolean).join(' ')), numero = j.numero && !/^s\/?n$/i.test(j.numero) ? String(j.numero) : '', cep = ppDig(j.cep);
  const pk = ppPorte(j), of = a && GN.offers.find(o => o.id === a.oferta);
  const tel = pxCel(x.web && (x.web.whats || x.web.tel)) || pxTel(j.ddd_telefone_1) || pxTel(j.ddd_telefone_2);
  const obs = [j.cnae_fiscal_descricao ? 'Atividade (CNAE): ' + j.cnae_fiscal_descricao : '', pk ? `Porte: ${PORTE[pk][0]}, ${PORTE[pk][1]}` : '',
    a ? `Potencial (IA): ${a.potencial}/100 · ${a.porque}` : '', ...(x.soc || []).map(s => (s.net === 'instagram' ? 'Instagram' : 'Facebook') + ': ' + s.url),
    'Encontrado em Prospectar (base da Receita).'].filter(Boolean).join('\n');
  let ia = null;
  if (a) {
    const t = [`## Leitura do caso\n${a.porque}${a.sobre ? '\n' + a.sobre : ''}${a.tpv ? '\nTPV estimado: ' + a.tpv : ''}`,
      of ? `## Oferta indicada\n**${of.tipo} ${of.name}**${a.ofertaPorque ? ' — ' + a.ofertaPorque : ''}` : '',
      a.rapport && a.rapport.length ? `## Para criar conexão\n${a.rapport.map(r => '- ' + r).join('\n')}` : '',
      a.dores && a.dores.length ? `## Dores do segmento\n${a.dores.map(d => `- **Dor:** ${d.dor}${d.sol ? ` *Como a Getnet resolve:* ${d.sol}` : ''}`).join('\n')}` : '',
      a.objecoes && a.objecoes.length ? `## Objeções e respostas\n${a.objecoes.map(o => `- **Objeção:** "${o.o}" → ${o.r}`).join('\n')}` : '',
      a.porta ? `## Próximo passo\nNa porta: "${a.porta}"` : '', a.cuidado ? `**Cuidado:** ${a.cuidado}` : '',
      a.msg ? `## Mensagem para WhatsApp\n${a.msg.split('\n').map(l => '> ' + l).join('\n')}` : ''].filter(Boolean).join('\n\n');
    ia = { texto: t, em: a.em || Date.now() };
  }
  const l = { id: newId(), nome: tcase(j.nome_fantasia || j.razao_social), cnpj: cnpjMask(x.d), cpf: '', razao: tcase(j.razao_social || ''), socios: socios.join('\n'),
    decisor: socios[0] ? socios[0].split(' — ')[0] : '', email: String(j.email || '').toLowerCase(), contato: socios[0] ? socios[0].split(' — ')[0].split(' ')[0] : '',
    telefone: fmtTel(tel || ''), tpv: 0, etapa: 'prospeccao', adquirente: '', concorrente: '', segmento: x.seg || pxSegDe(j.cnae) || '',
    cep: cep.length === 8 ? cepMask(cep) : '', rua, numero, endereco: rua + (numero ? ', ' + numero : ''), bairro: ppBairro(j.bairro || ''), cidade: tcase(j.municipio || ''),
    area: x.area || '', lat: null, lng: null, mix: {}, taxas: {}, proxData: '', proxHora: '', proxTipo: '', obs,
    instagram: ((x.soc || []).find(s => s.net === 'instagram') || {}).url || '', historico: [], criado: Date.now(), atualizado: Date.now() };
  if (ia) l.ia = ia;
  if (a) l.potencial = a.potencial;
  try { await store.save(l); toast(l.nome + ' adicionado à carteira'); ppRender(); } catch (e) { toast('Não foi possível salvar'); }
};
function pxSegDe(cnae) { for (const k in PX_SEG) if (PX_SEG[k].includes(+cnae)) return k; return ''; }

/* "Achar Instagram" antigo vira a análise completa */
window.ppFindSocial = i => pxAnalisar(i);

/* perto das minhas visitas: bairros onde você esteve nos últimos 21 dias */
function pxBairrosVisitas() {
  const ini = addDays(today(), -21), cont = {};
  (state.leads || []).forEach(l => { const v = (l.visitas || []).some(x => x.d >= ini) || (l.historico || []).some(h => h.d >= ini && /visita|check-in/i.test(h.t || ''));
    if (v && l.bairro) cont[pxNorm(l.bairro)] = (cont[pxNorm(l.bairro)] || 0) + 1; });
  (state.rot || []).forEach(r => { if (r.data >= ini && r.bairro) cont[pxNorm(r.bairro)] = (cont[pxNorm(r.bairro)] || 0) + 1; });
  return Object.entries(cont).sort((a, b) => b[1] - a[1]).slice(0, 5).map(x => x[0]);
}
function pxPerto() {
  const b = pxBairrosVisitas();
  if (!b.length) { toast('Registre visitas (check-in) para eu saber por onde você roda'); return; }
  const q = { ...pxQuery(), bairro: '', bairros: b, cep: '' };
  if (!q.seg && q.termo.length < 3) { toast('Escolha o segmento antes'); return; }
  ppSearch(false, q);
}

/* lições aprendidas */
function pxLicRender() {
  const el = document.getElementById('pxLic'); if (!el) return;
  const L = CFG.licoes || [];
  const nPerd = (state.leads || []).filter(l => l.etapa === 'perdido').length, nFb = Object.keys(PX.fb).length;
  el.innerHTML = `<div class="card-h"><h2>${ic('spark', 18)}O que o prospector aprendeu</h2></div>
    <div class="hint">Ele usa suas ${nPerd} perdas, as objeções que você registra e ${nFb} ${nFb === 1 ? 'avaliação' : 'avaliações'} 👍/👎 para sugerir melhor e avisar o que evitar.</div>
    ${L.length ? `<ul class="pxul">${L.map((t, k) => `<li>${esc(t)} <button type="button" class="lnk" data-pxlicdel="${k}" aria-label="Apagar lição" style="color:var(--muted)">✕</button></li>`).join('')}</ul>` : '<div class="small muted">Nenhuma lição ainda.</div>'}
    <label class="field"><span>Nova lição</span><input id="pxLicIn" maxlength="140" placeholder="Ex.: Não oferecer para quem exige D0"></label>
    <div class="foot" style="padding-top:0"><button type="button" class="btn sm" data-pxlicadd="1">Adicionar</button><button type="button" class="btn sm primary" data-pxlicia="1"${PX.licBusy ? ' disabled' : ''}>${PX.licBusy ? 'Analisando…' : 'Atualizar com IA'}</button></div>`;
}

/* ---------- montagem ---------- */
function pxInit() {
  const form = document.getElementById('ppForm'); if (!form || form.dataset.px) return; form.dataset.px = '1';
  const st = document.createElement('style');
  st.textContent = `#ppNoMcp{display:none!important}.pxia{display:flex;flex-direction:column;gap:6px;border-top:1px solid var(--line,#e5e5e5);padding-top:8px;margin-top:2px}
  .pxul{margin:4px 0 0 18px;padding:0;display:flex;flex-direction:column;gap:3px}.pxmsg{white-space:pre-wrap;background:var(--surface2,#f4f4f4);border-radius:12px;padding:10px 12px;font-size:14px}
  .pxvote button{font-size:18px;padding:0 4px}.pxvote button[aria-pressed=true]{filter:drop-shadow(0 0 2px var(--brand,#c8102e))}`;
  document.head.appendChild(st);
  const hint = form.querySelector('.hint');
  if (hint) hint.innerHTML = 'Busca na <b>base oficial da Receita</b> (empresas ativas da Paraíba) por segmento, cidade, bairro e CEP. A IA diz quem tem mais potencial, a oferta, as dores e a mensagem, e procura o Instagram. <span id="pxInfo"></span>';
  const cid = document.getElementById('ppCidade');
  const extra = document.createElement('div');
  extra.style.cssText = 'display:flex;flex-direction:column;gap:10px';
  extra.innerHTML = `<label class="field"><span>Perto do CEP (opcional)</span><input id="pxCep" inputmode="numeric" maxlength="9" placeholder="Ordena do mais perto para o mais longe"></label>
    <label class="keep"><input type="checkbox" id="pxTel">Só com telefone</label>
    <label class="keep"><input type="checkbox" id="pxNovas">Abertas nos últimos 12 meses (precisam de maquininha)</label>
    <label class="keep"><input type="checkbox" id="pxFora" checked>Esconder quem já está na carteira</label>
    <button type="button" class="btn" id="pxPerto" style="align-self:flex-start">${ic('target', 18)}Perto das minhas visitas</button>`;
  const grid = cid && cid.closest('.fgrid');
  if (grid) grid.after(extra); else form.appendChild(extra);
  const ppGoBtn = document.getElementById('ppGo'); if (ppGoBtn) ppGoBtn.textContent = 'Buscar na base da Receita';
  document.getElementById('pxPerto').onclick = pxPerto;
  document.getElementById('pxCep').addEventListener('input', e => { e.target.value = cepMask(e.target.value); });
  const lic = document.createElement('div'); lic.className = 'card'; lic.id = 'pxLic'; lic.style.cssText = 'display:flex;flex-direction:column;gap:10px';
  const res = document.getElementById('ppRes'); res.after(lic); pxLicRender();
  VCS.base.info().then(i => { PX.info = i; const el = document.getElementById('pxInfo');
    if (el) el.textContent = i ? `Base de ${i.competencia}: ${(+i.total).toLocaleString('pt-BR')} empresas.` : 'A base ainda não foi carregada (rode o robô no GitHub).'; }).catch(() => {});
  document.getElementById('ppRes').addEventListener('click', e => {
    const b = e.target.closest('[data-pxia],[data-pxrank],[data-pxcopy],[data-pxvote]'); if (!b) return; const d = b.dataset;
    if (d.pxia) pxAnalisar(d.pxia);
    else if (d.pxrank) pxRanquear();
    else if (d.pxcopy) { const x = state.pp.list[+d.pxcopy]; if (x && x.ia) navigator.clipboard.writeText(x.ia.msg).then(() => toast('Mensagem copiada'), () => toast('Não consegui copiar')); }
    else if (d.pxvote) { const [i, v] = d.pxvote.split(':'); pxVoto(i, +v); }
  });
  lic.addEventListener('click', async e => {
    const b = e.target.closest('[data-pxlicdel],[data-pxlicadd],[data-pxlicia]'); if (!b) return;
    if (b.dataset.pxlicia) return pxLicoesIA();
    if (b.dataset.pxlicadd) { const v = document.getElementById('pxLicIn').value.trim(); if (!v) return; CFG.licoes = [...(CFG.licoes || []), v].slice(-15); }
    else CFG.licoes = (CFG.licoes || []).filter((_, k) => k !== +b.dataset.pxlicdel);
    try { await store.saveCfg(CFG); } catch (x) {} pxLicRender();
  });
  ppRender();
}

/* o agente Prospector da Equipe IA passa a usar as lições e a base */
const pxAgOrig = window.agProspPrompt;
if (typeof pxAgOrig === 'function') window.agProspPrompt = function () {
  const b = pxBairrosVisitas();
  return pxAgOrig().replace('Monte 3 missões', `${pxLearnTxt()}
Bairros onde ele visitou clientes nas últimas 3 semanas: ${JSON.stringify(b)}.
As missões abrem uma busca na base oficial da Receita (empresas ativas da Paraíba): use "termo" com palavras do dia a dia (oficina, mercadinho, ótica) e prefira os bairros das visitas.

Monte 3 missões`);
};

/* boot: espera o app carregar */
(async function pxBoot() {
  for (let k = 0; k < 120 && !(state && state.ready); k++) await new Promise(r => setTimeout(r, 500));
  try { pxInit(); } catch (e) { console.error(e); }
  try {
    const db = await window.claude.use('db'); PX.db = db;
    db.collection('prospector_fb').onSnapshot(s => { PX.fb = {}; s.docs.forEach(d => { PX.fb[d.id] = d.data(); }); pxLicRender(); }, () => {});
    db.collection('prospector_ia').onSnapshot(s => { s.docs.forEach(d => { PX.cache[d.id] = d.data(); });
      let ch = false; state.pp.list.forEach(x => { const c = PX.cache[x.d]; if (c && !x.ia && c.ia) { x.ia = c.ia; x.soc = c.soc || x.soc; x.web = c.web; ch = true; } }); if (ch) ppRender(); }, () => {});
  } catch (e) {}
})();
