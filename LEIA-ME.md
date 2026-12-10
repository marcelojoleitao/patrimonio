# Modelo — Sistemas PRF (padrão Painel da Frota)

Esqueleto de um sistema novo da 16ª SPRF/CE. Já vem com:
- login pela SGP (e-mail funcional + matrícula) e sessão de 6 h;
- perfil de administrador;
- topo em duas camadas, abas, KPIs, tabela com busca, ordenação e CSV, ficha lateral (gaveta) e avisos (toast);
- registro de ações, carregamento do HTML/JS pelo GitHub e versionamento.

A identidade visual (`Estilos.html`) é a mesma do Painel da Frota e **não deve ser alterada em um sistema só**.

Padrão completo: `PADRAO-SISTEMAS-PRF.md` (projeto "Sistemas PRF").

## Arquivos
| Arquivo | O que é | Como chega ao ar |
|---|---|---|
| `Codigo.gs` | Servidor: CONFIG, entrada, login, dados, ações, log | Colar no editor + **Implantar → Nova versão** |
| `Atualizador.gs` | Busca o HTML no GitHub | Colar uma vez (trocar `GITHUB.repo`) |
| `App.html`, `Login.html`, `Estilos.html`, `Scripts.html` | Tela | **GitHub** (push e recarregar) |
| `appsscript.json` | Manifesto | Colar uma vez |
| `versionar.sh`, `VERSAO.txt` | Versão única | Repositório |

## Criar um sistema a partir do modelo
1. **GitHub:** crie um repositório **privado** `marcelojoleitao/<sistema>` e copie para ele o conteúdo desta pasta.
2. **Apps Script:** crie um projeto novo na conta `marcelo.leitao@prf.gov.br`.
   - Arquivos: `Codigo.gs`, `Atualizador.gs` e os 4 HTML (o conteúdo local só serve de reserva).
   - Em Configurações do projeto, ative "Mostrar appsscript.json" e cole o manifesto.
3. **Propriedades do script** (Configurações → Propriedades do script):
   - `GITHUB_TOKEN`: token *fine-grained*, só leitura de **Contents** daquele repositório. Nunca colar o token no código ou em chat.
   - `HTML_ORIGEM` = `github`
4. **Ajustes:**
   - `Atualizador.gs` → `GITHUB.repo`;
   - `Codigo.gs` → `CONFIG`: `TITULO`, `NOME_CURTO`, `SUBTITULO`, `ID_BASE`, `ABA_DADOS`, `COL_CHAVE`, `ADMINS`;
   - `Scripts.html` → `CHAVE_TOKEN` (nome único por sistema).
5. **No editor, rode** `diagnosticarLogin()` e `diagnosticarHtml()` e autorize as permissões.
6. **Implantar** → Nova implantação → Aplicativo da Web → Executar como **Eu** → Acesso: **PRF**.
7. **Planilha de teste:** aba `Dados` com cabeçalho na linha 1 (ex.: `ID | Unidade | Descrição | Valor | Anotações`). O sistema já lista, busca, abre a ficha e anota.

## Dia a dia
- Mudou HTML/CSS/JS: `./versionar.sh X.Y.Z` → validar → commit → push → recarregar a página.
- Mudou o `Codigo.gs`: o mesmo, **e** colar no editor → salvar → **Implantar → Gerenciar implantações → editar → Nova versão**.
- Validação antes do push:
  ```bash
  cp Codigo.gs /tmp/c.js && cat Atualizador.gs >> /tmp/c.js && node --check /tmp/c.js
  python3 -c "import re;s=open('Scripts.html').read();open('/tmp/s.js','w').write('\n'.join(re.findall(r'<script>(.*?)</script>',s,re.S)))" && node --check /tmp/s.js
  ```

## Onde mexer para fazer o sistema
- **Servidor:** `carregarDados()` (o que a tela recebe) e as ações (modelo: `exemploAnotar`). Ações de admin sempre com `_prepararAcao_` + `_logAcao_`.
- **Tela:** abas no `App.html` (`data-aba` + `<section id="aba-…">`), a lista `ABAS`/`ABAS_ADMIN` e as funções `render…` em "TELAS DO SISTEMA" no `Scripts.html`.
- **Não mexer:** blocos marcados "padrão" (login, sessão, entrada, `servidor()`, toast, gaveta, estilos). Melhorias neles valem para todos os sistemas e devem ser levadas ao modelo.
