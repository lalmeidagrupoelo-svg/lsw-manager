/* Login de duas pessoas (Leandro e esposa), sem serviço pago.
   - Quem pode entrar: CONTAS_USUARIOS_PERMITIDOS (usuários separados por vírgula, ex.: 0525,6114). Tirar um daí corta o acesso na hora.
     (Por história, a coluna e o campo se chamam `email`, mas guardam o usuário.)
   - Primeiro acesso: usuário permitido + CONTAS_CODIGO_CONVITE → cria a senha (mín. 10 caracteres).
   - Senha guardada só como "impressão digital" (scrypt com sal). Ninguém, nem o banco, vê a senha.
   - Sessão: cookie assinado com SESSAO_SEGREDO, HttpOnly (o JavaScript da página não lê), 30 dias.
   - 8 senhas erradas em 15 minutos bloqueiam aquele usuário por 15 minutos. */
import crypto from 'node:crypto';
import { consulta } from './db.js';

const COOKIE = 'contas_sessao';
const DURACAO_S = 30 * 24 * 3600;
export const MAX_TENTATIVAS = 8;

export function emailsPermitidos() {
  return (process.env.CONTAS_USUARIOS_PERMITIDOS || process.env.CONTAS_EMAILS_PERMITIDOS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
}
export const normalizarEmail = e => String(e || '').trim().toLowerCase();

function segredo() {
  const s = process.env.SESSAO_SEGREDO || '';
  if (s.length < 32) throw Object.assign(new Error('SESSAO_SEGREDO não configurado (mínimo 32 caracteres).'), { status: 500 });
  return s;
}

export function gerarHash(senha) {
  const sal = crypto.randomBytes(16);
  const h = crypto.scryptSync(senha, sal, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${sal.toString('hex')}$${h.toString('hex')}`;
}
export function conferirHash(senha, guardado) {
  const [alg, salHex, hHex] = String(guardado || '').split('$');
  if (alg !== 'scrypt' || !salHex || !hHex) return false;
  const h = crypto.scryptSync(senha, Buffer.from(salHex, 'hex'), 64, { N: 16384, r: 8, p: 1 });
  const esperado = Buffer.from(hHex, 'hex');
  return esperado.length === h.length && crypto.timingSafeEqual(esperado, h);
}
export function iguaisSeguro(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

const b64 = s => Buffer.from(s).toString('base64url');
function assinar(texto) { return crypto.createHmac('sha256', segredo()).update(texto).digest('base64url'); }

export function criarToken(usuarioId, agoraS = Math.floor(Date.now() / 1000)) {
  const carga = b64(JSON.stringify({ u: usuarioId, exp: agoraS + DURACAO_S }));
  return `${carga}.${assinar(carga)}`;
}
export function lerToken(token, agoraS = Math.floor(Date.now() / 1000)) {
  const [carga, ass] = String(token || '').split('.');
  if (!carga || !ass) return null;
  if (!iguaisSeguro(ass, assinar(carga))) return null;
  try {
    const d = JSON.parse(Buffer.from(carga, 'base64url').toString('utf8'));
    return d.exp > agoraS && Number.isInteger(d.u) ? d : null;
  } catch { return null; }
}

function lerCookie(req, nome) {
  const c = req.headers.cookie || '';
  for (const parte of c.split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nome) return decodeURIComponent(v.join('='));
  }
  return null;
}
function seguro(req) {
  const host = String(req.headers.host || '');
  return !/^(localhost|127\.0\.0\.1)(:|$)/.test(host);
}
export function gravarSessao(req, res, usuarioId) {
  const flags = ['Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${DURACAO_S}`];
  if (seguro(req)) flags.push('Secure');
  res.setHeader('Set-Cookie', `${COOKIE}=${criarToken(usuarioId)}; ${flags.join('; ')}`);
}
export function apagarSessao(req, res) {
  const flags = ['Path=/', 'HttpOnly', 'SameSite=Strict', 'Max-Age=0'];
  if (seguro(req)) flags.push('Secure');
  res.setHeader('Set-Cookie', `${COOKIE}=; ${flags.join('; ')}`);
}

/** Usuário logado ou null. Confere também se o usuário continua na lista de permitidos. */
export async function usuarioDaSessao(req) {
  const d = lerToken(lerCookie(req, COOKIE));
  if (!d) return null;
  const { rows } = await consulta('select id, email, nome, trocar_senha from usuarios where id = $1', [d.u]);
  const u = rows[0];
  if (!u || !emailsPermitidos().includes(u.email)) return null;
  return u;
}

/** Para as rotas de dados: devolve o usuário ou lança 401 (sem sessão) / 403 (senha provisória ainda não trocada). */
export async function exigirUsuario(req) {
  const u = await usuarioDaSessao(req);
  if (!u) throw Object.assign(new Error('Entre com seu usuário e senha.'), { status: 401 });
  if (u.trocar_senha) throw Object.assign(new Error('Troque a senha provisória antes de continuar.'), { status: 403 });
  return u;
}

export async function bloqueado(email) {
  const { rows } = await consulta(
    "select count(*)::int as n from tentativas_login where email = $1 and em > now() - interval '15 minutes'", [email]);
  return rows[0].n >= MAX_TENTATIVAS;
}
export async function registrarFalha(email) {
  await consulta('insert into tentativas_login (email) values ($1)', [email]);
  await consulta("delete from tentativas_login where em < now() - interval '1 day'");
}
export async function limparFalhas(email) {
  await consulta('delete from tentativas_login where email = $1', [email]);
}
