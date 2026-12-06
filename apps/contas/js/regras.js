/* =====================================================================
   CONTAS · regras (sem tela e sem banco)
   Tudo que é conta de padaria fica aqui, para a tela e a API usarem
   a MESMA regra e os testes conferirem sem navegador:
   1. meses ('2026-12')   2. em que mês cada conta aparece e com que valor
   3. itens e resumo do mês   4. projeção   5. ler a lista colada
   ===================================================================== */

/* ---------------- 1. meses ---------------- */
export const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const NOMES_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function mesDe(data = new Date()) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
}
export function somarMeses(ym, n) {
  const [a, m] = ym.split('-').map(Number);
  const t = a * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}
/** Quantos meses de `de` até `ate` (mesmo mês = 0). */
export function distanciaMeses(de, ate) {
  const [a1, m1] = de.split('-').map(Number);
  const [a2, m2] = ate.split('-').map(Number);
  return (a2 * 12 + m2) - (a1 * 12 + m1);
}
export function rotuloMes(ym) {
  const [a, m] = ym.split('-').map(Number);
  return `${NOMES_MES[m - 1]}/${a}`;
}
export function diasNoMes(ym) {
  const [a, m] = ym.split('-').map(Number);
  return new Date(a, m, 0).getDate();
}

export const centavos = v => Math.round(Number(v) * 100) / 100;
export const formatarReal = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/* ---------------- 2. a conta aparece neste mês? ---------------- */
/**
 * Devolve null se a conta não cai no mês, ou { valor, parcela, parcelas }.
 * - mensal: todo mês a partir de mes_inicio (até mes_fim, se houver); valor = valor do mês.
 * - parcelada: `parcelas` meses a partir de mes_inicio; valor = total ÷ parcelas
 *   (a última parcela absorve os centavos que sobram, para a soma fechar no total).
 * - unica: só em mes_inicio.
 */
export function contaNoMes(conta, ym) {
  if (!conta || conta.ativa === false || !conta.mes_inicio) return null;
  const d = distanciaMeses(conta.mes_inicio, ym);
  if (d < 0) return null;
  const total = Number(conta.valor) || 0;
  if (conta.recorrencia === 'unica') return d === 0 ? { valor: centavos(total), parcela: null, parcelas: null } : null;
  if (conta.recorrencia === 'parcelada') {
    const n = Math.max(1, Number(conta.parcelas) || 1);
    if (d >= n) return null;
    const base = Math.floor(total * 100 / n) / 100;
    const valor = d === n - 1 ? centavos(total - base * (n - 1)) : base;
    return { valor, parcela: d + 1, parcelas: n };
  }
  if (conta.mes_fim && distanciaMeses(conta.mes_fim, ym) > 0) return null;
  return { valor: centavos(total), parcela: null, parcelas: null };
}

/* ---------------- 3. itens e resumo do mês ---------------- */
/**
 * Junta contas + pagamentos do mês e calcula a situação de cada uma.
 * situacao: 'pago' | 'vencida' | 'hoje' | 'proxima' (vence em até 3 dias) | 'pendente' | 'sem-data'
 */
export function itensDoMes(contas, pagamentos, ym, hoje = new Date()) {
  const pg = new Map((pagamentos || []).map(p => [p.conta_id, p]));
  const mesHoje = mesDe(hoje);
  const itens = [];
  for (const c of contas || []) {
    const r = contaNoMes(c, ym);
    if (!r) continue;
    const p = pg.get(c.id);
    const dia = c.dia_vencimento ? Math.min(Number(c.dia_vencimento), diasNoMes(ym)) : null;
    let situacao;
    if (p && p.pago) situacao = 'pago';
    else if (!dia) situacao = 'sem-data';
    else {
      const dist = distanciaMeses(mesHoje, ym);
      const diff = dist < 0 ? -1 : dist > 0 ? 99 : dia - hoje.getDate();
      situacao = diff < 0 ? 'vencida' : diff === 0 ? 'hoje' : diff <= 3 ? 'proxima' : 'pendente';
    }
    const valorPrevisto = r.valor;
    const valorPago = p && p.pago ? (p.valor_pago != null ? Number(p.valor_pago) : valorPrevisto) : 0;
    itens.push({ conta: c, dia, parcela: r.parcela, parcelas: r.parcelas, valorPrevisto, valorPago, pagamento: p || null, situacao });
  }
  return itens.sort((a, b) => (a.dia ?? 99) - (b.dia ?? 99) || a.conta.nome.localeCompare(b.conta.nome, 'pt-BR'));
}

export function resumoMes(itens) {
  const r = { receitas: 0, despesas: 0, pago: 0, falta: 0, vencidas: 0, qtdPagas: 0, qtdDespesas: 0 };
  for (const i of itens) {
    if (i.conta.tipo === 'receita') { r.receitas += i.valorPrevisto; continue; }
    r.qtdDespesas++;
    r.despesas += i.situacao === 'pago' ? i.valorPago : i.valorPrevisto;
    if (i.situacao === 'pago') { r.pago += i.valorPago; r.qtdPagas++; }
    else { r.falta += i.valorPrevisto; if (i.situacao === 'vencida') r.vencidas += i.valorPrevisto; }
  }
  for (const k of ['receitas', 'despesas', 'pago', 'falta', 'vencidas']) r[k] = centavos(r[k]);
  r.saldo = centavos(r.receitas - r.despesas);
  return r;
}

/* ---------------- 4. projeção (próximos meses) ---------------- */
export function projecao(contas, ymInicio, meses = 12) {
  const linhas = [];
  for (let k = 0; k < meses; k++) {
    const ym = somarMeses(ymInicio, k);
    let receitas = 0, fixas = 0, parceladas = 0, unicas = 0;
    for (const c of contas || []) {
      const r = contaNoMes(c, ym);
      if (!r) continue;
      if (c.tipo === 'receita') receitas += r.valor;
      else if (c.recorrencia === 'parcelada') parceladas += r.valor;
      else if (c.recorrencia === 'unica') unicas += r.valor;
      else fixas += r.valor;
    }
    const despesas = fixas + parceladas + unicas;
    linhas.push({ ym, receitas: centavos(receitas), fixas: centavos(fixas), parceladas: centavos(parceladas),
      unicas: centavos(unicas), despesas: centavos(despesas), saldo: centavos(receitas - despesas) });
  }
  return linhas;
}

/* ---------------- 5. ler a lista colada ("Água 85", "IPTU 700(5 x)", "Caixa 440✅") ---------------- */
const CATEGORIAS = [
  ['Casa', /condom|água|agua|energia|luz|internet|iptu|aluguel|g[aá]s\b/i],
  ['Transporte', /carro|ipva|gasolina|combust|rastreador|seguro auto|estacion|ped[aá]gio/i],
  ['Saúde', /academia|rem[eé]dio|farm[aá]cia|plano de sa|m[eé]dico|dentista/i],
  ['Educação', /faculdade|curso|escola/i],
  ['Assinaturas', /crunch|netflix|spotify|claude|youtube|prime|disney|hbo|chatgpt/i],
  ['Alimentação', /aliment|mercado|feira|ifood/i],
  ['Pets', /ra[cç][aã]o|pet|veterin/i],
  ['Impostos', /^ir$|imposto|darf/i],
  ['Financiamentos', /caixa|financ|empr[eé]stimo/i],
];
export function categoriaProvavel(nome) {
  for (const [cat, re] of CATEGORIAS) if (re.test(nome.trim())) return cat;
  return 'Outros';
}

/** "2.300" → 2300 · "1.234,56" → 1234.56 · "85" → 85 · "99,9" → 99.9 */
export function lerNumero(txt) {
  let s = String(txt).trim().replace(/^R\$\s*/i, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const MARCA_PAGO = /(✅|✔️?|☑️?|\bpago\b|\bpaga\b|\bok\b)/i;

/**
 * Lê uma linha por conta. Devolve { contas: [...], erros: [{linha, texto}] }.
 * Cada conta vem pronta para gravar, mais `pago` (true se a linha tinha ✅) para o mês base.
 * Entre parênteses: "5x" → parcelada em 5; "até 02/27" → parcelada até aquele mês;
 * o resto do texto vira observação.
 */
export function lerLista(texto, mesBase) {
  const contas = [], erros = [];
  String(texto || '').split(/\r?\n/).forEach((bruta, i) => {
    let linha = bruta.trim();
    if (!linha) return;
    const pago = MARCA_PAGO.test(linha);
    linha = linha.replace(MARCA_PAGO, ' ').replace(/^[-•*\d.)\s]+(?=\D)/, '').trim();
    let extra = '';
    const par = linha.match(/\(([^)]*)\)/);
    if (par) { extra = par[1].trim(); linha = linha.replace(par[0], ' ').trim(); }
    const m = linha.match(/^(.*?)[\s:–-]+(?:R\$\s*)?(\d[\d.,]*)\s*(.*)$/i);
    if (!m || !m[1].trim()) { erros.push({ linha: i + 1, texto: bruta }); return; }
    const valor = lerNumero(m[2]);
    if (valor == null) { erros.push({ linha: i + 1, texto: bruta }); return; }
    if (m[3]) extra = [m[3].trim(), extra].filter(Boolean).join(' ');
    const nome = m[1].trim();
    const conta = {
      tipo: /^(sal[aá]rio|renda|receita)/i.test(nome) ? 'receita' : 'despesa',
      nome, categoria: categoriaProvavel(nome), valor: centavos(valor),
      recorrencia: 'mensal', parcelas: null, mes_inicio: mesBase, mes_fim: null,
      dia_vencimento: null, instituicao: '', forma_pagamento: '', observacao: '', ativa: true, pago,
    };
    const px = extra.match(/(\d{1,3})\s*x\b/i);
    const ate = extra.match(/at[eé]\s*(\d{1,2})\s*\/\s*(\d{2,4})/i);
    if (px) {
      conta.recorrencia = 'parcelada'; conta.parcelas = Number(px[1]);
    } else if (ate) {
      const ano = ate[2].length === 2 ? 2000 + Number(ate[2]) : Number(ate[2]);
      const fim = `${ano}-${String(Number(ate[1])).padStart(2, '0')}`;
      const n = distanciaMeses(mesBase, fim) + 1;
      if (MES_RE.test(fim) && n >= 1) { conta.recorrencia = 'parcelada'; conta.parcelas = n; }
    }
    if (extra && !(px && extra.replace(px[0], '').trim() === '')) conta.observacao = extra;
    contas.push(conta);
  });
  return { contas, erros };
}

/* ---------------- validação (a API usa antes de gravar) ---------------- */
export const RECORRENCIAS = ['mensal', 'parcelada', 'unica'];
export const TIPOS = ['despesa', 'receita'];

/** Devolve { conta } normalizada ou { erro: 'mensagem em português' }. */
export function validarConta(e) {
  const t = v => (v == null ? '' : String(v).trim());
  const c = {
    tipo: t(e.tipo) || 'despesa', nome: t(e.nome), categoria: t(e.categoria) || null,
    valor: Number(e.valor), recorrencia: t(e.recorrencia) || 'mensal',
    parcelas: e.parcelas === '' || e.parcelas == null ? null : Number(e.parcelas),
    mes_inicio: t(e.mes_inicio), mes_fim: t(e.mes_fim) || null,
    dia_vencimento: e.dia_vencimento === '' || e.dia_vencimento == null ? null : Number(e.dia_vencimento),
    instituicao: t(e.instituicao) || null, forma_pagamento: t(e.forma_pagamento) || null,
    observacao: t(e.observacao) || null, ativa: e.ativa !== false,
  };
  if (!TIPOS.includes(c.tipo)) return { erro: 'Tipo deve ser despesa ou receita.' };
  if (!c.nome || c.nome.length > 80) return { erro: 'Informe o nome da conta (até 80 letras).' };
  if (!Number.isFinite(c.valor) || c.valor < 0 || c.valor > 10_000_000) return { erro: 'Valor inválido.' };
  c.valor = centavos(c.valor);
  if (!RECORRENCIAS.includes(c.recorrencia)) return { erro: 'Recorrência deve ser mensal, parcelada ou única.' };
  if (!MES_RE.test(c.mes_inicio)) return { erro: 'Mês de início no formato AAAA-MM.' };
  if (c.mes_fim && (!MES_RE.test(c.mes_fim) || distanciaMeses(c.mes_inicio, c.mes_fim) < 0)) return { erro: 'Mês final inválido ou antes do início.' };
  if (c.recorrencia === 'parcelada') {
    if (!Number.isInteger(c.parcelas) || c.parcelas < 1 || c.parcelas > 120) return { erro: 'Parcelas: um número de 1 a 120.' };
  } else c.parcelas = null;
  if (c.recorrencia !== 'mensal') c.mes_fim = null;
  if (c.dia_vencimento != null && (!Number.isInteger(c.dia_vencimento) || c.dia_vencimento < 1 || c.dia_vencimento > 31)) return { erro: 'Dia de vencimento: de 1 a 31.' };
  for (const k of ['categoria', 'instituicao', 'forma_pagamento']) if (c[k] && c[k].length > 60) return { erro: `Campo ${k} muito longo.` };
  if (c.observacao && c.observacao.length > 500) return { erro: 'Observação muito longa.' };
  return { conta: c };
}

/* ---------------- 6. lançamentos do banco que parecem pagar uma conta ---------------- */
const semAcento = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Para cada conta ainda não paga do mês, procura um lançamento de saída (DEBIT) com valor parecido
 * (até 3% ou R$ 2 de diferença); o nome da conta ou da instituição no texto desempata.
 * Devolve [{ contaId, lancamento, motivo }] — só sugestão: quem confirma é a pessoa.
 */
export function sugerirPagamentos(itens, lancamentos) {
  const usados = new Set();
  const sugestoes = [];
  const saidas = (lancamentos || []).filter(l => l.tipo === 'DEBIT');
  for (const i of itens) {
    if (i.conta.tipo === 'receita' || i.situacao === 'pago') continue;
    const nomes = [i.conta.nome, i.conta.instituicao].filter(n => n && n.length >= 3).map(semAcento);
    let melhor = null;
    for (const l of saidas) {
      if (usados.has(l.id)) continue;
      const desc = semAcento(l.descricao);
      const diff = Math.abs(l.valor - i.valorPrevisto);
      const valorPerto = diff <= Math.max(2, i.valorPrevisto * 0.03);
      const nomeBate = nomes.some(n => desc.includes(n));
      const pontos = (valorPerto ? 2 : 0) + (nomeBate ? 1 : 0) - diff / 1000;
      if ((valorPerto || nomeBate) && (!melhor || pontos > melhor.pontos)) {
        melhor = { l, pontos, motivo: valorPerto && nomeBate ? 'valor e nome' : valorPerto ? 'valor parecido' : 'nome parecido' };
      }
    }
    if (melhor && melhor.motivo !== 'nome parecido') { /* só nome não basta: exige valor parecido */ usados.add(melhor.l.id); sugestoes.push({ contaId: i.conta.id, lancamento: melhor.l, motivo: melhor.motivo }); }
  }
  return sugestoes;
}
