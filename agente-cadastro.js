/* VC Vendas Smart — Agente Cadastro
   Na ficha do cliente, a partir do CNPJ ou do nome, a IA (função "ia" do Supabase, com pesquisa na web)
   levanta tudo o que é público sobre o estabelecimento: WhatsApp e telefone comerciais, Instagram, site,
   Google Maps, horário, avaliação, responsável, maquininha que usa, porte e TPV estimado, mais um gancho
   de abordagem. Cada dado vem com a fonte e o nível de confiança; você escolhe o que entra no cadastro.
   Contato pessoal de sócio não é buscado em sites de "consulta de pessoas": só o que o próprio
   estabelecimento divulga ou o que está na Receita.                                                     */
/* global $, esc, toast, cnpjOk, cnDirect, cnpjFill, fmtTel, tcase */
(function () {
'use strict';
if (!document.getElementById('cnRes')) return;

const dig = s => String(s || '').replace(/\D/g, '');
let SAMPLE = null;
const sample = () => SAMPLE || (SAMPLE = Promise.resolve(window.claude && window.claude.use('sample')).catch(() => null));
const AG = { busy: false, r: null, ctl: null };

/* ---------- interface ---------- */
const css = document.createElement('style');
css.textContent = `
.agc{background:var(--surface);border-radius:18px;padding:14px;display:flex;flex-direction:column;gap:10px;box-shadow:var(--shadow);border:1px solid var(--line)}
.agc .agh{display:flex;align-items:center;gap:10px}
.agc .agh .ico{width:36px;height:36px;border-radius:12px;background:linear-gradient(135deg,var(--hero),var(--hero2));color:#fff;display:grid;place-items:center;flex:0 0 auto}
.agc .agh b{font-family:var(--fd);font-size:15.5px;display:block}
.agc .agh span{font-size:12.5px;color:var(--muted)}
.agc .agres{font-size:14px;color:var(--ink2);line-height:1.45}
.agc .agl{display:flex;flex-direction:column}
.agc .agi{display:flex;align-items:center;gap:10px;padding:9px 0;border-top:1px solid var(--line);min-width:0}
.agc .agi:first-child{border-top:0}
.agc .agi .m{flex:1;min-width:0;display:flex;flex-direction:column}
.agc .agi .t{font-size:11.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted)}
.agc .agi .v{font-weight:600;overflow-wrap:anywhere}
.agc .agi .s{font-size:12px;color:var(--muted);overflow-wrap:anywhere}
.agc .agi .s a{color:var(--accent-ink)}
.agc .cf{font-size:11px;font-weight:700;border-radius:999px;padding:1px 7px;margin-left:6px;vertical-align:1px}
.agc .cf.alta{background:var(--good-soft);color:var(--good)}.agc .cf.media{background:var(--warn-soft);color:var(--warn)}.agc .cf.baixa{background:var(--surface2);color:var(--ink2)}
.agc .agb{display:flex;gap:6px;flex:0 0 auto}
.agc .agb .btn{padding:6px 11px;font-size:12.5px}
.agc .gancho{background:var(--accent-soft);color:var(--ink);border-radius:12px;padding:10px 12px;font-size:14px}
.agc .gancho b{color:var(--accent-ink);display:block;font-size:11.5px;letter-spacing:.04em;text-transform:uppercase;margin-bottom:2px}
.agc .kpis{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.agc .kpis>div{background:var(--bg);border-radius:12px;padding:8px 10px;min-width:0}
.agc .kpis .t{font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted)}
.agc .kpis .v{font-weight:700;font-size:14px;overflow-wrap:anywhere}
.agc .alr{font-size:13px;color:var(--warn);background:var(--warn-soft);border-radius:10px;padding:8px 10px}
.agc .foot{display:flex;gap:8px;flex-wrap:wrap;justify-content:space-between;align-items:center}`;
document.head.appendChild(css);

const box = document.createElement('div');
box.id = 'agCad';
box.className = 'agc';
document.getElementById('cnRes').insertAdjacentElement('afterend', box);

const icoSpark = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>';

function head(sub) {
  return `<div class="agh"><span class="ico">${icoSpark}</span><span style="flex:1;min-width:0"><b>Agente Cadastro</b><span>${esc(sub)}</span></span></div>`;
}

function renderIdle() {
  const ok = $('fNome').value.trim().length >= 3 || cnpjOk($('fCnpj').value);
  box.innerHTML = head('Pesquisa a empresa a fundo e traz o contato certo, com a fonte de cada dado.') +
    `<button type="button" class="btn primary" id="agGo" ${ok ? '' : 'disabled'}>${icoSpark}Pesquisa completa com IA</button>` +
    (ok ? '' : '<div class="hint">Preencha o CNPJ ou o nome do estabelecimento.</div>');
}

function renderBusy(msg) {
  box.innerHTML = head('Pesquisando…') + `<div class="thinking"><i></i>${esc(msg)}</div><div class="hint">Leva de 20 a 60 segundos. Pode continuar preenchendo.</div><button type="button" class="lnk" id="agStop" style="align-self:flex-start;color:var(--muted)">Cancelar</button>`;
}

function renderErr(msg) {
  box.innerHTML = head('Não consegui terminar a pesquisa.') + `<div class="alr">${esc(msg)}</div><button type="button" class="btn sm" id="agGo">Tentar de novo</button>`;
}

const TIPO = { whatsapp: 'WhatsApp', telefone: 'Telefone', email: 'E-mail', instagram: 'Instagram', facebook: 'Facebook', site: 'Site', google_maps: 'Google Maps' };
const isUrl = s => /^https?:\/\//i.test(String(s || ''));
const waLink = v => { let d = dig(v); if (d.length === 10 || d.length === 11) d = '55' + d; return d.length >= 12 ? 'https://wa.me/' + d : ''; };
const short = u => { try { const x = new URL(u); return x.hostname.replace(/^www\./, '') + x.pathname.replace(/\/$/, ''); } catch (e) { return u; } };
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };

function renderRes() {
  const r = AG.r; if (!r) return renderIdle();
  const cont = (r.contatos || []).filter(c => c && c.valor);
  let h = head('Encontrei isto. Toque em "Usar" no que quiser no cadastro.');
  if (r.resumo) h += `<div class="agres">${esc(r.resumo)}</div>`;
  if (cont.length || (r.responsavel && r.responsavel.nome)) {
    h += '<div class="agl">';
    if (r.responsavel && r.responsavel.nome) {
      h += `<div class="agi"><div class="m"><span class="t">Responsável${conf(r.responsavel.confianca)}</span><span class="v">${esc(r.responsavel.nome)}${r.responsavel.cargo ? ' · ' + esc(r.responsavel.cargo) : ''}</span>${src(r.responsavel.fonte)}</div>
        <div class="agb"><button type="button" class="btn" data-aguse="resp">Usar</button></div></div>`;
    }
    cont.forEach((c, i) => {
      const t = TIPO[c.tipo] || tcase(c.tipo || 'Contato');
      const fone = c.tipo === 'whatsapp' || c.tipo === 'telefone';
      const wa = fone ? waLink(c.valor) : '';
      const val = fone ? (fmtTel(c.valor) || c.valor) : c.valor;
      const open = isUrl(c.valor) ? `<a class="btn" href="${esc(c.valor)}" target="_blank" rel="noopener">Abrir</a>` : wa ? `<a class="btn" href="${esc(wa)}" target="_blank" rel="noopener">Testar</a>` : '';
      h += `<div class="agi"><div class="m"><span class="t">${esc(t)}${conf(c.confianca)}</span><span class="v">${esc(isUrl(val) ? short(val) : val)}</span>${c.quem ? `<span class="s">${esc(c.quem)}</span>` : ''}${src(c.fonte)}</div>
        <div class="agb">${open}<button type="button" class="btn" data-aguse="c${i}">Usar</button></div></div>`;
    });
    h += '</div>';
  }
  const k = [['Avaliação Google', r.avaliacao_google], ['Horário', r.horario], ['Maquininha atual', r.maquininha_atual], ['Porte', r.porte_estimado],
    ['TPV estimado', r.tpv_estimado_mensal ? 'R$ ' + Number(r.tpv_estimado_mensal).toLocaleString('pt-BR') + '/mês' : ''], ['Melhor horário p/ visitar', r.melhor_horario_visita]].filter(x => x[1]);
  if (k.length) h += `<div class="kpis">${k.map(x => `<div><div class="t">${esc(x[0])}</div><div class="v">${esc(x[1])}</div></div>`).join('')}</div>`;
  if (r.tpv_estimado_mensal && r.tpv_base) h += `<div class="hint">TPV: ${esc(r.tpv_base)}</div>`;
  if (r.gancho) h += `<div class="gancho"><b>Gancho para a abordagem</b>${esc(r.gancho)}</div>`;
  (r.alertas || []).filter(Boolean).slice(0, 3).forEach(a => { h += `<div class="alr">${esc(a)}</div>`; });
  h += `<div class="foot"><button type="button" class="lnk" id="agGo" style="color:var(--muted)">Pesquisar de novo</button><button type="button" class="btn sm primary" data-aguse="all">Aplicar tudo nos campos vazios</button></div>`;
  box.innerHTML = h;
}
function conf(c) { c = String(c || '').toLowerCase().replace('é', 'e'); return /^(alta|media|baixa)$/.test(c) ? `<span class="cf ${c}">${c === 'media' ? 'média' : c}</span>` : ''; }
function src(u) { return isUrl(u) ? `<span class="s">Fonte: <a href="${esc(u)}" target="_blank" rel="noopener">${esc(host(u))}</a></span>` : u ? `<span class="s">Fonte: ${esc(u)}</span>` : ''; }

/* ---------- pesquisa ---------- */
function ficha() {
  const v = id => ($(id) && $(id).value || '').trim();
  return {
    estabelecimento: v('fNome'), cnpj: v('fCnpj'), razao_social: v('fRazao'), socios: v('fSocios').split('\n').filter(Boolean),
    telefone_receita: v('fTel'), email_receita: v('fEmail'),
    endereco: [v('fRua'), v('fNum'), v('fCidade')].filter(Boolean).join(', '), cidade: v('fCidade') || 'Campina Grande'
  };
}

async function pesquisar() {
  if (AG.busy) return;
  const S = await sample();
  if (!S || !S.json) { renderErr('A IA não está disponível agora. Entre de novo no app e tente outra vez.'); return; }
  AG.busy = true; AG.ctl = new AbortController();
  try {
    const d = dig($('fCnpj').value);
    if (cnpjOk(d) && !$('fRazao').value.trim()) {
      renderBusy('Puxando os dados da Receita…');
      try { const D = await cnDirect(d); if (D[d]) cnpjFill(JSON.stringify(D[d])); } catch (e) {}
    }
    const f = ficha();
    renderBusy(`Pesquisando ${f.estabelecimento || 'a empresa'} na internet…`);
    const prompt =
`Você é o Agente Cadastro de um vendedor de maquininhas de cartão em ${f.cidade} (PB).
Pesquise na web este estabelecimento e levante o máximo de dados úteis para a venda.

Dados que já tenho (da Receita ou digitados):
${JSON.stringify(f, null, 1)}

Procure em: Google Maps / Perfil da Empresa no Google, Instagram e Facebook do estabelecimento, site próprio, iFood e apps de delivery, cnpj.biz, casadosdados, econodata, cnpja e notícias locais.

Regras:
- Só dados públicos divulgados pelo próprio estabelecimento ou por registros oficiais (Receita). Não use sites de "consulta de pessoas" nem procure celular pessoal de sócios.
- Não invente nada. Se não achar, deixe vazio. Cada contato precisa da URL onde apareceu.
- Prefira o WhatsApp que o estabelecimento divulga para clientes (bio do Instagram, Google, site), que costuma ser atendido pelo dono ou gerente. Diga quem provavelmente atende.
- O telefone da Receita muitas vezes é do contador: avise se for o caso.
- Confiança: "alta" quando o próprio estabelecimento divulga, "media" quando aparece em diretório, "baixa" quando é incerto.
- tpv_estimado_mensal: estimativa em reais do faturamento com cartão, com base em porte, tipo de negócio, movimento e avaliações; explique em tpv_base. Se não der para estimar, null.
- gancho: uma frase de abertura para a visita, usando algo concreto que você encontrou (novidade, avaliação, reclamação, promoção).

Responda neste formato:
{"resumo":"2 a 3 frases sobre o negócio","responsavel":{"nome":"","cargo":"","fonte":"url","confianca":"alta|media|baixa"},
"contatos":[{"tipo":"whatsapp|telefone|email|instagram|facebook|site|google_maps","valor":"número ou URL","quem":"quem atende / de onde é","fonte":"url","confianca":"alta|media|baixa"}],
"avaliacao_google":"ex.: 4,6 (230 avaliações)","horario":"","maquininha_atual":"marca, se aparecer em foto ou avaliação","porte_estimado":"",
"tpv_estimado_mensal":null,"tpv_base":"","melhor_horario_visita":"","gancho":"","alertas":["ex.: empresa inativa, mudou de endereço, telefone parece do contador"]}`;
    const r = await S.json(prompt, { web: { max_uses: 7 }, maxTokens: 3500, signal: AG.ctl.signal });
    if (!r || typeof r !== 'object') throw Object.assign(new Error('vazio'), { code: 'empty' });
    r.contatos = Array.isArray(r.contatos) ? r.contatos.slice(0, 10) : [];
    AG.r = r; AG.busy = false; renderRes();
    toast('Pesquisa pronta');
  } catch (e) {
    AG.busy = false;
    if (e && e.code === 'cancelled') { renderIdle(); return; }
    renderErr(e && e.code === 'rate_limited' ? 'A IA atingiu o limite agora. Tente de novo em alguns minutos.'
      : e && e.code === 'session_expired' ? 'Sua sessão expirou. Entre de novo no app.'
      : 'A pesquisa não respondeu a tempo. Tente de novo.');
  }
}

/* ---------- aplicar no cadastro ---------- */
function setIf(id, v, force) { const el = $(id); if (!el || !v) return false; if (force || !el.value.trim()) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); return true; } return false; }
function addObs(line) { const el = $('fObs'); if (!el || !line) return; if (el.value.includes(line)) return; el.value = (el.value.trim() ? el.value.trim() + '\n' : '') + line; el.dispatchEvent(new Event('input', { bubbles: true })); }

function usar(c, force) {
  const v = c.valor;
  if (c.tipo === 'whatsapp') return setIf('fTel', fmtTel(v) || v, force);
  if (c.tipo === 'telefone') { if (setIf('fTel', fmtTel(v) || v, force)) return true; addObs('Telefone: ' + (fmtTel(v) || v)); return true; }
  if (c.tipo === 'email') return setIf('fEmail', String(v).toLowerCase(), force);
  addObs((TIPO[c.tipo] || 'Link') + ': ' + v); return true;
}

function aplicarTudo() {
  const r = AG.r; if (!r) return;
  if (r.responsavel && r.responsavel.nome) { setIf('fContato', r.responsavel.nome.split(' ')[0]); setIf('fDecisor', r.responsavel.nome); }
  const C = r.contatos || [];
  const wa = C.find(c => c.tipo === 'whatsapp' && c.confianca !== 'baixa') || C.find(c => c.tipo === 'whatsapp');
  if (wa) setIf('fTel', fmtTel(wa.valor) || wa.valor, !!(wa.confianca === 'alta'));
  C.filter(c => c !== wa && c.confianca !== 'baixa').forEach(c => { if (c.tipo === 'email') setIf('fEmail', String(c.valor).toLowerCase()); else if (c.tipo !== 'whatsapp') usar(c); });
  if (r.tpv_estimado_mensal) setIf('fTpv', String(Math.round(r.tpv_estimado_mensal)));
  const dt = new Date().toLocaleDateString('pt-BR');
  addObs(`Pesquisa do Agente Cadastro (${dt}):` +
    (r.resumo ? '\n' + r.resumo : '') +
    (r.avaliacao_google ? '\nAvaliação Google: ' + r.avaliacao_google : '') +
    (r.horario ? '\nHorário: ' + r.horario : '') +
    (r.maquininha_atual ? '\nMaquininha atual: ' + r.maquininha_atual : '') +
    (r.melhor_horario_visita ? '\nMelhor horário p/ visita: ' + r.melhor_horario_visita : '') +
    (r.gancho ? '\nGancho: ' + r.gancho : ''));
  toast('Cadastro preenchido. Confira antes de salvar.');
}

box.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'agGo') { e.preventDefault(); pesquisar(); return; }
  if (b.id === 'agStop') { e.preventDefault(); try { AG.ctl && AG.ctl.abort(); } catch (x) {} return; }
  const k = b.dataset.aguse; if (!k || !AG.r) return;
  e.preventDefault();
  if (k === 'all') { aplicarTudo(); return; }
  if (k === 'resp') { const n = AG.r.responsavel.nome; setIf('fContato', n.split(' ')[0], true); setIf('fDecisor', n, true); toast('Responsável no cadastro'); }
  else { const c = (AG.r.contatos || [])[+k.slice(1)]; if (c) { usar(c, true); toast((TIPO[c.tipo] || 'Contato') + ' no cadastro'); } }
  b.textContent = 'Usado'; b.disabled = true;
});

/* reabre limpo a cada ficha e liga o botão quando há nome ou CNPJ */
['fNome', 'fCnpj'].forEach(id => $(id) && $(id).addEventListener('input', () => { if (!AG.busy && !AG.r) renderIdle(); }));
const wrap = document.getElementById('sForm');
if (wrap) new MutationObserver(() => { if (!wrap.hidden) { try { AG.ctl && AG.ctl.abort(); } catch (e) {} AG.busy = false; AG.r = null; setTimeout(renderIdle, 0); } })
  .observe(wrap, { attributes: true, attributeFilter: ['hidden'] });
renderIdle();
})();
