import test from 'node:test';
import assert from 'node:assert/strict';
import { contaNoMes, itensDoMes, resumoMes, projecao, lerLista, lerNumero, validarConta, somarMeses } from '../js/regras.js';

// Lista fictícia (mesmo formato da mensagem real, valores inventados: dados reais nunca vão para o código)
const LISTA = `Financiamento 500✅
Condomínio 200✅
Internet 100 ✅
Carro 1000
Água 50
Energia 150
Academia 100
Faculdade 300
Netflix 40
Gasolina 250
Mercado 700
IR 60
IPTU 700(5 x)
IPVA 2300(pode ser quebrado em vários meses até 02/27)`;

test('meses', () => {
  assert.equal(somarMeses('2026-12', 1), '2027-01');
  assert.equal(somarMeses('2027-01', -1), '2026-12');
  assert.equal(somarMeses('2026-12', 14), '2028-02');
});

test('números em português', () => {
  assert.equal(lerNumero('2.300'), 2300);
  assert.equal(lerNumero('1.234,56'), 1234.56);
  assert.equal(lerNumero('R$ 85'), 85);
  assert.equal(lerNumero('99,9'), 99.9);
});

test('lista colada: 14 contas, 3 pagas, total fixo 3.450', () => {
  const { contas, erros } = lerLista(LISTA, '2026-12');
  assert.equal(erros.length, 0);
  assert.equal(contas.length, 14);
  assert.deepEqual(contas.filter(c => c.pago).map(c => c.nome), ['Financiamento', 'Condomínio', 'Internet']);
  const fixas = contas.filter(c => c.recorrencia === 'mensal').reduce((s, c) => s + c.valor, 0);
  assert.equal(fixas, 3450);
  const iptu = contas.find(c => c.nome === 'IPTU');
  assert.equal(iptu.recorrencia, 'parcelada'); assert.equal(iptu.parcelas, 5); assert.equal(iptu.valor, 700);
  const ipva = contas.find(c => c.nome === 'IPVA');
  assert.equal(ipva.parcelas, 3); // dez/26, jan/27, fev/27
  assert.equal(contas.find(c => c.nome === 'Carro').categoria, 'Transporte');
});

test('parcelas: IPTU 700/5 = 140; IPVA 2300/3 fecha no centavo', () => {
  const iptu = { valor: 700, recorrencia: 'parcelada', parcelas: 5, mes_inicio: '2026-12' };
  assert.equal(contaNoMes(iptu, '2026-11'), null);
  assert.deepEqual(contaNoMes(iptu, '2026-12'), { valor: 140, parcela: 1, parcelas: 5 });
  assert.equal(contaNoMes(iptu, '2027-04').parcela, 5);
  assert.equal(contaNoMes(iptu, '2027-05'), null);
  const ipva = { valor: 2300, recorrencia: 'parcelada', parcelas: 3, mes_inicio: '2026-12' };
  const soma = ['2026-12', '2027-01', '2027-02'].reduce((s, m) => s + contaNoMes(ipva, m).valor, 0);
  assert.equal(Math.round(soma * 100) / 100, 2300);
  assert.equal(contaNoMes(ipva, '2026-12').valor, 766.66);
  assert.equal(contaNoMes(ipva, '2027-02').valor, 766.68);
});

test('mensal com fim, única e inativa', () => {
  assert.equal(contaNoMes({ valor: 10, recorrencia: 'mensal', mes_inicio: '2026-12', mes_fim: '2027-01' }, '2027-02'), null);
  assert.equal(contaNoMes({ valor: 10, recorrencia: 'unica', mes_inicio: '2026-12' }, '2027-01'), null);
  assert.equal(contaNoMes({ valor: 10, recorrencia: 'mensal', mes_inicio: '2026-12', ativa: false }, '2026-12'), null);
});

test('situação e resumo do mês', () => {
  const contas = [
    { id: 1, tipo: 'despesa', nome: 'A', valor: 100, recorrencia: 'mensal', mes_inicio: '2026-12', dia_vencimento: 2 },
    { id: 2, tipo: 'despesa', nome: 'B', valor: 50, recorrencia: 'mensal', mes_inicio: '2026-12', dia_vencimento: 4 },
    { id: 3, tipo: 'despesa', nome: 'C', valor: 30, recorrencia: 'mensal', mes_inicio: '2026-12', dia_vencimento: 20 },
    { id: 4, tipo: 'despesa', nome: 'D', valor: 20, recorrencia: 'mensal', mes_inicio: '2026-12' },
    { id: 5, tipo: 'despesa', nome: 'E', valor: 80, recorrencia: 'mensal', mes_inicio: '2026-12', dia_vencimento: 1 },
    { id: 9, tipo: 'receita', nome: 'Salário', valor: 1000, recorrencia: 'mensal', mes_inicio: '2026-12', dia_vencimento: 5 },
  ];
  const pag = [{ conta_id: 5, pago: true, valor_pago: 75 }];
  const itens = itensDoMes(contas, pag, '2026-12', new Date(2026, 11, 4));
  const sit = Object.fromEntries(itens.map(i => [i.conta.nome, i.situacao]));
  assert.deepEqual(sit, { E: 'pago', A: 'vencida', B: 'hoje', Salário: 'proxima', C: 'pendente', D: 'sem-data' });
  const r = resumoMes(itens);
  assert.equal(r.pago, 75); assert.equal(r.falta, 200); assert.equal(r.vencidas, 100);
  assert.equal(r.despesas, 275); assert.equal(r.receitas, 1000); assert.equal(r.saldo, 725);
  // mês passado: tudo que não foi pago está vencido; mês futuro: a pagar
  assert.equal(itensDoMes(contas, [], '2026-11', new Date(2026, 11, 4)).length, 0);
  assert.equal(itensDoMes(contas, [], '2027-01', new Date(2026, 11, 4)).find(i => i.conta.nome === 'A').situacao, 'pendente');
});

test('projeção separa fixas e parceladas', () => {
  const { contas } = lerLista(LISTA, '2026-12');
  const p = projecao(contas, '2026-12', 6);
  assert.equal(p[0].fixas, 3450);
  assert.equal(p[0].parceladas, 140 + 766.66);
  assert.equal(p[3].parceladas, 140); // mar/27: só IPTU
  assert.equal(p[5].parceladas, 0);   // mai/27: acabou
});

test('validação', () => {
  assert.ok(validarConta({ nome: 'X', valor: 1, mes_inicio: '2026-12' }).conta);
  assert.match(validarConta({ nome: '', valor: 1, mes_inicio: '2026-12' }).erro, /nome/);
  assert.match(validarConta({ nome: 'X', valor: 1, mes_inicio: '2026-12', recorrencia: 'parcelada' }).erro, /Parcelas/);
  assert.match(validarConta({ nome: 'X', valor: 1, mes_inicio: '12/2026' }).erro, /AAAA-MM/);
  assert.match(validarConta({ nome: 'X', valor: 1, mes_inicio: '2026-12', dia_vencimento: 40 }).erro, /Dia/);
  assert.equal(validarConta({ nome: 'X', valor: 1, mes_inicio: '2026-12', parcelas: 3 }).conta.parcelas, null);
});

test('sugestão de pagamento pelo extrato', async () => {
  const { sugerirPagamentos } = await import('../js/regras.js');
  const itens = itensDoMes([
    { id: 1, tipo: 'despesa', nome: 'Água', valor: 85, recorrencia: 'mensal', mes_inicio: '2026-12', dia_vencimento: 10 },
    { id: 2, tipo: 'despesa', nome: 'Academia', valor: 100, recorrencia: 'mensal', mes_inicio: '2026-12', dia_vencimento: 5 },
    { id: 3, tipo: 'despesa', nome: 'Energia', valor: 150, recorrencia: 'mensal', mes_inicio: '2026-12', dia_vencimento: 15 },
  ], [{ conta_id: 3, pago: true }], '2026-12', new Date(2026, 11, 4));
  const s = sugerirPagamentos(itens, [
    { id: 'a', tipo: 'DEBIT', valor: 86.4, descricao: 'PAG BOLETO SANEAMENTO' },
    { id: 'b', tipo: 'CREDIT', valor: 100, descricao: 'PIX RECEBIDO' },
    { id: 'c', tipo: 'DEBIT', valor: 99, descricao: 'ACADEMIA FIT' },
    { id: 'd', tipo: 'DEBIT', valor: 150, descricao: 'ENERGIA' },
  ]);
  assert.deepEqual(s.map(x => [x.contaId, x.lancamento.id, x.motivo]), [[2, 'c', 'valor e nome'], [1, 'a', 'valor parecido']]);
});
