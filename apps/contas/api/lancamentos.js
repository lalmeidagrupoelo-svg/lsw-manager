/* Lançamentos do mês em todas as contas dos bancos ligados.
   GET /api/lancamentos?mes=2026-12 → { lancamentos: [{ id, data, descricao, valor, tipo, conta, categoria }] }
   valor é sempre positivo; tipo DEBIT = saiu dinheiro, CREDIT = entrou. */
import { rota, json, erro, parametros } from './_lib/http.js';
import { consulta } from './_lib/db.js';
import { exigirUsuario } from './_lib/auth.js';
import { pluggyConfigurado, pluggyGet } from './_lib/pluggy.js';
import { MES_RE, diasNoMes } from '../js/regras.js';

export default rota({
  async GET(req, res) {
    await exigirUsuario(req);
    const mes = String(parametros(req).mes || '');
    if (!MES_RE.test(mes)) return erro(res, 400, 'Informe o mês no formato AAAA-MM.');
    if (!pluggyConfigurado()) return json(res, 200, { configurado: false, lancamentos: [] });
    const { rows } = await consulta('select item_id, apelido from conexoes_banco');
    const de = `${mes}-01`, ate = `${mes}-${String(diasNoMes(mes)).padStart(2, '0')}`;
    const lancamentos = [];
    for (const c of rows) {
      const contas = (await pluggyGet('accounts', { itemId: c.item_id })).results || [];
      for (const a of contas) {
        let pagina = 1, total = 1;
        while (pagina <= total && pagina <= 5) {
          const r = await pluggyGet('transactions', { accountId: a.id, from: de, to: ate, pageSize: 500, page: pagina });
          total = r.totalPages || 1;
          for (const t of r.results || []) {
            lancamentos.push({
              id: t.id, data: String(t.date).slice(0, 10), descricao: t.description, valor: Math.abs(Number(t.amount)),
              tipo: t.type, categoria: t.category, conta: `${c.apelido || ''} ${a.marketingName || a.name}`.trim(),
              cartao: a.type === 'CREDIT',
            });
          }
          pagina++;
        }
      }
    }
    lancamentos.sort((x, y) => y.data.localeCompare(x.data));
    json(res, 200, { configurado: true, lancamentos });
  },
});
