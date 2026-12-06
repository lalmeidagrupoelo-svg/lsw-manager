/* Bancos ligados pelo MeuPluggy (Open Finance, só leitura).
   GET    /api/bancos                  → { configurado, conexoes: [{ item_id, apelido, instituicao, situacao, atualizado_em, contas: [...] }] }
   POST   /api/bancos { item_id, apelido } → confere na Pluggy e guarda
   DELETE /api/bancos?item_id=...      → esquece a conexão (não mexe no MeuPluggy) */
import { rota, json, erro, corpo, parametros } from './_lib/http.js';
import { consulta } from './_lib/db.js';
import { exigirUsuario } from './_lib/auth.js';
import { pluggyConfigurado, pluggyGet } from './_lib/pluggy.js';

const ID_RE = /^[0-9a-f-]{36}$/i;

async function detalhar(c) {
  try {
    const [item, contas] = await Promise.all([pluggyGet(`items/${c.item_id}`), pluggyGet('accounts', { itemId: c.item_id })]);
    return {
      ...c,
      instituicao: item.connector?.name || '',
      situacao: item.status,
      atualizado_em: item.lastUpdatedAt || item.updatedAt || null,
      contas: (contas.results || []).map(a => ({
        id: a.id, nome: a.marketingName || a.name, tipo: a.type, subtipo: a.subtype, numero: a.number,
        saldo: a.balance, limite: a.creditData?.creditLimit ?? null, disponivel: a.creditData?.availableCreditLimit ?? null,
      })),
    };
  } catch (e) {
    return { ...c, erro: e.message, contas: [] };
  }
}

export default rota({
  async GET(req, res) {
    await exigirUsuario(req);
    const { rows } = await consulta('select item_id, apelido from conexoes_banco order by criado_em');
    if (!pluggyConfigurado()) return json(res, 200, { configurado: false, conexoes: rows.map(r => ({ ...r, contas: [] })) });
    json(res, 200, { configurado: true, conexoes: await Promise.all(rows.map(detalhar)) });
  },
  async POST(req, res) {
    const u = await exigirUsuario(req);
    const b = (await corpo(req)) || {};
    const itemId = String(b.item_id || '').trim();
    const apelido = String(b.apelido || '').trim().slice(0, 60) || null;
    if (!ID_RE.test(itemId)) return erro(res, 400, 'O código da conexão (item id) tem 36 caracteres, no formato xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx.');
    await pluggyGet(`items/${itemId}`); // confirma que existe e que nossa chave enxerga
    await consulta(
      `insert into conexoes_banco (item_id, apelido, criado_por) values ($1, $2, $3)
       on conflict (item_id) do update set apelido = excluded.apelido`, [itemId, apelido, u.id]);
    json(res, 201, { conexao: await detalhar({ item_id: itemId, apelido }) });
  },
  async DELETE(req, res) {
    await exigirUsuario(req);
    const itemId = String(parametros(req).item_id || '');
    const r = await consulta('delete from conexoes_banco where item_id = $1', [itemId]);
    if (!r.rowCount) return erro(res, 404, 'Conexão não encontrada.');
    json(res, 200, { ok: true });
  },
});
