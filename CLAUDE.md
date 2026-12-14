# Dashboard NPS — PWR Gestão

Dashboard HTML estático (`index.html`) com o relatório gerencial da campanha de NPS,
hospedado na Vercel para a alta cúpula da empresa acompanhar quem já respondeu e
quem falta cobrar.

## Status atual (22/ago/2026)

Resolvido. A sessão anterior do Claude Code Web tinha construído toda a automação
abaixo, mas não conseguiu dar `git push` (a integração do Claude com o GitHub nesta
conta só tem OAuth de leitura — "Resource not accessible by integration"). O código
foi entregue como zip e commitado/pushado localmente com sucesso nesta sessão: o
problema era mesmo restrito à integração remota, não ao código.

- ✅ **Repositório GitHub:** https://github.com/victorgomes-ops/nps — branch `main`,
  com as credenciais de git já configuradas na máquina (push local funciona normal).
- ✅ **Vercel já está publicado e atualizado** (`relatorio-gerencial-nps.vercel.app`,
  projeto `relatoriogerencialnps`), com dados reais de Agosto/2026 (40 projetos NPS,
  1266 alocações, 106 ativos). O deploy é via API (script), não Git-linkado — dar
  push no GitHub não publica sozinho na Vercel, é preciso rodar
  `scripts/deploy-vercel.mjs` (ver fluxo abaixo).
- **URL de produção:** relatorio-gerencial-nps.vercel.app
- **Vercel Project ID:** ver `drive-config.json` (`vercel.projectId`)
- **NUNCA fazer deploy no projeto:** `alocacao-pwr.vercel.app` (outro dashboard, não relacionado)

### Armadilha conhecida: `npm install` dentro do Google Drive

Este repositório vive em `G:\Meu Drive\...` (pasta sincronizada pelo Google Drive
Desktop). Rodar `npm install` diretamente aqui **corrompe arquivos silenciosamente**
(ex.: `node_modules/xlsx/package.json` vira 0 bytes, erro `ERR_INVALID_PACKAGE_CONFIG`
ao dar `require`) — é um problema conhecido do filesystem virtual do Google Drive
com a extração de tarball do npm, não um bug do projeto.

Workaround (se precisar reinstalar `node_modules`):
```bash
mkdir /c/temp-nps-install && cp package.json /c/temp-nps-install/
cd /c/temp-nps-install && npm install
cp -r node_modules "G:/Meu Drive/Victor Gomes/App_NPS/"
```
Ou seja: instale numa pasta local (fora do Drive) e copie o `node_modules` resultante
por cima — copiar arquivos prontos funciona bem, só a extração ao vivo do npm que
falha nesse filesystem.

### Bug corrigido: `build-data.mjs` apagava a `</div>` do subtítulo Gerencial a cada rodada

Em 22-24/ago/2026, a tabela "Equipe" da aba Gerencial ficou do lado dos gráficos em
vez de embaixo (bug de `<div class="gsub">` sem fechar) — e voltava **toda vez** que
a aba de dados era atualizada, mesmo depois de corrigido. Cheguei a suspeitar do
Google Drive revertendo o arquivo sozinho (fica sincronizado em `G:\Meu Drive\...`),
mas a causa real era outra e já foi corrigida em `scripts/build-data.mjs`
(commit `9d27caf`): a função `atualizaPeriodo()` usava a regex
`/Painel executivo — Campanha de NPS (\S+)/` para descobrir o texto atual do
período. Como "Agosto/2026" fica colado no `</div>` de fechamento sem espaço, o
`\S+` (guloso, não para em `<`) capturava `"Agosto/2026</div>"` inteiro, e o
`replaceAll` seguinte apagava a tag ao substituir pelo mesmo texto sem ela — ou
seja, **o próprio script de atualização quebrava a correção a cada execução**,
não o Google Drive. A regex agora é `([^\s<]+)`, que para antes do `<`.

Mesmo com a causa raiz corrigida, mantenha o hábito (documentado também em
`.claude/skills/atualizar-nps/SKILL.md`, passo 0/3) de conferir o `git diff`
completo do `index.html` antes de commitar — não só o `--stat` — e desconfiar se
aparecer qualquer linha fora dos 3 arrays de dados (`currentNps`, `currentAloc`,
`currentUsers`). É uma boa prática geral, não só para este bug específico.

## Como funciona

`index.html` é auto-contido: os dados das 3 bases (NPS, Alocações, Usuários) ficam
embutidos como arrays/Set JavaScript literais no próprio arquivo (variáveis
`currentNps`, `currentAloc`, `currentUsers`), então a alta cúpula abre o link e o
relatório já aparece pronto, sem precisar fazer upload de nada.

O próprio HTML também tem um upload manual client-side (abas "Cobrança" → botões de
upload) que usa a mesma lógica de leitura (`parseNpsSheet` etc.) — o script
`scripts/build-data.mjs` replica exatamente essa lógica no servidor, para que o
resultado automático seja idêntico ao que um upload manual pelo navegador geraria.

### Regra de "quem é responsável por cobrar NPS de um projeto"

Uma pessoa entra na aba "Cobrança" (e nas tabelas Sócios/Seniores/Plenos da aba
Gerencial, que usam o mesmo cálculo — `processConsolidado()`) para um projeto quando:
1. é Gerente de Projeto ou Scrum Master do contrato (aba NPS-Campanha), OU
2. está alocada nele com cargo Pleno / Consultor III (qualquer tipo de vínculo), OU
3. (desde 09/set/2026) é Senior/Sócio alocado como **Fixo** nele, mesmo sem ser
   Gerente/Scrum do projeto.

O item 3 foi adicionado depois que o Victor notou que Elias Vilela está Fixo em
Illa Mare mas não é líder do projeto lá — como a regra original só cobria
Pleno/Consultor III por alocação (assumindo que Senior/Sócio sempre apareceriam via
liderança em outro projeto), ele nunca aparecia na cobrança daquele projeto
específico. Checando a base inteira, o mesmo padrão também valia pra Victor Viana
(Ono Mar) e Lucas Brinati (Picanha do Jonas) — corrigido junto (commit `b0e04e0`,
função `isSeniorOuSocioFixo()`). Vínculos Eventual/Provisório/Deslocamento de
Senior/Sócio continuam de fora — só "Fixo" conta.

### Gotcha: nome de projeto pode divergir (acento/grafia) entre NPS-Campanha e Alocações

`processConsolidado()` cruza os projetos das duas bases pelo nome (`Nome Contrato`
no NPS-Campanha, `Projeto` nas Alocações). Achado em 10/set/2026: o mesmo projeto
estava gravado como `"Iseletrica"` (sem acento) numa base e `"Iselétrica"` (com
acento) na outra — cruzamento por string exata fazia a alocação da Débora Nunes
nesse projeto sumir silenciosamente da cobrança, sem erro nenhum. Corrigido casando
por nome normalizado (`normalizaNome()` — sem acento, uppercase), guardando a
grafia do NPS-Campanha à parte só pra exibição (commit `b901b88`). Se um projeto
"sumir" de alguém que você sabe que está alocado nele, suspeite primeiro de
divergência de grafia entre as duas bases antes de qualquer outra coisa.

## Fluxo "atualizar e publicar"

Quando o Victor pedir para **atualizar e publicar** (ou variações: "atualizar nps",
"publicar relatório", "atualizar dashboard"), siga a skill em
`.claude/skills/atualizar-nps/SKILL.md`. Resumo do fluxo:

1. Baixar as 3 bases do Google Drive (IDs em `drive-config.json`) via Google Drive MCP.
2. `node scripts/build-data.mjs <nps.xlsx> <aloc.xlsx> <usuarios.xlsx> index.html`
   — reprocessa e reembute os dados no HTML.
3. Commit + push do `index.html` atualizado.
4. `VERCEL_TOKEN=... node scripts/deploy-vercel.mjs` — publica em produção.

## Sorteio NPS (em construção, ago/2026)

Feature nova: aba "Sorteio NPS" que sorteia/seleciona projetos elegíveis pra próxima
campanha, cruzando `Contratos.xlsx` + `Usuários.xlsx` + a aba "Histórico de
aplicação" (dentro de `NPS - Campanha.xlsx`). Script: `scripts/build-sorteio.mjs`
(uso: `node scripts/build-sorteio.mjs <contratos.xlsx> <usuarios.xlsx>
<nps-campanha.xlsx> <AAAA-MM-rótulo> index.html`). Detalhes de critérios e bugs já
corrigidos: ver histórico de commits com `sorteio` na mensagem.

### Gabarito do sorteio = fórmulas do Excel (NPS - Campanha.xlsx)

O "gabarito" que o Victor usa pra conferir o sorteio está dentro do próprio
`NPS - Campanha.xlsx`: a aba **"Base fonte"** (cópia de Contratos + colunas de
critério com fórmulas) e a aba **"Resumo Base Fonte"** (pivot dos projetos APTO).
A fórmula da coluna A é `Ativo` + `Data Término Vendido > HOJE()+30` + `Dias de
início >= 90` + `DATEDIF(último NPS, HOJE(), "M") >= 6` + `Projeto Interno = "Não"`.
Pra comparar, replique essa fórmula nos contratos e confira se o pool do app fecha
com os APTO (em 07/10/2026 fechou 63 = 63, sem diferença nos dois sentidos).

Duas causas já vistas de divergência (investigação de 07/10/2026, quando 32
projetos do gabarito faltavam no app):
1. **Cooldown:** o script usava janela de meses de calendário (abr a set bloqueava
   abril); o Excel usa `DATEDIF "M"` (meses completos até hoje) e libera quem teve
   NPS há exatos 6 meses. Corrigido: `build-sorteio.mjs` agora calcula meses
   completos até HOJE (26 contratos voltaram, ex: ACB Seguros, ACT).
2. **Contratos.xlsx desatualizado no Drive:** o Excel tinha as renovações
   (Data Término Vendido +1 ano) e o Contratos.xlsx não, então 6 contratos caíam
   no filtro de término (ex: Casa Di Campo - ACG). Não é bug de código: antes de
   gerar o sorteio, confirme que o Contratos.xlsx é a extração mais recente.

3. **Data de término (corrigido em 05/11/2026):** o script olhava `Data Término
   Previsto` antes do `Vendido`. Em 5 contratos ativos o Previsto era antigo
   (2023-2025, nunca atualizado nas renovações) e o Vendido estava no futuro, então
   o script os descartava por "terminar em menos de 30 dias" (caso que apareceu:
   Pronutrir - ACG, APTO no Excel). Agora `build-sorteio.mjs` usa o Vendido, igual ao
   Excel, e só cai no Previsto se o Vendido estiver vazio.

Diferenças de regra que ainda existem mas não afetaram nenhum caso até agora: o
Excel casa nome exato (o script ignora acento) e exige `Projeto Interno = "Não"`
(o script só barra "Sim").

**Sobra esperada na comparação (05/11/2026: pool 60 no app × 61 APTO no Excel):** a
aba "Base fonte" é uma cópia de Contratos colada no Excel e pode estar mais velha
que o `Contratos.xlsx` do Drive. Em 05/11 as 3 diferenças vinham disso, não de bug:
Norte Geradores - ACG e Capital Upgrade - Espião já constavam como Inativo (término
real 03/11 e 21/10) no Contratos.xlsx mas Ativo na Base fonte, e a DIMAX tinha o
Vendido renovado para 26/12/2026 no Contratos.xlsx (25/09/2026 na Base fonte). Ao
achar diferença, compare linha a linha as duas fontes antes de mexer no script: vale
a mais recente.

**Troca de Scrum feita só na "Base fonte" não chega ao app (05/11/2026):** o Victor
trocou o Scrum Master de 12 contratos (saiu Rafael Honorato) editando a aba "Base
fonte" do `NPS - Campanha.xlsx`, mas o `Contratos.xlsx` do Drive (que o sorteio lê)
seguiu com o Rafael. Por isso, a cada sorteio, compare as colunas Gerente de Projeto /
Scrum Master / Status do Projeto da "Base fonte" com o Contratos.xlsx, chaveando por
`Código - Op e Fin` (cuidado: há linhas com esse código vazio, que casam entre si e
bagunçam o patch; filtre só os códigos que mudaram). Se divergir, aplique o patch numa
cópia do Contratos (no scratchpad, sem mexer em `data/contratos.xlsx`), gere o sorteio
com ela e peça ao Victor a mesma edição na fonte, senão a próxima extração do sistema
volta o Scrum antigo.

### Pessoas fora do sorteio (lista fixa)

`FORA_DO_SORTEIO` no topo de `scripts/build-sorteio.mjs` tira pessoas da conta de
Senior/Sócio: elas não geram o aviso "sem projeto elegível pra representá-lo" nem
aparecem na tabela Por Gerente da Campanha Atual. Desde 07/10/2026 tem só o
**Paulo Vitor** (Sócio), que não participa dos projetos por enquanto, a pedido do
Victor — vale a partir dos próximos sorteios (o de Outubro já publicado ainda o
mostra). Pra ele voltar, é só tirar o nome da lista. A alternativa (marcar
`Ativo = Não` no Usuarios.xlsx) mexeria também no resto do app, então não foi usada.

Três abas relacionadas:
- **Sorteio NPS**: pool inteiro elegível, dividido em "com Senior" / "sem Senior"
  (conforme Gerente OU Scrum Master do projeto ser Senior) + "NPS Término". Escolha
  100% manual via checkbox — nada pré-marcado. Botão "Validar sorteio" gera a aba
  Campanha Atual.
- **Campanha Atual**: relatório gerencial (tabela + pivôs por Gerente/Aplicação +
  totais) gerado pelo "Validar sorteio". A validação em si **só existe no navegador
  de quem validou** (memória da aba: some ao recarregar, e eu não enxergo o navegador
  dele). Pra ficar oficial pra todo mundo, o Victor manda o XLSX do botão "Exportar XLSX"
  (cai em `Downloads\campanha-atual-<Mês>-<Ano>.xlsx`; desde 03/12/2026 a aba tem
  "Exportar XLSX" e "Exportar HTML" no lugar do CSV, só nela — Sorteio e Histórico
  continuam exportando CSV) ou um print da lista, e eu rodo
  `node scripts/build-campanha.mjs <lista.xlsx> index.html --validado-em=AAAA-MM-DDTHH:mm`
  (lê a 1ª aba do XLSX; CSV com as mesmas colunas também continua valendo),
  que casa cada linha com o `currentSorteio` e grava `currentCampanhaAtual` no HTML
  (sem o aviso de "prévia"). Se vier só o print, transcreva Nome Fantasia / Nome Projeto /
  Aplicação pra um CSV em `data/` e confira contagem e valor total contra o print.
  O "Exportar HTML" gera um arquivo único e autocontido (identidade PWR, KPIs, projetos,
  Por Gerente, Tipo de Aplicação, rodapé) pra mandar por e-mail/WhatsApp; é só leitura,
  não alimenta o `build-campanha.mjs`. Layout (decidido com o Victor em 03/12/2026):
  cabeçalho, 3 indicadores, UMA tabela de projetos (com a coluna Aplicação) e embaixo Por
  Gerente + Tipo de Aplicação lado a lado. A tabela é compacta (`table.proj`: letra 12 px,
  linha ~22 px) e as colunas se ajustam ao conteúdo (`width:auto` + `nowrap`); o `main`
  usa `width:max-content`, então a página tem só a largura da tabela (~960 px) e fica
  centralizada. O Victor pediu o ajuste de coluna e "um pouquinho" mais de fonte em
  04/12/2026. Não voltar pra "folha" com 3 blocos por tipo e zoom automático: foi
  tentada (commit `84b1a25`) e o Victor achou pior.
  Feito assim pra Dezembro/2026 (03/12/2026): 42 projetos, 36 clientes, R$ 362.882,87
  — a lista do print tinha 43 e o Victor mandou tirar a RJ Distribuidora. Se o sorteio
  for regenerado depois, a campanha oficial já gravada não muda (é congelada).
  **Aplicação "Cancelamento" (03/12/2026):** na campanha de Dezembro o Victor incluiu
  também clientes que cancelaram em 2026 e não responderam NPS no ano (cruzamento do
  "Controle de Cancelamento de Projetos.xlsx" — pasta `1 - Atualização Periódica` — com
  o Histórico de Aplicação). Esses projetos já estão inativos, então não vêm do sorteio:
  ele manda a lista pronta (Nome Fantasia; Nome Projeto; Gerente; Scrum; Parcela;
  Aplicação = "Cancelamento") e o `build-campanha.mjs` aceita várias listas
  (`<sorteio.csv> <cancelamento.csv> index.html`), gravando-as em
  `currentCampanhaAtual.cancelamento`. Se o cliente já estiver na campanha como
  Aleatório/Término (aconteceu com Arte Produções, Serra Tubos e Telhas Marian), a
  linha de Cancelamento é pulada pra não pesquisar duas vezes nem somar o valor em
  dobro. Dezembro/2026: 22 Aleatório + 20 Término + 19 Cancelamento = 61 projetos, 55
  clientes, R$ 488.760,04. As listas ficam em `data/campanha-dezembro-2026.csv` e
  `data/cancelamento-dezembro-2026.csv` (pasta ignorada pelo git). O Victor ficou de
  incluir os cancelados na planilha do Drive depois; o Histórico de Aplicação do site
  só os mostra quando ele fizer isso (próxima atualização via `build-sorteio.mjs`).
- **Histórico de Aplicação**: mostra as ~1364 linhas da aba real do Excel, com
  filtros e checagem de divergência Nota×Classificação (regra: 0-6 Detrator, 7-8
  Neutro, 9-10 Promotor).

**Decisão de arquitetura importante (confirmada com o Victor em 27/ago/2026):** o
site é 100% estático, sem backend/banco. "Finalizar campanha" (mover a campanha
atual pro Histórico de Aplicação de verdade) e "editar uma resposta atrasada" no
histórico **não são botões no dashboard** — são ações que o Victor pede aqui no
chat. Isso evita embutir credencial de escrita do Google num site que a diretoria
acessa. Se um dia o Victor pedir botões reais no site pra isso, ele confirmou que
vai sinalizar explicitamente — até lá, não implementar.

**Limitação real descoberta em 28/ago/2026:** as ferramentas de Google Drive
disponíveis (`mcp__...__update_file`, `create_file`) **não permitem editar o
conteúdo de um arquivo existente** — `update_file` só muda título/pasta,
`create_file` só cria arquivo novo (com ID novo). Não existe uma ferramenta de
Google Sheets pra editar célula/linha de uma planilha existente. Então "eu
escrevo direto no Excel do Drive" (frase usada mais acima) **não é literalmente
possível hoje** para correções de conteúdo — só pra metadata (renomear/mover).

Na prática, quando o Victor pedir uma correção pontual num dado de origem (ex:
"tira o Fulano do projeto X na base de Alocações"): baixar a base, aplicar a
correção só no arquivo local (`data/*.xlsx`), reconstruir e publicar o
dashboard com o dado certo — e pedir pro Victor fazer a mesma edição na
planilha de verdade no Drive (indicando exatamente a linha/valores), já que a
próxima vez que a base for baixada de novo, a correção "só local" se perde se
o arquivo de origem não tiver sido corrigido também. Documentar isso claramente
pro Victor toda vez que isso acontecer.

## Bases do Google Drive

Ver `drive-config.json` para IDs, nomes de arquivo, aba e caminho no Drive. Resumo:

| Base | Arquivo | Observação |
|---|---|---|
| NPS | NPS - Campanha.xlsx | Aba **RESUMO MÊS (2)** (busca é tolerante a acento/caixa) |
| Alocações | Alocações - NPS.xlsx | Usar este arquivo, não "Alocações.xlsx" |
| Usuários | Usuarios.xlsx | Coluna "Ativo": Sim = ativo |
| Contratos | Contratos.xlsx | Só o sorteio usa; o ID muda quando o arquivo é recriado |

### Gotcha: arquivo com o mesmo nome pode ser uma CÓPIA com ID novo (15/out/2026)

Em 15/set/2026 o Victor disse que a "Alocações - NPS" tinha mudado de pasta. Eu
baixei pelo ID antigo, comparei o conteúdo (hash idêntico) com o arquivo da pasta
nova e concluí, errado, que era o mesmo arquivo só movido. Era uma **cópia**: mesmo
conteúdo naquele dia, ID novo, e foi a cópia que o Victor passou a editar. Por um
mês o app leu o arquivo parado (11/set) e eu reportei "Alocações sem mudança" a
cada atualização, até ele notar que Guilherme Costa seguia em Bentô e Paulo Vitor
em Prime Sol. Moral: **hash igual não prova que é o mesmo arquivo** — mover mantém
o ID, copiar e recriar geram ID novo. Pra confirmar, compare `createdTime`,
`modifiedTime` e `parentId` (`get_file_metadata`) ou liste os homônimos com
`search_files`. Sinal de alerta: uma base que "nunca muda" por semanas. O mesmo vale
pro Contratos.xlsx, que já foi recriado mais de uma vez, e pro Usuarios.xlsx (recriado
em 26/out/2026: o ID antigo passou a dar "Requested entity was not found" e o novo
foi achado com `search_files` na pasta Bases SPWR; recriado de novo em 09/dez/2026: o
ID antigo continuou respondendo, mas com `trashed: true` no `get_file_metadata`, e o
espelho do Drive Desktop já trazia o arquivo novo). Em qualquer dos 4 arquivos, erro
"entity not found" ou `trashed: true` = ID velho; procurar o vivo em vez de reaproveitar
cópia local. Por isso, a cada atualização, olhe o `trashed` dos metadados e não só o
`modifiedTime`.

## Credenciais

O token da Vercel (`VERCEL_TOKEN`) **nunca deve ser commitado no repositório**.
Configure-o como variável de ambiente no ambiente do Claude Code (persiste entre
sessões) ou exporte manualmente antes de rodar `npm run deploy`. Veja `.env.example`.

## Identidade visual PWR (já aplicada no HTML)

```css
--navy:   #05244F   /* títulos, fundos escuros */
--blue:   #273A76   /* corpo */
--light:  #3C58B4   /* destaques */
--orange: #FF5B00   /* CTAs, ícones */
--white:  #FFFFFF
/* Fonte: Montserrat (Google Fonts) */
/* Proibido: verde, amarelo, roxo, rosa como cor principal */
```
