// VC Vendas Smart — avisos no celular (push), função "avisos" do Supabase
// Roda a cada 5 minutos (pg_cron) e manda notificação para o celular, mesmo com o app fechado:
//  - 30 min antes e na hora de cada visita, reunião, ligação ou WhatsApp agendado (próximo contato do cliente)
//  - lembretes com hora (e sem hora, às 8h)
//  - 7h30: resumo do dia (contatos de hoje e atrasados)
//  - 9h (seg, qua, sex): clientes em aberto sem próximo contato -> fazer agendamentos
//  - 18h (dias úteis): contatos de hoje ainda sem registro -> fechar as atividades
// Ações (POST JSON): chave | inscrever | sair | teste | rodar (só o cron, com o cabeçalho x-vc-cron)
// Importante: em Edge Functions > avisos > Settings, deixe "Verify JWT" DESLIGADO (o cron chama sem login).
import * as webpush from "jsr:@negrel/webpush@0.5.0";
import { createClient } from "npm:@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = (() => {
  try { const j = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); const k = j.default || Object.values(j)[0]; if (k) return String(k); } catch (_) { /* usa a antiga */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
})();
const db = createClient(SB_URL, SB_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-vc-cron", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

/* ---------- configuração guardada no banco (chaves VAPID e senha do cron) ---------- */
async function cfg(chave: string): Promise<string | null> {
  const { data } = await db.from("push_config").select("valor").eq("chave", chave).maybeSingle();
  return data ? data.valor : null;
}
let servidor: webpush.ApplicationServer | null = null, chavePublica = "";
async function appServer() {
  if (servidor) return servidor;
  let txt = await cfg("vapid");
  if (!txt) {   // primeira vez: cria as chaves e guarda (sem ninguém precisar copiar nada)
    const novas = await webpush.generateVapidKeys({ extractable: true });
    await db.from("push_config").upsert({ chave: "vapid", valor: JSON.stringify(await webpush.exportVapidKeys(novas)) }, { onConflict: "chave", ignoreDuplicates: true });
    txt = await cfg("vapid");
  }
  const keys = await webpush.importVapidKeys(JSON.parse(txt!), { extractable: true });
  chavePublica = await webpush.exportApplicationServerKey(keys);
  servidor = await webpush.ApplicationServer.new({ contactInformation: "mailto:avisos@vcvendas.app", vapidKeys: keys });
  return servidor;
}
async function usuario(req: Request) {
  const t = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!t) return null;
  const { data } = await db.auth.getUser(t);
  return data && data.user ? data.user : null;
}

/* ---------- envio ---------- */
type Sub = { endpoint: string; user_id: string; p256dh: string; auth: string };
type Aviso = { chave: string; titulo: string; corpo: string; tag: string; lead?: string };
async function enviar(sub: Sub, a: { titulo: string; corpo: string; tag: string; lead?: string }) {
  const s = await appServer();
  try {
    await s.subscribe({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }).pushTextMessage(JSON.stringify(a), { ttl: 3600 } as webpush.PushMessageOptions);
    return true;
  } catch (e) {
    if (e instanceof webpush.PushMessageError && e.isGone()) await db.from("push_subs").delete().eq("endpoint", sub.endpoint);
    else console.error("push", sub.endpoint.slice(0, 40), String(e));
    return false;
  }
}

/* ---------- regras dos avisos (hora de Campina Grande: UTC-3, sem horário de verão) ---------- */
const pad = (n: number) => String(n).padStart(2, "0");
const ts = (data: string, hora: string) => { const [y, m, d] = data.split("-").map(Number), [h, mi] = (hora || "00:00").split(":").map(Number); return Date.UTC(y, m - 1, d, (h || 0) + 3, mi || 0); };
function agora() {
  const ms = Date.now(), d = new Date(ms - 3 * 3600e3);
  return { ms, data: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, hm: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`, dow: d.getUTCDay() };
}
const janela = (hm: string, de: string, horas = 3) => { const [h, m] = de.split(":").map(Number), ate = `${pad(Math.min(23, h + horas))}:${pad(m)}`; return hm >= de && hm < ate; };
const aberto = (l: Record<string, any>) => l.etapa !== "fechado" && l.etapa !== "perdido";
const hhmm = (v: unknown) => /^\d{2}:\d{2}$/.test(String(v || "")) ? String(v) : "";

function avisosDoUsuario(leads: Record<string, any>[], rems: Record<string, any>[]): Aviso[] {
  const A: Aviso[] = [], n = agora(), util = n.dow >= 1 && n.dow <= 5;
  const evento = (id: string, data: string, hora: string, titulo: string, corpo: string, lead = "") => {
    if (data !== n.data && !(hora && data > n.data)) return;
    if (hora) {
      const t = ts(data, hora), min = Math.max(1, Math.round((t - n.ms) / 60000));
      if (n.ms >= t - 30 * 60000 && n.ms < t) A.push({ chave: id + ":a", titulo: `Em ${min} min: ${titulo}`, corpo: `${hora}${corpo ? " · " + corpo : ""}`, tag: id, lead });
      else if (n.ms >= t && n.ms < t + 60 * 60000) A.push({ chave: id + ":n", titulo: `Agora: ${titulo}`, corpo: `${hora}${corpo ? " · " + corpo : ""}`, tag: id, lead });
    } else if (data === n.data && n.hm >= "08:00") A.push({ chave: id + ":d", titulo: `Hoje: ${titulo}`, corpo: corpo || "Sem horário marcado", tag: id, lead });
  };
  const abertos = leads.filter(aberto);
  abertos.forEach(l => {
    if (!l.proxData) return;
    const h = hhmm(l.proxHora);
    evento(`l:${l.id}:${l.proxData}:${h}`, l.proxData, h, `${l.proxTipo || "Contato"} · ${l.nome || "Cliente"}`, [l.contato || l.decisor, l.bairro].filter(Boolean).join(" · "), l.id);
  });
  rems.forEach(r => { if (!r.feito && r.data) { const h = hhmm(r.hora); evento(`r:${r.id}:${r.data}:${h}`, r.data, h, "Lembrete", r.texto || "", r.lead || ""); } });
  const hoje = abertos.filter(l => l.proxData === n.data).length, atras = abertos.filter(l => l.proxData && l.proxData < n.data).length;
  if (janela(n.hm, "07:30") && (hoje || atras)) A.push({ chave: `m:${n.data}`, titulo: "Seu dia no VC Vendas Smart", corpo: [hoje ? `${hoje} contato${hoje > 1 ? "s" : ""} para hoje` : "", atras ? `${atras} atrasado${atras > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · ") + ". Toque para abrir.", tag: `m:${n.data}` });
  const semData = abertos.filter(l => !l.proxData).length;
  if ([1, 3, 5].includes(n.dow) && janela(n.hm, "09:00") && semData) A.push({ chave: `s:${n.data}`, titulo: "Faça seus agendamentos", corpo: `${semData} cliente${semData > 1 ? "s" : ""} em aberto sem próximo contato. Marque uma data para não perder a venda.`, tag: `s:${n.data}` });
  const inicio = ts(n.data, "00:00"), semReg = abertos.filter(l => l.proxData === n.data && (+l.atualizado || 0) < inicio).length;
  if (util && janela(n.hm, "18:00") && semReg) A.push({ chave: `f:${n.data}`, titulo: "Feche o seu dia", corpo: `${semReg} contato${semReg > 1 ? "s" : ""} de hoje ainda sem registro. Registre o que aconteceu e marque o próximo passo.`, tag: `f:${n.data}` });
  return A;
}

async function rodar() {
  const { data: subs } = await db.from("push_subs").select("endpoint,user_id,p256dh,auth");
  if (!subs || !subs.length) return { usuarios: 0, enviados: 0 };
  const porUser = new Map<string, Sub[]>();
  (subs as Sub[]).forEach(s => { const a = porUser.get(s.user_id) || []; a.push(s); porUser.set(s.user_id, a); });
  let enviados = 0;
  for (const [uid, lista] of porUser) {
    const { data: docs } = await db.from("docs").select("colecao,id,dados").eq("espaco", uid).in("colecao", ["leads", "lembretes"]);
    const leads: Record<string, any>[] = [], rems: Record<string, any>[] = [];
    (docs || []).forEach((d: any) => (d.colecao === "leads" ? leads : rems).push({ ...(d.dados || {}), id: d.id }));
    for (const a of avisosDoUsuario(leads, rems).slice(0, 8)) {
      const { data: novo } = await db.from("push_enviados").upsert({ user_id: uid, chave: a.chave }, { onConflict: "user_id,chave", ignoreDuplicates: true }).select("chave");
      if (!novo || !novo.length) continue;              // já avisado
      for (const s of lista) if (await enviar(s, a)) enviados++;
    }
  }
  if (Math.random() < 0.05) await db.from("push_enviados").delete().lt("em", new Date(Date.now() - 8 * 864e5).toISOString());
  return { usuarios: porUser.size, enviados };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  let b: Record<string, any> = {};
  try { b = await req.json(); } catch (_) { b = {}; }
  const acao = String(b.acao || "");
  try {
    if (acao === "chave") { await appServer(); return json({ chave: chavePublica }); }
    if (acao === "rodar") {
      const senha = await cfg("cron");
      if (!senha || req.headers.get("x-vc-cron") !== senha) return json({ erro: "sem permissão" }, 401);
      return json(await rodar());
    }
    const u = await usuario(req);
    if (!u) return json({ erro: "faça login no app" }, 401);
    if (acao === "inscrever") {
      const s = b.sub || {};
      if (!s.endpoint || !s.keys || !s.keys.p256dh || !s.keys.auth) return json({ erro: "inscrição inválida" }, 400);
      const { error } = await db.from("push_subs").upsert({ endpoint: s.endpoint, user_id: u.id, p256dh: s.keys.p256dh, auth: s.keys.auth, aparelho: String(b.aparelho || "").slice(0, 160) }, { onConflict: "endpoint" });
      if (error) return json({ erro: error.message }, 500);
      return json({ ok: true });
    }
    if (acao === "sair") { if (b.endpoint) await db.from("push_subs").delete().eq("endpoint", b.endpoint).eq("user_id", u.id); return json({ ok: true }); }
    if (acao === "teste") {
      const { data: subs } = await db.from("push_subs").select("endpoint,user_id,p256dh,auth").eq("user_id", u.id);
      let n = 0;
      for (const s of (subs || []) as Sub[]) if (await enviar(s, { titulo: "Avisos ligados ✓", corpo: "Este é um teste. Você vai receber os avisos da agenda mesmo com o app fechado.", tag: "vc-teste" })) n++;
      return json({ ok: n > 0, enviados: n, aparelhos: (subs || []).length });
    }
    return json({ erro: "ação desconhecida" }, 400);
  } catch (e) {
    console.error(e);
    return json({ erro: String(e && (e as Error).message || e) }, 500);
  }
});
