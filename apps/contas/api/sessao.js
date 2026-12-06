/* GET  /api/sessao  → { usuario } (usuario = null quando ninguém entrou; 200 para não sujar o Console)
   POST /api/sessao  { email, senha } → entra
   DELETE /api/sessao → sai */
import { rota, json, erro, corpo } from './_lib/http.js';
import { consulta } from './_lib/db.js';
import {
  usuarioDaSessao, gravarSessao, apagarSessao, conferirHash, normalizarEmail,
  emailsPermitidos, bloqueado, registrarFalha, limparFalhas,
} from './_lib/auth.js';

export default rota({
  async GET(req, res) {
    const u = await usuarioDaSessao(req);
    json(res, 200, { usuario: u });
  },
  async POST(req, res) {
    const b = await corpo(req);
    const email = normalizarEmail(b?.email);
    const senha = String(b?.senha || '');
    if (!email || !senha) return erro(res, 400, 'Informe usuário e senha.');
    if (await bloqueado(email)) return erro(res, 429, 'Muitas tentativas. Espere 15 minutos.');
    const { rows } = await consulta('select id, email, nome, senha_hash, trocar_senha from usuarios where email = $1', [email]);
    const u = rows[0];
    const ok = u && emailsPermitidos().includes(email) && conferirHash(senha, u.senha_hash);
    if (!ok) {
      await registrarFalha(email);
      return erro(res, 401, 'Usuário ou senha não conferem.');
    }
    await limparFalhas(email);
    await consulta('update usuarios set ultimo_acesso = now() where id = $1', [u.id]);
    gravarSessao(req, res, u.id);
    json(res, 200, { usuario: { id: u.id, email: u.email, nome: u.nome, trocar_senha: u.trocar_senha } });
  },
  async DELETE(req, res) {
    apagarSessao(req, res);
    json(res, 200, { ok: true });
  },
});
