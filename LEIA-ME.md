# Patrimônio — 16ª SPRF/CE

Painel do patrimônio móvel da SPRF/CE a partir dos relatórios do SIPAC. Segue o padrão dos Sistemas PRF (modelo: Painel da Frota): login SGP, mesmo `Estilos.html`, HTML/JS vindos do GitHub e `Codigo.gs` colado no editor.

## Telas
- **Painel**: indicadores e gráficos (tipo de material, valor, unidade, localidade, ano de tombamento, estado, detentores, responsáveis). Clicar numa barra filtra.
- **Bens**: tabela com filtros laterais (unidade, localidade, tipo de material, status, estado, responsável, detentor, terceiro, UG, ano, marca), busca, escolha de colunas, **CSV** e **Relatório** agrupado por unidade › localidade para imprimir ou salvar em PDF. Clicar no bem abre a **ficha** (identificação, onde está e com quem, valores, aquisição, características do SIPAC, histórico de mudanças e o espaço das fotos).
- **Estrutura**: árvore unidades › localidades › sublocalidades com nº de bens, valor, chefe e responsável; lista de responsáveis e de detentores.
- **Atualizar** (administrador): importa os 3 relatórios do SIPAC, com o passo a passo de onde gerar cada um.
- **Configurações** (administrador): exibir ou ocultar unidades e localidades (ex.: as "DESATIVAR") e mudar onde ficam na árvore.
- **Registro** (administrador): log de ações.

## Instalação (uma vez)
1. No projeto Apps Script, cole `Codigo.gs`, `Atualizador.gs` e `appsscript.json` (e, como reserva, os HTML).
2. Propriedades do script: `GITHUB_TOKEN` (token fine-grained só leitura deste repositório) e `HTML_ORIGEM = github`.
3. Rode **`instalarPatrimonio()`**: cria a pasta **App Patrimônio** (ao lado da "App Frota", se existir) e a planilha **Patrimônio 16ª SPRF - Base de Dados**, e grava `ID_BASE` e `ID_PASTA` nas Propriedades do script. Veja os links no registro de execução.
4. Rode `diagnosticarHtml()` e `diagnosticarLogin()` e autorize os acessos.
5. Implantar → Gerenciar implantações → editar → **Nova versão** (ou `atualizarDoGitHub()`).
6. Abra o sistema, aba **Atualizar**, e importe na ordem: Unidades → Localidades → Bens.

## Atualização da base (3 arquivos do SIPAC)
| # | Relatório | Onde | Arquivo |
|---|---|---|---|
| 1 | Hierarquia de Unidades | Requisições → Unidades Organizacionais/Orçamentárias → raiz SPRF/CE (10.16) → Listar responsáveis → **Hierarquia Orçamentária**. Copiar a página (Ctrl+A, Ctrl+C) e colar. | texto / .html |
| 2 | Localidades | Patrimônio → Cadastros → Localidade → Listar/Alterar → Apenas Ativas → **Planilha** | .xls (~45 KB) |
| 3 | Bens (principal) | Patrimônio → Consultas → Consulta Geral → Localização: Unidade Responsável **SPRF/CE (10.16)** + Incluir Unidades Vinculadas; Outras: **Sem Bens Alienados**; Ordenar Nº Tombamento; **Planilha** | .csv (~10 MB, ~4 min no SIPAC) |

- Cada arquivo é lido e conferido no navegador; nada é gravado antes do resumo (novos, saíram, alterados).
- Os bens vão em lotes de 2.000 para uma aba temporária e só substituem a aba **Bens** depois de conferida a quantidade — cada chamada leva segundos (sem risco de tempo esgotado). Se falhar no meio, a base anterior continua valendo.
- Mudanças por bem (unidade, localidade, responsável, detentor, status, estado, valor, entrada/saída) vão para a aba **Historico** e aparecem na ficha.
- Os bens chegam ao navegador por um arquivo compacto no Drive (`cache_bens_patrimonio.json`), refeito a cada importação. Se editar a aba Bens à mão, rode `refazerCache()`.

## Regras de ligação
- Tipo de material = 4 primeiros dígitos do Código Material (nomes na aba **Grupos**).
- Localidade pertence à unidade informada no relatório de Localidades (não ao código). Sublocalidade = localidade cujo código começa pelo código de outra da mesma unidade.
- Unidade-mãe = maior prefixo do código; o que não se encaixa vai para a Superintendência e pode ser reposicionado em **Configurações**.

## Fluxo de mudanças
Editar → `./versionar.sh X.Y.Z` → validar a sintaxe → commit → push. HTML/JS: no ar ao recarregar. `Codigo.gs`: colar + nova versão da implantação.
