# AUDITORIA GERAL — 6 ESPECIALISTAS (26/11/2026) · SÓ LEITURA

Base: repo em `b1b24c94` + prod (`contaia-prod`) em sessão `default_transaction_read_only = on`. Nenhuma linha de
código, migration ou dado mudou. Seis subagentes por lente; **todo número abaixo foi re-medido pela sessão principal**
— marcado `[M]` (medido aqui) ou `[J]` (julgamento do especialista, não é número). Correções feitas ao conferir:
`fichas/conversao` é MORTA (o especialista 1 contou viva — a única referência é a rota de API); a PerguntaNoTopo está
em 4 páginas **+ 5 componentes** (não "4 telas"); `/admin/metricas` é `comingSoon`, não 404; o schema tem **205**
models (não 206); `password_reset_codes` existe em prod (falso alarme meu: o filtro de máscara de senha comeu a linha).

## 1. Nota por setor (especialista 6) `[J]`
| setor | nota | porquê |
|---|---|---|
| cartões | 8 | lista v3 completa (hero, S24, excluir, pergunta); `cartoes/novo`, importar-fatura e todo o PF ainda roupa velha |
| vendas | 7 | Vendas ao vivo é a régua S24; mas 3 telas chamadas "Vendas" e `E/vendas/page.tsx:124` com `max-w-[1440px]` `[M]` |
| produção | 7 | ao-vivo/desempenho/receitas na língua `--prod-*`; `receitas/nova` e `[fichaId]` espremidos em max-w-3xl |
| empréstimos | 6 | carteira v2 ok, mas o clique cai no velho (`emprestimos/[loanId]`, parcelas-do-mes, importar/corrigir agenda) |
| estoque | 5 | Contagem v3 ok; fichas/entradas/recibos/gêmeos/certificado em max-w; banner do recebimento MENTE (vergonha 1) |
| financeiro | 4 | só custos-fixos e "Quem paga a casa" na cara nova; pagar/receber/conciliação/transações/fluxo no Header velho |
| equipe | 4 | 4 portas pra gente (`/equipe`, `/usuarios`, `E/usuarios`, `producao/equipe`); 0 token de tema |
| relatórios | 3 | 9 sub-rotas no Header velho, hex cravado em `relatorios/page.tsx:217,239,259`, nenhum hero |

Língua nova medida `[M]`: **56** page.tsx com `max-w-` próprio · **56** arquivos ainda importam o `Header` velho ·
três dialetos de token (`--cart-*`, `--emp-*`, `--prod-*`) sem hero compartilhado.

## 2. Inventário de páginas — 199 page.tsx `[M]` (+ 430 rotas de API `[M]`)
**VIVAS 144 · MORTAS 11 · DUPLICADAS 6 · CONFUSAS 11 · REDIRECTS 27** (vivas/confusas/duplicadas = `[J]`; mortas `[M]` por grep de href/push/import)
- **MORTAS:** `E/manutencao` · `E/vendor-discovery` (tela inteira em inglês de dev) · `E/import-warnings` · `E/monitor-alerts`
  (banners nunca importados) · `/onboarding` (0 links — o cadastro cai num dashboard vazio) · `ES/itens/nomes` ·
  `ES/fichas/conversao` · `E/auditoria` (= `/auditoria`) · `E/pontes/nova` · `P/pontes` · `P/imports`. Atrás de 301:
  `/pessoas-vinculadas` e `E/pontes` (340 linhas) nunca são servidas.
- **DUPLICADAS:** `E/relatorios/fluxo-caixa` × `E/fluxo-caixa` (2 endpoints, 2 motores `[M]`) · `/recorrentes` × custos-fixos
  (`recurring_schedules` = **0 linhas** em prod `[M]`) · `ES/contas-a-pagar` × `/contas-a-pagar` · `ES/real-vs-teorico` × Radar ·
  `/usuarios` × `/equipe` · `contas/[c]/enriquecer-contraparte` × o painel embutido no importar.
- **Menu:** seção "Em breve" com 3 `href="#"` (`global-sidebar.tsx:871-877` `[M]`) logo abaixo de um Tributário vivo.

## 3. Top 5 por especialista
**1 · Cliente novo** — (1) cadastro → `/dashboard` "nenhuma empresa", onboarding órfão (`cadastro/page.tsx:139`) · (2) três
"Vendas" (`E/vendas`, `ES/vendas`, `ES/vendas/suit` fora do menu) · (3) 2 fluxos de caixa + 3 telas de "variação"
(`relatorios/page.tsx:264,435,464`) · (4) editor de ficha salva e joga numa placa que não lista nada (`ficha-editor.tsx:70`) ·
(5) selo do Juiz (contratos/invariantes/stableKey) no dashboard do cliente (`dashboard/page.tsx:153` `[M]`).
**2 · Arquiteto** — (1) Financeiro = 15 itens sem ordem do dia; Relatórios solto entre PF e Estoque · (2) `/pendentes` em 3
saltos e ainda com 6 links · (3) "Lucro por setor" no Financeiro mas rota `/estoque/…` · (4) nomes trocados: Quem paga a
casa→"Quem carregou a casa", Movimentações→"Transações" e Movimentos (estoque), Categorias→"Plano de Contas",
Permissões→"Roles e Permissões" · (5) `/transferencias?empresaId=` ignora o parâmetro e usa a empresa do contexto (REGRA 8, a confirmar).
**3 · Analista** — (1) faturamento do dia tem 4 fontes (Suit bruto `ao-vivo.ts:161`, VendaDiaria líquida, DRE por
competência, dashboard) sem ponte entre elas · (2) CMV tem 3 réguas (compra no DRE, caixa em custos-fixos, ficha×custo
vigente em margem/lucro-setor) · (3) margem REALIZADA por canal não existe (só preço ideal) · (4) taxa de maquininha
(`taxaCent`) só é lida em `lib/suit/*` `[M]` e o cartão `ENCARGO_FINANCEIRO` fica fora do custo do dinheiro (0 refs em
`lib/loans` `[M]`) · (5) ticket médio só do dia; Employee sem salário (0 campos `[M]`) → sem CMO%.
**4 · Engenheiro** `[M]` — (1) **7 tabelas órfãs** (0 delegate no código, todas vazias em prod): CostCenter, CategoryHistory,
ImportStaging, StagedTransaction, FeriadoMunicipal, StockVencimentoDefinido, StockOrdemEtapaCorrecao (o schema:4135 promete
que ela é "a correção" — comentário que finge ser trava); + `stock_conclusao_conferida` existe em prod sem model ·
(2) `listProcessados` (`baixa-venda.ts:502-512`): até 90 imports × 4 queries, recarregando o mapa inteiro a cada volta ·
(3) 20/245 componentes e 5/1.070 módulos de lib nunca importados; 13 rotas de API sem chamador (ex. `claude-suggest`, `pluggy/connect-token`) ·
(4) 4 `it.skipIf` ligados a `new Date()` em `ao-vivo.integration.test.ts` (o relógio decide se o teste roda) ·
(5) 146 TODO em código (mais velho 14/05); 188 migrations limpas, 3 pares com o mesmo timestamp; 38 tabelas vazias em prod.
**5 · Guardião** — (1) **o reprocesso de um dia estorna o ACERTO de ficha tardia** (`baixa-venda.ts:416` pega toda BAIXA_VENDA
do `receiptId`, sem filtrar `origem`) e rebaixa com a ficha de hoje o item já contado — **o acerto de ontem (PROMOO, −93 caixas)
está exposto se 24/11 for reprocessado** `[M, lido]` · (2) `baixouNaHora` aplica a prova da data a toda linha, não só ao
legado (IGNORAR→FICHA depois diz "baixou") · (3) a cura do detalhe cobriu só o positivo: IGNORADO/CONFLITO/alvoNome ainda
vêm do mapa de hoje (`detalhe-do-dia.ts:176-200`); complementos com `mapeadoNoImport` no sentido antigo · (4) DRE usa o
`dreGroup` ATUAL e **não existe trava de mês fechado** (0 ocorrências de mesFechado/lockedUntil fora de SEFAZ `[M]`) —
recategorizar hoje reescreve agosto, o marco · (5) o juiz noturno calcula `saldoIssues/saldoChecks`
(`run-module-judge.ts:46,200`) mas `cron-judge.ts` não os grava nem manda (0 refs `[M]`): B1/B2 vermelho sem dizer por quê.
**6 · Vendedor** — (1) recebimento de nota real: "o CONFIRMAR liga em breve. Nada é gravado ainda" (`conferencia-view.tsx:337`)
enquanto o botão faz POST `/confirmar` (`:295`) `[M]` · (2) "Em breve" com 3 links mortos · (3) vocabulário duplo
(Movimentações×Movimentos, Despesas×Contas a Pagar, "Dashboard", "Histórico OFX") · (4) `vendor-discovery` em inglês com `$` e
`ms` · (5) a cara nova cai na roupa velha no 2º clique (contrato, novo cartão, importar fatura).

## 4. As 10 melhorias que mais mudam a vida do dono (dor × esforço)
1. **Trava do reprocesso × acerto** — reprocesso não estorna `origem=ACERTO_FICHA_TARDIA` (ou desfaz o acerto junto) + juiz `mapeadoNoImport ⇔ BAIXA ativa`. *mini-emenda*
2. **Tirar a mentira do recebimento** — banner "nada é gravado" some quando não é modo teste. *mini-emenda*
3. **Menu limpo** — apagar "Em breve", as 11 mortas e as 2 páginas atrás de 301; uma "Vendas", um "Fluxo de caixa"; nomes do menu = título da tela. *sprint*
4. **Trava de mês fechado no DRE** — snapshot/lock por mês (agosto primeiro); recategorizar depois pergunta, não reescreve. *sprint*
5. **Primeiro dia do cliente** — cadastro → onboarding (empresa/PF) → primeira conta; tirar o selo do Juiz do dashboard do cliente. *sprint*
6. **Ponte de vendas do dia** — bruto Suit → taxa da maquininha → líquido esperado → VendaDiaria → banco: as 4 fontes do faturamento numa linha que se prova. *sprint*
7. **Margem realizada por canal** ("o iFood me dá lucro?") — canal × custo pela porta × taxa do canal, com os dados já gravados. *sprint*
8. **Custo do dinheiro completo** — contratos + cheque especial + encargo do cartão + taxa de adquirente + juros de boleto atrasado, em % do faturamento. *sprint*
9. **O evento manda, fase 2** — detalhe do dia/complementos/lucro-setor/ciclo de fatura lendo o registro, não a config de hoje (irmãos do 25/11). *sprint*
10. **Financeiro e Relatórios na língua nova** — hero tingido + S24 nas 19 telas com max-w ilegal e nas 9 de relatório; um hero compartilhado no lugar de 3 dialetos. *campanha*

Higiene sem pressa (*mini-emendas*): juiz grava/manda `saldoChecks`; `listProcessados` em 4 queries totais; dropar as 7 tabelas
órfãs (com fixture, REGRA 10); `skipIf` por relógio vira dado fixo; apagar os 20 componentes e 5 libs mortos.

— pronto pra /clear —
