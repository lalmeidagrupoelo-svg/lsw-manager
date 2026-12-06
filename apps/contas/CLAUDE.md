# Contas da casa — contexto do módulo

> App **privado** do Leandro e da esposa, no mesmo repositório e no mesmo padrão do LSW Manager, mas **fora da vitrine**:
> não entra no menu do Manager, não tem rewrite em `apps/manager/vercel.json` e não usa dados fictícios (os dados são reais e ficam só no banco).
> Leia também o `CLAUDE.md` da raiz: as regras de trabalho valem aqui. Identidade: skill `paleta-proativa` (só tokens).

## Regras próprias

- **Nenhum dado financeiro real no código nem no GitHub.** Valores, contas e usuários só no banco (Neon) e nas variáveis de ambiente da Vercel.
- **Acesso restrito:** só os usuários de `CONTAS_USUARIOS_PERMITIDOS` entram. Toda rota de dados chama `exigirUsuario`.
- Nunca pedir nem mostrar valores de variáveis (só os nomes).

## Arquivos

| Arquivo | Papel |
|---|---|
| `index.html` | Telas: Entrar/Primeiro acesso, Mês, Contas, Próximos meses, Importar lista, Débitos e bancos, janela da conta |
| `css/tema.css` | Cópia do tema do Estúdio (paleta Proativa + fonte 1–15). Vira import do `compartilhado/` na F1 |
| `css/contas.css` | Estilo; no celular a lista do mês vira cartões |
| `js/regras.js` | **Regras sem tela e sem banco**: meses, em que mês cada conta cai, parcelas (última absorve centavos), situação (paga, vencida, vence hoje, vence logo, a pagar, sem data), resumo, projeção, leitura da lista colada, validação. A API usa a mesma validação |
| `js/api.js` | Única porta da tela para a API (manda `X-Contas: 1`) |
| `js/contas.js` | Tela |
| `api/_lib/db.js` | Postgres (`pg`). Cria as tabelas na primeira chamada |
| `api/_lib/auth.js` | Senha com scrypt, cookie assinado HttpOnly/SameSite=Strict de 30 dias, bloqueio após 8 erros em 15 min |
| `api/_lib/http.js` | Respostas JSON, erro `{ erro }`, exige `X-Contas` em pedidos que mudam dados |
| `api/sessao.js` | GET (quem sou), POST (entrar), DELETE (sair) |
| `api/primeiro-acesso.js` | Cria a senha de um e-mail permitido com o código de convite |
| `api/contas.js` | CRUD da configuração das contas |
| `api/pagamentos.js` | Pago/pendente por mês, com valor pago e quem marcou |
| `api/importar.js` | Grava a lista conferida na prévia, tudo ou nada |
| `api/_lib/pluggy.js` | Leitura na Pluggy (Open Finance) com `PLUGGY_CLIENT_ID`/`PLUGGY_CLIENT_SECRET` |
| `api/bancos.js` | Conexões do MeuPluggy (item id guardado em `conexoes_banco`), contas e saldos |
| `api/lancamentos.js` | Lançamentos do mês; a tela sugere qual conta cada saída paga (`sugerirPagamentos`) |
| `scripts/dev.js` | Servidor local (arquivos + `/api/*`) |
| `testes/` | `regras.test.js` (sempre) e `api.test.js` (só com `TESTE_DATABASE_URL` de um Postgres **local**) |

## Banco (tabelas)

- `usuarios` (email, nome, senha_hash, ultimo_acesso) · `tentativas_login`
- `contas`: tipo (despesa/receita), nome, categoria, valor (mensal = do mês; parcelada = **total**; única = da cobrança), recorrencia (mensal/parcelada/unica), parcelas, mes_inicio, mes_fim, dia_vencimento, instituicao, forma_pagamento, observacao, ativa, quem alterou
- `pagamentos`: (conta, competência) → pago, valor_pago, pago_em, quem marcou

## Variáveis de ambiente (Vercel › lsw-contas)

| Nome | O que é |
|---|---|
| `DATABASE_URL` | Conexão do Neon (projeto próprio, não o da vitrine) |
| `SESSAO_SEGREDO` | Texto aleatório de 32+ caracteres que assina o cookie. Trocar = desconecta todo mundo |
| `CONTAS_USUARIOS_PERMITIDOS` | Usuários que podem entrar, separados por vírgula (o Leandro e a esposa). Tirar um corta o acesso na hora. A coluna `usuarios.email` guarda o usuário |
| `PLUGGY_CLIENT_ID` / `PLUGGY_CLIENT_SECRET` | Opcional: aplicação de desenvolvimento da Pluggy que lê o MeuPluggy |
| `CONTAS_CODIGO_CONVITE` | Código para criar a senha no primeiro acesso. Depois que os dois criarem, pode apagar (desliga o primeiro acesso) |

## Como testar no computador

```
cd apps/contas && npm install
npm test                                    # regras
TESTE_DATABASE_URL=postgres://...localhost... npm test   # + API (apaga as tabelas desse banco!)
node --env-file=.env.local scripts/dev.js   # abre em http://localhost:3000
```

## Publicar (Vercel)

Add New → Project → `lsw-manager` → Root Directory `apps/contas` → preset "Other" → nome **lsw-contas** → cadastrar as 4 variáveis → Deploy.

## Próximos passos (o Leandro decide)

- [ ] Preencher dia de vencimento, instituição e forma de pagamento de cada conta (pela tela Contas)
- [ ] Cadastrar a renda como conta do tipo receita (saldo previsto)
- [x] Open Finance via MeuPluggy: código pronto (aprovado em 04/12/2026). Falta o Leandro criar as contas na Pluggy e cadastrar as credenciais
- [ ] Metas de investimento (reserva de emergência, aportes mensais) a partir do saldo previsto
- [ ] Aviso de contas vencendo (e-mail ou WhatsApp)

## Histórico

- 06/12/2026 — Login por usuário (não e-mail), publicado em lsw-contas.vercel.app; os dois veem os mesmos dados.
- 04/12/2026 — Bancos via MeuPluggy (saldos, lançamentos, sugestão de conta paga).
- 04/12/2026 — v1: login de 2 pessoas, contas configuráveis, pago/pendente por mês, parcelas, projeção de 12 meses, importar lista colada, página de débitos no CPF.
