/**
 * ============================================================
 *  ATUALIZADOR — Patrimônio (modo LOCAL desde a v1.4.0)
 *
 *  Por segurança, o sistema NÃO busca mais as telas no GitHub a cada
 *  carregamento: App, Login, Estilos e Scripts ficam neste projeto e
 *  só mudam quando uma nova versão da implantação é publicada.
 *  O repositório (privado) serve apenas de histórico/backup do código.
 *
 *  Foram retiradas as funções públicas definirTokenGitHub() e
 *  atualizarDoGitHub(): qualquer função sem "_" no fim pode ser chamada
 *  pelo navegador, e essas permitiam trocar o token ou o código.
 *
 *  O modo GitHub só volta se a propriedade do script HTML_ORIGEM for
 *  "github" (não recomendado) — aí o token precisa ser colocado à mão
 *  em Configurações do projeto › Propriedades do script › GITHUB_TOKEN.
 * ============================================================
 */

const GITHUB = {
  repo:   'marcelojoleitao/patrimonio',
  branch: 'main'
};

/** Lê um arquivo do repositório (só usado se HTML_ORIGEM = github). */
function _baixarDoGitHub_(caminho) {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN') || '';
  const url = 'https://api.github.com/repos/' + GITHUB.repo + '/contents/' + encodeURIComponent(caminho).replace(/%2F/g, '/') + '?ref=' + GITHUB.branch;
  const cab = { Accept: 'application/vnd.github.raw' };
  if (token) cab.Authorization = 'Bearer ' + token;
  const r = UrlFetchApp.fetch(url, { headers: cab, muteHttpExceptions: true });
  const codigo = r.getResponseCode();
  if (codigo === 404) return null;
  if (codigo !== 200) throw new Error('GitHub devolveu ' + codigo + ' para ' + caminho + ': ' + r.getContentText().substring(0, 300));
  return r.getContentText();
}
