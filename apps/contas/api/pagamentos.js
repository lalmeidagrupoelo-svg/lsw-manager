/* Pago ou pendente, mês a mês.
   GET /api/pagamentos?mes=2026-12  → { pagamentos: [{ conta_id, pago, valor_pago, pago_em, atualizado_por }] }
   PUT /api/pagamentos { conta_id, mes, pago, valor_pago?, pago_em? } → { pagamento } */
import { rota, json, erro, corpo, parametros } from './_lib/http.js';
import { consulta } from './_lib/db.js';
import { exigirUsuario } from './_lib/auth.js';
import { MES_RE } from '../js/regras.js';

const SELECT = `
  select p.conta_id, p.pago, p.valor_pago::float8 as valor_pago, to_char(p.pago_em, 'YYYY-MM-DD') as pago_em,
         u.nome as atualizado_por,
         to_char(p.atualizado_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') as atualizado_em
    from pagamentos p left join usuarios u on u.id = p.atualizado_por`;

export default rota({
  async GET(req, res) {
    await exigirUsuario(req);
    const mes = String(parametros(req).mes || '');
    if (!MES_RE.test(mes)) return erro(res, 400, 'Informe o mês no formato AAAA-MM.');
    const { rows } = await consulta(`${SELECT} where p.competencia = $1`, [`${mes}-01`]);
    json(res, 200, { pagamentos: rows });
  },
  async PUT(req, res) {
    const u = await exigirUsuario(req);
    const b = (await corpo(req)) || {};
    const contaId = Number(b.conta_id);
    const mes = String(b.mes || '');
    if (!Number.isInteger(contaId) || !MES_RE.test(mes)) return erro(res, 400, 'Informe a conta e o mês (AAAA-MM).');
    const pago = b.pago === true;
    let valor = b.valor_pago === '' || b.valor_pago == null ? null : Number(b.valor_pago);
    if (valor != null && (!Number.isFinite(valor) || valor < 0)) return erro(res, 400, 'Valor pago inválido.');
    const pagoEm = b.pago_em && /^\d{4}-\d{2}-\d{2}$/.test(b.pago_em) ? b.pago_em : null;
    const existe = await consulta('select 1 from contas where id = $1', [contaId]);
    if (!existe.rowCount) return erro(res, 404, 'Conta não encontrada.');
    await consulta(
      `insert into pagamentos (conta_id, competencia, pago, valor_pago, pago_em, atualizado_por, atualizado_em)
       values ($1, $2, $3, $4, $5, $6, now())
       on conflict (conta_id, competencia) do update set pago = excluded.pago, valor_pago = excluded.valor_pago,
         pago_em = excluded.pago_em, atualizado_por = excluded.atualizado_por, atualizado_em = now()`,
      [contaId, `${mes}-01`, pago, pago ? valor : null, pago ? (pagoEm || new Date().toISOString().slice(0, 10)) : null, u.id]);
    const { rows } = await consulta(`${SELECT} where p.conta_id = $1 and p.competencia = $2`, [contaId, `${mes}-01`]);
    json(res, 200, { pagamento: rows[0] });
  },
});
