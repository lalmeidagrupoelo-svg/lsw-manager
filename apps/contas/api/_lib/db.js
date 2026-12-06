/* Banco (Postgres no Neon). Uma porta só: `consulta(texto, parametros)`.
   DATABASE_URL vem das variáveis de ambiente da Vercel (nunca no código).
   Na primeira chamada de cada instância, cria as tabelas que faltarem. */
import pg from 'pg';

let pool = null;
let pronto = null;

function abrir() {
  if (!process.env.DATABASE_URL) throw Object.assign(new Error('DATABASE_URL não configurada.'), { status: 500 });
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL);
  // O TLS é configurado abaixo (certificado conferido); tira o sslmode da URL para o pg não avisar a cada conexão.
  const url = new URL(process.env.DATABASE_URL);
  url.searchParams.delete('sslmode');
  pool = new pg.Pool({
    connectionString: url.toString(),
    ssl: local ? false : { rejectUnauthorized: true },
    max: 2, idleTimeoutMillis: 10_000,
  });
  return pool;
}

const ESQUEMA = `
create table if not exists usuarios (
  id serial primary key,
  email text unique not null,
  nome text not null,
  senha_hash text not null,
  criado_em timestamptz not null default now(),
  ultimo_acesso timestamptz
);
alter table usuarios add column if not exists trocar_senha boolean not null default false;
create table if not exists tentativas_login (
  email text not null,
  em timestamptz not null default now()
);
create index if not exists tentativas_login_email on tentativas_login (email, em);
create table if not exists contas (
  id serial primary key,
  tipo text not null default 'despesa' check (tipo in ('despesa','receita')),
  nome text not null,
  categoria text,
  valor numeric(12,2) not null check (valor >= 0),
  recorrencia text not null default 'mensal' check (recorrencia in ('mensal','parcelada','unica')),
  parcelas int check (parcelas is null or parcelas between 1 and 120),
  mes_inicio date not null,
  mes_fim date,
  dia_vencimento int check (dia_vencimento is null or dia_vencimento between 1 and 31),
  instituicao text,
  forma_pagamento text,
  observacao text,
  ativa boolean not null default true,
  criado_por int references usuarios(id),
  criado_em timestamptz not null default now(),
  atualizado_por int references usuarios(id),
  atualizado_em timestamptz not null default now()
);
create table if not exists pagamentos (
  conta_id int not null references contas(id) on delete cascade,
  competencia date not null,
  pago boolean not null default false,
  valor_pago numeric(12,2),
  pago_em date,
  atualizado_por int references usuarios(id),
  atualizado_em timestamptz not null default now(),
  primary key (conta_id, competencia)
);
create table if not exists conexoes_banco (
  item_id text primary key,
  apelido text,
  criado_por int references usuarios(id),
  criado_em timestamptz not null default now()
);`;

export async function consulta(texto, parametros = []) {
  if (!pool) abrir();
  if (!pronto) pronto = pool.query(ESQUEMA).catch(e => { pronto = null; throw e; });
  await pronto;
  return pool.query(texto, parametros);
}

/** Várias consultas na mesma transação: fn recebe `q(texto, parametros)`. */
export async function transacao(fn) {
  await consulta('select 1');
  const cli = await pool.connect();
  try {
    await cli.query('begin');
    const r = await fn((t, p = []) => cli.query(t, p));
    await cli.query('commit');
    return r;
  } catch (e) {
    await cli.query('rollback').catch(() => {});
    throw e;
  } finally {
    cli.release();
  }
}

export async function fechar() { if (pool) await pool.end(); pool = null; pronto = null; }
