/* Pluggy (Open Finance) só para LEITURA dos bancos ligados no MeuPluggy.
   Credenciais de desenvolvedor nas variáveis PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET (nunca no código).
   Nenhuma senha de banco passa por aqui: o consentimento é dado no próprio MeuPluggy/banco. */
const BASE = 'https://api.pluggy.ai';
let chave = null;
let validaAte = 0;

export const pluggyConfigurado = () => Boolean(process.env.PLUGGY_CLIENT_ID && process.env.PLUGGY_CLIENT_SECRET);

async function obterChave() {
  if (chave && Date.now() < validaAte) return chave;
  const r = await fetch(`${BASE}/auth`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: process.env.PLUGGY_CLIENT_ID, clientSecret: process.env.PLUGGY_CLIENT_SECRET }),
  });
  if (!r.ok) throw Object.assign(new Error('A Pluggy recusou as credenciais de desenvolvedor. Confira PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET.'), { status: 502 });
  chave = (await r.json()).apiKey;
  validaAte = Date.now() + 90 * 60 * 1000; // a chave vale 2 h; renova antes
  return chave;
}

export async function pluggyGet(caminho, parametros = {}) {
  if (!pluggyConfigurado()) throw Object.assign(new Error('Open Finance ainda não configurado.'), { status: 503 });
  const url = new URL(`${BASE}/${caminho}`);
  for (const [k, v] of Object.entries(parametros)) if (v != null && v !== '') url.searchParams.set(k, v);
  const pedir = async () => fetch(url, { headers: { 'X-API-KEY': await obterChave(), Accept: 'application/json' } });
  let r = await pedir();
  if (r.status === 401 || r.status === 403) { chave = null; r = await pedir(); }
  if (r.status === 404) throw Object.assign(new Error('Conexão não encontrada na Pluggy. Confira o código da conexão.'), { status: 404 });
  if (!r.ok) throw Object.assign(new Error(`A Pluggy respondeu com erro ${r.status}.`), { status: 502 });
  return r.json();
}
