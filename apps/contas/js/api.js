/* Única porta da tela para a API. Caminhos relativos (./api/...), regra 7.3 do CLAUDE.md raiz. */
export class ErroApi extends Error {
  constructor(status, mensagem) { super(mensagem); this.status = status; }
}

async function pedir(metodo, caminho, dados) {
  const opcoes = { method: metodo, credentials: 'same-origin', headers: { 'X-Contas': '1' } };
  if (dados !== undefined) { opcoes.headers['Content-Type'] = 'application/json'; opcoes.body = JSON.stringify(dados); }
  let r;
  try { r = await fetch(`./api/${caminho}`, opcoes); }
  catch { throw new ErroApi(0, 'Sem conexão com o servidor.'); }
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroApi(r.status, corpo.erro || `Erro ${r.status}`);
  return corpo;
}

export const api = {
  sessao: () => pedir('GET', 'sessao'),
  entrar: (email, senha) => pedir('POST', 'sessao', { email, senha }),
  sair: () => pedir('DELETE', 'sessao'),
  primeiroAcesso: dados => pedir('POST', 'primeiro-acesso', dados),
  trocarSenha: (atual, nova) => pedir('POST', 'senha', { atual, nova }),
  contas: () => pedir('GET', 'contas'),
  criarConta: c => pedir('POST', 'contas', c),
  salvarConta: (id, c) => pedir('PATCH', `contas?id=${id}`, c),
  excluirConta: id => pedir('DELETE', `contas?id=${id}`),
  pagamentos: mes => pedir('GET', `pagamentos?mes=${mes}`),
  marcar: dados => pedir('PUT', 'pagamentos', dados),
  importar: (mes, contas) => pedir('POST', 'importar', { mes, contas }),
  bancos: () => pedir('GET', 'bancos'),
  ligarBanco: (item_id, apelido) => pedir('POST', 'bancos', { item_id, apelido }),
  desligarBanco: item_id => pedir('DELETE', `bancos?item_id=${encodeURIComponent(item_id)}`),
  lancamentos: mes => pedir('GET', `lancamentos?mes=${mes}`),
};
