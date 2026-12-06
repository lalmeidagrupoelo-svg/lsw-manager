/* Teste de ponta a ponta da API com um Postgres local.
   Só roda se houver TESTE_DATABASE_URL (ex.: postgres://contas:contas@localhost:5432/contas).
   ATENÇÃO: apaga as tabelas desse banco. Nunca aponte para o Neon de verdade. */
import test from 'node:test';
import assert from 'node:assert/strict';

const URL_TESTE = process.env.TESTE_DATABASE_URL;

test('API de ponta a ponta', { skip: !URL_TESTE && 'sem TESTE_DATABASE_URL' }, async t => {
  assert.match(URL_TESTE, /@(localhost|127\.0\.0\.1)/, 'use só banco local');
  Object.assign(process.env, {
    DATABASE_URL: URL_TESTE,
    SESSAO_SEGREDO: 'x'.repeat(40),
    CONTAS_USUARIOS_PERMITIDOS: '0525, 6114',
    CONTAS_CODIGO_CONVITE: 'convite-teste',
  });
  const pg = (await import('pg')).default;
  const limpa = new pg.Client({ connectionString: URL_TESTE });
  await limpa.connect();
  await limpa.query('drop table if exists pagamentos, contas, tentativas_login, usuarios cascade');
  await limpa.end();

  const { criarServidor } = await import('../scripts/dev.js');
  const { fechar } = await import('../api/_lib/db.js');
  const srv = criarServidor().listen(0);
  const base = `http://localhost:${srv.address().port}`;
  t.after(async () => { srv.close(); await fechar(); });

  const jar = {};
  async function pedir(quem, metodo, caminho, corpo, extra = {}) {
    const h = { 'X-Contas': '1', ...(corpo ? { 'Content-Type': 'application/json' } : {}), ...(jar[quem] ? { Cookie: jar[quem] } : {}), ...extra };
    const r = await fetch(base + caminho, { method: metodo, headers: h, body: corpo ? JSON.stringify(corpo) : undefined });
    const sc = r.headers.get('set-cookie');
    if (sc) jar[quem] = sc.split(';')[0];
    return { status: r.status, corpo: await r.json().catch(() => null), cookie: sc };
  }

  // sem login: tudo fechado
  assert.equal((await pedir('x', 'GET', '/api/contas')).status, 401);
  assert.equal((await pedir('x', 'GET', '/api/sessao')).corpo.usuario, null);

  // primeiro acesso: e-mail fora da lista e código errado são recusados
  assert.equal((await pedir('x', 'POST', '/api/primeiro-acesso', { email: 'intruso@x.com', nome: 'I', senha: '1234567890', codigo: 'convite-teste' })).status, 403);
  assert.equal((await pedir('x', 'POST', '/api/primeiro-acesso', { email: '0525', nome: 'Ele', senha: '1234567890', codigo: 'errado' })).status, 403);
  assert.equal((await pedir('x', 'POST', '/api/primeiro-acesso', { email: '0525', nome: 'Ele', senha: 'curta', codigo: 'convite-teste' })).status, 400);
  const pa = await pedir('ele', 'POST', '/api/primeiro-acesso', { email: '0525', nome: 'Ele', senha: 'senha-forte-1', codigo: 'convite-teste' });
  assert.equal(pa.status, 201);
  assert.match(pa.cookie, /HttpOnly/); assert.match(pa.cookie, /SameSite=Strict/);
  // não dá para "recriar" a senha de quem já tem
  assert.equal((await pedir('x', 'POST', '/api/primeiro-acesso', { email: '0525', nome: 'X', senha: 'outra-senha-1', codigo: 'convite-teste' })).status, 409);

  // login dela
  await pedir('ela', 'POST', '/api/primeiro-acesso', { email: '6114', nome: 'Ela', senha: 'senha-dela-12', codigo: 'convite-teste' });
  delete jar.ela;
  assert.equal((await pedir('ela', 'POST', '/api/sessao', { email: '6114', senha: 'errada-errada' })).status, 401);
  assert.equal((await pedir('ela', 'POST', '/api/sessao', { email: '6114', senha: 'senha-dela-12' })).status, 200);
  assert.equal((await pedir('ela', 'GET', '/api/sessao')).corpo.usuario.nome, 'Ela');

  // cookie forjado não entra
  assert.equal((await pedir('x', 'GET', '/api/contas', null, { Cookie: 'contas_sessao=eyJ1IjoxLCJleHAiOjk5OTk5OTk5OTl9.falsa' })).status, 401);
  // pedido que muda dados sem o cabeçalho X-Contas é barrado
  const semCab = await fetch(base + '/api/contas', { method: 'POST', headers: { Cookie: jar.ele, 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(semCab.status, 403);

  // importar a lista
  const { lerLista } = await import('../js/regras.js');
  const { contas } = lerLista('Caixa 440✅\nÁgua 85\nIPTU 700(5 x)', '2026-12');
  const imp = await pedir('ele', 'POST', '/api/importar', { mes: '2026-12', contas });
  assert.equal(imp.status, 201); assert.equal(imp.corpo.criadas, 3);

  const lista = (await pedir('ela', 'GET', '/api/contas')).corpo.contas;
  assert.equal(lista.length, 3);
  const agua = lista.find(c => c.nome === 'Água');
  assert.equal(agua.mes_inicio, '2026-12'); assert.equal(agua.valor, 85);

  // ela completa o vencimento e a instituição
  const ed = await pedir('ela', 'PATCH', `/api/contas?id=${agua.id}`, { ...agua, dia_vencimento: 15, instituicao: 'Companhia de água', forma_pagamento: 'Boleto' });
  assert.equal(ed.status, 200); assert.equal(ed.corpo.conta.dia_vencimento, 15); assert.equal(ed.corpo.conta.atualizado_por, 'Ela');
  assert.equal((await pedir('ela', 'PATCH', `/api/contas?id=${agua.id}`, { ...agua, valor: -1 })).status, 400);

  // pagamentos do mês: Caixa já veio paga; ele marca a Água com valor diferente
  let pg12 = (await pedir('ele', 'GET', '/api/pagamentos?mes=2026-12')).corpo.pagamentos;
  assert.equal(pg12.length, 1); assert.equal(pg12[0].pago, true);
  const m = await pedir('ele', 'PUT', '/api/pagamentos', { conta_id: agua.id, mes: '2026-12', pago: true, valor_pago: 91.3 });
  assert.equal(m.status, 200); assert.equal(m.corpo.pagamento.valor_pago, 91.3); assert.equal(m.corpo.pagamento.atualizado_por, 'Ele');
  await pedir('ele', 'PUT', '/api/pagamentos', { conta_id: agua.id, mes: '2026-12', pago: false });
  pg12 = (await pedir('ele', 'GET', '/api/pagamentos?mes=2026-12')).corpo.pagamentos;
  assert.equal(pg12.find(p => p.conta_id === agua.id).pago, false);
  assert.equal((await pedir('ele', 'GET', '/api/pagamentos?mes=2027-01')).corpo.pagamentos.length, 0);

  // excluir
  assert.equal((await pedir('ele', 'DELETE', `/api/contas?id=${agua.id}`)).status, 200);
  assert.equal((await pedir('ele', 'GET', '/api/contas')).corpo.contas.length, 2);

  // tirar o e-mail da lista corta o acesso na hora
  process.env.CONTAS_USUARIOS_PERMITIDOS = '0525';
  assert.equal((await pedir('ela', 'GET', '/api/contas')).status, 401);
  process.env.CONTAS_USUARIOS_PERMITIDOS = '0525, 6114';

  // bloqueio após 8 senhas erradas
  for (let i = 0; i < 8; i++) await pedir('z', 'POST', '/api/sessao', { email: '0525', senha: 'nao-e-essa' });
  assert.equal((await pedir('z', 'POST', '/api/sessao', { email: '0525', senha: 'senha-forte-1' })).status, 429);

  // senha provisória: entra, mas só acessa os dados depois de trocar
  const { gerarHash } = await import('../api/_lib/auth.js');
  const pgc = new pg.Client({ connectionString: URL_TESTE }); await pgc.connect();
  await pgc.query("update usuarios set senha_hash = $1, trocar_senha = true where email = '6114'", [gerarHash('provisoria-1')]);
  await pgc.end();
  process.env.CONTAS_USUARIOS_PERMITIDOS = '0525, 6114';
  delete jar.ela;
  const lp = await pedir('ela', 'POST', '/api/sessao', { email: '6114', senha: 'provisoria-1' });
  assert.equal(lp.corpo.usuario.trocar_senha, true);
  assert.equal((await pedir('ela', 'GET', '/api/contas')).status, 403);
  assert.equal((await pedir('ela', 'POST', '/api/senha', { atual: 'errada', nova: 'nova-senha-1' })).status, 401);
  assert.equal((await pedir('ela', 'POST', '/api/senha', { atual: 'provisoria-1', nova: 'nova-senha-1' })).status, 200);
  assert.equal((await pedir('ela', 'GET', '/api/contas')).status, 200);

  // sair
  await pedir('ele', 'DELETE', '/api/sessao');
  assert.equal((await pedir('ele', 'GET', '/api/contas')).status, 401);

  // arquivos internos não são servidos pelo servidor local
  assert.equal((await fetch(base + '/api/_lib/db.js')).status, 404);
});
