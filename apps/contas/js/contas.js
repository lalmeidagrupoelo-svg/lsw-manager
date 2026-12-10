/* =====================================================================
   CONTAS DA CASA · tela
   1. utilidades e preferências   2. entrar / sair   3. carregar dados
   4. aba Mês   5. aba Contas + janela   6. Próximos meses   7. Importar
   As contas de padaria ficam em regras.js; a conversa com o servidor em api.js.
   ===================================================================== */
import { api, ErroApi } from './api.js';
import {
  mesDe, somarMeses, rotuloMes, formatarReal, itensDoMes, resumoMes, projecao, lerLista, contaNoMes, sugerirPagamentos,
} from './regras.js';

/* ---------------- 1. utilidades e preferências ---------------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const R = formatarReal;

let tempoToast;
function toast(msg, tipo = '') {
  const t = $('toast');
  t.textContent = msg; t.className = `toast on ${tipo}`;
  clearTimeout(tempoToast); tempoToast = setTimeout(() => { t.className = 'toast'; }, 3200);
}

const PREFS = 'lsw-prefs'; // mesma chave dos módulos do LSW Manager (tema e fonte)
function lerPrefs() {
  try { return { tema: 'automatico', fonte: 8, ...JSON.parse(localStorage.getItem(PREFS) || '{}') }; }
  catch { return { tema: 'automatico', fonte: 8 }; }
}
function salvarPref(chave, valor) {
  const p = lerPrefs(); p[chave] = valor;
  try { localStorage.setItem(PREFS, JSON.stringify(p)); } catch { /* vale só nesta aba */ }
  aplicarPrefs(p);
}
function aplicarPrefs(p = lerPrefs()) {
  const raiz = document.documentElement;
  if (p.tema === 'escuro') raiz.dataset.theme = 'dark';
  else if (p.tema === 'claro') raiz.dataset.theme = 'light';
  else delete raiz.dataset.theme;
  const nivel = Math.min(15, Math.max(1, Number(p.fonte) || 8));
  raiz.style.setProperty('--escala-fonte', (0.9 + (nivel - 8) * 0.05).toFixed(2)); // nível 8 = 0,90
  $('tema').value = p.tema;
  $('fonte-n').textContent = nivel;
  ajustarBarrasDoSistema();
}

/* Cor da barra do navegador/celular acompanha o tema escolhido. No app Android, o ícone da
   bateria e do relógio também (claro sobre fundo escuro e vice-versa). */
const escuroDoSistema = matchMedia('(prefers-color-scheme: dark)');
function ajustarBarrasDoSistema() {
  const t = document.documentElement.dataset.theme;
  const escuro = t ? t === 'dark' : escuroDoSistema.matches;
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => {
    if (t) m.removeAttribute('media');
    m.content = escuro ? '#111A2E' : '#FFFFFF';
  });
  window.Capacitor?.Plugins?.SystemBars?.setStyle?.({ style: escuro ? 'DARK' : 'LIGHT' }).catch?.(() => {});
}
escuroDoSistema.addEventListener('change', ajustarBarrasDoSistema);

/** Erro de sessão vencida em qualquer chamada → volta para a tela de entrar. */
async function seguro(promessa) {
  try { return await promessa; }
  catch (e) {
    if (e instanceof ErroApi && e.status === 401) { mostrarEntrar(); toast('Sua sessão terminou. Entre de novo.', 'ruim'); }
    else if (e instanceof ErroApi && e.status === 403 && /provisória/.test(e.message)) mostrarEntrar(true);
    else toast(e.message, 'ruim');
    throw e;
  }
}

/* ---------------- estado ---------------- */
const estado = {
  usuario: null,
  contas: [],
  mes: mesDe(),
  pagamentos: [],
  aba: 'mes',
  previa: null,
};

/* ---------------- 2. entrar / sair ---------------- */
function mostrarEntrar(trocar = false) {
  if (!trocar) estado.usuario = null;
  $('tela-app').hidden = true;
  $('tela-entrar').hidden = false;
  $('form-trocar').hidden = !trocar;
  $('form-entrar').hidden = trocar;
  $('ir-primeiro').hidden = trocar;
  $('form-primeiro').hidden = true;
}
async function mostrarApp(usuario) {
  estado.usuario = usuario;
  if (usuario.trocar_senha) return mostrarEntrar(true);
  $('quem').textContent = usuario.nome;
  $('tela-entrar').hidden = true;
  $('tela-app').hidden = false;
  await carregarTudo();
}

function erroForm(form, msg) { form.querySelector('.erro-form').textContent = msg || ''; }

$('form-entrar').addEventListener('submit', async ev => {
  ev.preventDefault();
  const f = ev.currentTarget, d = new FormData(f);
  erroForm(f);
  try { const r = await api.entrar(d.get('email'), d.get('senha')); f.reset(); await mostrarApp(r.usuario); }
  catch (e) { erroForm(f, e.message); }
});
$('form-trocar').addEventListener('submit', async ev => {
  ev.preventDefault();
  const f = ev.currentTarget, d = Object.fromEntries(new FormData(f));
  erroForm(f);
  if (d.nova !== d.repete) return erroForm(f, 'As duas senhas novas não são iguais.');
  try { const r = await api.trocarSenha(d.atual, d.nova); f.reset(); await mostrarApp(r.usuario); toast('Senha trocada.', 'bom'); }
  catch (e) { erroForm(f, e.message); }
});
$('form-primeiro').addEventListener('submit', async ev => {
  ev.preventDefault();
  const f = ev.currentTarget, d = Object.fromEntries(new FormData(f));
  erroForm(f);
  try { const r = await api.primeiroAcesso(d); f.reset(); await mostrarApp(r.usuario); toast('Senha criada. Bem-vinda(o)!', 'bom'); }
  catch (e) { erroForm(f, e.message); }
});
$('ir-primeiro').addEventListener('click', () => { $('form-entrar').hidden = true; $('ir-primeiro').hidden = true; $('form-primeiro').hidden = false; });
$('voltar-entrar').addEventListener('click', () => { $('form-entrar').hidden = false; $('ir-primeiro').hidden = false; $('form-primeiro').hidden = true; });
$('sair').addEventListener('click', async () => { await api.sair().catch(() => {}); mostrarEntrar(); });

/* ---------------- 3. carregar dados ---------------- */
async function carregarTudo() {
  const [c, p] = await Promise.all([seguro(api.contas()), seguro(api.pagamentos(estado.mes))]);
  estado.contas = c.contas; estado.pagamentos = p.pagamentos;
  atualizarListas();
  desenhar();
}
async function carregarMes() {
  const p = await seguro(api.pagamentos(estado.mes));
  estado.pagamentos = p.pagamentos;
  desenharMes();
}
function atualizarListas() {
  const unicos = campo => [...new Set(estado.contas.map(c => c[campo]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const base = ['Casa', 'Transporte', 'Saúde', 'Educação', 'Assinaturas', 'Alimentação', 'Pets', 'Impostos', 'Financiamentos', 'Renda', 'Outros'];
  $('lista-categorias').innerHTML = [...new Set([...base, ...unicos('categoria')])].map(v => `<option value="${esc(v)}">`).join('');
  $('lista-instituicoes').innerHTML = unicos('instituicao').map(v => `<option value="${esc(v)}">`).join('');
}

function desenhar() {
  document.querySelectorAll('.aba').forEach(b => b.classList.toggle('on', b.dataset.aba === estado.aba));
  document.querySelectorAll('.secao').forEach(s => { s.hidden = s.dataset.secao !== estado.aba; });
  if (estado.aba === 'mes') desenharMes();
  if (estado.aba === 'contas') desenharContas();
  if (estado.aba === 'projecao') desenharProjecao();
  if (estado.aba === 'debitos') carregarBancos().catch(() => {});
}
document.querySelectorAll('.aba').forEach(b => b.addEventListener('click', () => {
  estado.aba = b.dataset.aba; abrirMenuTopo(false); desenhar(); window.scrollTo({ top: 0 });
}));

/* No celular, tema, letra e Sair ficam num menu (⋮) para o topo ocupar uma linha só. */
function abrirMenuTopo(abrir) {
  $('menu-topo').setAttribute('aria-expanded', String(abrir));
  document.querySelector('.topo').classList.toggle('menu-aberto', abrir);
}
$('menu-topo').addEventListener('click', () => abrirMenuTopo($('menu-topo').getAttribute('aria-expanded') !== 'true'));
document.addEventListener('click', ev => { if (!ev.target.closest('.topo')) abrirMenuTopo(false); });

/* ---------------- 4. aba Mês ---------------- */
const SITUACAO = {
  pago: ['Pago', 'bom'], vencida: ['Vencida', 'ruim'], hoje: ['Vence hoje', 'atencao'],
  proxima: ['Vence logo', 'atencao'], pendente: ['A pagar', ''], 'sem-data': ['Sem vencimento', 'neutro'],
};

function desenharMes() {
  $('mes-titulo').textContent = rotuloMes(estado.mes);
  const itens = itensDoMes(estado.contas, estado.pagamentos, estado.mes);
  const r = resumoMes(itens);
  const pct = r.qtdDespesas ? Math.round(r.qtdPagas / r.qtdDespesas * 100) : 0;
  $('cartoes').innerHTML = [
    ['Despesas do mês', R(r.despesas), `${r.qtdDespesas} contas`],
    ['Já pago', R(r.pago), `${r.qtdPagas} de ${r.qtdDespesas} (${pct}%)`, 'bom'],
    ['Falta pagar', R(r.falta), r.vencidas ? `${R(r.vencidas)} vencido` : 'nada vencido', r.vencidas ? 'ruim' : ''],
    ['Renda', r.receitas ? R(r.receitas) : '—', r.receitas ? '' : 'cadastre como receita'],
    ['Saldo previsto', r.receitas ? R(r.saldo) : '—', r.receitas ? 'renda − despesas' : '', r.receitas && r.saldo < 0 ? 'ruim' : ''],
  ].map(([t, v, s, cls = '']) => `<div class="cartao ${cls}"><span>${t}</span><b>${v}</b><small>${esc(s)}</small></div>`).join('');

  const semData = itens.filter(i => i.conta.tipo === 'despesa' && !i.dia).length;
  $('aviso-mes').hidden = !semData;
  $('aviso-mes').textContent = semData ? `${semData} conta(s) sem dia de vencimento. Preencha em Contas para ver o que vence primeiro.` : '';

  const soPend = $('so-pendentes').checked;
  const visiveis = itens.filter(i => !soPend || (i.conta.tipo === 'despesa' && i.situacao !== 'pago'));
  const [, mm] = estado.mes.split('-');
  $('tabela-mes').querySelector('tbody').innerHTML = visiveis.map(i => {
    const c = i.conta, receita = c.tipo === 'receita';
    const [rot, cls] = receita ? ['Receita', 'info'] : SITUACAO[i.situacao];
    const parcela = i.parcela ? ` <em class="parcela">${i.parcela}/${i.parcelas}</em>` : '';
    const onde = [c.instituicao, c.forma_pagamento].filter(Boolean).join(' · ') || '<span class="mudo">—</span>';
    const quem = i.pagamento?.pago && i.pagamento.atualizado_por ? `title="Marcado por ${esc(i.pagamento.atualizado_por)} em ${esc(i.pagamento.atualizado_em)}"` : '';
    const pago = receita ? '' : i.situacao === 'pago'
      ? `<input class="valor-pago" type="number" step="0.01" min="0" value="${i.valorPago}" data-id="${c.id}" aria-label="Valor pago de ${esc(c.nome)}">`
      : '<span class="mudo">—</span>';
    const botao = receita ? '' : i.situacao === 'pago'
      ? `<button class="btn mini" type="button" data-desmarcar="${c.id}">Desfazer</button>`
      : `<button class="btn mini primario" type="button" data-marcar="${c.id}">Paguei</button>`;
    return `<tr class="${receita ? 'linha-receita' : ''}">
      <td class="mono">${i.dia ? `${String(i.dia).padStart(2, '0')}/${mm}` : '—'}</td>
      <td><button class="link-conta" type="button" data-editar="${c.id}">${esc(c.nome)}</button>${parcela}<small class="cat">${esc(c.categoria || '')}</small></td>
      <td>${onde}</td>
      <td class="num">${R(i.valorPrevisto)}</td>
      <td class="num">${pago}</td>
      <td><span class="chip ${cls}" ${quem}>${rot}</span></td>
      <td class="acao">${botao}</td></tr>`;
  }).join('');
  $('vazio-mes').hidden = itens.length > 0;
}

async function marcar(id, pago, valor) {
  const r = await seguro(api.marcar({ conta_id: id, mes: estado.mes, pago, valor_pago: valor }));
  estado.pagamentos = estado.pagamentos.filter(p => p.conta_id !== id).concat(r.pagamento);
  desenharMes();
}
$('tabela-mes').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.dataset.marcar) marcar(Number(b.dataset.marcar), true).then(() => toast('Marcada como paga.', 'bom')).catch(() => {});
  if (b.dataset.desmarcar) marcar(Number(b.dataset.desmarcar), false).catch(() => {});
  if (b.dataset.editar) abrirConta(estado.contas.find(c => c.id === Number(b.dataset.editar)));
});
$('tabela-mes').addEventListener('change', ev => {
  const inp = ev.target.closest('.valor-pago');
  if (inp) marcar(Number(inp.dataset.id), true, inp.value).then(() => toast('Valor pago ajustado.')).catch(() => {});
});
$('mes-ant').addEventListener('click', () => { estado.mes = somarMeses(estado.mes, -1); carregarMes().catch(() => {}); });
$('mes-prox').addEventListener('click', () => { estado.mes = somarMeses(estado.mes, 1); carregarMes().catch(() => {}); });
$('mes-hoje').addEventListener('click', () => { estado.mes = mesDe(); carregarMes().catch(() => {}); });
$('so-pendentes').addEventListener('change', desenharMes);

/* ---------------- 5. aba Contas + janela ---------------- */
const NOME_REC = { mensal: 'Todo mês', parcelada: 'Parcelada', unica: 'Uma vez' };

function descreverRecorrencia(c) {
  if (c.recorrencia === 'parcelada') {
    const fim = somarMeses(c.mes_inicio, (c.parcelas || 1) - 1);
    return `${c.parcelas}x de ${R(contaNoMes(c, c.mes_inicio)?.valor)} · ${rotuloMes(c.mes_inicio)} a ${rotuloMes(fim)}`;
  }
  if (c.recorrencia === 'unica') return `Uma vez · ${rotuloMes(c.mes_inicio)}`;
  return `Todo mês desde ${rotuloMes(c.mes_inicio)}${c.mes_fim ? ` até ${rotuloMes(c.mes_fim)}` : ''}`;
}

function desenharContas() {
  const inativas = $('mostrar-inativas').checked;
  const lista = estado.contas.filter(c => inativas || c.ativa);
  $('tabela-contas').querySelector('tbody').innerHTML = lista.map(c => `
    <tr data-id="${c.id}" class="${c.ativa ? '' : 'inativa'} ${c.tipo === 'receita' ? 'linha-receita' : ''}">
      <td><b>${esc(c.nome)}</b>${c.tipo === 'receita' ? ' <span class="chip info">receita</span>' : ''}${c.ativa ? '' : ' <span class="chip neutro">inativa</span>'}</td>
      <td>${esc(c.categoria || '')}</td>
      <td class="num">${R(c.valor)}${c.recorrencia === 'parcelada' ? '<small class="cat">total</small>' : ''}</td>
      <td>${esc(descreverRecorrencia(c))}</td>
      <td class="mono">${c.dia_vencimento ? `dia ${c.dia_vencimento}` : '<span class="falta">preencher</span>'}</td>
      <td>${c.instituicao ? esc(c.instituicao) : '<span class="falta">preencher</span>'}</td>
      <td>${c.forma_pagamento ? esc(c.forma_pagamento) : '<span class="falta">preencher</span>'}</td>
      <td class="mudo">${esc(c.atualizado_por || '')}<small class="cat">${esc(c.atualizado_em || '')}</small></td>
    </tr>`).join('') || '<tr><td colspan="8" class="vazio">Nenhuma conta ainda.</td></tr>';
}
$('tabela-contas').addEventListener('click', ev => {
  const tr = ev.target.closest('tr[data-id]');
  if (tr) abrirConta(estado.contas.find(c => c.id === Number(tr.dataset.id)));
});
$('mostrar-inativas').addEventListener('change', desenharContas);
$('nova-conta').addEventListener('click', () => abrirConta(null));

let contaEmEdicao = null;
const formConta = $('form-conta');

function abrirConta(c) {
  contaEmEdicao = c;
  formConta.reset();
  erroForm(formConta);
  $('janela-titulo').textContent = c ? `Editar: ${c.nome}` : 'Nova conta';
  $('excluir-conta').hidden = !c;
  const v = c || { tipo: 'despesa', recorrencia: 'mensal', mes_inicio: estado.mes, ativa: true };
  for (const el of formConta.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') el.checked = v[el.name] !== false;
    else el.value = v[el.name] ?? '';
  }
  ajustarJanela();
  $('janela-conta').showModal();
}
function lerFormConta() {
  const d = Object.fromEntries(new FormData(formConta));
  d.ativa = formConta.elements.ativa.checked;
  return d;
}
function ajustarJanela() {
  const d = lerFormConta();
  formConta.querySelectorAll('[data-so]').forEach(el => { el.hidden = el.dataset.so !== d.recorrencia; });
  $('ajuda-valor').textContent = d.recorrencia === 'parcelada' ? 'Valor TOTAL (o app divide pelas parcelas).' : d.recorrencia === 'unica' ? 'Valor da única cobrança.' : 'Valor de cada mês.';
  let txt = '';
  if (d.recorrencia === 'parcelada' && Number(d.parcelas) > 0 && Number(d.valor) > 0 && d.mes_inicio) {
    const c = { ...d, valor: Number(d.valor), parcelas: Number(d.parcelas) };
    txt = descreverRecorrencia(c);
  }
  $('previa-parcela').textContent = txt;
}
formConta.addEventListener('input', ajustarJanela);
$('cancelar-conta').addEventListener('click', () => $('janela-conta').close());
formConta.addEventListener('submit', async ev => {
  ev.preventDefault();
  erroForm(formConta);
  try {
    const d = lerFormConta();
    const r = contaEmEdicao ? await api.salvarConta(contaEmEdicao.id, d) : await api.criarConta(d);
    estado.contas = contaEmEdicao ? estado.contas.map(c => (c.id === r.conta.id ? r.conta : c)) : [...estado.contas, r.conta];
    $('janela-conta').close();
    atualizarListas(); desenhar();
    toast('Conta salva.', 'bom');
  } catch (e) {
    if (e.status === 401) { $('janela-conta').close(); mostrarEntrar(); }
    erroForm(formConta, e.message);
  }
});
let confirmarExclusao = false;
$('excluir-conta').addEventListener('click', async () => {
  const b = $('excluir-conta');
  if (!confirmarExclusao) { // clique duplo de propósito: sem caixa de confirmação do navegador
    confirmarExclusao = true; b.textContent = 'Clique de novo para excluir';
    setTimeout(() => { confirmarExclusao = false; b.textContent = 'Excluir'; }, 4000);
    return;
  }
  confirmarExclusao = false; b.textContent = 'Excluir';
  try {
    await seguro(api.excluirConta(contaEmEdicao.id));
    estado.contas = estado.contas.filter(c => c.id !== contaEmEdicao.id);
    $('janela-conta').close(); desenhar(); toast('Conta excluída.');
  } catch { /* toast já mostrou */ }
});

/* ---------------- 6. Próximos meses ---------------- */
function desenharProjecao() {
  const linhas = projecao(estado.contas, mesDe(), 12);
  const maior = Math.max(1, ...linhas.map(l => l.despesas));
  $('tabela-projecao').querySelector('tbody').innerHTML = linhas.map(l => `
    <tr><td>${rotuloMes(l.ym)}</td>
      <td class="num${l.receitas ? '' : ' zero'}" data-r="Receitas">${l.receitas ? R(l.receitas) : '—'}</td>
      <td class="num" data-r="Fixas">${R(l.fixas)}</td>
      <td class="num${l.parceladas ? '' : ' zero'}" data-r="Parceladas">${l.parceladas ? R(l.parceladas) : '—'}</td>
      <td class="num${l.unicas ? '' : ' zero'}" data-r="Únicas">${l.unicas ? R(l.unicas) : '—'}</td>
      <td class="num" data-r="Despesas"><b>${R(l.despesas)}</b></td>
      <td class="num saldo ${l.receitas ? '' : 'zero'} ${l.receitas && l.saldo < 0 ? 'neg' : ''}" data-r="Saldo">${l.receitas ? R(l.saldo) : '—'}</td>
      <td class="barra-celula"><span class="barra" style="width:${Math.round(l.despesas / maior * 100)}%"></span></td></tr>`).join('');
}

/* ---------------- 7. Importar lista ---------------- */
$('imp-mes').value = mesDe();
$('imp-previa').addEventListener('click', () => {
  const mes = $('imp-mes').value || mesDe();
  const r = lerLista($('imp-texto').value, mes);
  estado.previa = { mes, contas: r.contas };
  const existentes = new Set(estado.contas.map(c => c.nome.toLowerCase()));
  const repetidas = r.contas.filter(c => existentes.has(c.nome.toLowerCase())).length;
  $('imp-resultado').innerHTML = !r.contas.length && !r.erros.length ? '' : `
    <div class="tabela-rolagem"><table class="tabela">
      <thead><tr><th>Conta</th><th>Categoria</th><th class="num">Valor</th><th>Recorrência</th><th>Em ${esc(rotuloMes(mes))}</th><th>Observação</th></tr></thead>
      <tbody>${r.contas.map(c => `<tr>
        <td><b>${esc(c.nome)}</b>${existentes.has(c.nome.toLowerCase()) ? ' <span class="chip atencao">já existe</span>' : ''}</td>
        <td>${esc(c.categoria)}</td><td class="num">${R(c.valor)}</td><td>${esc(descreverRecorrencia(c))}</td>
        <td>${c.pago ? '<span class="chip bom">já paga</span>' : '<span class="chip">a pagar</span>'}</td>
        <td class="mudo">${esc(c.observacao)}</td></tr>`).join('')}</tbody>
    </table></div>
    ${r.erros.length ? `<p class="aviso">Não entendi ${r.erros.length} linha(s): ${r.erros.map(e => `<code>${esc(e.texto)}</code>`).join(', ')}</p>` : ''}
    ${repetidas ? `<p class="aviso">${repetidas} conta(s) já existem com o mesmo nome e seriam duplicadas. Apague essas linhas se não quiser repetir.</p>` : ''}
    <p class="dica">Dia de vencimento, instituição e forma de pagamento você completa depois em <b>Contas</b>.
      ${r.contas.some(c => c.recorrencia === 'parcelada') ? 'Confira o número de parcelas: dá para mudar depois.' : ''}</p>
    ${r.contas.length ? `<button class="btn primario" type="button" id="imp-gravar">Gravar ${r.contas.length} conta(s)</button>` : ''}`;
});
$('imp-resultado').addEventListener('click', async ev => {
  if (ev.target.id !== 'imp-gravar' || !estado.previa) return;
  ev.target.disabled = true;
  try {
    const r = await seguro(api.importar(estado.previa.mes, estado.previa.contas));
    toast(`${r.criadas} conta(s) gravadas.`, 'bom');
    $('imp-texto').value = ''; $('imp-resultado').innerHTML = ''; estado.previa = null;
    estado.mes = $('imp-mes').value || mesDe();
    estado.aba = 'mes';
    await carregarTudo();
  } catch { ev.target.disabled = false; }
});

/* ---------------- 8. Bancos (MeuPluggy) ---------------- */
async function carregarBancos() {
  $('lanc-mes').textContent = rotuloMes(estado.mes);
  $('bancos-lista').innerHTML = '<p class="mudo">Carregando…</p>';
  const b = await seguro(api.bancos());
  $('bancos-passos').hidden = b.configurado && b.conexoes.length > 0;
  $('form-banco').hidden = !b.configurado;
  $('bancos-lista').innerHTML = !b.configurado
    ? '<p class="aviso">Open Finance ainda não configurado: faltam as variáveis da Pluggy (passo 3).</p>'
    : b.conexoes.map(c => `<article class="bloco">
        <h2>${esc(c.apelido || c.instituicao || 'Conexão')} <small class="mudo">${esc(c.instituicao || '')}</small></h2>
        ${c.erro ? `<p class="aviso">${esc(c.erro)}</p>` : `<p class="dica">Situação: ${esc(c.situacao || '')}${c.atualizado_em ? ` · atualizado ${esc(new Date(c.atualizado_em).toLocaleString('pt-BR'))}` : ''}</p>`}
        <table class="tabela"><tbody>${c.contas.map(a => `<tr><td>${esc(a.nome)}<small class="cat">${esc(a.tipo === 'CREDIT' ? 'cartão' : 'conta')} ${esc(a.numero || '')}</small></td>
          <td class="num">${a.tipo === 'CREDIT' ? `fatura ${R(a.saldo)}${a.disponivel != null ? `<small class="cat">disponível ${R(a.disponivel)}</small>` : ''}` : R(a.saldo)}</td></tr>`).join('')}</tbody></table>
        <button class="btn mini perigo" type="button" data-desligar="${esc(c.item_id)}">Desligar</button>
      </article>`).join('') || '<p class="mudo">Nenhum banco ligado ainda.</p>';
  if (!b.configurado || !b.conexoes.length) { $('lanc-lista').innerHTML = ''; return; }
  $('lanc-lista').innerHTML = '<p class="mudo">Buscando lançamentos…</p>';
  const l = await seguro(api.lancamentos(estado.mes));
  const itens = itensDoMes(estado.contas, estado.pagamentos, estado.mes);
  const sug = new Map(sugerirPagamentos(itens, l.lancamentos).map(s => [s.lancamento.id, s]));
  const nomeConta = id => estado.contas.find(c => c.id === id)?.nome || '';
  $('lanc-lista').innerHTML = l.lancamentos.length ? `<div class="tabela-rolagem"><table class="tabela" id="tabela-lanc">
    <thead><tr><th>Data</th><th>Descrição</th><th>Conta</th><th class="num">Valor</th><th>Parece pagar</th></tr></thead>
    <tbody>${l.lancamentos.map(t => { const s = sug.get(t.id); return `<tr class="${s ? 'linha-sugestao' : ''}">
      <td class="mono">${esc(t.data.split('-').reverse().slice(0, 2).join('/'))}</td>
      <td>${esc(t.descricao)}<small class="cat">${esc(t.categoria || '')}</small></td><td>${esc(t.conta)}</td>
      <td class="num ${t.tipo === 'DEBIT' ? 'neg' : ''}">${t.tipo === 'DEBIT' ? '−' : '+'}${R(t.valor)}</td>
      <td>${s ? `<b>${esc(nomeConta(s.contaId))}</b> <small class="cat">${esc(s.motivo)}</small>
        <button class="btn mini primario" type="button" data-pagar-conta="${s.contaId}" data-valor="${t.valor}" data-data="${esc(t.data)}">Marcar paga</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>`
    : '<p class="mudo">Nenhum lançamento neste mês.</p>';
}
$('bancos-atualizar').addEventListener('click', () => carregarBancos().catch(() => {}));
$('form-banco').addEventListener('submit', async ev => {
  ev.preventDefault();
  const d = new FormData(ev.currentTarget);
  try { await seguro(api.ligarBanco(d.get('item_id'), d.get('apelido'))); ev.currentTarget.reset(); toast('Banco ligado.', 'bom'); carregarBancos().catch(() => {}); }
  catch { /* toast já mostrou */ }
});
$('bancos-lista').addEventListener('click', async ev => {
  const b = ev.target.closest('[data-desligar]');
  if (!b) return;
  try { await seguro(api.desligarBanco(b.dataset.desligar)); toast('Conexão desligada.'); carregarBancos().catch(() => {}); } catch { /* */ }
});
$('lanc-lista').addEventListener('click', async ev => {
  const b = ev.target.closest('[data-pagar-conta]');
  if (!b) return;
  b.disabled = true;
  try {
    const r = await seguro(api.marcar({ conta_id: Number(b.dataset.pagarConta), mes: estado.mes, pago: true, valor_pago: b.dataset.valor, pago_em: b.dataset.data }));
    estado.pagamentos = estado.pagamentos.filter(p => p.conta_id !== r.pagamento.conta_id).concat(r.pagamento);
    toast('Conta marcada como paga.', 'bom'); carregarBancos().catch(() => {});
  } catch { b.disabled = false; }
});

/* ---------------- início ---------------- */
$('tema').addEventListener('change', e => salvarPref('tema', e.target.value));
$('fonte-menos').addEventListener('click', () => salvarPref('fonte', Math.max(1, lerPrefs().fonte - 1)));
$('fonte-mais').addEventListener('click', () => salvarPref('fonte', Math.min(15, lerPrefs().fonte + 1)));
aplicarPrefs();

/* App Android: o botão "voltar" do celular fecha a janela ou o menu, depois volta para Mês e,
   só então, sai do app. No navegador comum isto não faz nada. */
window.Capacitor?.Plugins?.App?.addListener?.('backButton', () => {
  const janela = $('janela-conta');
  if (janela.open) return janela.close();
  if ($('menu-topo').getAttribute('aria-expanded') === 'true') return abrirMenuTopo(false);
  if (!$('tela-app').hidden && estado.aba !== 'mes') { estado.aba = 'mes'; desenhar(); return; }
  window.Capacitor.Plugins.App.exitApp();
});

api.sessao().then(r => (r.usuario ? mostrarApp(r.usuario) : mostrarEntrar())).catch(() => mostrarEntrar());
