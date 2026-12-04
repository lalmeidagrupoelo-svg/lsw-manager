/* Respostas e leitura de pedidos, no mesmo formato em todas as rotas.
   Erro sempre { erro: "mensagem em português" } (contrato da seção 7.4 do CLAUDE.md raiz). */

export function json(res, status, dados) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(dados));
}
export const erro = (res, status, mensagem) => json(res, status, { erro: mensagem });

export async function corpo(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body || '{}'); } catch { return null; } }
  const partes = [];
  let tam = 0;
  for await (const p of req) { tam += p.length; if (tam > 200_000) return null; partes.push(p); }
  try { return JSON.parse(Buffer.concat(partes).toString('utf8') || '{}'); } catch { return null; }
}

export function parametros(req) {
  if (req.query) return req.query;
  return Object.fromEntries(new URL(req.url, 'http://x').searchParams);
}

/** Pedidos que mudam dados precisam do cabeçalho X-Contas: 1 (barra pedidos forjados de outros sites). */
export function exigirCabecalho(req, res) {
  if (req.method === 'GET') return true;
  if (req.headers['x-contas'] !== '1') { erro(res, 403, 'Pedido sem o cabeçalho esperado.'); return false; }
  return true;
}

/** Envolve a rota: trata exceções sem vazar detalhes do banco. */
export function rota(metodos) {
  return async (req, res) => {
    const fn = metodos[req.method];
    if (!fn) { res.setHeader('Allow', Object.keys(metodos).join(', ')); return erro(res, 405, 'Método não permitido.'); }
    if (!exigirCabecalho(req, res)) return;
    try { await fn(req, res); }
    catch (e) {
      if (e.status) return erro(res, e.status, e.message);
      console.error('[contas]', e);
      erro(res, 500, 'Erro no servidor. Tente de novo em instantes.');
    }
  };
}
