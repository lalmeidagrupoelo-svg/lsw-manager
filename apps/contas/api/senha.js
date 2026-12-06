/* POST /api/senha { atual, nova } → troca a senha de quem está logado.
   Obrigatório no primeiro login quando a senha é provisória (usuarios.trocar_senha = true). */
import { rota, json, erro, corpo } from './_lib/http.js';
import { consulta } from './_lib/db.js';
import { usuarioDaSessao, conferirHash, gerarHash, bloqueado, registrarFalha } from './_lib/auth.js';

export default rota({
  async POST(req, res) {
    const u = await usuarioDaSessao(req);
    if (!u) return erro(res, 401, 'Entre com seu usuário e senha.');
    const b = (await corpo(req)) || {};
    const atual = String(b.atual || ''), nova = String(b.nova || '');
    if (nova.length < 8) return erro(res, 400, 'A nova senha precisa de pelo menos 8 caracteres.');
    if (nova === atual) return erro(res, 400, 'A nova senha precisa ser diferente da atual.');
    if (await bloqueado(u.email)) return erro(res, 429, 'Muitas tentativas. Espere 15 minutos.');
    const { rows } = await consulta('select senha_hash from usuarios where id = $1', [u.id]);
    if (!conferirHash(atual, rows[0]?.senha_hash)) { await registrarFalha(u.email); return erro(res, 401, 'A senha atual não confere.'); }
    await consulta('update usuarios set senha_hash = $1, trocar_senha = false where id = $2', [gerarHash(nova), u.id]);
    json(res, 200, { usuario: { id: u.id, email: u.email, nome: u.nome, trocar_senha: false } });
  },
});
