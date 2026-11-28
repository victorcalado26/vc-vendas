/* VC Vendas Smart — Buscar CNPJ pelo nome, dentro do app
   No dashboard do Claude essa busca usava a pesquisa do Claude (Parallel Search).
   No app próprio ela não existe, e o botão caía no Google. Aqui a busca volta para dentro do app:
   1) procura o nome na base da Receita da Paraíba (Supabase, função buscar_empresas);
   2) se não achar, pede à IA (função "ia" do Supabase, com pesquisa na web) os CNPJs prováveis
      e confere cada um na BrasilAPI.
   Ao tocar no resultado, o cadastro é preenchido com razão social, sócios, decisor, telefone,
   e-mail e endereço (cnpjFill), como no dashboard.                                              */
/* global state, $, cnpjOk, cnpjMask, cnpjCheck, cnRender, cnDirect, cnpjFill, norm2, tcase, toast,
   pxItem, pxNorm, VCS */
(function () {
'use strict';
if (typeof cnRender !== 'function' || typeof cnpjFill !== 'function') return;

const dig = s => String(s || '').replace(/\D/g, '');
let SAMPLE = null;
const sample = () => SAMPLE || (SAMPLE = Promise.resolve(window.claude && window.claude.use('sample')).catch(() => null));
const temBase = () => !!(window.VCS && VCS.base && VCS.session && VCS.session());

/* 1) base da Receita no Supabase */
async function viaBase(nome, cidade) {
  if (!temBase()) return [];
  const rows = await VCS.base.buscar({
    p_cnaes: null, p_texto: nome, p_municipio: pxNorm(cidade) || null, p_bairros: null, p_cep_ref: null,
    p_so_tel: false, p_novas_meses: null, p_porte: null, p_excluir: null, p_limite: 8, p_offset: 0
  });
  return (rows || []).map(r => { const x = pxItem(r, {}); return { d: x.d, j: x.j, title: x.j.nome_fantasia || x.j.razao_social, sc: 9 }; });
}

/* 2) IA com pesquisa na web + conferência na BrasilAPI */
async function viaWeb(nome, cidade) {
  const S = await sample();
  if (!S || !S.json) return [];
  const r = await S.json(
    `Encontre o CNPJ do estabelecimento "${nome}" em ${cidade} (Paraíba, Brasil). ` +
    'Pesquise na web (cnpj.biz, casadosdados, econodata, cnpja, sites e redes do próprio estabelecimento). ' +
    'Liste até 5 CNPJs que pareçam ser desse estabelecimento, do mais provável ao menos provável. ' +
    'Não invente números: só CNPJs que aparecem nas páginas encontradas. ' +
    'Formato: {"candidatos":[{"cnpj":"00.000.000/0000-00","nome":"nome ou razão social","cidade":"cidade"}]}',
    { web: { max_uses: 5 }, modelTier: 'quick', maxTokens: 1500 }
  );
  const L = (r && Array.isArray(r.candidatos) ? r.candidatos : []).map(c => ({ d: dig(c.cnpj), title: String(c.nome || '') }))
    .filter((c, i, a) => cnpjOk(c.d) && a.findIndex(x => x.d === c.d) === i).slice(0, 5);
  await Promise.all(L.map(async c => { try { const D = await cnDirect(c.d); c.j = D[c.d] || null; } catch (e) { c.j = null; } }));
  return L;
}

function ordena(L, nome, cidade) {
  const toks = norm2(nome).split(/\s+/).filter(w => w.length > 2), cid = norm2(cidade);
  const pts = c => { const j = c.j; if (!j) return -1; const t = norm2((j.nome_fantasia || '') + ' ' + (j.razao_social || ''));
    return toks.filter(w => t.includes(w)).length * 2 + (norm2(j.municipio) === cid ? 3 : 0) + (norm2(j.descricao_situacao_cadastral) === 'ativa' ? 1 : 0) + (c.sc || 0) / 10; };
  return L.sort((a, b) => pts(b) - pts(a));
}

window.cnFind = async function () {
  if (state.cn && state.cn.busy) return;
  const nome = $('fNome').value.trim(), cidade = $('fCidade').value.trim() || 'Campina Grande';
  if (nome.length < 3) { toast('Escreva o nome do estabelecimento'); $('fNome').focus(); return; }
  state.cn = { busy: true, list: [] }; cnRender('Procurando ' + nome + ' na base da Receita…');
  let L = [], falhou = false;
  try { L = await viaBase(nome, cidade); } catch (e) { falhou = true; }
  if (!L.length) {
    state.cn = { busy: true, list: [] }; cnRender('Pesquisando o CNPJ de ' + nome + ' na internet…');
    try { L = await viaWeb(nome, cidade); }
    catch (e) {
      state.cn = { busy: false, list: [] };
      cnRender(e && e.code === 'rate_limited' ? 'A IA atingiu o limite agora. Tente de novo em alguns minutos.'
        : e && e.code === 'session_expired' ? 'Sua sessão expirou. Entre de novo no app e busque outra vez.'
        : 'A pesquisa não respondeu agora. Tente de novo em instantes.', true);
      return;
    }
  }
  L = ordena(L, nome, cidade).slice(0, 8);
  state.cn = { busy: false, list: L };
  cnRender(L.length ? '' : `Não encontrei CNPJ para "${nome}"${falhou ? '' : ' em ' + cidade}. Tente o nome como aparece na fachada ou a razão social.`, !L.length);
};

window.cnSearchUpd = function () {
  const n = $('fNome').value.trim();
  $('cnFindBtn').hidden = false; $('cnSHint').hidden = true;
  $('cnSearch').hidden = true; // a busca agora acontece dentro do app
  $('cnAutoBtn').hidden = false;
  $('cnSBar').hidden = !(n.length >= 3 && !cnpjOk($('fCnpj').value));
};

/* "Preencher automaticamente" com o CNPJ digitado: BrasilAPI direto, com a base da Receita como reserva */
window.cnAuto = async function (d) {
  d = d || dig($('fCnpj').value); if (!cnpjOk(d)) return;
  const m = $('cnMsg'), b = $('cnAutoBtn');
  m.textContent = 'Buscando os dados na Receita…'; m.className = 'cepmsg'; if (b) b.disabled = true;
  try {
    let j = null;
    try { j = (await cnDirect(d))[d] || null; } catch (e) {}
    if (!j && temBase()) { try { const r = await VCS.base.buscar({ p_cnaes: null, p_texto: d, p_municipio: null, p_bairros: null, p_cep_ref: null, p_so_tel: false, p_novas_meses: null, p_porte: null, p_excluir: null, p_limite: 3, p_offset: 0 });
      const x = (r || []).map(y => pxItem(y, {})).find(y => y.d === d); if (x) j = x.j; } catch (e) {} }
    if (j) cnpjFill(JSON.stringify(j));
    else { m.textContent = 'Não consegui puxar os dados agora. Use "1. Consultar CNPJ" e "2. Colar resultado".'; m.className = 'cepmsg warn'; }
  } finally { if (b) b.disabled = false; }
};

// o app liga a digitação à função antiga diretamente; estes ouvintes rodam depois dela e deixam a busca do app visível
['fNome', 'fCidade', 'fCnpj'].forEach(id => { const el = $(id); if (el) { el.addEventListener('input', () => window.cnSearchUpd()); el.addEventListener('change', () => window.cnSearchUpd()); } });
try { cnSearchUpd(); cnpjCheck(); } catch (e) {}
})();

/* Agente Cadastro (pesquisa completa da empresa com IA) */
(function () { const s = document.createElement('script'); s.src = 'agente-cadastro.js'; document.body.appendChild(s); })();
