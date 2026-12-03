-- VC Vendas Smart: avisos no celular (push)
-- Cole tudo no Supabase > SQL Editor > New query e clique em Run. Pode rodar de novo sem problema.

create extension if not exists pg_net;
create extension if not exists pg_cron;

-- aparelhos que recebem os avisos
create table if not exists public.push_subs (
  endpoint  text primary key,
  user_id   uuid not null references auth.users(id) on delete cascade,
  p256dh    text not null,
  auth      text not null,
  aparelho  text,
  criado_em timestamptz not null default now()
);
-- avisos já enviados (para não repetir)
create table if not exists public.push_enviados (
  user_id uuid not null,
  chave   text not null,
  em      timestamptz not null default now(),
  primary key (user_id, chave)
);
-- chaves do push e senha do agendamento (criadas sozinhas)
create table if not exists public.push_config (
  chave text primary key,
  valor text not null
);

-- só a função "avisos" mexe nessas tabelas (sem acesso pelo app)
alter table public.push_subs     enable row level security;
alter table public.push_enviados enable row level security;
alter table public.push_config   enable row level security;

insert into public.push_config (chave, valor)
values ('cron', md5(random()::text || clock_timestamp()::text) || md5(random()::text))
on conflict (chave) do nothing;

-- a cada 5 minutos o Supabase confere a agenda e manda os avisos
select cron.schedule(
  'vc-avisos',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://eizdotkqiqaorulaybkb.supabase.co/functions/v1/avisos',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-vc-cron', (select valor from public.push_config where chave = 'cron')),
    body := '{"acao":"rodar"}'::jsonb,
    timeout_milliseconds := 25000
  );
  $$
);
