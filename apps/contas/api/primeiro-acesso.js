/* POST /api/primeiro-acesso { email, nome, senha, codigo }
   Cria a senha de um usuário que está em CONTAS_USUARIOS_PERMITIDOS, desde que o código de convite
   (CONTAS_CODIGO_CONVITE) confira e esse usuário ainda não tenha senha. Depois disso, só entra com a senha. */
import { rota, json, erro, corpo } from './_lib/http.js';
import { consulta } from './_lib/db.js';
import {
  emailsPermitidos, normalizarEmail, gerarHash, iguaisSeguro, gravarSessao, bloqueado, registrarFalha,
} from './_lib/auth.js';

export default rota({
  async POST(req, res) {
    const b = await corpo(req);
    const email = normalizarEmail(b?.email);
    const nome = String(b?.nome || '').trim().slice(0, 60);
    const senha = String(b?.senha || '');
    const codigo = String(b?.codigo || '');
    const convite = process.env.CONTAS_CODIGO_CONVITE || '';
    if (!convite) return erro(res, 403, 'Primeiro acesso desligado.');
    if (!email || !nome || !codigo) return erro(res, 400, 'Preencha usuário, nome e código de convite.');
    if (senha.length < 10) return erro(res, 400, 'A senha precisa de pelo menos 10 caracteres.');
    if (await bloqueado(email)) return erro(res, 429, 'Muitas tentativas. Espere 15 minutos.');
    if (!emailsPermitidos().includes(email) || !iguaisSeguro(codigo, convite)) {
      await registrarFalha(email);
      return erro(res, 403, 'Usuário não autorizado ou código de convite errado.');
    }
    const { rows } = await consulta(
      `insert into usuarios (email, nome, senha_hash) values ($1, $2, $3)
       on conflict (email) do nothing returning id, email, nome`, [email, nome, gerarHash(senha)]);
    if (!rows[0]) return erro(res, 409, 'Este usuário já tem senha. Use "Entrar".');
    gravarSessao(req, res, rows[0].id);
    json(res, 201, { usuario: rows[0] });
  },
});
