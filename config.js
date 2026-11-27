// VC Vendas Smart: configuração do Supabase
// Cole aqui os dois valores do seu projeto (Supabase > Project Settings > API).
// A chave "anon public" pode ficar pública: quem protege os dados são as regras do banco (schema.sql).
window.VC_CONFIG = {
  SUPABASE_URL: 'https://eizdotkqiqaorulaybkb.supabase.co',      // ex.: https://abcdefghijk.supabase.co
  SUPABASE_ANON_KEY: 'sb_publishable_DVeIdJZyc_XQ7ZS28buAlQ_HQi3K2XH',    // começa com eyJ... ou sb_publishable_...
  IA: true                                      // false desliga a IA (agentes, propostas, prospector)
};
