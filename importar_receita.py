#!/usr/bin/env python3
"""
VC Vendas Smart: robô que baixa a base de CNPJ da Receita Federal,
separa as empresas ATIVAS de uma UF (padrão: PB) e carrega no Supabase.

Roda no GitHub Actions (.github/workflows/base-receita.yml). Usa só a biblioteca
padrão do Python + o psql. Variáveis de ambiente:
  SUPABASE_DB_URL   (obrigatória para carregar) string de conexão "Session pooler" do Supabase
  UF                (opcional) padrão PB
  COMPETENCIA       (opcional) AAAA-MM; padrão: a mais recente publicada
  RECEITA_URL       (opcional) pasta WebDAV/HTTP com as competências, se a Receita mudar de novo
  LOCAL_DIR         (opcional) pasta com os .zip já baixados (para testes)
  EXCLUIR_DIVISOES  (opcional) divisões CNAE (2 dígitos) que não interessam para maquininha
"""
import base64, csv, io, os, re, subprocess, sys, time, unicodedata, urllib.error, urllib.request, zipfile
from xml.etree import ElementTree as ET

UF = os.environ.get('UF', 'PB').strip().upper()
WORK = os.path.abspath(os.environ.get('WORK_DIR', 'receita_tmp'))
LOCAL = os.environ.get('LOCAL_DIR')
EXCLUIR = set(x.strip() for x in os.environ.get(
    'EXCLUIR_DIVISOES', '01,02,03,05,06,07,08,09,35,36,37,38,39,41,42,64,65,66,84,91,94,97,99').split(',') if x.strip())
HOST = 'https://arquivos.receitafederal.gov.br'
TOKEN_PADRAO = 'YggdBLfdninEJX9'
UA = {'User-Agent': 'Mozilla/5.0 (VC Vendas Smart; dados abertos CNPJ)'}
csv.field_size_limit(10**7)


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def norm(s):
    s = unicodedata.normalize('NFD', str(s or '')).encode('ascii', 'ignore').decode()
    return re.sub(r'\s+', ' ', s).strip().lower()


def data(s):
    s = (s or '').strip()
    return f'{s[:4]}-{s[4:6]}-{s[6:8]}' if re.fullmatch(r'(19|20)\d{6}', s) and s[4:6] != '00' and s[6:8] != '00' else ''


# ---------------------------------------------------------------- acesso à Receita
class Fonte:
    """Lista e baixa arquivos do compartilhamento da Receita (Nextcloud/WebDAV) ou de uma pasta HTTP antiga."""

    def __init__(self):
        self.auth = None
        self.base = os.environ.get('RECEITA_URL', '').rstrip('/') + '/' if os.environ.get('RECEITA_URL') else None
        if not self.base:
            tok = self._token() or TOKEN_PADRAO
            self.base = f'{HOST}/public.php/dav/files/{tok}/Dados/Cadastros/CNPJ/'
            self.auth = 'Basic ' + base64.b64encode(f'{tok}:'.encode()).decode()
        log('Fonte:', self.base)

    def _token(self):
        try:
            req = urllib.request.Request(HOST + '/', headers=UA)
            with urllib.request.urlopen(req, timeout=60) as r:
                url, html = r.geturl(), r.read(200000).decode('utf-8', 'ignore')
            m = re.search(r'/s/([A-Za-z0-9]{8,})', url) or re.search(r'/s/([A-Za-z0-9]{8,})', html)
            return m.group(1) if m else None
        except Exception as e:
            log('Não achei o token pelo redirecionamento:', e)
            return None

    def _req(self, url, method='GET', headers=None, data=None):
        h = dict(UA, **(headers or {}))
        if self.auth:
            h['Authorization'] = self.auth
        return urllib.request.Request(url, method=method, headers=h, data=data)

    def listar(self, url):
        """Nomes dentro de uma pasta (PROPFIND; se não der, lê o HTML)."""
        body = b'<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:displayname/><d:resourcetype/></d:prop></d:propfind>'
        for tentativa in range(4):
            try:
                with urllib.request.urlopen(self._req(url, 'PROPFIND', {'Depth': '1', 'Content-Type': 'application/xml'}, body), timeout=120) as r:
                    xml = r.read()
                nomes = []
                for resp in ET.fromstring(xml).iter('{DAV:}response'):
                    href = urllib.request.unquote(resp.findtext('{DAV:}href') or '').rstrip('/')
                    nome = href.rsplit('/', 1)[-1]
                    if nome and not url.rstrip('/').endswith(nome):
                        nomes.append(nome)
                if nomes:
                    return nomes
            except Exception as e:
                log(f'PROPFIND falhou ({e}); tentando listagem HTML')
                try:
                    with urllib.request.urlopen(self._req(url), timeout=120) as r:
                        html = r.read().decode('utf-8', 'ignore')
                    nomes = sorted(set(urllib.request.unquote(x).rstrip('/') for x in re.findall(r'href="([^"?#]+)"', html)))
                    nomes = [n.rsplit('/', 1)[-1] for n in nomes if re.search(r'(\d{4}-\d{2}|\.zip)$', n)]
                    if nomes:
                        return nomes
                except Exception as e2:
                    log('Listagem HTML falhou:', e2)
            time.sleep(10 * (tentativa + 1))
        raise SystemExit('Não consegui listar ' + url + '. Se a Receita mudou o endereço, defina RECEITA_URL.')

    def baixar(self, url, destino):
        for tentativa in range(6):
            ja = os.path.getsize(destino) if os.path.exists(destino) else 0
            try:
                h = {'Range': f'bytes={ja}-'} if ja else {}
                with urllib.request.urlopen(self._req(url, headers=h), timeout=300) as r:
                    if ja and r.status != 206:
                        ja = 0
                    with open(destino, 'ab' if ja else 'wb') as f:
                        while True:
                            b = r.read(1 << 20)
                            if not b:
                                break
                            f.write(b)
                zipfile.ZipFile(destino).testzip()
                return destino
            except urllib.error.HTTPError as e:
                if e.code == 416:
                    return destino
                log(f'Erro {e.code} ao baixar {url}; nova tentativa')
            except Exception as e:
                log(f'Falha ao baixar ({e}); nova tentativa')
                if isinstance(e, zipfile.BadZipFile) and os.path.exists(destino):
                    os.remove(destino)
            time.sleep(15 * (tentativa + 1))
        raise SystemExit('Não consegui baixar ' + url)


def linhas(zpath):
    with zipfile.ZipFile(zpath) as z:
        for nome in z.namelist():
            with z.open(nome) as f:
                yield from csv.reader(io.TextIOWrapper(f, encoding='latin-1', newline=''), delimiter=';', quotechar='"')


# ---------------------------------------------------------------- processamento
def main():
    os.makedirs(WORK, exist_ok=True)
    if LOCAL:
        pasta = os.path.abspath(LOCAL)
        arquivos = sorted(os.listdir(pasta))
        comp = os.environ.get('COMPETENCIA', 'local')
        pegar = lambda nome: os.path.join(pasta, nome)
        apagar = lambda p: None
    else:
        fonte = Fonte()
        comps = sorted(n for n in fonte.listar(fonte.base) if re.fullmatch(r'\d{4}-\d{2}', n))
        if not comps:
            raise SystemExit('Nenhuma competência (AAAA-MM) encontrada em ' + fonte.base)
        comp = os.environ.get('COMPETENCIA') or comps[-1]
        url_comp = fonte.base + comp + '/'
        arquivos = sorted(n for n in fonte.listar(url_comp) if n.lower().endswith('.zip'))
        log('Competência', comp, '·', len(arquivos), 'arquivos')

        def pegar(nome):
            log('Baixando', nome)
            return fonte.baixar(url_comp + urllib.request.quote(nome), os.path.join(WORK, nome))

        def apagar(p):
            try:
                os.remove(p)
            except OSError:
                pass

    def grupo(prefixo):
        return [a for a in arquivos if a.lower().startswith(prefixo.lower()) and a.lower().endswith('.zip')]

    # tabelas pequenas
    mun, cnaes, qual = {}, [], {}
    for a in grupo('Municipios'):
        p = pegar(a)
        for r in linhas(p):
            if len(r) >= 2:
                mun[r[0].strip()] = r[1].strip()
        apagar(p)
    for a in grupo('Cnaes'):
        p = pegar(a)
        for r in linhas(p):
            if len(r) >= 2 and r[0].strip().isdigit():
                cnaes.append((int(r[0]), r[1].strip()))
        apagar(p)
    for a in grupo('Qualificacoes'):
        p = pegar(a)
        for r in linhas(p):
            if len(r) >= 2:
                qual[r[0].strip()] = r[1].strip()
        apagar(p)
    log(len(mun), 'municípios ·', len(cnaes), 'CNAEs')

    # 1) estabelecimentos ativos da UF
    tmp_est = os.path.join(WORK, 'est.tsv')
    basicos = set()
    n = 0
    with open(tmp_est, 'w', encoding='utf-8', newline='') as out:
        w = csv.writer(out, delimiter='\t')
        for a in grupo('Estabelecimentos'):
            p = pegar(a)
            for r in linhas(p):
                if len(r) < 28 or r[19].strip().upper() != UF or r[5].strip() not in ('02', '2'):
                    continue
                cnae = r[11].strip()
                if not cnae.isdigit() or cnae.zfill(7)[:2] in EXCLUIR:
                    continue
                w.writerow(r[:28])
                basicos.add(r[0].strip())
                n += 1
            apagar(p)
            log(a, '→', n, 'estabelecimentos ativos em', UF, 'até agora')
    if not n:
        raise SystemExit('Nenhum estabelecimento encontrado para ' + UF)

    # 2) empresas (razão social, natureza, porte, capital)
    emp = {}
    for a in grupo('Empresas'):
        p = pegar(a)
        for r in linhas(p):
            if len(r) >= 6 and r[0].strip() in basicos:
                emp[r[0].strip()] = (r[1].strip(), r[2].strip(), r[4].strip().replace('.', '').replace(',', '.'), r[5].strip())
        apagar(p)
    log(len(emp), 'empresas encontradas')

    # 3) Simples / MEI
    simp = {}
    for a in grupo('Simples'):
        p = pegar(a)
        for r in linhas(p):
            if len(r) >= 5 and r[0].strip() in basicos:
                simp[r[0].strip()] = (r[1].strip().upper() == 'S', r[4].strip().upper() == 'S')
        apagar(p)

    # 4) sócios (até 3 por empresa)
    soc = {}
    for a in grupo('Socios'):
        p = pegar(a)
        for r in linhas(p):
            if len(r) >= 5 and r[0].strip() in basicos:
                lst = soc.setdefault(r[0].strip(), [])
                if len(lst) < 3 and r[2].strip():
                    q = qual.get(r[4].strip(), '')
                    lst.append(r[2].strip().title() + (' — ' + q if q else ''))
        apagar(p)
    log(len(soc), 'empresas com sócios')

    # 5) arquivo final
    final = os.path.join(WORK, 'empresas_pb.csv')
    total = 0
    with open(tmp_est, encoding='utf-8', newline='') as f, open(final, 'w', encoding='utf-8', newline='') as out:
        w = csv.writer(out)
        for r in csv.reader(f, delimiter='\t'):
            b = r[0].strip()
            e = emp.get(b)
            natureza = e[1] if e else ''
            if natureza and not natureza.startswith('2'):   # só entidades empresariais (tira associações, órgãos públicos, condomínios)
                continue
            razao, cap, porte = (e[0], e[2], e[3]) if e else ('', '', '')
            sim, mei = simp.get(b, (False, False))
            cnpj = (b + r[1].strip() + r[2].strip()).upper()
            sec = ','.join([x for x in r[12].split(',') if x.strip().isdigit()][:6])
            mname = mun.get(r[20].strip(), r[20].strip())
            tel = lambda d, t: (re.sub(r'\D', '', d) + re.sub(r'\D', '', t)) if re.sub(r'\D', '', t) else ''
            try:
                cap = str(round(float(cap), 2)) if cap else ''
            except ValueError:
                cap = ''
            w.writerow([
                cnpj, r[4].strip(), razao, int(r[11]), sec, natureza or '', porte if porte.isdigit() else '',
                't' if mei else 'f', 't' if sim else 'f', cap, data(r[10]), 't' if r[3].strip() == '1' else 'f',
                r[13].strip(), r[14].strip(), r[15].strip(), r[16].strip()[:60], r[17].strip(), norm(r[17]),
                re.sub(r'\D', '', r[18])[:8], mname.title(), norm(mname),
                tel(r[21], r[22]), tel(r[23], r[24]), r[27].strip().lower(), ' | '.join(soc.get(b, [])),
            ])
            total += 1
    cn_file = os.path.join(WORK, 'cnaes.csv')
    with open(cn_file, 'w', encoding='utf-8', newline='') as out:
        w = csv.writer(out)
        for c, d in cnaes:
            w.writerow([c, d, norm(d)])
    log('Arquivo final:', total, 'empresas', f'({os.path.getsize(final) / 1e6:.0f} MB)')

    # 6) carga no Supabase (tudo numa transação: o app continua vendo a base antiga até terminar)
    db = os.environ.get('SUPABASE_DB_URL')
    if not db:
        log('SUPABASE_DB_URL não definida: arquivo gerado, carga pulada.')
        return
    cols = ('cnpj,nome,razao,cnae,cnaes_sec,natureza,porte,mei,simples,capital,abertura,matriz,tipo_log,logradouro,'
            'numero,complemento,bairro,bairro_n,cep,municipio,municipio_n,tel1,tel2,email,socios')
    sql = f"""
set statement_timeout = 0;
truncate public.empresas_pb;
\\copy public.empresas_pb({cols}) from '{final}' with (format csv, null '')
truncate public.cnaes;
\\copy public.cnaes(codigo,descricao,descricao_n) from '{cn_file}' with (format csv)
insert into public.base_info(id, competencia, total, atualizado_em) values (1, '{comp}', {total}, now())
  on conflict (id) do update set competencia = excluded.competencia, total = excluded.total, atualizado_em = now();
analyze public.empresas_pb;
select 'Tamanho da base no Supabase: ' || pg_size_pretty(pg_total_relation_size('public.empresas_pb')) as info;
"""
    load = os.path.join(WORK, 'carga.sql')
    open(load, 'w').write(sql)
    log('Carregando no Supabase…')
    subprocess.run(['psql', db, '-v', 'ON_ERROR_STOP=1', '-1', '-f', load], check=True)
    log('Pronto:', total, 'empresas de', UF, '· competência', comp)


if __name__ == '__main__':
    main()
