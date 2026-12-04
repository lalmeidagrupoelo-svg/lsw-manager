/* Configuração das contas (o que se paga ou recebe, quanto, quando, onde).
   GET    /api/contas            → { contas }
   POST   /api/contas            { ...conta }        → { conta }
   PATCH  /api/contas?id=12      { ...conta }        → { conta }
   DELETE /api/contas?id=12                          → { ok } (apaga também os pagamentos dela) */
import { rota, json, erro, corpo, parametros } from './_lib/http.js';
import { consulta } from './_lib/db.js';
import { exigirUsuario } from './_lib/auth.js';
import { SELECT_CONTA, valoresConta } from './_lib/campos.js';
import { validarConta } from '../js/regras.js';

const umaConta = async id => (await consulta(`${SELECT_CONTA} where c.id = $1`, [id])).rows[0];
const lerId = req => { const id = Number(parametros(req).id); return Number.isInteger(id) && id > 0 ? id : null; };

export default rota({
  async GET(req, res) {
    await exigirUsuario(req);
    const { rows } = await consulta(`${SELECT_CONTA} order by c.tipo desc, c.ativa desc, c.dia_vencimento nulls last, c.nome`);
    json(res, 200, { contas: rows });
  },
  async POST(req, res) {
    const u = await exigirUsuario(req);
    const v = validarConta((await corpo(req)) || {});
    if (v.erro) return erro(res, 400, v.erro);
    const { rows } = await consulta(
      `insert into contas (tipo, nome, categoria, valor, recorrencia, parcelas, mes_inicio, mes_fim, dia_vencimento,
         instituicao, forma_pagamento, observacao, ativa, criado_por, atualizado_por)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$14) returning id`, [...valoresConta(v.conta), u.id]);
    json(res, 201, { conta: await umaConta(rows[0].id) });
  },
  async PATCH(req, res) {
    const u = await exigirUsuario(req);
    const id = lerId(req);
    if (!id) return erro(res, 400, 'Informe o id da conta.');
    const v = validarConta((await corpo(req)) || {});
    if (v.erro) return erro(res, 400, v.erro);
    const r = await consulta(
      `update contas set tipo=$1, nome=$2, categoria=$3, valor=$4, recorrencia=$5, parcelas=$6, mes_inicio=$7, mes_fim=$8,
         dia_vencimento=$9, instituicao=$10, forma_pagamento=$11, observacao=$12, ativa=$13,
         atualizado_por=$14, atualizado_em=now() where id=$15`, [...valoresConta(v.conta), u.id, id]);
    if (!r.rowCount) return erro(res, 404, 'Conta não encontrada.');
    json(res, 200, { conta: await umaConta(id) });
  },
  async DELETE(req, res) {
    await exigirUsuario(req);
    const id = lerId(req);
    if (!id) return erro(res, 400, 'Informe o id da conta.');
    const r = await consulta('delete from contas where id = $1', [id]);
    if (!r.rowCount) return erro(res, 404, 'Conta não encontrada.');
    json(res, 200, { ok: true });
  },
});
