/* Como as contas saem do banco: meses no formato '2026-12' e valores como número. */
export const SELECT_CONTA = `
  select c.id, c.tipo, c.nome, c.categoria, c.valor::float8 as valor, c.recorrencia, c.parcelas,
         to_char(c.mes_inicio, 'YYYY-MM') as mes_inicio, to_char(c.mes_fim, 'YYYY-MM') as mes_fim,
         c.dia_vencimento, c.instituicao, c.forma_pagamento, c.observacao, c.ativa,
         to_char(c.atualizado_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') as atualizado_em,
         u.nome as atualizado_por
    from contas c left join usuarios u on u.id = c.atualizado_por`;

export const mesParaData = ym => (ym ? `${ym}-01` : null);

export function valoresConta(c) {
  return [c.tipo, c.nome, c.categoria, c.valor, c.recorrencia, c.parcelas, mesParaData(c.mes_inicio),
    mesParaData(c.mes_fim), c.dia_vencimento, c.instituicao, c.forma_pagamento, c.observacao, c.ativa];
}
