/**
 * ============================================================
 *  SISTEMA PRF — 16ª SPRF/CE  (modelo: padrão Painel da Frota)
 *
 *  Este arquivo é o SERVIDOR. Ele é o único que precisa ser
 *  colado no editor do Apps Script + Implantar → Nova versão.
 *  App/Login/Estilos/Scripts.html vêm do GitHub sozinhos.
 *
 *  O que trocar ao criar um sistema novo:
 *    1. CONFIG (título, planilha, abas, administradores)
 *    2. carregarDados() — o que o sistema mostra
 *    3. As ações do sistema (modelo: exemploAnotar)
 *  O resto (entrada, login, sessão, log, utilitários) é o
 *  padrão comum e não deve ser alterado em um sistema só.
 * ============================================================
 */

/** Versão deste arquivo — o versionar.sh mantém igual à da interface. */
const CODIGO_VERSAO = '1.0.0';

const CONFIG = {
  // ---- Identificação (aparece no login, no topo e na aba do navegador)
  TITULO:    'Patrimônio — 16ª SPRF/CE',
  NOME_CURTO: 'Patrimônio',
  SUBTITULO: '16ª Superintendência — Ceará',

  // ---- Base de dados do sistema (planilha na conta do painel ou compartilhada como Editor)
  ID_BASE:   'ID-DA-PLANILHA-DO-SISTEMA',
  ABA_DADOS: 'Dados',            // aba de exemplo lida por carregarDados (cabeçalho na linha 1)
  COL_CHAVE: 'ID',               // nome da coluna que identifica cada registro
  ABA_LOG:   'LogAcoes',

  // ---- Login (comum a todos os sistemas: planilha Efetivo SPRF-CE, aba SGP)
  ID_LOGIN:        '1hjw3_XM7qglPGBabhQeba8KGhK2p-MR1l9rtzVEGG_k',
  ABA_LOGIN:       'SGP',
  COL_LOGIN_MATR:  2,   // B  MATRÍCULA
  COL_LOGIN_NOME:  3,   // C  SERVIDOR
  COL_LOGIN_LOT:   6,   // F  LOTAÇÃO ATUAL
  COL_LOGIN_EMAIL: 7,   // G  E-MAIL
  ADMINS: ['marcelo.leitao@prf.gov.br'],
  SESSAO_SEG: 6 * 3600,

  CACHE_SEG: 300,       // cache dos dados no servidor (0 = sem cache)
  FUSO: 'America/Fortaleza'
};

/* ------------------------------------------------------------ */
/*  ENTRADA DO WEB APP (padrão — não alterar)                     */
/* ------------------------------------------------------------ */

/**
 * Origem do HTML:
 *   'github' — App/Login/Estilos/Scripts vêm do repositório a cada carregamento.
 *   'local'  — usa os arquivos deste projeto (reserva).
 * Troca sem editar código: propriedade de script HTML_ORIGEM = github | local.
 */
const HTML_ORIGEM_PADRAO = 'github';

function doGet() {
  let pagina = _arquivoHtml_('App');
  pagina = pagina.replace(/<\?=\s*titulo\s*\?>/g, CONFIG.TITULO);
  pagina = pagina.replace(/<\?!=\s*incluir\(\s*'([^']+)'\s*\);?\s*\?>/g, function (m, nome) { return _arquivoHtml_(nome); });
  pagina = pagina.replace(/\{\{NOME_CURTO\}\}/g, CONFIG.NOME_CURTO).replace(/\{\{SUBTITULO\}\}/g, CONFIG.SUBTITULO);
  let v = CODIGO_VERSAO;
  try {
    const t = _baixarDoGitHub_('VERSAO.txt');
    if (t && /^\d+\.\d+/.test(String(t).trim())) v = String(t).trim();
  } catch (e) { Logger.log('Versão da interface não lida: ' + e); }
  const origem = (PropertiesService.getScriptProperties().getProperty('HTML_ORIGEM') || HTML_ORIGEM_PADRAO) === 'github' ? 'GitHub' : 'projeto';
  pagina = pagina.replace(/\{\{VERSAO\}\}/g, 'v' + v + ' — ' + origem);
  return HtmlService.createHtmlOutput(pagina)
    .setTitle(CONFIG.TITULO)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function incluir(nome) { return _arquivoHtml_(nome); }

/**
 * Entrega o corpo do Scripts.html para o navegador injetar.
 * A página do Apps Script tem teto de tamanho (~170 KB); o JS vai à parte
 * para nunca chegar cortado.
 */
function obterScriptsJs() {
  const html = _arquivoHtml_('Scripts');
  const ini = html.indexOf('<script>');
  const fim = html.lastIndexOf('<\/script>');
  return (ini >= 0 && fim > ini) ? html.substring(ini + 8, fim) : html;
}

function _arquivoHtml_(nome) {
  const origem = PropertiesService.getScriptProperties().getProperty('HTML_ORIGEM') || HTML_ORIGEM_PADRAO;
  if (origem === 'github') {
    try {
      const texto = _baixarDoGitHub_(nome + '.html');
      if (texto !== null && texto.length > 50) return texto;
      Logger.log('HTML ' + nome + ' não encontrado no GitHub; usando arquivo local.');
    } catch (e) { Logger.log('GitHub indisponível para ' + nome + ' (' + e + '); usando arquivo local.'); }
  }
  return HtmlService.createHtmlOutputFromFile(nome).getContent();
}

/** Diz o que está sendo servido em cada arquivo — rode no editor. */
function diagnosticarHtml() {
  const origem = PropertiesService.getScriptProperties().getProperty('HTML_ORIGEM') || HTML_ORIGEM_PADRAO;
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN') || '';
  Logger.log('Repositório: ' + GITHUB.repo + ' | origem: ' + origem + ' | token: ' + (token ? 'presente' : 'AUSENTE (só funciona com repositório público)'));
  ['App', 'Login', 'Estilos', 'Scripts'].forEach(nome => {
    let doGitHub = null;
    try { doGitHub = _baixarDoGitHub_(nome + '.html'); } catch (e) { Logger.log(nome + ': GitHub falhou — ' + e); }
    Logger.log(nome + ': GitHub ' + (doGitHub === null ? 'INDISPONÍVEL' : doGitHub.length + ' caracteres'));
  });
}

/* ------------------------------------------------------------ */
/*  LOGIN / SESSÃO (padrão — não alterar)                         */
/* ------------------------------------------------------------ */

function login(email, matricula) {
  email = String(email || '').trim().toLowerCase();
  matricula = String(matricula || '').replace(/\D/g, '');
  if (!email || !matricula) return { ok: false, erro: 'Informe e-mail e matrícula.' };
  let usuarios;
  try { usuarios = _lerUsuarios_(); }
  catch (e) { return { ok: false, erro: 'Não foi possível ler a base de acesso (SGP): ' + e.message }; }
  email = _limparEmail_(email);
  const u = usuarios.find(x => x.email === email);
  if (!u) return { ok: false, erro: 'E-mail não encontrado na base SGP.' };
  if (u.matricula !== matricula) return { ok: false, erro: 'Matrícula não confere com o e-mail informado.' };
  const token = Utilities.getUuid();
  const sessao = { email: email, nome: u.nome, lotacao: u.lotacao, admin: CONFIG.ADMINS.indexOf(email) >= 0, criadoEm: Date.now() };
  CacheService.getScriptCache().put('sessao_' + token, JSON.stringify(sessao), CONFIG.SESSAO_SEG);
  return { ok: true, token: token, usuario: { email: email, nome: u.nome, lotacao: u.lotacao, admin: sessao.admin } };
}

function sair(token) {
  if (token) CacheService.getScriptCache().remove('sessao_' + token);
  return { ok: true };
}

function _sessao_(token) {
  if (!token) return null;
  const s = CacheService.getScriptCache().get('sessao_' + token);
  if (!s) return null;
  CacheService.getScriptCache().put('sessao_' + token, s, CONFIG.SESSAO_SEG);   // renova a validade
  return JSON.parse(s);
}

/** Ações que gravam: só administrador. Uso: const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao; */
function _prepararAcao_(token) {
  const sessao = _sessao_(token);
  if (!sessao) return { erroPadrao: { expirado: true } };
  if (!sessao.admin) return { erroPadrao: { ok: false, erro: 'Somente o administrador executa esta ação.' } };
  return { sessao: sessao, ss: SpreadsheetApp.openById(CONFIG.ID_BASE) };
}

function _lerUsuarios_() {
  const cache = CacheService.getScriptCache();
  const guardado = cache.get('usuarios_sgp');
  if (guardado) return JSON.parse(guardado);
  const aba = SpreadsheetApp.openById(CONFIG.ID_LOGIN).getSheetByName(CONFIG.ABA_LOGIN);
  if (!aba) throw new Error('aba "' + CONFIG.ABA_LOGIN + '" não encontrada');
  const nCols = Math.max(CONFIG.COL_LOGIN_EMAIL, CONFIG.COL_LOGIN_MATR, CONFIG.COL_LOGIN_NOME, CONFIG.COL_LOGIN_LOT);
  const saida = [];
  aba.getRange(1, 1, aba.getLastRow(), nCols).getValues().forEach(l => {
    const email = _limparEmail_(l[CONFIG.COL_LOGIN_EMAIL - 1]);
    const matr = String(l[CONFIG.COL_LOGIN_MATR - 1] || '').replace(/\.0$/, '').replace(/\D/g, '');
    if (email.indexOf('@') > 0 && matr) saida.push({ email: email, matricula: matr, nome: String(l[CONFIG.COL_LOGIN_NOME - 1] || '').trim(), lotacao: String(l[CONFIG.COL_LOGIN_LOT - 1] || '').trim() });
  });
  try { const j = JSON.stringify(saida); if (j.length < 95000) cache.put('usuarios_sgp', j, 600); } catch (e) {}
  return saida;
}

/** Remove espaços e restos de colagem; aceita "@prf.gov.b" (erro de digitação na SGP). */
function _limparEmail_(v) {
  let e = String(v || '').trim().toLowerCase().replace(/[^a-z0-9.@_\-]/g, '');
  if (/@prf\.gov\.b$/.test(e)) e += 'r';
  return e;
}

/** Confere a leitura da SGP — rode no editor. */
function diagnosticarLogin() {
  const u = _lerUsuarios_();
  Logger.log('Usuários lidos da SGP: ' + u.length);
  CONFIG.ADMINS.forEach(a => Logger.log('Administrador ' + a + ': ' + (u.some(x => x.email === a) ? 'encontrado' : 'NÃO ENCONTRADO na SGP')));
}

/* ------------------------------------------------------------ */
/*  REGISTRO DE AÇÕES (padrão)                                    */
/* ------------------------------------------------------------ */

function _abaLog_(ss) {
  let aba = ss.getSheetByName(CONFIG.ABA_LOG);
  if (!aba) {
    aba = ss.insertSheet(CONFIG.ABA_LOG);
    aba.appendRow(['Data/Hora', 'Usuário', 'Ação', 'Chave', 'Resultado', 'Detalhe']);
    aba.setFrozenRows(1);
  }
  return aba;
}

function _logAcao_(ss, email, acao, chave, resultado, detalhe) {
  try {
    _abaLog_(ss).appendRow([Utilities.formatDate(new Date(), CONFIG.FUSO, 'dd/MM/yyyy HH:mm:ss'), email, acao, chave, resultado, String(detalhe || '').substring(0, 900)]);
  } catch (e) { Logger.log('Log não gravado: ' + e); }
}

function obterLogAcoes(token, quantidade) {
  const sessao = _sessao_(token);
  if (!sessao) return { expirado: true };
  if (!sessao.admin) return { ok: false, erro: 'Somente administrador.' };
  try {
    const aba = _abaLog_(SpreadsheetApp.openById(CONFIG.ID_BASE));
    const n = Math.min(quantidade || 100, 500), total = aba.getLastRow();
    if (total < 2) return { ok: true, linhas: [] };
    const ini = Math.max(2, total - n + 1);
    const linhas = aba.getRange(ini, 1, total - ini + 1, 6).getValues()
      .map(l => ({ quando: _dataTxt_(l[0]), quem: String(l[1]), acao: String(l[2]), chave: String(l[3]), resultado: String(l[4]), detalhe: String(l[5]) }))
      .reverse();
    return { ok: true, linhas: linhas };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
}

/* ------------------------------------------------------------ */
/*  DADOS DO SISTEMA (← aqui começa o que é próprio de cada um)    */
/* ------------------------------------------------------------ */

/**
 * Carga inicial: o navegador chama uma vez após o login (e no ⟳).
 * Lê a aba de dados PELO NOME DAS COLUNAS e devolve tudo o que a tela precisa.
 * Dados restritos: só incluir no retorno se sessao.admin.
 */
function carregarDados(token, forcar) {
  const sessao = _sessao_(token);
  if (!sessao) return { expirado: true };
  try {
    const chave = 'dados_v1';
    const cache = CacheService.getScriptCache();
    let payload = null;
    if (!forcar && CONFIG.CACHE_SEG > 0) { const c = cache.get(chave); if (c) { payload = JSON.parse(c); payload.meta.doCache = true; } }
    if (!payload) {
      const ss = SpreadsheetApp.openById(CONFIG.ID_BASE);
      const tab = _lerAba_(ss, CONFIG.ABA_DADOS);
      payload = {
        meta: { atualizadoEm: Utilities.formatDate(new Date(), CONFIG.FUSO, 'dd/MM/yyyy HH:mm'), versaoCodigo: CODIGO_VERSAO, doCache: false },
        colunas: tab.colunas,
        registros: tab.registros
      };
      try { const j = JSON.stringify(payload); if (CONFIG.CACHE_SEG > 0 && j.length < 95000) cache.put(chave, j, CONFIG.CACHE_SEG); } catch (e) {}
    }
    payload.usuario = { email: sessao.email, nome: sessao.nome, lotacao: sessao.lotacao, admin: sessao.admin };
    return payload;
  } catch (e) { return { erro: String(e.message || e) }; }
}

/**
 * MODELO DE AÇÃO QUE GRAVA: acrescenta uma anotação ao registro.
 * Padrão: _prepararAcao_ → validar → gravar → _logAcao_ → {ok, ...}.
 */
function exemploAnotar(token, chave, texto) {
  const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao;
  try {
    chave = String(chave || '').trim(); texto = String(texto || '').trim();
    if (!chave || !texto) return { ok: false, erro: 'Informe o registro e o texto.' };
    const aba = p.ss.getSheetByName(CONFIG.ABA_DADOS);
    if (!aba) return { ok: false, erro: 'Aba ' + CONFIG.ABA_DADOS + ' não encontrada.' };
    const cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0].map(_normCab_);
    const iChave = cab.indexOf(_normCab_(CONFIG.COL_CHAVE)), iObs = cab.indexOf(_normCab_('Anotações'));
    if (iChave < 0) return { ok: false, erro: 'Coluna "' + CONFIG.COL_CHAVE + '" não encontrada.' };
    if (iObs < 0) return { ok: false, erro: 'Coluna "Anotações" não encontrada.' };
    const chaves = aba.getRange(2, iChave + 1, Math.max(1, aba.getLastRow() - 1), 1).getValues().map(l => String(l[0]).trim());
    const pos = chaves.indexOf(chave);
    if (pos < 0) return { ok: false, erro: 'Registro ' + chave + ' não encontrado.' };
    const celula = aba.getRange(pos + 2, iObs + 1);
    if (celula.getFormula()) return { ok: false, erro: 'A coluna Anotações tem fórmula nesta linha.' };
    const linha = Utilities.formatDate(new Date(), CONFIG.FUSO, 'dd/MM/yyyy HH:mm') + ' • ' + p.sessao.email + ': ' + texto;
    const atual = String(celula.getValue() || '');
    celula.setValue(atual ? atual + '\n' + linha : linha);
    CacheService.getScriptCache().remove('dados_v1');
    _logAcao_(p.ss, p.sessao.email, 'Anotar', chave, 'OK', texto);
    return { ok: true, anotacoes: celula.getValue() };
  } catch (e) {
    _logAcao_(p.ss, p.sessao.email, 'Anotar', chave, 'ERRO', String(e.message || e));
    return { ok: false, erro: String(e.message || e) };
  }
}

/* ------------------------------------------------------------ */
/*  UTILITÁRIOS (padrão — iguais aos do Painel da Frota)          */
/* ------------------------------------------------------------ */

/** Lê uma aba como lista de objetos, pelo cabeçalho da linha 1. */
function _lerAba_(ss, nome) {
  const aba = ss.getSheetByName(nome);
  if (!aba) throw new Error('Aba "' + nome + '" não encontrada na planilha.');
  const n = aba.getLastRow(), m = aba.getLastColumn();
  if (n < 1 || m < 1) return { colunas: [], registros: [] };
  const valores = aba.getRange(1, 1, n, m).getValues();
  const cab = valores[0].map(v => String(v || '').trim());
  let ultima = cab.length; while (ultima > 0 && !cab[ultima - 1]) ultima--;
  const colunas = cab.slice(0, ultima);
  const registros = [];
  for (let i = 1; i < valores.length; i++) {
    const l = valores[i];
    if (!l.slice(0, ultima).some(v => v !== '' && v !== null)) continue;
    const o = {};
    colunas.forEach((c, j) => { if (c) o[c] = _txt_(l[j]); });
    registros.push(o);
  }
  return { colunas: colunas.filter(c => c), registros: registros };
}

function _normCab_(s) {
  return String(s || '').trim().toUpperCase().replace(/[|_\t]/g, ' ')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
}
function _txt_(v) { if (v === null || v === undefined) return ''; if (v instanceof Date) return _dataTxt_(v); return String(v).trim(); }
/** Números em formato brasileiro ("1.234,56", "R$ 5,49") ou já numéricos. */
function _num_(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return isNaN(v) ? null : v;
  let s = String(v).trim().replace(/R\$\s?/, '').replace(/\s/g, '');
  if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}
function _dataTxt_(v) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, CONFIG.FUSO, 'dd/MM/yyyy HH:mm').replace(' 00:00', '');
  return v === null || v === undefined ? '' : String(v).trim();
}
/** "dd/MM/yyyy[ HH:mm]" | Date | serial → "yyyy-MM-dd" */
function _diaISO_(v) {
  if (v instanceof Date) return isNaN(v) ? '' : v.getFullYear() + '-' + ('0' + (v.getMonth() + 1)).slice(-2) + '-' + ('0' + v.getDate()).slice(-2);
  if (typeof v === 'number' && v > 20000 && v < 80000) return Utilities.formatDate(new Date(Math.round((v - 25569) * 86400 * 1000)), 'GMT', 'yyyy-MM-dd');
  const m = String(v || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  const i = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return i ? i[0] : '';
}
function _brDia_(iso) { return iso ? iso.substring(8, 10) + '/' + iso.substring(5, 7) + '/' + iso.substring(0, 4) : ''; }
function _esc_(t) { return String(t === null || t === undefined ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function _decBR_(n) { return (Math.round((n || 0) * 100) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function _moedaBR_(n) { return 'R$ ' + _decBR_(n); }
function _letraColuna_(n) {
  let s = '';
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

/**
 * Chamada externa com conferência de status e nova tentativa em 429/5xx.
 * Devolve o HTTPResponse com código 200; lança erro claro caso contrário.
 */
function _buscarUrl_(url, opcoes, tentativas) {
  opcoes = Object.assign({ muteHttpExceptions: true }, opcoes || {});
  tentativas = tentativas || 4;
  for (let i = 0; i < tentativas; i++) {
    const r = UrlFetchApp.fetch(url, opcoes);
    const c = r.getResponseCode();
    if (c === 200) return r;
    if ((c === 429 || c >= 500) && i < tentativas - 1) { Utilities.sleep(Math.min(30000, 1000 * Math.pow(2, i + 1))); continue; }
    throw new Error('HTTP ' + c + ' em ' + url.substring(0, 80) + ': ' + r.getContentText().substring(0, 200));
  }
}
