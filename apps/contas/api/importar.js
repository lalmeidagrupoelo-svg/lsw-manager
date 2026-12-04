/* POST /api/importar { mes, contas: [...] } → { criadas }
   Grava de uma vez a lista conferida na prévia (tela Importar). Contas marcadas com `pago`
   já entram como pagas no mês informado. Tudo ou nada: se uma falhar, nenhuma é gravada. */
import { rota, json, erro, corpo } from './_lib/http.js';
import { transacao } from './_lib/db.js';
import { exigirUsuario } from './_lib/auth.js';
import { valoresConta } from './_lib/campos.js';
import { validarConta, MES_RE } from '../js/regras.js';

export default rota({
  async POST(req, res) {
    const u = await exigirUsuario(req);
    const b = (await corpo(req)) || {};
    if (!MES_RE.test(String(b.mes || ''))) return erro(res, 400, 'Informe o mês no formato AAAA-MM.');
    if (!Array.isArray(b.contas) || !b.contas.length || b.contas.length > 200) return erro(res, 400, 'Envie de 1 a 200 contas.');
    const validas = [];
    for (const [i, c] of b.contas.entries()) {
      const v = validarConta(c);
      if (v.erro) return erro(res, 400, `Linha ${i + 1} (${c?.nome || 'sem nome'}): ${v.erro}`);
      validas.push({ conta: v.conta, pago: c.pago === true });
    }
    const criadas = await transacao(async q => {
      let n = 0;
      for (const { conta, pago } of validas) {
        const { rows } = await q(
          `insert into contas (tipo, nome, categoria, valor, recorrencia, parcelas, mes_inicio, mes_fim, dia_vencimento,
             instituicao, forma_pagamento, observacao, ativa, criado_por, atualizado_por)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$14) returning id`, [...valoresConta(conta), u.id]);
        if (pago) {
          await q(`insert into pagamentos (conta_id, competencia, pago, pago_em, atualizado_por) values ($1, $2, true, current_date, $3)`,
            [rows[0].id, `${b.mes}-01`, u.id]);
        }
        n++;
      }
      return n;
    });
    json(res, 201, { criadas });
  },
});
