/**
 * ============================================================
 *  PATRIMÔNIO — 16ª SPRF/CE  (padrão Sistemas PRF / Painel da Frota)
 *
 *  Este arquivo é o SERVIDOR. Ele é o único que precisa ser
 *  colado no editor do Apps Script + Implantar → Nova versão.
 *  App/Login/Estilos/Scripts.html vêm do GitHub sozinhos.
 *
 *  Primeira vez: rode instalarPatrimonio() no editor. Ela cria a
 *  pasta "App Patrimônio" e a planilha base, e guarda os IDs nas
 *  Propriedades do script (ID_BASE, ID_PASTA).
 *
 *  Fonte dos dados: 3 relatórios do SIPAC, importados pela aba
 *  "Atualizar" do próprio sistema (administrador):
 *    1. Consulta Geral de Bens (Planilha .csv)  → aba Bens
 *    2. Localidades (Planilha .xls)             → aba Localidades
 *    3. Hierarquia Orçamentária de Unidades     → aba Unidades
 * ============================================================
 */

/** Versão deste arquivo — o versionar.sh mantém igual à da interface. */
const CODIGO_VERSAO = '1.5.0';

const _PROPS_ = PropertiesService.getScriptProperties();

const CONFIG = {
  // ---- Identificação (aparece no login, no topo e na aba do navegador)
  TITULO:    'Patrimônio — 16ª SPRF/CE',
  NOME_CURTO: 'Patrimônio',
  SUBTITULO: '16ª Superintendência — Ceará',

  // ---- Base de dados (criada por instalarPatrimonio(); IDs nas Propriedades do script)
  ID_BASE:  _PROPS_.getProperty('ID_BASE') || '',
  ID_PASTA: _PROPS_.getProperty('ID_PASTA') || '',
  NOME_PASTA: 'App Patrimônio',
  NOME_BASE:  'Patrimônio 16ª SPRF - Base de Dados',
  NOME_CACHE: 'cache_bens_patrimonio.json',

  ABA_BENS: 'Bens',
  ABA_UNID: 'Unidades',
  ABA_LOC: 'Localidades',
  ABA_GRUPOS: 'Grupos',
  ABA_CFG_UNID: 'ConfigUnidades',
  ABA_CFG_LOC: 'ConfigLocalidades',
  ABA_IMP: 'Importacoes',
  ABA_HIST: 'Historico',
  ABA_LOG: 'LogAcoes',
  ABA_INV: 'Inventario',
  ABA_INV_LOC: 'InventarioLocais',
  NOME_PASTA_FOTOS: 'Fotos do inventário',

  LOTE_MAX: 2500,          // linhas por chamada na importação (cada chamada fica em poucos segundos)

  // ---- Acesso: só quem o administrador cadastrar em Configurações › Usuários,
  //      e somente e-mail funcional da PRF. Não depende de planilha de terceiros (SGP).
  DOMINIO_EMAIL: 'prf.gov.br',
  ADMINS: ['marcelo.leitao@prf.gov.br'],   // sempre administrador (garante o acesso inicial)
  SESSAO_SEG: 2 * 3600,        // sessão cai após 2 h sem uso
  SESSAO_MAX_SEG: 12 * 3600,   // e, de qualquer forma, 12 h depois do login
  // Login amarrado à conta Google aberta no navegador (o e-mail do login tem de ser o da conta).
  // Desligar só em emergência: Propriedade do script EXIGIR_CONTA_GOOGLE = nao.
  EXIGIR_CONTA: (_PROPS_.getProperty('EXIGIR_CONTA_GOOGLE') || 'sim').toLowerCase() !== 'nao',
  EMISSOR_TOTP: 'Patrimônio 16ª SPRF',

  // ---- Usuários (acesso por convite + senha própria)
  ABA_USUARIOS: 'Usuarios',
  URL_APP: 'https://script.google.com/a/macros/prf.gov.br/s/AKfycbwxpZnJI7AdUeNHT5Ir3_3_Od83OlkxOlUBDs8MMZtBcctSVm8OEAOol-31WbM6yHxb/exec',
  CONVITE_HORAS: 72,          // validade do link de convite
  REDEFINIR_MIN: 60,          // validade do link de "esqueci minha senha"
  TENTATIVAS_MAX: 5,          // erros de senha seguidos até travar
  TRAVA_MIN: 15,              // minutos de trava
  SENHA_MIN: 8,
  // E-mail de convite/nova senha sai pelo GmailApp (caixa de quem implantou — mesma rota do Gmail web,
  // autenticada). O MailApp é recusado pelo DMARC do prf.gov.br. Para desligar o envio:
  // Propriedade do script ENVIAR_EMAIL = nao (o link continua aparecendo para o administrador).
  ENVIAR_EMAIL: (_PROPS_.getProperty('ENVIAR_EMAIL') || 'sim').toLowerCase() !== 'nao',

  CACHE_SEG: 300,
  FUSO: 'America/Fortaleza'
};

/** Colunas da aba Bens (ordem fixa; o navegador monta as linhas nesta ordem). */
const COLS_BENS = ['Tombamento', 'Bem de Terceiro', 'Denominação', 'Código Material', 'Grupo', 'Marca', 'Modelo', 'Nº de Série',
  'Estado', 'Status', 'UG Tombamento', 'Unidade Responsável', 'Localidade Código', 'Localidade', 'Responsável Localidade',
  'Detentor', 'Lotação Detentor', 'Data Tombamento', 'Data Garantia', 'Valor Entrada', 'Valor', 'Nota Fiscal', 'Empenho',
  'Termo', 'Fornecedor', 'Finalidade', 'Depreciável', 'Vida Útil', 'Observação', 'Descritores', 'Atualizado Em'];
const COLS_UNID = ['Código', 'Unidade', 'Responsável', 'Hierarquia'];
const COLS_LOC = ['Código', 'Localidade', 'Unidade Responsável', 'Código Unidade', 'Responsável', 'Matrícula', 'Início Vigência', 'Término Vigência'];
const COLS_GRUPOS = ['Código', 'Grupo'];
const COLS_CFG_UNID = ['Unidade', 'Código', 'Exibir', 'Unidade Mãe', 'Observação', 'Alterado Em', 'Alterado Por'];
const COLS_CFG_LOC = ['Código', 'Localidade', 'Exibir', 'Localidade Mãe', 'Unidade', 'Observação', 'Alterado Em', 'Alterado Por'];
const COLS_IMP = ['Data/Hora', 'Usuário', 'Tipo', 'Arquivo', 'Linhas', 'Novos', 'Saíram', 'Alterados', 'Situação', 'Detalhe'];
const COLS_HIST = ['Data Importação', 'Tombamento', 'Campo', 'Antes', 'Depois'];
const COLS_USU = ['E-mail', 'Nome', 'Lotação', 'Perfil', 'Situação', 'Senha', 'Sal', 'Link (hash)', 'Link Tipo', 'Link Expira',
  'Convidado Em', 'Convidado Por', 'Último Acesso', 'Tentativas', 'Travado Até',
  'Autenticador', 'Autenticador Ativo', 'Autenticador Último Passo'];   // colunas novas só no fim
const PERFIS = ['Operador', 'Administrador'];
const COLS_LOG = ['Data/Hora', 'Usuário', 'Ação', 'Chave', 'Resultado', 'Detalhe', 'Conta Google'];
/** Inventário: uma linha por coleta (constatação). A ordem é a mesma que o navegador envia. Colunas novas só no fim. */
const COLS_INV = ['Inventário', 'Campanha', 'Missão ID', 'Constatação ID', 'Tombamento', 'Denominação (coleta)', 'Especial',
  'Localidade SIPAC (coleta)', 'Localidade esperada', 'Localidade encontrada', 'Estado observado', 'Observação', 'Precisa etiqueta',
  'Autor', 'Data', 'Qtd fotos', 'Foto ID', 'Patrimônio antigo', 'Importado em', 'Importado por'];
/** Correspondência entre o nome do local no aplicativo do inventário e a(s) localidade(s) do SIPAC (códigos separados por ;). */
const COLS_INV_LOC = ['Local no inventário', 'Localidade SIPAC', 'Origem', 'Confiança', 'Observação', 'Alterado em', 'Alterado por'];

/** Grupos de material (4 primeiros dígitos do Código Material) — tirados do Inventário do SIPAC. */
const GRUPOS_PADRAO = [
  ['3993', 'AQUISIÇÃO DE SOFTWARE'], ['5202', 'AERONAVES'], ['5204', 'APARELHOS DE MEDICAO E ORIENTACAO'],
  ['5206', 'APARELHOS E EQUIPAMENTOS DE COMUNICACAO'], ['5208', 'APARELHOS, EQUIP. E UTENS. MED., ODONT., LABOR. E HOSP.'],
  ['5210', 'APARELHOS E EQUIP. PARA ESPORTES E DIVERSOES'], ['5212', 'APARELHOS E UTENSILIOS DOMESTICOS'], ['5214', 'ARMAMENTOS'],
  ['5222', 'EQUIPAMENTOS DE MANOBRAS E PATRULHAMENTO'], ['5224', 'EQUIPAMENTO DE PROTECAO, SEGURANCA E SOCORRO'],
  ['5228', 'MAQUINAS E EQUIPAM. DE NATUREZA INDUSTRIAL'], ['5230', 'MAQUINAS E EQUIPAMENTOS ENERGETICOS'],
  ['5232', 'MAQUINAS E EQUIPAMENTOS GRAFICOS'], ['5233', 'EQUIPAMENTOS PARA AUDIO, VIDEO E FOTO'],
  ['5234', 'MAQUINAS, UTENSILIOS E EQUIPAMENTOS DIVERSOS'], ['5235', 'EQUIPAMENTOS DE PROCESSAMENTOS DE DADOS'],
  ['5236', 'MAQUINAS, INSTALACOES E UTENS. DE ESCRITORIO'], ['5238', 'MAQUINAS, FERRAMENTAS E UTENSILIOS DE OFICINA'],
  ['5239', 'EQUIPAMENTOS HIDRAULICOS E ELETRICOS'], ['5240', 'MAQ. EQUIP. UTENSILIOS AGRIC./AGROP. E RODOVIARIOS'],
  ['5242', 'MOBILIARIO EM GERAL'], ['5246', 'SEMOVENTES E EQUIPAMENTOS DE MONTARIA'], ['5248', 'VEICULOS DIVERSOS'],
  ['5251', 'PECAS NAO INCORPORAVEIS A IMOVEIS'], ['5252', 'VEICULOS DE TRACAO MECANICA'],
  ['5254', 'EQUIPAMENTOS, PECAS E ASSESSORIOS AERONAUTICOS'], ['5287', 'MATERIAL DE CONSUMO DE USO DURADOURO']
];

/* ------------------------------------------------------------ */
/*  ENTRADA DO WEB APP (padrão — não alterar)                     */
/* ------------------------------------------------------------ */

/**
 * Origem do HTML:
 *   'github' — App/Login/Estilos/Scripts vêm do repositório a cada carregamento.
 *   'local'  — usa os arquivos deste projeto (reserva).
 * Troca sem editar código: propriedade de script HTML_ORIGEM = github | local.
 */
const HTML_ORIGEM_PADRAO = 'local';   // v1.4.0: telas ficam no projeto (mais seguro); o GitHub é só histórico

function doGet() {
  let pagina = _arquivoHtml_('App');
  pagina = pagina.replace(/<\?=\s*titulo\s*\?>/g, CONFIG.TITULO);
  pagina = pagina.replace(/<\?!=\s*incluir\(\s*'([^']+)'\s*\);?\s*\?>/g, function (m, nome) { return _arquivoHtml_(nome); });
  pagina = pagina.replace(/\{\{NOME_CURTO\}\}/g, CONFIG.NOME_CURTO).replace(/\{\{SUBTITULO\}\}/g, CONFIG.SUBTITULO);
  let v = CODIGO_VERSAO;
  const origemGithub = (PropertiesService.getScriptProperties().getProperty('HTML_ORIGEM') || HTML_ORIGEM_PADRAO) === 'github';
  if (origemGithub) {
    try {
      const t = _baixarDoGitHub_('VERSAO.txt');
      if (t && /^\d+\.\d+/.test(String(t).trim())) v = String(t).trim();
    } catch (e) { Logger.log('Versão da interface não lida: ' + e); }
  }
  const origem = origemGithub ? 'GitHub' : 'projeto';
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
  return HtmlService.createTemplateFromFile(nome).getRawContent();   // conteúdo bruto (getContent() devolve escapado)
}

/** Diz o que está sendo servido em cada arquivo — rode no editor. */
function diagnosticarHtml() {
  _soDono_('diagnosticarHtml');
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

/* Acesso: só quem foi convidado pelo administrador (aba Usuarios) e criou a própria senha.
   A senha é guardada como HMAC-SHA256 repetido (sal por usuário + chave secreta nas Propriedades). */

function login(email, senha) {
  email = _limparEmail_(email);
  senha = String(senha || '');
  if (!email || !senha) return { ok: false, erro: 'Informe e-mail e senha.' };
  let lock, U;
  try {
    const conta = _conferirConta_(email);
    if (conta.erro) { _registrar_(email, 'Login recusado', email, 'NEGADO', 'conta Google diferente do e-mail digitado'); return { ok: false, erro: conta.erro }; }
    lock = _travar_();
    U = _usuarios_(); const u = U.porEmail[email];
    const negar = { ok: false, erro: 'E-mail ou senha incorretos.' };
    if (!u || !u.senha) {
      _logAcao_(U.ss, email, 'Login recusado', email, 'NEGADO', u ? 'cadastro não concluído' : 'e-mail sem cadastro');
      return u && u.situacao === 'Convidado' ? { ok: false, erro: 'Seu cadastro ainda não foi concluído: use o link do convite enviado ao seu e-mail.' } : negar;
    }
    const barreira = _barreira_(U, u); if (barreira) return barreira;
    if (_hashSenha_(senha, u.sal) !== u.senha) return _errou_(U, u, 'senha', negar);
    return _proximaEtapa_(U, u);   // senha certa: falta o código do autenticador
  } catch (e) { return { ok: false, erro: 'Não foi possível entrar: ' + (e.message || e) }; }
  finally { if (lock) lock.releaseLock(); }
}

/** Bloqueado, travado ou e-mail fora do domínio da PRF: devolve a recusa; senão null. */
function _barreira_(U, u) {
  if (u.situacao === 'Bloqueado') { _logAcao_(U.ss, u.email, 'Login recusado', u.email, 'NEGADO', 'usuário bloqueado'); return { ok: false, erro: 'Acesso bloqueado. Fale com o administrador do sistema.' }; }
  const agora = Date.now(), travado = Number(u.travadoAte) || 0;
  if (travado > agora) return { ok: false, erro: 'Muitas tentativas erradas. Tente de novo em ' + Math.ceil((travado - agora) / 60000) + ' min ou use "Esqueci minha senha".' };
  if (!_emailPrf_(u.email)) { _logAcao_(U.ss, u.email, 'Login recusado', u.email, 'NEGADO', 'e-mail fora do domínio ' + CONFIG.DOMINIO_EMAIL); return { ok: false, erro: 'Acesso somente com e-mail @' + CONFIG.DOMINIO_EMAIL + '. Fale com o administrador do sistema.' }; }
  return null;
}

/** Conta um erro (senha ou código) e trava após CONFIG.TENTATIVAS_MAX seguidos. */
function _errou_(U, u, oque, resposta) {
  const agora = Date.now(), n = (Number(u.tentativas) || 0) + 1, trava = n >= CONFIG.TENTATIVAS_MAX;
  _gravarUsuario_(U, u, { 'Tentativas': trava ? 0 : n, 'Travado Até': trava ? String(agora + CONFIG.TRAVA_MIN * 60000) : '' });
  _logAcao_(U.ss, u.email, trava ? 'Login travado' : 'Login falhou', u.email, trava ? 'TRAVA' : 'ERRO', oque + ' incorreto(a) — tentativa ' + n);
  if (trava) return { ok: false, erro: 'Muitas tentativas erradas. Acesso travado por ' + CONFIG.TRAVA_MIN + ' min.' };
  return resposta;
}

/** Depois da senha certa: pede o código (autenticador ativo) ou o cadastro do autenticador. */
function _proximaEtapa_(U, u) {
  const id = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  const pend = { email: u.email, criado: Date.now(), tent: 0 };
  let resp;
  if (u.totpAtivo === 'SIM' && u.totp) {
    pend.etapa = 'totp';
    resp = { ok: true, etapa: 'totp', pendente: id };
  } else {
    const seg = _novoSegredoTotp_();
    pend.etapa = 'ativar'; pend.seg = _cifraTotp_(seg, u.email);
    const b32 = _b32enc_(seg), rotulo = CONFIG.EMISSOR_TOTP + ':' + u.email;
    resp = { ok: true, etapa: 'ativar', pendente: id, chave: b32.replace(/(.{4})/g, '$1 ').trim(),
      uri: 'otpauth://totp/' + encodeURIComponent(rotulo) + '?secret=' + b32 + '&issuer=' + encodeURIComponent(CONFIG.EMISSOR_TOTP) + '&algorithm=SHA1&digits=6&period=30' };
  }
  CacheService.getScriptCache().put('pend_' + id, JSON.stringify(pend), 600);   // 10 min para digitar o código
  return resp;
}

/** 2ª etapa do login: confere o código de 6 dígitos (e, no 1º acesso, grava o autenticador). */
function confirmarCodigo(pendente, codigo) {
  codigo = String(codigo || '').replace(/\D/g, '');
  if (codigo.length !== 6) return { ok: false, erro: 'Digite os 6 números do aplicativo autenticador.' };
  const cache = CacheService.getScriptCache(), chave = 'pend_' + String(pendente || '').replace(/[^a-f0-9]/gi, '');
  let lock;
  try {
    const bruto = cache.get(chave);
    if (!bruto) return { ok: false, erro: 'Essa etapa expirou. Entre de novo com e-mail e senha.', recomecar: true };
    const pend = JSON.parse(bruto);
    const conta = _conferirConta_(pend.email);
    if (conta.erro) { _registrar_(pend.email, 'Login recusado', pend.email, 'NEGADO', 'código enviado de outra conta Google'); return { ok: false, erro: conta.erro, recomecar: true }; }
    lock = _travar_();
    const U = _usuarios_(), u = U.porEmail[pend.email];
    if (!u) { cache.remove(chave); return { ok: false, erro: 'Usuário não encontrado.', recomecar: true }; }
    const barreira = _barreira_(U, u); if (barreira) { cache.remove(chave); barreira.recomecar = true; return barreira; }
    const ativar = pend.etapa === 'ativar';
    const seg = _decifraTotp_(ativar ? pend.seg : u.totp, u.email);
    const passo = _verificaTotp_(seg, codigo, ativar ? -1 : (Number(u.totpPasso) || -1));
    if (passo < 0) {
      pend.tent = (pend.tent || 0) + 1;
      if (pend.tent >= CONFIG.TENTATIVAS_MAX) cache.remove(chave); else cache.put(chave, JSON.stringify(pend), 600);
      const r = _errou_(U, u, 'código do autenticador', { ok: false, erro: 'Código incorreto. Confira se é o "' + CONFIG.EMISSOR_TOTP + '" no aplicativo e se o relógio do celular está certo.' });
      if (pend.tent >= CONFIG.TENTATIVAS_MAX) r.recomecar = true;
      return r;
    }
    const campos = { 'Tentativas': 0, 'Travado Até': '', 'Último Acesso': _agoraTxt_(), 'Autenticador Último Passo': String(passo) };
    if (ativar) { campos['Autenticador'] = pend.seg; campos['Autenticador Ativo'] = 'SIM'; }
    _gravarUsuario_(U, u, campos);
    cache.remove(chave);
    _logAcao_(U.ss, u.email, ativar ? 'Autenticador ativado' : 'Login', u.email, 'OK', ativar ? 'cadastro do autenticador concluído' : '');
    return _abrirSessao_(u);
  } catch (e) { return { ok: false, erro: 'Não foi possível confirmar: ' + (e.message || e) }; }
  finally { if (lock) lock.releaseLock(); }
}

function sair(token) {
  if (token) {
    const cache = CacheService.getScriptCache(), s = cache.get('sessao_' + token);
    if (s) { try { _registrar_(JSON.parse(s).email, 'Saiu', '', 'OK', 'botão sair'); } catch (e) {} }
    cache.remove('sessao_' + token);
  }
  return { ok: true };
}

function _abrirSessao_(u) {
  const token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '');
  const admin = u.perfil === 'Administrador' || CONFIG.ADMINS.indexOf(u.email) >= 0;
  const sessao = { email: u.email, nome: u.nome, lotacao: u.lotacao, admin: admin, perfil: admin ? 'Administrador' : 'Operador', criadoEm: Date.now() };
  CacheService.getScriptCache().put('sessao_' + token, JSON.stringify(sessao), CONFIG.SESSAO_SEG);
  return { ok: true, token: token, usuario: { email: u.email, nome: u.nome, lotacao: u.lotacao, admin: admin } };
}

function _sessao_(token) {
  if (!token) return null;
  const cache = CacheService.getScriptCache();
  const s = cache.get('sessao_' + token);
  if (!s) return null;
  const sessao = JSON.parse(s);
  // Limite absoluto de duração, mesmo com uso contínuo.
  if (!sessao.criadoEm || Date.now() - sessao.criadoEm > CONFIG.SESSAO_MAX_SEG * 1000) { cache.remove('sessao_' + token); return null; }
  // Usuário bloqueado/removido/com perfil trocado depois do login: a sessão cai na hora.
  const rev = cache.get('revogado_' + sessao.email);
  if (rev && Number(rev) >= sessao.criadoEm) { cache.remove('sessao_' + token); return null; }
  // O token só vale na conta Google em que o login foi feito (token copiado para outra conta não serve).
  if (CONFIG.EXIGIR_CONTA && _contaGoogle_() !== sessao.email) {
    _registrar_(sessao.email, 'Sessão recusada', '', 'NEGADO', 'token de ' + sessao.email + ' usado em outra conta Google');
    return null;
  }
  cache.put('sessao_' + token, s, CONFIG.SESSAO_SEG);   // renova a validade (2 h sem uso)
  return sessao;
}

function _revogarSessoes_(email) { CacheService.getScriptCache().put('revogado_' + email, String(Date.now()), CONFIG.SESSAO_MAX_SEG + 60); }

/** Conta Google aberta no navegador (o Web App é do domínio PRF e roda como o dono). */
function _contaGoogle_() {
  try { return _limparEmail_(Session.getActiveUser().getEmail()); } catch (e) { return ''; }
}

/** O e-mail usado no login precisa ser o da conta Google aberta no navegador. */
function _conferirConta_(email) {
  if (!CONFIG.EXIGIR_CONTA) return {};
  const conta = _contaGoogle_();
  if (!conta) return { erro: 'Não consegui identificar a sua conta Google. Abra o sistema logado com a sua conta @prf.gov.br.' };
  if (conta !== _limparEmail_(email)) return { erro: 'Use a mesma conta Google aberta neste navegador (' + conta + '). Para entrar como ' + _limparEmail_(email) + ', abra o sistema logado com essa conta.' };
  return {};
}

/** Funções de manutenção: só a conta dona do projeto, rodando pelo editor (o navegador não consegue chamar). */
function _soDono_(funcao) {
  const dono = _limparEmail_(Session.getEffectiveUser().getEmail());
  const ativo = _contaGoogle_();
  if (!ativo || ativo !== dono) {
    _registrar_(ativo || '(desconhecido)', 'Manutenção negada', funcao || '', 'NEGADO', 'função de manutenção chamada fora do editor');
    throw new Error('Função de manutenção: rode no editor do Apps Script com a conta dona do projeto.');
  }
  _registrar_(ativo, 'Manutenção (editor)', funcao || '', 'OK', '');
}

/** Registro feito pelo navegador (exportação e relatório). */
function registrarEvento(token, tipo, detalhe) {
  const sessao = _sessao_(token);
  if (!sessao) return { expirado: true };
  const tipos = { csv: 'Exportou CSV', relatorio: 'Gerou relatório', ficha: 'Abriu ficha' };
  if (!tipos[tipo]) return { ok: false, erro: 'Tipo de registro inválido.' };
  try { _logAcao_(_base_(), sessao.email, tipos[tipo], '', 'OK', String(detalhe || '').substring(0, 500)); return { ok: true }; }
  catch (e) { return { ok: false, erro: String(e.message || e) }; }
}

/* ---------- Autenticador (TOTP, RFC 6238 — Google/Microsoft Authenticator) ---------- */

function _u8_(b) { return b < 0 ? b + 256 : b; }
function _s8_(v) { return v > 127 ? v - 256 : v; }

function _novoSegredoTotp_() {
  return Utilities.computeHmacSha256Signature(Utilities.getUuid() + '|' + Date.now() + '|' + Math.random(), _segredo_()).slice(0, 20);
}

function _chaveTotp_(email) { return Utilities.computeHmacSha256Signature('totp|' + email, _segredo_()); }

/** O segredo de cada pessoa fica cifrado na planilha (chave nas Propriedades do script). */
function _cifraTotp_(bytes, email) {
  const k = _chaveTotp_(email);
  return Utilities.base64Encode(bytes.map((b, i) => _s8_(_u8_(b) ^ _u8_(k[i]))));
}
function _decifraTotp_(b64, email) {
  if (!b64) throw new Error('Autenticador não cadastrado.');
  const k = _chaveTotp_(email);
  return Utilities.base64Decode(b64).map((b, i) => _s8_(_u8_(b) ^ _u8_(k[i])));
}

function _b32enc_(bytes) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0, val = 0, out = '';
  bytes.forEach(b => { val = (val << 8) | _u8_(b); bits += 8; while (bits >= 5) { out += A[(val >>> (bits - 5)) & 31]; bits -= 5; } });
  if (bits > 0) out += A[(val << (5 - bits)) & 31];
  return out;
}

function _hotp_(seg, passo) {
  const c = new Array(8); let x = passo;
  for (let i = 7; i >= 0; i--) { c[i] = _s8_(x % 256); x = Math.floor(x / 256); }
  const h = Utilities.computeHmacSignature(Utilities.MacAlgorithm.HMAC_SHA_1, c, seg);
  const o = _u8_(h[h.length - 1]) & 15;
  const bin = (_u8_(h[o]) & 127) * 16777216 + _u8_(h[o + 1]) * 65536 + _u8_(h[o + 2]) * 256 + _u8_(h[o + 3]);
  return ('000000' + (bin % 1000000)).slice(-6);
}

/** Aceita o código do passo atual e 30 s antes/depois; nunca aceita o mesmo código duas vezes. */
function _verificaTotp_(seg, codigo, ultimoPasso) {
  const passo = Math.floor(Date.now() / 30000);
  for (const d of [0, -1, 1]) {
    const p = passo + d;
    if (p <= ultimoPasso) continue;
    if (_hotp_(seg, p) === codigo) return p;
  }
  return -1;
}

/* ---------- Convite, criação e redefinição de senha ---------- */

/** O navegador abriu o sistema com ?convite=… ou ?redefinir=…: confere o link. */
function validarLink(codigo) {
  try {
    const U = _usuarios_(), u = _usuarioPorLink_(U, codigo);
    if (!u) { _logAcao_(U.ss, '', 'Link recusado', '', 'NEGADO', 'link inválido ou já usado'); return { ok: false, erro: 'Link inválido ou já usado. Peça um novo ao administrador ou use "Esqueci minha senha".' }; }
    const conta = _conferirConta_(u.email); if (conta.erro) { _logAcao_(U.ss, u.email, 'Link recusado', u.email, 'NEGADO', 'aberto em outra conta Google'); return { ok: false, erro: 'Este link é de ' + u.email + '. ' + conta.erro }; }
    if (Number(u.linkExpira) < Date.now()) { _logAcao_(U.ss, u.email, 'Link recusado', u.email, 'NEGADO', 'link vencido (' + u.linkTipo + ')'); return { ok: false, erro: 'Este link expirou. ' + (u.linkTipo === 'convite' ? 'Peça ao administrador para reenviar o convite.' : 'Peça outro em "Esqueci minha senha".') }; }
    _logAcao_(U.ss, u.email, 'Abriu link', u.email, 'OK', u.linkTipo === 'convite' ? 'link de convite' : 'link de nova senha');
    return { ok: true, email: u.email, nome: u.nome, tipo: u.linkTipo };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
}

/** Cria (convite) ou troca (redefinição) a senha pelo link e já abre a sessão. */
function definirSenha(codigo, senha) {
  let lock;
  try {
    const erroSenha = _conferirSenha_(senha); if (erroSenha) return { ok: false, erro: erroSenha };
    lock = _travar_();
    const U = _usuarios_(), u = _usuarioPorLink_(U, codigo);
    if (!u) return { ok: false, erro: 'Link inválido ou já usado.' };
    if (Number(u.linkExpira) < Date.now()) return { ok: false, erro: 'Este link expirou.' };
    if (u.situacao === 'Bloqueado') return { ok: false, erro: 'Acesso bloqueado. Fale com o administrador.' };
    const conta = _conferirConta_(u.email);
    if (conta.erro) { _logAcao_(U.ss, u.email, 'Link recusado', u.email, 'NEGADO', 'senha criada em outra conta Google'); return { ok: false, erro: conta.erro }; }
    const sal = Utilities.getUuid();
    const tipo = u.linkTipo;
    _gravarUsuario_(U, u, { 'Senha': _hashSenha_(String(senha), sal), 'Sal': sal, 'Situação': 'Ativo', 'Link (hash)': '', 'Link Tipo': '', 'Link Expira': '', 'Tentativas': 0, 'Travado Até': '', 'Último Acesso': _agoraTxt_() });
    _revogarSessoes_(u.email);
    _logAcao_(U.ss, u.email, tipo === 'convite' ? 'Cadastro concluído' : 'Senha redefinida', u.email, 'OK', '');
    if (CONFIG.ENVIAR_EMAIL) { try { _enviarEmailAcesso_(u, tipo); } catch (e) { Logger.log('E-mail de confirmação não enviado: ' + e); } }
    u.senha = 'x'; u.tentativas = 0; u.travadoAte = ''; u.situacao = 'Ativo';
    return _proximaEtapa_(U, u);   // senha criada: agora o autenticador (cadastro ou código)
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
  finally { if (lock) lock.releaseLock(); }
}

/** "Esqueci minha senha": responde sempre igual (não revela quem tem cadastro). */
function esqueciSenha(email) {
  if (!CONFIG.ENVIAR_EMAIL) { _registrar_(_limparEmail_(email), 'Pediu nova senha', _limparEmail_(email), 'SEM ENVIO', 'envio de e-mail desligado'); return { ok: true, msg: 'Peça um novo link ao administrador do sistema (NULOG-CE). Ele gera o link e envia para você pelo Gmail ou WhatsApp.' }; }
  const resposta = { ok: true, msg: 'Se este e-mail tiver acesso ao sistema, você vai receber um link para criar uma nova senha (válido por ' + CONFIG.REDEFINIR_MIN + ' min). Confira também o spam.' };
  email = _limparEmail_(email);
  if (!email || email.indexOf('@') < 1) return { ok: false, erro: 'Informe o seu e-mail funcional.' };
  const cache = CacheService.getScriptCache();
  if (cache.get('esqueci_' + email)) { _registrar_(email, 'Pediu nova senha', email, 'LIMITE', 'pedido repetido em menos de 5 min — ignorado'); return resposta; }   // um pedido a cada 5 min por e-mail
  cache.put('esqueci_' + email, '1', 300);
  let lock;
  try {
    lock = _travar_();
    const U = _usuarios_(), u = U.porEmail[email];
    if (!u || u.situacao !== 'Ativo') { _logAcao_(U.ss, email, 'Pediu nova senha', email, 'NEGADO', u ? 'cadastro ' + u.situacao.toLowerCase() : 'e-mail sem cadastro'); return resposta; }
    const codigo = _novoLink_(U, u, 'redefinir', CONFIG.REDEFINIR_MIN * 60000);
    _enviarEmailLink_(u, codigo, 'redefinir');
    _logAcao_(U.ss, email, 'Pediu nova senha', email, 'OK', 'link enviado por e-mail');
  } catch (e) { Logger.log('esqueciSenha: ' + e); _registrar_(email, 'Pediu nova senha', email, 'ERRO', String(e.message || e)); }
  finally { if (lock) lock.releaseLock(); }
  return resposta;
}

/* ---------- Tela Usuários (administrador) ---------- */

function listarUsuarios(token) {
  const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao;
  try {
    const U = _usuarios_();
    return { ok: true, perfis: PERFIS, linhas: U.lista.map(u => ({ email: u.email, nome: u.nome, lotacao: u.lotacao, perfil: u.perfil, situacao: u.situacao,
      convidadoEm: u.convidadoEm, convidadoPor: u.convidadoPor, ultimoAcesso: u.ultimoAcesso, linkPendente: !!u.linkHash && Number(u.linkExpira) > Date.now(),
      linkExpirado: !!u.linkHash && Number(u.linkExpira) <= Date.now(), travado: Number(u.travadoAte) > Date.now(), fixo: CONFIG.ADMINS.indexOf(u.email) >= 0,
      autenticador: u.totpAtivo === 'SIM' })) };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
}

/** Convida (ou reconvida) um e-mail @prf.gov.br e envia o link para ele criar a senha.
 *  Nome e lotação são informados pelo administrador (não vêm de planilha de terceiros). */
function convidarUsuario(token, email, perfil, nome, lotacao) {
  const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao;
  let lock;
  try {
    email = _limparEmail_(email);
    if (PERFIS.indexOf(perfil) < 0) return { ok: false, erro: 'Perfil inválido.' };
    if (!_emailPrf_(email)) {
      _logAcao_(p.ss, p.sessao.email, 'Convite recusado', email, 'NEGADO', 'e-mail fora do domínio ' + CONFIG.DOMINIO_EMAIL);
      return { ok: false, erro: 'Só é possível conceder acesso a e-mail funcional @' + CONFIG.DOMINIO_EMAIL + '.' };
    }
    nome = String(nome || '').replace(/\s+/g, ' ').trim().substring(0, 120);
    lotacao = String(lotacao || '').replace(/\s+/g, ' ').trim().substring(0, 120);
    lock = _travar_();
    const U = _usuarios_();
    let u = U.porEmail[email];
    if (!nome) nome = u && u.nome ? u.nome : '';
    if (!nome) return { ok: false, erro: 'Informe o nome da pessoa.' };
    if (!lotacao && u) lotacao = u.lotacao || '';
    const dados = { nome: nome, lotacao: lotacao };
    if (!u) u = _novoUsuario_(U, { email: email, nome: dados.nome, lotacao: dados.lotacao, perfil: perfil, convidadoPor: p.sessao.email });
    else _gravarUsuario_(U, u, { 'Nome': dados.nome, 'Lotação': dados.lotacao, 'Perfil': perfil, 'Situação': u.senha ? u.situacao : 'Convidado', 'Convidado Em': _agoraTxt_(), 'Convidado Por': p.sessao.email });
    const tipo = u.senha ? 'redefinir' : 'convite';
    const codigo = _novoLink_(U, u, tipo, CONFIG.CONVITE_HORAS * 3600000);
    let enviado = false, falhaEnvio = '';
    if (CONFIG.ENVIAR_EMAIL) { try { _enviarEmailLink_(u, codigo, tipo); enviado = true; } catch (e) { falhaEnvio = String(e.message || e); } }
    _logAcao_(U.ss, p.sessao.email, tipo === 'convite' ? 'Convite gerado' : 'Link de nova senha gerado', email, 'OK', perfil + (enviado ? ' • e-mail enviado' : ' • link entregue ao administrador') + (falhaEnvio ? ' • falha no e-mail: ' + falhaEnvio : ''));
    const txt = _textoLink_(u, codigo, tipo);
    return { ok: true, email: email, nome: dados.nome, tipo: tipo, enviado: enviado, falhaEnvio: falhaEnvio, link: txt.url, assunto: txt.assunto, texto: txt.texto,
      msg: (enviado ? 'E-mail enviado para ' : 'Link gerado para ') + dados.nome + '.' };
  } catch (e) { return { ok: false, erro: 'Falha ao convidar: ' + (e.message || e) }; }
  finally { if (lock) lock.releaseLock(); }
}

/** acao: 'perfil' (valor = Operador|Administrador) | 'bloquear' | 'desbloquear' | 'remover' | 'resetar2fa' */
function alterarUsuario(token, email, acao, valor) {
  const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao;
  let lock;
  try {
    email = _limparEmail_(email);
    if (CONFIG.ADMINS.indexOf(email) >= 0 && ['bloquear', 'remover'].indexOf(acao) >= 0) return { ok: false, erro: 'O administrador principal não pode ser bloqueado nem removido.' };
    if (email === p.sessao.email && ['bloquear', 'remover'].indexOf(acao) >= 0) return { ok: false, erro: 'Você não pode bloquear ou remover o próprio acesso.' };
    lock = _travar_();
    const U = _usuarios_(), u = U.porEmail[email];
    if (!u) return { ok: false, erro: 'Usuário não encontrado.' };
    if (acao === 'perfil') {
      if (PERFIS.indexOf(valor) < 0) return { ok: false, erro: 'Perfil inválido.' };
      if (CONFIG.ADMINS.indexOf(email) >= 0 && valor !== 'Administrador') return { ok: false, erro: 'O administrador principal continua administrador.' };
      _gravarUsuario_(U, u, { 'Perfil': valor });
    } else if (acao === 'bloquear') _gravarUsuario_(U, u, { 'Situação': 'Bloqueado', 'Link (hash)': '', 'Link Tipo': '', 'Link Expira': '' });
    else if (acao === 'desbloquear') _gravarUsuario_(U, u, { 'Situação': u.senha ? 'Ativo' : 'Convidado', 'Tentativas': 0, 'Travado Até': '' });
    else if (acao === 'remover') U.aba.deleteRow(u.linha);
    else if (acao === 'resetar2fa') _gravarUsuario_(U, u, { 'Autenticador': '', 'Autenticador Ativo': '', 'Autenticador Último Passo': '' });
    else return { ok: false, erro: 'Ação desconhecida.' };
    _revogarSessoes_(email);
    _logAcao_(U.ss, p.sessao.email, 'Usuário: ' + acao, email, 'OK', valor || '');
    return { ok: true };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
  finally { if (lock) lock.releaseLock(); }
}

/** Rode no editor UMA vez: autoriza o envio de e-mail e manda ao administrador principal o link para criar a senha dele. */
function convidarAdministrador() {
  _soDono_('convidarAdministrador');
  const email = CONFIG.ADMINS[0];
  const dados = { nome: 'Marcelo José Oliveira Leitão', lotacao: 'NULOG-CE' };
  const U = _usuarios_();
  let u = U.porEmail[email];
  if (!u) u = _novoUsuario_(U, { email: email, nome: dados.nome, lotacao: dados.lotacao, perfil: 'Administrador', convidadoPor: 'instalação' });
  const tipo = u.senha ? 'redefinir' : 'convite';
  const codigo = _novoLink_(U, u, tipo, CONFIG.CONVITE_HORAS * 3600000);
  if (CONFIG.ENVIAR_EMAIL) { try { _enviarEmailLink_(u, codigo, tipo); Logger.log('Link enviado por e-mail para ' + email + '.'); } catch (e) { Logger.log('E-mail não enviado: ' + e); } }
  Logger.log('Abra este link no navegador (conta @prf.gov.br) para criar a sua senha — vale ' + CONFIG.CONVITE_HORAS + ' h e só uma vez:');
  Logger.log(_textoLink_(u, codigo, tipo).url);
}

/** EMERGÊNCIA (editor): o administrador principal perdeu o celular — apaga o autenticador dele.
 *  No próximo login ele cadastra de novo pelo QR code (depois da senha). */
function resetarAutenticadorAdministrador() {
  _soDono_('resetarAutenticadorAdministrador');
  const U = _usuarios_(), u = U.porEmail[CONFIG.ADMINS[0]];
  if (!u) { Logger.log('Administrador sem cadastro na aba Usuarios.'); return; }
  _gravarUsuario_(U, u, { 'Autenticador': '', 'Autenticador Ativo': '', 'Autenticador Último Passo': '', 'Tentativas': 0, 'Travado Até': '' });
  _revogarSessoes_(u.email);
  _logAcao_(U.ss, u.email, 'Usuário: resetar2fa', u.email, 'OK', 'emergência pelo editor');
  Logger.log('Autenticador de ' + u.email + ' apagado. No próximo login, cadastre de novo lendo o QR code.');
}

/** Lista quem tem acesso à pasta, à planilha base, ao arquivo de cache e às pastas acima — rode no editor. */
function diagnosticarCompartilhamento() {
  _soDono_('diagnosticarCompartilhamento');
  const dono = Session.getEffectiveUser().getEmail();
  const desc = (tipo, x) => {
    let acesso = '?', perm = '?';
    try { acesso = String(x.getSharingAccess()); perm = String(x.getSharingPermission()); } catch (e) {}
    const ed = x.getEditors().map(e => e.getEmail()).filter(e => e !== dono), le = x.getViewers().map(e => e.getEmail()).filter(e => e !== dono);
    const risco = (acesso !== 'PRIVATE' || ed.length || le.length) ? '⚠ ' : 'OK ';
    Logger.log(risco + tipo + ' "' + x.getName() + '" — link: ' + acesso + '/' + perm + ' | editores: ' + (ed.join(', ') || 'só o dono') + ' | leitores: ' + (le.join(', ') || 'ninguém'));
  };
  const pasta = DriveApp.getFolderById(CONFIG.ID_PASTA);
  desc('Pasta', pasta);
  let pai = pasta.getParents(), nivel = 0;
  while (pai.hasNext() && nivel < 5) { const p = pai.next(); desc('Pasta acima (' + (++nivel) + ')', p); pai = p.getParents(); }
  desc('Planilha base', DriveApp.getFileById(CONFIG.ID_BASE));
  try { desc('Arquivo de cache', _arquivoCache_()); } catch (e) { Logger.log('Arquivo de cache: ' + e); }
  try { desc('Projeto Apps Script', DriveApp.getFileById(ScriptApp.getScriptId())); } catch (e) { Logger.log('Projeto: ' + e); }
  ['GITHUB_TOKEN', 'HTML_ORIGEM', 'EXIGIR_CONTA_GOOGLE', 'ENVIAR_EMAIL'].forEach(k => Logger.log('Propriedade ' + k + ': ' + (k === 'GITHUB_TOKEN' ? (_PROPS_.getProperty(k) ? 'PRESENTE' : 'ausente') : (_PROPS_.getProperty(k) || '(padrão)'))));
}

/** Deixa pasta, planilha e cache só com o dono (tira link e pessoas) e apaga o token do GitHub — rode no editor. */
function restringirCompartilhamento() {
  _soDono_('restringirCompartilhamento');
  const dono = Session.getEffectiveUser().getEmail();
  const fechar = x => {
    try { x.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (e) { Logger.log('Link de ' + x.getName() + ': ' + e); }
    x.getEditors().forEach(e => { if (e.getEmail() !== dono) { try { x.removeEditor(e); } catch (er) { Logger.log(er); } } });
    x.getViewers().forEach(e => { if (e.getEmail() !== dono) { try { x.removeViewer(e); } catch (er) { Logger.log(er); } } });
    Logger.log('Restrito: ' + x.getName());
  };
  fechar(DriveApp.getFolderById(CONFIG.ID_PASTA));
  fechar(DriveApp.getFileById(CONFIG.ID_BASE));
  try { fechar(_arquivoCache_()); } catch (e) { Logger.log('Cache: ' + e); }
  _PROPS_.deleteProperty('GITHUB_TOKEN');
  _PROPS_.setProperty('HTML_ORIGEM', 'local');
  Logger.log('Token do GitHub apagado; telas servidas do projeto (HTML_ORIGEM = local).');
}

/** Rode no editor: autoriza o Gmail (1ª vez) e manda um e-mail de teste para você mesmo. */
function testarEmail() {
  _soDono_('testarEmail');
  const eu = Session.getEffectiveUser().getEmail();
  GmailApp.sendEmail(eu, 'Teste — ' + CONFIG.TITULO, 'Se este e-mail chegou, o envio dos convites pelo GmailApp está funcionando.');
  Logger.log('E-mail de teste enviado para ' + eu + '. Confira a caixa de entrada.');
}

/* ---------- Apoio ---------- */

function _usuarios_() {
  const ss = _base_();
  const aba = _garantirAba_(ss, CONFIG.ABA_USUARIOS, COLS_USU);
  if (aba.getLastColumn() < COLS_USU.length) {   // colunas novas (sempre no fim)
    const ini = aba.getLastColumn() + 1;
    aba.getRange(1, ini, 1, COLS_USU.length - ini + 1).setValues([COLS_USU.slice(ini - 1)]).setFontWeight('bold').setBackground('#0B2C5C').setFontColor('#FFFFFF');
  }
  const n = aba.getLastRow();
  const vals = n > 1 ? aba.getRange(2, 1, n - 1, COLS_USU.length).getValues() : [];
  const lista = [], porEmail = {};
  vals.forEach((l, i) => {
    const t = l.map(_txt_), email = _limparEmail_(t[0]);
    if (!email) return;
    const u = { linha: i + 2, email: email, nome: t[1], lotacao: t[2], perfil: t[3] || 'Operador', situacao: t[4] || 'Convidado', senha: t[5], sal: t[6],
      linkHash: t[7], linkTipo: t[8], linkExpira: t[9], convidadoEm: t[10], convidadoPor: t[11], ultimoAcesso: t[12], tentativas: t[13], travadoAte: t[14],
      totp: t[15], totpAtivo: t[16], totpPasso: t[17] };
    lista.push(u); porEmail[email] = u;
  });
  return { ss: ss, aba: aba, lista: lista, porEmail: porEmail };
}

function _novoUsuario_(U, d) {
  const linha = COLS_USU.map(c => ({ 'E-mail': d.email, 'Nome': d.nome, 'Lotação': d.lotacao, 'Perfil': d.perfil, 'Situação': 'Convidado',
    'Convidado Em': _agoraTxt_(), 'Convidado Por': d.convidadoPor, 'Tentativas': 0 })[c] ?? '');
  U.aba.appendRow(linha.map(String));
  const nova = _usuarios_();
  Object.assign(U, nova);
  return U.porEmail[d.email];
}

function _gravarUsuario_(U, u, campos) {
  Object.keys(campos).forEach(c => {
    const col = COLS_USU.indexOf(c); if (col < 0) throw new Error('Coluna desconhecida: ' + c);
    U.aba.getRange(u.linha, col + 1).setNumberFormat('@').setValue(String(campos[c]));
  });
}

function _novoLink_(U, u, tipo, validadeMs) {
  const codigo = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  _gravarUsuario_(U, u, { 'Link (hash)': _hashLink_(codigo), 'Link Tipo': tipo, 'Link Expira': String(Date.now() + validadeMs) });
  return codigo;
}

function _usuarioPorLink_(U, codigo) {
  codigo = String(codigo || '').replace(/[^a-f0-9]/gi, '');
  if (codigo.length < 40) return null;
  const h = _hashLink_(codigo);
  return U.lista.find(u => u.linkHash && u.linkHash === h) || null;
}

/** Confirmação depois de criar/trocar a senha: leva o endereço de acesso ao sistema. */
function _enviarEmailAcesso_(u, tipo) {
  const convite = tipo === 'convite';
  const assunto = (convite ? 'Cadastro concluído — ' : 'Senha alterada — ') + CONFIG.TITULO;
  const html = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#14213A;max-width:560px">' +
    '<div style="background:#0B2C5C;color:#fff;padding:14px 18px;border-radius:8px 8px 0 0;font-weight:bold">' + _esc_(CONFIG.TITULO) + '</div>' +
    '<div style="border:1px solid #D9DFEA;border-top:0;padding:18px;border-radius:0 0 8px 8px">' +
    '<p>Olá, ' + _esc_(String(u.nome || '').split(' ')[0] || '') + '.</p>' +
    '<p>' + (convite ? 'Seu cadastro no sistema <b>' + _esc_(CONFIG.NOME_CURTO) + '</b> foi concluído.' : 'Sua senha do sistema <b>' + _esc_(CONFIG.NOME_CURTO) + '</b> foi alterada.') +
    ' Para acessar, use o endereço abaixo (salve nos favoritos) e entre com o seu e-mail <b>' + _esc_(u.email) + '</b> e a senha que você criou.</p>' +
    '<p style="margin:22px 0"><a href="' + CONFIG.URL_APP + '" style="background:#F2B705;color:#14213A;text-decoration:none;font-weight:bold;padding:11px 20px;border-radius:8px">Acessar o sistema</a></p>' +
    '<p style="font-size:12px;color:#5A6883">Endereço: ' + CONFIG.URL_APP + '<br>Esqueceu a senha? Use "Esqueci minha senha" na tela de login.' +
    (convite ? '' : '<br>Se não foi você que trocou a senha, avise o administrador do sistema imediatamente.') + '</p>' +
    '</div></div>';
  GmailApp.sendEmail(u.email, assunto, 'Acesse o sistema em: ' + CONFIG.URL_APP, { htmlBody: html, name: CONFIG.TITULO });
}

/** Link + mensagem pronta para o administrador repassar (Gmail/WhatsApp). */
function _textoLink_(u, codigo, tipo) {
  const url = CONFIG.URL_APP + '?' + (tipo === 'convite' ? 'convite' : 'redefinir') + '=' + codigo;
  const convite = tipo === 'convite';
  const validade = convite ? CONFIG.CONVITE_HORAS + ' horas' : CONFIG.REDEFINIR_MIN + ' minutos';
  const nome = String(u.nome || '').split(' ')[0] || '';
  const assunto = convite ? 'Acesso ao sistema ' + CONFIG.NOME_CURTO + ' — ' + CONFIG.SUBTITULO : 'Nova senha — sistema ' + CONFIG.NOME_CURTO;
  const texto = 'Olá, ' + nome + '.\n\n' +
    (convite ? 'Você recebeu acesso ao sistema ' + CONFIG.NOME_CURTO + ' (' + CONFIG.SUBTITULO + '). Para concluir o cadastro, abra o link abaixo e crie a sua senha:'
             : 'Segue o link para criar uma nova senha no sistema ' + CONFIG.NOME_CURTO + ':') +
    '\n\n' + url + '\n\nO link vale por ' + CONFIG.CONVITE_HORAS + ' horas e só pode ser usado uma vez. Abra no navegador com a sua conta @prf.gov.br. Não repasse este link.' +
    '\n\nDepois de criar a senha, para os próximos acessos use (salve nos favoritos):\n' + CONFIG.URL_APP;
  return { url: url, assunto: assunto, texto: texto, validade: validade };
}

function _enviarEmailLink_(u, codigo, tipo) {
  const url = CONFIG.URL_APP + '?' + (tipo === 'convite' ? 'convite' : 'redefinir') + '=' + codigo;
  const convite = tipo === 'convite';
  const validade = convite ? CONFIG.CONVITE_HORAS + ' horas' : CONFIG.REDEFINIR_MIN + ' minutos';
  const assunto = convite ? 'Convite de acesso — ' + CONFIG.TITULO : 'Nova senha — ' + CONFIG.TITULO;
  const html = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#14213A;max-width:560px">' +
    '<div style="background:#0B2C5C;color:#fff;padding:14px 18px;border-radius:8px 8px 0 0;font-weight:bold">' + _esc_(CONFIG.TITULO) + '</div>' +
    '<div style="border:1px solid #D9DFEA;border-top:0;padding:18px;border-radius:0 0 8px 8px">' +
    '<p>Olá, ' + _esc_(String(u.nome || '').split(' ')[0] || '') + '.</p>' +
    (convite ? '<p>Você recebeu acesso ao sistema <b>' + _esc_(CONFIG.NOME_CURTO) + '</b> da ' + _esc_(CONFIG.SUBTITULO) + '. Para concluir o cadastro, crie a sua senha pelo botão abaixo.</p>'
             : '<p>Recebemos um pedido para criar uma nova senha no sistema <b>' + _esc_(CONFIG.NOME_CURTO) + '</b>. Se não foi você, ignore este e-mail: sua senha atual continua valendo.</p>') +
    '<p style="margin:22px 0"><a href="' + url + '" style="background:#F2B705;color:#14213A;text-decoration:none;font-weight:bold;padding:11px 20px;border-radius:8px">' + (convite ? 'Criar minha senha' : 'Criar nova senha') + '</a></p>' +
    '<p style="font-size:12px;color:#5A6883">O link vale por ' + validade + ' e só pode ser usado uma vez. Entre com a sua conta @prf.gov.br no navegador. Não encaminhe este e-mail.</p>' +
    '<p style="font-size:13px;border-top:1px solid #D9DFEA;padding-top:12px;margin-top:16px">Depois de criar a senha, para os próximos acessos use este endereço (salve nos favoritos):<br>' +
    '<a href="' + CONFIG.URL_APP + '">' + _esc_(CONFIG.TITULO) + '</a></p>' +
    '</div></div>';
  // GmailApp (não MailApp): sai pela caixa do Gmail de quem implantou e passa no DMARC do prf.gov.br.
  GmailApp.sendEmail(u.email, assunto, (convite ? 'Crie sua senha de acesso: ' : 'Crie uma nova senha: ') + url + ' (válido por ' + validade + ')',
    { htmlBody: html, name: CONFIG.TITULO });
}

function _conferirSenha_(senha) {
  senha = String(senha || '');
  if (senha.length < CONFIG.SENHA_MIN) return 'A senha precisa ter pelo menos ' + CONFIG.SENHA_MIN + ' caracteres.';
  if (!/[A-Za-z]/.test(senha) || !/\d/.test(senha)) return 'Use letras e números na senha.';
  if (senha.length > 128) return 'Senha longa demais.';
  return '';
}

function _segredo_() {
  let s = _PROPS_.getProperty('SEGREDO_SENHAS');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); _PROPS_.setProperty('SEGREDO_SENHAS', s); }
  return s;
}

function _hashSenha_(senha, sal) {
  const chave = _segredo_() + '|' + sal;
  let h = Utilities.computeHmacSha256Signature(senha, chave);
  for (let i = 0; i < 1500; i++) h = Utilities.computeHmacSha256Signature(h, Utilities.newBlob(chave).getBytes());
  return Utilities.base64Encode(h);
}

function _hashLink_(codigo) {
  return Utilities.base64Encode(Utilities.computeHmacSha256Signature(String(codigo), _segredo_()));
}

function _agoraTxt_() { return Utilities.formatDate(new Date(), CONFIG.FUSO, 'dd/MM/yyyy HH:mm'); }

/** Ações que gravam: só administrador. Uso: const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao; */
function _prepararAcao_(token) {
  const sessao = _sessao_(token);
  if (!sessao) return { erroPadrao: { expirado: true } };
  if (!sessao.admin) {
    let quem = ''; try { quem = (new Error()).stack.split('\n')[2] || ''; } catch (e) {}
    _registrar_(sessao.email, 'Ação de administrador negada', '', 'NEGADO', 'perfil ' + sessao.perfil + ' ' + String(quem).trim().substring(0, 120));
    return { erroPadrao: { ok: false, erro: 'Somente o administrador executa esta ação.' } };
  }
  return { sessao: sessao, ss: SpreadsheetApp.openById(CONFIG.ID_BASE) };
}

/** Remove espaços e restos de colagem; corrige "@prf.gov.b" (erro comum de digitação). */
function _limparEmail_(v) {
  let e = String(v || '').trim().toLowerCase().replace(/[^a-z0-9.@_\-]/g, '');
  if (/@prf\.gov\.b$/.test(e)) e += 'r';
  return e;
}

/** true só para e-mail funcional da PRF (nome@prf.gov.br). */
function _emailPrf_(e) {
  const d = CONFIG.DOMINIO_EMAIL.replace(/\./g, '\\.');
  return new RegExp('^[a-z0-9][a-z0-9._\\-]*@' + d + '$').test(String(e || ''));
}

/** Confere a aba Usuarios — rode no editor. */
function diagnosticarLogin() {
  _soDono_('diagnosticarLogin');
  try { const U = _usuarios_(); Logger.log('Aba Usuarios: ' + U.lista.length + ' cadastro(s): ' + U.lista.map(x => x.email + ' [' + x.perfil + ', ' + x.situacao + ']').join('; ')); } catch (e) { Logger.log('Aba Usuarios: ' + e); }
}

/* ------------------------------------------------------------ */
/*  REGISTRO DE AÇÕES (padrão)                                    */
/* ------------------------------------------------------------ */

function _abaLog_(ss) {
  let aba = ss.getSheetByName(CONFIG.ABA_LOG);
  if (!aba) {
    aba = ss.insertSheet(CONFIG.ABA_LOG);
    aba.appendRow(COLS_LOG);
    aba.setFrozenRows(1);
  } else if (aba.getLastColumn() < COLS_LOG.length) {
    aba.getRange(1, aba.getLastColumn() + 1, 1, COLS_LOG.length - aba.getLastColumn()).setValues([COLS_LOG.slice(aba.getLastColumn())]);
  }
  return aba;
}

/** Registro de ações (aba LogAcoes). Grava também a conta Google que estava no navegador. */
function _logAcao_(ss, email, acao, chave, resultado, detalhe) {
  try {
    _abaLog_(ss || _base_()).appendRow([Utilities.formatDate(new Date(), CONFIG.FUSO, 'dd/MM/yyyy HH:mm:ss'), String(email || ''), acao, String(chave || ''),
      resultado, String(detalhe || '').substring(0, 900), _contaGoogle_() || '(não identificada)']);
  } catch (e) { Logger.log('Log não gravado: ' + e); }
}
/** Atalho quando não há planilha aberta à mão (nunca interrompe o fluxo). */
function _registrar_(email, acao, chave, resultado, detalhe) { try { _logAcao_(_base_(), email, acao, chave, resultado, detalhe); } catch (e) { Logger.log('Log: ' + e); } }

function obterLogAcoes(token, quantidade) {
  const sessao = _sessao_(token);
  if (!sessao) return { expirado: true };
  if (!sessao.admin) { _registrar_(sessao.email, 'Ação de administrador negada', '', 'NEGADO', 'tentou ler o registro'); return { ok: false, erro: 'Somente administrador.' }; }
  try {
    const ss = SpreadsheetApp.openById(CONFIG.ID_BASE), aba = _abaLog_(ss);
    const n = Math.min(quantidade || 1000, 5000), total = aba.getLastRow();
    _logAcao_(ss, sessao.email, 'Consultou o registro', '', 'OK', 'últimas ' + n + ' linhas');
    if (total < 2) return { ok: true, linhas: [], total: 0 };
    const ini = Math.max(2, total - n + 1);
    const linhas = aba.getRange(ini, 1, total - ini + 1, COLS_LOG.length).getValues()
      .map(l => ({ quando: l[0] instanceof Date ? Utilities.formatDate(l[0], CONFIG.FUSO, 'dd/MM/yyyy HH:mm:ss') : String(l[0]), quem: String(l[1]), acao: String(l[2]), chave: String(l[3]), resultado: String(l[4]), detalhe: String(l[5]), conta: String(l[6] || '') }))
      .reverse();
    return { ok: true, linhas: linhas, total: total - 1 };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
}

/* ------------------------------------------------------------ */
/*  INSTALAÇÃO (rodar uma vez no editor)                          */
/* ------------------------------------------------------------ */

/**
 * Cria (ou confere) a pasta "App Patrimônio" e a planilha base.
 * A pasta fica ao lado da pasta "App Frota" (se existir); senão, em Meu Drive.
 * Pode rodar de novo sem medo: só cria o que estiver faltando.
 */
function instalarPatrimonio() {
  _soDono_('instalarPatrimonio');
  let pasta = null;
  const idPasta = _PROPS_.getProperty('ID_PASTA');
  if (idPasta) { try { pasta = DriveApp.getFolderById(idPasta); } catch (e) { pasta = null; } }
  if (!pasta) {
    let pai = DriveApp.getRootFolder();
    const irmas = DriveApp.searchFolders("title contains 'App' and trashed = false");
    while (irmas.hasNext()) {
      const f = irmas.next();
      if (/^app\s*frota/i.test(f.getName())) { const ps = f.getParents(); if (ps.hasNext()) pai = ps.next(); break; }
    }
    const existentes = pai.getFoldersByName(CONFIG.NOME_PASTA);
    pasta = existentes.hasNext() ? existentes.next() : pai.createFolder(CONFIG.NOME_PASTA);
    _PROPS_.setProperty('ID_PASTA', pasta.getId());
  }
  let ss = null;
  const idBase = _PROPS_.getProperty('ID_BASE');
  if (idBase) { try { ss = SpreadsheetApp.openById(idBase); } catch (e) { ss = null; } }
  if (!ss) {
    const arqs = pasta.getFilesByName(CONFIG.NOME_BASE);
    if (arqs.hasNext()) ss = SpreadsheetApp.openById(arqs.next().getId());
    else {
      ss = SpreadsheetApp.create(CONFIG.NOME_BASE);
      DriveApp.getFileById(ss.getId()).moveTo(pasta);
    }
    _PROPS_.setProperty('ID_BASE', ss.getId());
  }
  const abas = [[CONFIG.ABA_BENS, COLS_BENS], [CONFIG.ABA_UNID, COLS_UNID], [CONFIG.ABA_LOC, COLS_LOC], [CONFIG.ABA_GRUPOS, COLS_GRUPOS],
    [CONFIG.ABA_CFG_UNID, COLS_CFG_UNID], [CONFIG.ABA_CFG_LOC, COLS_CFG_LOC], [CONFIG.ABA_IMP, COLS_IMP], [CONFIG.ABA_HIST, COLS_HIST],
    [CONFIG.ABA_LOG, ['Data/Hora', 'Usuário', 'Ação', 'Chave', 'Resultado', 'Detalhe']]];
  abas.forEach(par => _garantirAba_(ss, par[0], par[1]));
  const g = ss.getSheetByName(CONFIG.ABA_GRUPOS);
  if (g.getLastRow() < 2) g.getRange(2, 1, GRUPOS_PADRAO.length, 2).setNumberFormat('@').setValues(GRUPOS_PADRAO);
  const sobra = ss.getSheetByName('Página1') || ss.getSheetByName('Sheet1') || ss.getSheetByName('Planilha1');
  if (sobra && ss.getSheets().length > 1) ss.deleteSheet(sobra);
  Logger.log('Pasta: ' + pasta.getUrl());
  Logger.log('Planilha base: ' + ss.getUrl());
  Logger.log('Pronto. Abra o sistema e importe os relatórios na aba "Atualizar".');
}

function _garantirAba_(ss, nome, colunas) {
  let aba = ss.getSheetByName(nome);
  if (!aba) aba = ss.insertSheet(nome);
  if (aba.getLastRow() < 1 || !String(aba.getRange(1, 1).getValue()).trim()) {
    aba.getRange(1, 1, 1, colunas.length).setValues([colunas]).setFontWeight('bold').setBackground('#0B2C5C').setFontColor('#FFFFFF');
    aba.setFrozenRows(1);
  }
  return aba;
}

function _base_() {
  if (!CONFIG.ID_BASE) throw new Error('A base ainda não foi criada. No editor do Apps Script, rode a função instalarPatrimonio() uma vez.');
  try { return SpreadsheetApp.openById(CONFIG.ID_BASE); }
  catch (e) { throw new Error('Não consegui abrir a planilha base (ID_BASE). A conta que implantou o sistema precisa ser dona ou Editor dela. Detalhe: ' + e.message); }
}

/* ------------------------------------------------------------ */
/*  CARGA DOS DADOS                                               */
/* ------------------------------------------------------------ */

/**
 * Carga inicial. Os bens vêm de um arquivo compacto no Drive (refeito a cada
 * importação); se ele não existir, é montado da aba Bens na hora.
 * As tabelas pequenas (unidades, localidades, grupos, configurações) são lidas sempre.
 */
function carregarDados(token, forcar) {
  const sessao = _sessao_(token);
  if (!sessao) return { expirado: true };
  _registrar_(sessao.email, forcar ? 'Recarregou os dados' : 'Abriu o sistema', '', 'OK', 'perfil ' + sessao.perfil);
  try {
    const ss = _base_();
    let compacto = forcar ? null : _lerCache_();
    if (!compacto) compacto = _gravarCache_(ss);
    const leiaLinhas = (nome, cols) => {
      const aba = ss.getSheetByName(nome); if (!aba || aba.getLastRow() < 2) return [];
      return aba.getRange(2, 1, aba.getLastRow() - 1, cols.length).getValues().map(l => l.map(_txt_));
    };
    const imps = leiaLinhas(CONFIG.ABA_IMP, COLS_IMP);
    const ultima = {};
    imps.forEach(l => { if (l[8] === 'OK') ultima[l[2]] = { quando: l[0], quem: l[1], arquivo: l[3], linhas: l[4] }; });
    return {
      meta: { atualizadoEm: Utilities.formatDate(new Date(), CONFIG.FUSO, 'dd/MM/yyyy HH:mm'), versaoCodigo: CODIGO_VERSAO, doCache: false,
              cacheGerado: compacto.gerado || '', urlBase: sessao.admin ? ss.getUrl() : '' },
      bens: compacto,
      unidades: leiaLinhas(CONFIG.ABA_UNID, COLS_UNID),
      localidades: leiaLinhas(CONFIG.ABA_LOC, COLS_LOC),
      grupos: leiaLinhas(CONFIG.ABA_GRUPOS, COLS_GRUPOS),
      cfgUnid: leiaLinhas(CONFIG.ABA_CFG_UNID, COLS_CFG_UNID),
      cfgLoc: leiaLinhas(CONFIG.ABA_CFG_LOC, COLS_CFG_LOC),
      invLocais: leiaLinhas(CONFIG.ABA_INV_LOC, COLS_INV_LOC),
      ultimaImportacao: ultima,
      importacoes: sessao.admin ? imps.slice(-30).reverse() : [],
      usuario: { email: sessao.email, nome: sessao.nome, lotacao: sessao.lotacao, admin: sessao.admin }
    };
  } catch (e) { return { erro: String(e.message || e) }; }
}

/** Campos que vão para o navegador na carga (o resto vem pela ficha). Os textos repetidos viram índice num dicionário. */
const CAMPOS_COMPACTOS = [
  ['Tombamento', 'txt'], ['Bem de Terceiro', 'txt'], ['Denominação', 'txt'], ['Código Material', 'txt'], ['Marca', 'dic'],
  ['Modelo', 'txt'], ['Nº de Série', 'txt'], ['Estado', 'dic'], ['Status', 'dic'], ['UG Tombamento', 'dic'],
  ['Unidade Responsável', 'dic'], ['Localidade Código', 'dic'], ['Localidade', 'dic'], ['Responsável Localidade', 'dic'],
  ['Detentor', 'dic'], ['Lotação Detentor', 'dic'], ['Data Tombamento', 'txt'], ['Valor Entrada', 'num'], ['Valor', 'num'],
  ['Termo', 'txt'], ['Fornecedor', 'dic']
];

function _montarCompacto_(ss) {
  const aba = ss.getSheetByName(CONFIG.ABA_BENS);
  if (!aba) throw new Error('Aba Bens não encontrada. Rode instalarPatrimonio().');
  const n = aba.getLastRow();
  const cab = n >= 1 ? aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0].map(_normCab_) : [];
  const idx = CAMPOS_COMPACTOS.map(c => cab.indexOf(_normCab_(c[0])));
  const faltam = CAMPOS_COMPACTOS.filter((c, i) => idx[i] < 0).map(c => c[0]);
  if (n >= 1 && faltam.length) throw new Error('Aba Bens sem as colunas: ' + faltam.join(', '));
  const dic = {}, mapa = {};
  CAMPOS_COMPACTOS.forEach(c => { if (c[1] === 'dic') { dic[c[0]] = []; mapa[c[0]] = {}; } });
  const linhas = [];
  if (n >= 2) {
    const valores = aba.getRange(2, 1, n - 1, cab.length).getValues();
    valores.forEach(l => {
      if (!String(l[idx[0]] || '').trim()) return;
      linhas.push(CAMPOS_COMPACTOS.map((c, i) => {
        const v = l[idx[i]];
        if (c[1] === 'num') { const x = _num_(v); return x === null ? null : Math.round(x * 100) / 100; }
        const t = _txt_(v);
        if (c[1] === 'dic') {
          let k = mapa[c[0]][t];
          if (k === undefined) { k = dic[c[0]].length; dic[c[0]].push(t); mapa[c[0]][t] = k; }
          return k;
        }
        return t;
      }));
    });
  }
  let inv = null; try { inv = _inventarioCompacto_(ss); } catch (e) { Logger.log('Inventário fora da carga: ' + e); }
  return { gerado: Utilities.formatDate(new Date(), CONFIG.FUSO, 'dd/MM/yyyy HH:mm'), campos: CAMPOS_COMPACTOS.map(c => c[0]), tipos: CAMPOS_COMPACTOS.map(c => c[1]), dic: dic, linhas: linhas, inv: inv };
}

function _arquivoCache_(criar) {
  const idCache = _PROPS_.getProperty('ID_CACHE');
  if (idCache) { try { const f = DriveApp.getFileById(idCache); if (!f.isTrashed()) return f; } catch (e) {} }
  if (!criar) return null;
  const pasta = CONFIG.ID_PASTA ? DriveApp.getFolderById(CONFIG.ID_PASTA) : DriveApp.getRootFolder();
  const f = pasta.createFile(CONFIG.NOME_CACHE, '{}', 'application/json');
  _PROPS_.setProperty('ID_CACHE', f.getId());
  return f;
}

function _lerCache_() {
  try {
    const f = _arquivoCache_(false); if (!f) return null;
    const j = JSON.parse(f.getBlob().getDataAsString('UTF-8'));
    return j && j.linhas ? j : null;
  } catch (e) { Logger.log('Cache ilegível: ' + e); return null; }
}

function _gravarCache_(ss) {
  const c = _montarCompacto_(ss);
  try { _arquivoCache_(true).setContent(JSON.stringify(c)); } catch (e) { Logger.log('Cache não gravado: ' + e); }
  return c;
}

/** Ficha completa de um bem (todas as colunas + histórico de mudanças). */
function fichaBem(token, tombamento) {
  const sessao = _sessao_(token);
  if (!sessao) return { expirado: true };
  try {
    tombamento = String(tombamento || '').replace(/\D/g, '');
    if (tombamento.length !== 10) return { ok: false, erro: 'Tombamento inválido.' };
    const ss = _base_();
    const aba = ss.getSheetByName(CONFIG.ABA_BENS);
    const achado = aba.getRange(2, 1, Math.max(1, aba.getLastRow() - 1), 1).createTextFinder(tombamento).matchEntireCell(true).findNext();
    if (!achado) return { ok: false, erro: 'Bem ' + tombamento + ' não está na base.' };
    const cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0].map(v => String(v).trim());
    const lin = aba.getRange(achado.getRow(), 1, 1, cab.length).getValues()[0];
    const bem = {}; cab.forEach((c, i) => { if (c) bem[c] = _txt_(lin[i]); });
    const hist = [];
    const h = ss.getSheetByName(CONFIG.ABA_HIST);
    if (h && h.getLastRow() > 1) {
      h.getRange(2, 2, h.getLastRow() - 1, 1).createTextFinder(tombamento).matchEntireCell(true).findAll().slice(-80).forEach(r => {
        const l = h.getRange(r.getRow(), 1, 1, COLS_HIST.length).getValues()[0].map(_txt_);
        hist.push({ quando: l[0], campo: l[2], antes: l[3], depois: l[4] });
      });
    }
    _logAcao_(ss, sessao.email, 'Abriu ficha', tombamento, 'OK', (bem['Denominação'] || '') + (bem['Grupo'] ? ' • ' + bem['Grupo'] : ''));
    return { ok: true, bem: bem, historico: hist.reverse() };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
}

/* ------------------------------------------------------------ */
/*  INVENTÁRIO (coletas do aplicativo de inventário)              */
/*  iniciar → lotes de linhas → concluir (troca as linhas daquele */
/*  inventário, preservando as fotos já gravadas) → lotes de fotos */
/* ------------------------------------------------------------ */

function _inventarioCompacto_(ss) {
  const aba = ss.getSheetByName(CONFIG.ABA_INV);
  if (!aba || aba.getLastRow() < 2) return null;
  const v = aba.getRange(2, 1, aba.getLastRow() - 1, COLS_INV.length).getValues();
  const usar = [0, 1, 4, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 7];   // colunas que vão para o navegador (IDs longos ficam só na planilha)
  const dicCols = { 0: 1, 1: 1, 6: 1, 7: 1, 8: 1, 9: 1, 10: 1, 12: 1, 13: 1 };
  const dic = {}, mapa = {};
  usar.forEach(c => { if (dicCols[c]) { dic[c] = []; mapa[c] = {}; } });
  const linhas = [];
  v.forEach(l => {
    if (!String(l[4] || '').trim()) return;
    linhas.push(usar.map(c => {
      let t = c === 14 ? (l[c] instanceof Date ? Utilities.formatDate(l[c], CONFIG.FUSO, "yyyy-MM-dd'T'HH:mm") : _txt_(l[c])) : _txt_(l[c]);
      if (dicCols[c]) { let k = mapa[c][t]; if (k === undefined) { k = dic[c].length; dic[c].push(t); mapa[c][t] = k; } return k; }
      return t;
    }));
  });
  return { campos: usar.map(c => COLS_INV[c]), dic: usar.map(c => dicCols[c] ? dic[c] : null), linhas: linhas };
}

function _pastaFotos_(criar) {
  const id = _PROPS_.getProperty('ID_PASTA_FOTOS');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  if (!criar) return null;
  if (!CONFIG.ID_PASTA) throw new Error('Pasta do sistema (ID_PASTA) não configurada.');
  const f = DriveApp.getFolderById(CONFIG.ID_PASTA).createFolder(CONFIG.NOME_PASTA_FOTOS);
  _PROPS_.setProperty('ID_PASTA_FOTOS', f.getId());
  return f;
}

function iniciarImportacaoInventario(token, inventario, arquivo, total) {
  const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao;
  let lock;
  try {
    inventario = String(inventario || '').trim().substring(0, 80);
    if (!inventario) return { ok: false, erro: 'Informe o nome do inventário.' };
    lock = _travar_();
    p.ss.getSheets().forEach(a => { if (/^Inventario_novo_/.test(a.getName())) { try { p.ss.deleteSheet(a); } catch (e) {} } });
    const nome = 'Inventario_novo_' + Date.now();
    const aba = p.ss.insertSheet(nome);
    aba.getRange(1, 1, 1, COLS_INV.length).setValues([COLS_INV]);
    _logAcao_(p.ss, p.sessao.email, 'Importar inventário (início)', inventario, 'OK', (arquivo || '') + ' • ' + total + ' coletas');
    return { ok: true, nomeAba: nome };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
  finally { if (lock) lock.releaseLock(); }
}

function enviarLoteInventario(token, nomeAba, linhas) {
  const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao;
  try {
    if (!/^Inventario_novo_\d+$/.test(String(nomeAba))) return { ok: false, erro: 'Aba temporária inválida.' };
    const aba = p.ss.getSheetByName(nomeAba); if (!aba) return { ok: false, erro: 'Aba temporária sumiu. Comece de novo.' };
    if (!Array.isArray(linhas) || !linhas.length) return { ok: true, linhas: 0 };
    const n = COLS_INV.length - 3;   // sem Foto ID, Importado em, Importado por (o servidor preenche)
    if (linhas.some(l => !Array.isArray(l) || l.length !== n)) return { ok: false, erro: 'Lote fora do formato esperado.' };
    const quando = _agoraTxt_();
    const dados = linhas.map(l => { const x = l.map(v => String(v === null || v === undefined ? '' : v).substring(0, 2000)); return x.slice(0, 16).concat(['', x[16], quando, p.sessao.email]); });
    aba.getRange(aba.getLastRow() + 1, 1, dados.length, COLS_INV.length).setNumberFormat('@').setValues(dados);
    return { ok: true, linhas: dados.length };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
}

/** Troca as linhas do inventário informado pelas da aba temporária. Fotos já gravadas (mesma constatação) são mantidas. */
function concluirImportacaoInventario(token, nomeAba, inventario, resumo) {
  const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao;
  let lock;
  try {
    if (!/^Inventario_novo_\d+$/.test(String(nomeAba))) return { ok: false, erro: 'Aba temporária inválida.' };
    lock = _travar_();
    const tmp = p.ss.getSheetByName(nomeAba); if (!tmp) return { ok: false, erro: 'Aba temporária sumiu.' };
    const novas = tmp.getLastRow() > 1 ? tmp.getRange(2, 1, tmp.getLastRow() - 1, COLS_INV.length).getValues().map(l => l.map(_txt_)) : [];
    if (resumo && resumo.total && Number(resumo.total) !== novas.length) return { ok: false, erro: 'Chegaram ' + novas.length + ' de ' + resumo.total + ' coletas. Nada foi trocado; importe de novo.' };
    const aba = _garantirAba_(p.ss, CONFIG.ABA_INV, COLS_INV);
    const atuais = aba.getLastRow() > 1 ? aba.getRange(2, 1, aba.getLastRow() - 1, COLS_INV.length).getValues().map(l => l.map(_txt_)) : [];
    const fotoAntiga = {};
    atuais.forEach(l => { if (l[0] === inventario && l[3] && l[16]) fotoAntiga[l[3]] = l[16]; });
    novas.forEach(l => { if (!l[16] && fotoAntiga[l[3]]) l[16] = fotoAntiga[l[3]]; });
    const final = atuais.filter(l => l[0] !== inventario).concat(novas);
    if (aba.getLastRow() > 1) aba.getRange(2, 1, aba.getLastRow() - 1, aba.getLastColumn()).clearContent();
    if (final.length) aba.getRange(2, 1, final.length, COLS_INV.length).setNumberFormat('@').setValues(final);
    p.ss.deleteSheet(tmp);
    const comFoto = {}; novas.forEach(l => { if (l[16]) comFoto[l[3]] = 1; });
    _registrarImportacao_(p.ss, p.sessao.email, 'Inventário', (resumo && resumo.arquivo) || inventario, novas.length, 0, 0, 0, 'OK',
      inventario + ' • ' + ((resumo && resumo.naBase) || 0) + ' na base • ' + ((resumo && resumo.foraDaBase) || 0) + ' fora da base • ' + ((resumo && resumo.divergentes) || 0) + ' em outro local');
    _gravarCache_(p.ss);
    return { ok: true, linhas: novas.length, comFoto: Object.keys(comFoto) };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
  finally { if (lock) lock.releaseLock(); }
}

/** Grava um lote de fotos (base64 JPEG/PNG) na pasta do Drive e anota o ID na coleta. fotos = [{cid, tomb, n, b64, tipo}] */
function enviarFotosInventario(token, inventario, fotos) {
  const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao;
  let lock;
  try {
    if (!Array.isArray(fotos) || !fotos.length) return { ok: true, gravadas: 0 };
    if (fotos.length > 120) return { ok: false, erro: 'Lote grande demais.' };
    const pastaRaiz = _pastaFotos_(true);
    const nomeSub = String(inventario || 'Inventário').replace(/[\\\/:*?"<>|]/g, '-').substring(0, 80);
    const it = pastaRaiz.getFoldersByName(nomeSub);
    const pasta = it.hasNext() ? it.next() : pastaRaiz.createFolder(nomeSub);
    const ids = {}, jaTem = {};
    const abaI = p.ss.getSheetByName(CONFIG.ABA_INV);
    if (abaI && abaI.getLastRow() > 1) abaI.getRange(2, 1, abaI.getLastRow() - 1, 17).getValues()
      .forEach(l => { if (String(l[0]) === String(inventario) && String(l[16] || '').trim()) jaTem[String(l[3])] = 1; });
    let puladas = 0;
    fotos.forEach(f => {
      const cid = String(f.cid || '').replace(/[^\w-]/g, ''), tomb = String(f.tomb || '').replace(/\D/g, '');
      if (!cid || !f.b64) return;
      if (jaTem[cid]) { puladas++; return; }   // repetição do mesmo lote: não duplica
      const bytes = Utilities.base64Decode(String(f.b64));
      if (bytes.length > 3 * 1024 * 1024) return;
      const ehPng = bytes[0] === -119 && bytes[1] === 80;
      const ehJpg = bytes[0] === -1 && bytes[1] === -40;
      if (!ehPng && !ehJpg) return;
      const nome = tomb + '_' + cid.substring(0, 8) + '_' + (Number(f.n) || 1) + (ehPng ? '.png' : '.jpg');
      const arq = pasta.createFile(Utilities.newBlob(bytes, ehPng ? 'image/png' : 'image/jpeg', nome));
      ids[cid] = (ids[cid] ? ids[cid] + ';' : '') + arq.getId();
    });
    lock = _travar_();
    const aba = p.ss.getSheetByName(CONFIG.ABA_INV);
    let gravadas = 0;
    if (aba && aba.getLastRow() > 1) {
      const n = aba.getLastRow() - 1;
      const inv = aba.getRange(2, 1, n, 1).getValues(), cids = aba.getRange(2, 4, n, 1).getValues(), col = aba.getRange(2, 17, n, 1);
      const atuais = col.getValues();
      for (let i = 0; i < n; i++) {
        const c = String(cids[i][0]);
        if (ids[c] && String(inv[i][0]) === String(inventario)) { atuais[i][0] = atuais[i][0] ? atuais[i][0] + ';' + ids[c] : ids[c]; gravadas++; }
      }
      col.setNumberFormat('@').setValues(atuais);
    }
    return { ok: true, gravadas: gravadas, arquivos: Object.keys(ids).length, puladas: puladas };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
  finally { if (lock) lock.releaseLock(); }
}

/** Depois das fotos: refaz o arquivo de carga (as fotos entram na ficha). */
function concluirFotosInventario(token, inventario, total) {
  const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao;
  try {
    _gravarCache_(p.ss);
    _logAcao_(p.ss, p.sessao.email, 'Importar inventário (fotos)', inventario, 'OK', total + ' foto(s) gravada(s) na pasta "' + CONFIG.NOME_PASTA_FOTOS + '"');
    return { ok: true };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
}

/** Foto de uma coleta: só arquivos da pasta de fotos do inventário, só para quem está logado. */
function fotoInventario(token, id) {
  const sessao = _sessao_(token);
  if (!sessao) return { expirado: true };
  try {
    id = String(id || '').replace(/[^\w-]/g, '');
    const raiz = _pastaFotos_(false); if (!raiz || !id) return { ok: false, erro: 'Foto indisponível.' };
    const f = DriveApp.getFileById(id);
    const pais = f.getParents(); let ok = false;
    while (pais.hasNext() && !ok) { const p1 = pais.next(); if (p1.getId() === raiz.getId()) ok = true; else { const avos = p1.getParents(); while (avos.hasNext()) if (avos.next().getId() === raiz.getId()) ok = true; } }
    if (!ok) return { ok: false, erro: 'Foto fora da pasta do inventário.' };
    const b = f.getBlob();
    return { ok: true, tipo: b.getContentType(), base64: Utilities.base64Encode(b.getBytes()) };
  } catch (e) { return { ok: false, erro: 'Foto indisponível: ' + (e && e.message ? e.message : e) }; }
}

/** Administrador: grava a correspondência local do inventário → localidade(s) do SIPAC. linhas = [[local, codigos, origem, confianca, obs]] */
function salvarLocaisInventario(token, linhas) {
  const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao;
  let lock;
  try {
    if (!Array.isArray(linhas) || linhas.some(l => !Array.isArray(l) || l.length !== 5 || !String(l[0]).trim())) return { ok: false, erro: 'Correspondência fora do formato esperado.' };
    lock = _travar_();
    const aba = _garantirAba_(p.ss, CONFIG.ABA_INV_LOC, COLS_INV_LOC);
    if (aba.getLastRow() > 1) aba.getRange(2, 1, aba.getLastRow() - 1, aba.getLastColumn()).clearContent();
    const quando = _agoraTxt_();
    if (linhas.length) aba.getRange(2, 1, linhas.length, COLS_INV_LOC.length).setNumberFormat('@')
      .setValues(linhas.map(l => l.map(v => String(v || '').substring(0, 500)).concat([quando, p.sessao.email])));
    _logAcao_(p.ss, p.sessao.email, 'Configurar locais do inventário', '', 'OK', linhas.length + ' local(is)');
    return { ok: true, linhas: linhas.length };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
  finally { if (lock) lock.releaseLock(); }
}

/* ------------------------------------------------------------ */
/*  IMPORTAÇÃO (administrador)                                     */
/*  Bens: iniciar → lotes → histórico → concluir (troca de aba).   */
/*  Cada chamada fica em segundos: sem risco de tempo esgotado.    */
/* ------------------------------------------------------------ */

function _travar_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Outra atualização está em andamento. Tente de novo em instantes.');
  return lock;
}

function iniciarImportacaoBens(token, arquivo, total) {
  const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao;
  let lock;
  try {
    lock = _travar_();
    const ss = _base_();
    ss.getSheets().forEach(a => { if (/^Bens_novo_/.test(a.getName())) ss.deleteSheet(a); });   // restos de tentativa anterior
    const nome = 'Bens_novo_' + Utilities.formatDate(new Date(), CONFIG.FUSO, 'yyyyMMddHHmmss');
    const aba = ss.insertSheet(nome);
    const precisa = Math.max(1000, Number(total || 0) + 10);
    if (aba.getMaxRows() < precisa) aba.insertRowsAfter(aba.getMaxRows(), precisa - aba.getMaxRows());
    if (aba.getMaxColumns() < COLS_BENS.length) aba.insertColumnsAfter(aba.getMaxColumns(), COLS_BENS.length - aba.getMaxColumns());
    aba.getRange(1, 1, 1, COLS_BENS.length).setValues([COLS_BENS]);
    // tudo como texto (datas dd/mm/aaaa, códigos e nº de série longos não podem ser convertidos pelo Sheets);
    // só Valor Entrada e Valor ficam numéricos
    aba.getRange(2, 1, precisa - 1, COLS_BENS.length).setNumberFormat('@');
    aba.getRange(2, COLS_BENS.indexOf('Valor Entrada') + 1, precisa - 1, 2).setNumberFormat('#,##0.00');
    _logAcao_(ss, p.sessao.email, 'Importar bens — início', arquivo || '', 'OK', 'total previsto ' + total);
    return { ok: true, aba: nome, lote: CONFIG.LOTE_MAX };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
  finally { if (lock) lock.releaseLock(); }
}

function enviarLoteBens(token, nomeAba, inicio, linhas) {
  const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao;
  try {
    if (!/^Bens_novo_\d+$/.test(String(nomeAba))) return { ok: false, erro: 'Aba temporária inválida.' };
    if (!Array.isArray(linhas) || !linhas.length) return { ok: true, gravadas: 0 };
    if (linhas.length > CONFIG.LOTE_MAX) return { ok: false, erro: 'Lote maior que ' + CONFIG.LOTE_MAX + ' linhas.' };
    const ruins = linhas.filter(l => !Array.isArray(l) || l.length !== COLS_BENS.length || !/^\d{10}$/.test(String(l[0])));
    if (ruins.length) return { ok: false, erro: ruins.length + ' linha(s) fora do formato esperado (' + COLS_BENS.length + ' colunas, tombamento com 10 dígitos).' };
    const aba = _base_().getSheetByName(nomeAba);
    if (!aba) return { ok: false, erro: 'A aba temporária sumiu. Recomece a importação.' };
    const ini = Number(inicio) + 2;                 // posição fixa: reenviar o mesmo lote não duplica
    aba.getRange(ini, 1, linhas.length, COLS_BENS.length).setValues(linhas.map(l => l.map(v => v === null || v === undefined ? '' : v)));
    return { ok: true, gravadas: linhas.length };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
}

function enviarHistorico(token, linhas) {
  const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao;
  try {
    if (!Array.isArray(linhas) || !linhas.length) return { ok: true, gravadas: 0 };
    if (linhas.length > 5000) return { ok: false, erro: 'Lote de histórico grande demais.' };
    const aba = _garantirAba_(p.ss, CONFIG.ABA_HIST, COLS_HIST);
    const ini = aba.getLastRow() + 1;
    aba.getRange(ini, 1, linhas.length, COLS_HIST.length).setNumberFormat('@')
      .setValues(linhas.map(l => [String(l[0] || ''), String(l[1] || ''), String(l[2] || ''), String(l[3] || ''), String(l[4] || '')]));
    return { ok: true, gravadas: linhas.length };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
}

/** Confere a aba temporária, troca pela aba Bens e refaz o arquivo compacto. */
function concluirImportacaoBens(token, nomeAba, resumo) {
  const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao;
  let lock;
  resumo = resumo || {};
  try {
    lock = _travar_();
    const ss = _base_();
    const nova = ss.getSheetByName(nomeAba);
    if (!nova) return { ok: false, erro: 'Aba temporária não encontrada. Recomece a importação.' };
    const col = nova.getRange(2, 1, Math.max(1, nova.getMaxRows() - 1), 1).getValues();
    let n = 0; while (n < col.length && String(col[n][0]).trim()) n++;
    if (n !== Number(resumo.linhas)) return { ok: false, erro: 'Conferência falhou: chegaram ' + n + ' bens, o arquivo tinha ' + resumo.linhas + '. Nada foi trocado; recomece a importação.' };
    if (nova.getMaxRows() > n + 1) nova.deleteRows(n + 2, nova.getMaxRows() - n - 1);
    const antiga = ss.getSheetByName(CONFIG.ABA_BENS);
    const pos = antiga ? antiga.getIndex() : 1;
    if (antiga) ss.deleteSheet(antiga);
    nova.setName(CONFIG.ABA_BENS);
    ss.setActiveSheet(nova); ss.moveActiveSheet(pos);
    nova.setFrozenRows(1);
    nova.getRange(1, 1, 1, COLS_BENS.length).setFontWeight('bold').setBackground('#0B2C5C').setFontColor('#FFFFFF');
    _gravarCache_(ss);
    _registrarImportacao_(ss, p.sessao.email, 'Bens', resumo.arquivo, n, resumo.novos, resumo.sairam, resumo.alterados, 'OK', resumo.detalhe);
    _logAcao_(ss, p.sessao.email, 'Importar bens', resumo.arquivo || '', 'OK', n + ' bens; novos ' + (resumo.novos || 0) + ', saíram ' + (resumo.sairam || 0) + ', alterados ' + (resumo.alterados || 0));
    return { ok: true, linhas: n };
  } catch (e) {
    try { _logAcao_(p.ss, p.sessao.email, 'Importar bens', resumo.arquivo || '', 'ERRO', String(e.message || e)); } catch (x) {}
    return { ok: false, erro: String(e.message || e) };
  } finally { if (lock) lock.releaseLock(); }
}

/** Unidades e Localidades: tabelas pequenas, gravadas de uma vez (substituem o conteúdo). */
function importarTabela(token, tipo, linhas, resumo) {
  const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao;
  let lock;
  resumo = resumo || {};
  try {
    const def = { Unidades: [CONFIG.ABA_UNID, COLS_UNID], Localidades: [CONFIG.ABA_LOC, COLS_LOC] }[tipo];
    if (!def) return { ok: false, erro: 'Tipo de tabela desconhecido: ' + tipo };
    if (!Array.isArray(linhas) || !linhas.length) return { ok: false, erro: 'Nenhuma linha recebida.' };
    if (linhas.some(l => !Array.isArray(l) || l.length !== def[1].length || !String(l[0]).trim())) return { ok: false, erro: 'Linhas fora do formato esperado (' + def[1].length + ' colunas, código preenchido).' };
    lock = _travar_();
    const ss = _base_();
    const aba = _garantirAba_(ss, def[0], def[1]);
    if (aba.getLastRow() > 1) aba.getRange(2, 1, aba.getLastRow() - 1, aba.getLastColumn()).clearContent();
    aba.getRange(2, 1, linhas.length, def[1].length).setNumberFormat('@').setValues(linhas);
    _registrarImportacao_(ss, p.sessao.email, tipo, resumo.arquivo, linhas.length, resumo.novos, resumo.sairam, resumo.alterados, 'OK', resumo.detalhe);
    _logAcao_(ss, p.sessao.email, 'Importar ' + tipo, resumo.arquivo || '', 'OK', linhas.length + ' linhas');
    return { ok: true, linhas: linhas.length };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
  finally { if (lock) lock.releaseLock(); }
}

function _registrarImportacao_(ss, email, tipo, arquivo, linhas, novos, sairam, alterados, situacao, detalhe) {
  const aba = _garantirAba_(ss, CONFIG.ABA_IMP, COLS_IMP);
  aba.appendRow([Utilities.formatDate(new Date(), CONFIG.FUSO, 'dd/MM/yyyy HH:mm:ss'), email, tipo, arquivo || '', linhas || 0,
    novos || 0, sairam || 0, alterados || 0, situacao, String(detalhe || '').substring(0, 900)]);
}

/* ------------------------------------------------------------ */
/*  CONFIGURAÇÕES (administrador)                                  */
/* ------------------------------------------------------------ */

/**
 * Grava a configuração de exibição/posição.
 * tipo 'unidades':    linhas [Unidade, Código, Exibir(SIM|NÃO), Unidade Mãe, Observação]
 * tipo 'localidades': linhas [Código, Localidade, Exibir(SIM|NÃO), Localidade Mãe, Unidade, Observação]
 * Só as linhas que fogem do padrão precisam ser gravadas (o navegador manda apenas essas).
 */
function salvarConfig(token, tipo, linhas) {
  const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao;
  let lock;
  try {
    const def = { unidades: [CONFIG.ABA_CFG_UNID, COLS_CFG_UNID, 5], localidades: [CONFIG.ABA_CFG_LOC, COLS_CFG_LOC, 6] }[tipo];
    if (!def) return { ok: false, erro: 'Tipo de configuração desconhecido.' };
    if (!Array.isArray(linhas)) return { ok: false, erro: 'Configuração vazia.' };
    if (linhas.some(l => !Array.isArray(l) || l.length !== def[2] || !String(l[0]).trim() || ['SIM', 'NÃO'].indexOf(String(l[2])) < 0))
      return { ok: false, erro: 'Configuração fora do formato esperado.' };
    lock = _travar_();
    const aba = _garantirAba_(p.ss, def[0], def[1]);
    if (aba.getLastRow() > 1) aba.getRange(2, 1, aba.getLastRow() - 1, aba.getLastColumn()).clearContent();
    const quando = Utilities.formatDate(new Date(), CONFIG.FUSO, 'dd/MM/yyyy HH:mm');
    if (linhas.length) aba.getRange(2, 1, linhas.length, def[1].length).setNumberFormat('@').setValues(linhas.map(l => l.map(v => String(v || '')).concat([quando, p.sessao.email])));
    _logAcao_(p.ss, p.sessao.email, 'Configurar ' + tipo, '', 'OK', linhas.length + ' ajuste(s)');
    return { ok: true, linhas: linhas.length };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
  finally { if (lock) lock.releaseLock(); }
}

/** Refaz o arquivo compacto a partir da aba Bens — rode no editor se editar a aba à mão. */
function refazerCache() {
  _soDono_('refazerCache');
  const c = _gravarCache_(_base_());
  Logger.log('Arquivo compacto refeito: ' + c.linhas.length + ' bens.');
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
/**
 * Importação por link (admin): baixa o relatório de um link do Dropbox ou do Google Drive
 * e devolve o conteúdo em base64 para o navegador ler como se fosse um arquivo escolhido.
 * Dropbox: link de compartilhamento (troca dl=0 por dl=1). Drive: link do arquivo (/file/d/ID ou ?id=ID).
 */
function baixarArquivoLink(token, url) {
  const sessao = _sessao_(token);
  if (!sessao) return { expirado: true };
  if (!sessao.admin) return { ok: false, erro: 'Somente o administrador executa esta ação.' };
  try {
    url = String(url || '').trim();
    if (!/^https:\/\//i.test(url)) return { ok: false, erro: 'Cole um link completo (https://…).' };
    const host = (url.match(/^https:\/\/([^\/?#]+)/i) || [])[1].toLowerCase();
    const LIMITE = 45 * 1024 * 1024, DIRETO = 8 * 1024 * 1024;   // acima de DIRETO vai para um arquivo temporário lido em partes
    let blob, nome = '';
    if (/(^|\.)(drive|docs)\.google\.com$/.test(host)) {
      const id = (url.match(/\/d\/([\w-]{20,})/) || url.match(/[?&]id=([\w-]{20,})/) || [])[1];
      if (!id) return { ok: false, erro: 'Não achei o ID do arquivo no link do Drive.' };
      const f = DriveApp.getFileById(id);
      if (f.getSize() > LIMITE) return { ok: false, erro: 'Arquivo grande demais (' + Math.round(f.getSize() / 1048576) + ' MB).' };
      blob = f.getBlob(); nome = f.getName();
    } else if (/(^|\.)dropbox\.com$|(^|\.)dropboxusercontent\.com$/.test(host)) {
      let u = url;
      if (/(^|\.)dropbox\.com$/.test(host)) u = /[?&]dl=\d/.test(u) ? u.replace(/([?&])dl=\d/, '$1dl=1') : u + (u.indexOf('?') >= 0 ? '&' : '?') + 'dl=1';
      const r = _buscarUrl_(u, { followRedirects: true });
      blob = r.getBlob();
      const cd = String((r.getAllHeaders() || {})['Content-Disposition'] || (r.getAllHeaders() || {})['content-disposition'] || '');
      const m = cd.match(/filename\*=UTF-8''([^;]+)/i) || cd.match(/filename="?([^";]+)"?/i);
      nome = m ? decodeURIComponent(m[1]) : decodeURIComponent((u.split('?')[0].split('/').pop()) || '');
      if (/text\/html/i.test(blob.getContentType() || '') && !/\.html?$/i.test(nome)) return { ok: false, erro: 'O link abriu uma página, não o arquivo. Confira se é um link de compartilhamento do arquivo.' };
    } else {
      return { ok: false, erro: 'Use um link do Dropbox ou do Google Drive.' };
    }
    const bytes = blob.getBytes();
    if (!bytes.length) return { ok: false, erro: 'O arquivo do link veio vazio.' };
    if (bytes.length > LIMITE) return { ok: false, erro: 'Arquivo grande demais (' + Math.round(bytes.length / 1048576) + ' MB).' };
    _logAcao_(SpreadsheetApp.openById(CONFIG.ID_BASE), sessao.email, 'Relatório por link', nome, 'OK', bytes.length + ' bytes • ' + host);
    if (bytes.length > DIRETO) {
      const pasta = CONFIG.ID_PASTA ? DriveApp.getFolderById(CONFIG.ID_PASTA) : DriveApp.getRootFolder();
      const tmp = pasta.createFile(Utilities.newBlob(bytes, 'application/octet-stream', 'temp_link_' + Date.now() + '.bin'));
      return { ok: true, nome: nome || 'arquivo', tamanho: bytes.length, temp: tmp.getId() };
    }
    return { ok: true, nome: nome || 'arquivo', tamanho: bytes.length, base64: Utilities.base64Encode(bytes) };
  } catch (e) {
    return { ok: false, erro: 'Falha ao baixar o link: ' + (e && e.message ? e.message : e) };
  }
}

/* ---------- Manual da atualização (PDF guardado na pasta do sistema, privado) ---------- */
const NOME_MANUAL = 'Manual - Atualização da base pelo SIPAC.pdf';

/** Usuário logado: devolve o manual em PDF (base64). */
function obterManual(token) {
  const sessao = _sessao_(token);
  if (!sessao) return { expirado: true };
  try {
    const id = _PROPS_.getProperty('ID_MANUAL');
    if (!id) return { ok: false, erro: 'O manual ainda não foi publicado no sistema.' };
    const f = DriveApp.getFileById(id);
    _registrar_(sessao.email, 'Abriu o manual', f.getName(), 'OK', '');
    return { ok: true, nome: f.getName(), url: f.getUrl(), atualizado: Utilities.formatDate(f.getLastUpdated(), CONFIG.FUSO, 'dd/MM/yyyy HH:mm'),
      base64: Utilities.base64Encode(f.getBlob().getBytes()) };
  } catch (e) { return { ok: false, erro: 'Não consegui abrir o manual: ' + (e && e.message ? e.message : e) }; }
}

/** Administrador: publica (ou troca) o manual a partir de um link do Dropbox ou do Google Drive. */
function publicarManualPorLink(token, url) {
  const p = _prepararAcao_(token); if (p.erroPadrao) return p.erroPadrao;
  let lock;
  try {
    const r = baixarArquivoLink(token, url);
    if (!r || !r.ok) return r || { ok: false, erro: 'Falha ao baixar o link.' };
    const bytes = Utilities.base64Decode(r.base64);
    if (!(bytes.length > 4 && bytes[0] === 37 && bytes[1] === 80 && bytes[2] === 68 && bytes[3] === 70)) return { ok: false, erro: 'O arquivo do link não é um PDF.' };
    if (!CONFIG.ID_PASTA) return { ok: false, erro: 'Pasta do sistema (ID_PASTA) não configurada.' };
    lock = _travar_();
    const novo = DriveApp.getFolderById(CONFIG.ID_PASTA).createFile(Utilities.newBlob(bytes, 'application/pdf', NOME_MANUAL));
    const antigo = _PROPS_.getProperty('ID_MANUAL');
    _PROPS_.setProperty('ID_MANUAL', novo.getId());
    if (antigo && antigo !== novo.getId()) { try { DriveApp.getFileById(antigo).setTrashed(true); } catch (e) {} }
    _logAcao_(p.ss, p.sessao.email, 'Publicou o manual', r.nome || NOME_MANUAL, 'OK', bytes.length + ' bytes');
    return { ok: true, nome: NOME_MANUAL, tamanho: bytes.length, url: novo.getUrl() };
  } catch (e) { return { ok: false, erro: 'Falha ao publicar o manual: ' + (e && e.message ? e.message : e) }; }
  finally { if (lock) lock.releaseLock(); }
}

/** Lê uma parte de um arquivo temporário criado por baixarArquivoLink (arquivos grandes). */
function lerParteTemp(token, id, inicio, tamanho) {
  const sessao = _sessao_(token);
  if (!sessao) return { expirado: true };
  if (!sessao.admin) return { ok: false, erro: 'Somente o administrador executa esta ação.' };
  try {
    const f = DriveApp.getFileById(String(id || ''));
    if (!/^temp_link_\d+\.bin$/.test(f.getName())) return { ok: false, erro: 'Arquivo temporário inválido.' };
    const b = f.getBlob().getBytes(); inicio = Math.max(0, Number(inicio) || 0); tamanho = Math.min(6 * 1024 * 1024, Number(tamanho) || 0);
    return { ok: true, total: b.length, base64: Utilities.base64Encode(b.slice(inicio, inicio + tamanho)) };
  } catch (e) { return { ok: false, erro: String(e.message || e) }; }
}
function apagarTemp(token, id) {
  const sessao = _sessao_(token);
  if (!sessao || !sessao.admin) return { ok: false };
  try { const f = DriveApp.getFileById(String(id || '')); if (/^temp_link_\d+\.bin$/.test(f.getName())) f.setTrashed(true); return { ok: true }; } catch (e) { return { ok: false }; }
}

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
