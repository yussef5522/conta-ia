// Sprint 5.0.3.0a — Função pura que constrói o `where` Prisma do GET
// /api/contas-a-pagar a partir dos searchParams validados.
//
// Extraído pra TESTAR isoladamente (sem DB) — protege contra regressão
// em filtro multi-tenant / multi-select / período / busca textual.

import { orDaBusca } from './busca'
import { z } from 'zod'
import { whereDoStatus } from './escopo'
import { FILTROS_DE_MEIO, whereDoMeio } from './meio'
import { FAIXAS_LEGADAS, type FaixaLegada } from './faixa-legada'
import type { EscopoEmAberto } from './rotulo-do-tempo'

/**
 * ⭐⭐ `?faixa=` É PARÂMETRO LEGADO (21/10 → 23/10) — traduzido, nunca uma 2ª régua.
 *
 * Os chips de faixa viveram dois dias e podem estar num print, num e-mail ou no histórico do
 * navegador do dono. ⛔ **Link velho não vira 404 silencioso** (a régua do `vencidasOnly` e
 * do `?aba=processados`): as três faixas de data aposentadas colapsam no estado que elas
 * subdividiam — `A_PAGAR` —, que é exatamente o que o dono vê hoje no cartão «A VENCER».
 *
 * ⚠️ `SEM_VENCIMENTO` também cai em `A_PAGAR` porque **sempre esteve dentro dele** (o `OR`
 * do `whereDoStatus` carrega `dueDate: null`): o recorte antigo era mais estreito, e o mais
 * largo é o erro SEGURO — mostrar a conta a mais o dono vê; esconder, não.
 */
/**
 * ⚠️⚠️ **O VOCABULÁRIO LEGADO TEM UM DONO SÓ, e ele é PURO** (`./faixa-legada`) — quem traduz
 * `?faixa=` é quem define o que ele aceita, e o `z.enum` abaixo DERIVA da lista de lá: repetir os
 * seis valores à mão no schema foi o que deixou dois gestos mortos por dias em 25/09.
 *
 * ⛔ **POR QUE A LISTA NÃO MORA AQUI:** quem lê `?faixa=` da URL é a **PÁGINA** (client), e este
 * arquivo importa `zod` e o montador de `where` do Prisma — a lista aqui obrigaria o bundle do
 * cliente a arrastar tudo isso, ou a página a reenumerar os seis valores à mão.
 */
export { FAIXAS_LEGADAS, ehFaixaLegada, type FaixaLegada } from './faixa-legada'

const FAIXA_LEGADA_PARA_ESCOPO: Record<FaixaLegada, EscopoEmAberto> = {
  VENCIDAS: 'VENCIDA',
  VENCE_HOJE: 'VENCE_HOJE',
  SETE_DIAS: 'A_PAGAR',
  RESTO_DO_MES: 'A_PAGAR',
  DEPOIS_DO_MES: 'A_PAGAR',
  SEM_VENCIMENTO: 'A_PAGAR',
}

/**
 * ⭐⭐⭐ A BASE DOS KPIs DE PAGAS TEM UM DONO SÓ (26/09/2026).
 *
 * ⛔ O `where` base dos cards carrega o `lifecycleScope` com `reconciledWithId: null`, então
 * os KPIs de pagas contavam **só as sem vínculo**: medido em prod, **40 de 236** em setembro
 * — 8,7% do que o dono pagou.
 *
 * ⭐ **Por que é função e não um objeto montado na rota:** o defeito vive no `where` que a
 * ROTA monta, então um guard que só exercitasse `buildPayableListWhere` ficaria **verde com
 * o defeito reposto**. Com dono, o teste executa a MESMA função que a rota chama — e o
 * `whereDoStatus` continua sendo o único lugar que sabe recortar.
 *
 * ⚠️ Ela **não monta o where inteiro**: delega ao builder com o escopo de pagas, e é ele que
 * relaxa o `lifecycleScope`. Escrever o relaxamento aqui criaria a 2ª régua de multi-tenant.
 */
export function baseDosKpisDePagas(
  input: ListPayableInput,
  now: Date = new Date(),
): Record<string, unknown> {
  return buildPayableListWhere({ ...input, escopo: 'PAGA' }, now)
}

/**
 * ⭐⭐⭐ R160③ — OS 4 CARDS SÃO SOBERANOS (10/12/2026, lei `docs/cap-referencia-v1-7.html`).
 *
 * O dono viu *"A VENCER · 11 A 14/12 · 35.392,39"* e *"PAGAS 29.785,20"*: os cards obedeciam o período da mesa
 * (o `kpiBaseInput` de 5.0.3.1 mantinha `dataDe`/`dataAte`) e a trava da Σ acendeu ⛔. A cura é a base dos cards
 * ser o QUADRO INTEIRO, sempre: só a EMPRESA e o MÊS das pagas sobrevivem. Período, status, busca, recorte,
 * faixa, meio, sem-categoria, fornecedor/categoria/conta/origem — tudo é filtro da MESA (e dos grupos), nunca
 * dos cards.
 *
 * ⛔ Construída por LISTA BRANCA (o que fica), nunca por lista negra (o que sai): filtro novo que nascer amanhã
 * já nasce fora dos cards — "disciplina que depende de lembrar" vira impossibilidade (REGRA 5).
 */
export function baseSoberanaDosCards(input: { empresaId: string; mes?: string }): ListPayableInput {
  return listPayableSchema.parse({ empresaId: input.empresaId, ...(input.mes ? { mes: input.mes } : {}) })
}

/**
 * ⭐⭐ O CARTÃO DE ESTOQUE EM ABERTO (VENCIDAS · VENCE HOJE · A VENCER) — UM dono pra TELA e pro SELO DO MENU
 * (18/12/2026, conserto do Financeiro B1).
 *
 * ⛔ O selo de Contas a Pagar tinha régua própria (`dueDate < now` num TIMESTAMP em UTC + "vencendo em 3 dias")
 * e dizia **81** com a tela dizendo **30** (17/12). Agora o `/api/dashboard/badges` e os cartões de
 * `/api/contas-a-pagar` chamam ESTA função: a base soberana dos cards + `whereDoStatus` (dia do Brasil).
 * ⚠️ Sem `mes`: o estoque em aberto ignora o mês por construção (`whereDoStatus`), e o `mes` da base só pesa
 * sob `escopo` — que a base soberana não tem.
 */
export function whereDoCartaoEmAberto(
  empresaId: string,
  estado: 'VENCIDA' | 'VENCE_HOJE' | 'A_PAGAR',
  now: Date = new Date(),
): Record<string, unknown> {
  return { AND: [buildPayableListWhere(baseSoberanaDosCards({ empresaId }), now), whereDoStatus(estado, now)] }
}

export const dataFieldEnum = z.enum([
  'dueDate', // padrão — data esperada de pagamento
  'paymentDate', // data efetiva do pagamento (PAID)
  'date', // data principal (= paymentDate quando EFFECTED)
  'competenceDate', // regime competência (CFC)
])

export const sortByEnum = z.enum([
  'dueDate',
  'paymentDate',
  'amount',
  'description',
  'createdAt',
])

export const listPayableSchema = z.object({
  empresaId: z.string().cuid(),

  // Paginação
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(500).default(50),

  // Filtros de período
  dataDe: z.string().date().optional(), // YYYY-MM-DD
  dataAte: z.string().date().optional(),
  dataField: dataFieldEnum.default('dueDate'),

  // Status / scope
  status: z.enum(['PENDING', 'RECONCILED', 'IGNORED', 'TODOS']).optional(),
  /**
   * ⭐⭐⭐ O RECORTE DOS TRÊS STATS (13/09) — **o número É o filtro**.
   *
   * O dono: *"clicar no stat = a lista filtra naquele exato conjunto; card diz 34, lista
   * mostra 34"*. Sem isto, o card e a lista tinham réguas diferentes e o dono via um
   * número no topo e outro na tabela — a doença que este sprint inteiro conserta.
   */
  /**
   * ⭐ 26/09 — `VENCE_HOJE` entrou como 4º card (partição de A_PAGAR, não subconjunto).
   * ⭐⭐ E as duas SUB-opções de PAGA (*"se eu quiser separar"*): o cartão conta TODAS, e
   * quem quer o recorte escolhe no dropdown.
   */
  escopo: z.enum(['VENCIDA', 'VENCE_HOJE', 'A_PAGAR', 'PAGA', 'PAGA_CONCILIADA', 'PAGA_NO_CAIXA', 'PAGA_AGUARDANDO', 'PAGA_SEM_VINCULO']).optional(),
  /** ⭐ R159③ — o FILTRO por meio (boleto · pix · dinheiro · cartão · sem). Régua = `whereDoMeio` (paga no caixa = dinheiro). */
  meio: z.enum(FILTROS_DE_MEIO).optional(),
  /**
   * ⚠️ **LEGADO (21/10 → 23/10)** — os chips de faixa morreram e o cartão «A VENCER» voltou.
   * O parâmetro sobrevive **só pra link velho não quebrar**, traduzido em
   * `FAIXA_LEGADA_PARA_ESCOPO` (ver o topo do arquivo). **Nada novo manda `faixa`.**
   * @deprecated use `escopo=VENCIDA|VENCE_HOJE|A_PAGAR`
   */
  faixa: z.enum(FAIXAS_LEGADAS).optional(),
  /**
   * ⭐⭐ O MÊS DO RECORTE DE FLUXO (`YYYY-MM`, 14/09) — padrão: o mês corrente.
   *
   * ⚠️ Ele só morde no que é FLUXO (PAGAS). VENCIDA e A PAGAR são ESTOQUE e o
   * `whereDoStatus` o **ignora** — *"dívida aberta não expira com a virada do mês"*.
   */
  mes: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  /** @deprecated use `escopo=VENCIDA` — mantido pra link antigo não quebrar */
  vencidasOnly: z.coerce.boolean().default(false),

  // Multi-selects (CSV no querystring: "?supplierIds=a,b,c")
  supplierIds: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(',').filter(Boolean) : undefined)),
  employeeIds: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(',').filter(Boolean) : undefined)),
  categoryIds: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(',').filter(Boolean) : undefined)),
  bankAccountIds: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(',').filter(Boolean) : undefined)),
  origins: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(',').filter(Boolean) : undefined)),

  // Busca + valor
  q: z.string().optional(),
  /** ⭐ R93 — as contas da NF com o nº buscado (a rota resolve; não vem da query string) */
  idsDaNota: z.array(z.string()).optional(),
  /** ⭐ lei v3 — "dar nome": as abertas sem categoria */
  semCategoria: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
  valorMin: z.coerce.number().optional(),
  valorMax: z.coerce.number().optional(),

  // Sort
  sortBy: sortByEnum.default('dueDate'),
  sortDir: z.enum(['asc', 'desc']).default('asc'),
  /**
   * ⭐ R97 (lei v5, 30/11) — `ordem=lei`: a ordem DENTRO do grupo é a da lei (`ordemDoGrupo`:
   * vencidas = maior atraso, hoje/a vencer = mais próximas, pagas = mais recentes). Sem ele, vale
   * a coluna clicada (`sortBy`/`sortDir`) — ordenar por toda coluna segue vivo (R95).
   */
  ordem: z.enum(['lei']).optional(),
  /** ⭐ R95 — a coluna clicada no cabeçalho da linha da lei (vence a ordem da lei; usa `sortDir`) */
  coluna: z.enum(['estado', 'vence', 'favorecido', 'pagamento', 'categoria', 'conta', 'valor']).optional(),
  /** ⭐ R97 — o grupo da lista só precisa das LINHAS + total do grupo (os cartões vêm de outra chamada) */
  soLinhas: z.enum(['1']).optional(),
})

export type ListPayableInput = z.infer<typeof listPayableSchema>

/**
 * ⛔⛔⛔ **DE QUEM É ESTA CONTA A PAGAR? — A PERGUNTA GANHOU DONO (15/10/2026).**
 *
 * **Conta a pagar NASCE SEM `bankAccountId`** (a ponte do estoque, desde 24/08): quem a
 * prende à empresa é o **fornecedor**, o **funcionário**, o **cliente** ou a **categoria**.
 * Então `where: { bankAccount: { companyId } }` — que é o reflexo natural de quem escreve
 * uma consulta nova — devolve **ZERO**, e devolve em SILÊNCIO: lista vazia é resposta
 * plausível, ninguém desconfia.
 *
 * ⚠️⚠️ **ESTA CASA JÁ PAGOU POR ISSO TRÊS VEZES, e as três estão registradas:**
 *   · **24/08** o invariante **F1** da ponte resolvia por `bankAccount.companyId` → o alerta
 *     sumia no filtro por empresa (corrigido pra resolver pelo fornecedor);
 *   · **06/10** o retrato dos custos fixos mediu **115 PAYABLE em aberto, ZERO com conta
 *     bancária** — o selo *"vence dia X"* nunca apareceria;
 *   · **15/10** a **mesa ①** (este sprint, pela minha mão): `CONTAS 7 DIAS` dizia **R$ 0** com
 *     R$ 58.653,84 vencendo, e o radar dizia **"Vencem hoje · nada"** com R$ 17.701,34
 *     vencendo HOJE. ***Radar que mente verde é pior que radar vermelho errado.***
 *
 * ⭐ Enquanto a régua era um `const` LOCAL, ela era invisível pra quem escrevia a 4ª consulta
 * — e a 4ª consulta é sempre a que esquece. Exportada, a decisão tem **um dono** e `grep`
 * acha. ⛔ Repetir os 5 ramos à mão num leitor novo é a 2ª régua de multi-tenant, que é
 * exatamente onde vazamento entre empresas nasce.
 */
export function ramosDaEmpresaEmContaAPagar(empresaId: string) {
  return [
    { bankAccount: { companyId: empresaId } },
    { supplier: { companyId: empresaId } },
    { employee: { companyId: empresaId } },
    { customer: { companyId: empresaId } },
    { category: { companyId: empresaId } },
  ]
}

/**
 * Constrói o `where` Prisma com:
 *   - Multi-tenant guard via OR em supplier/employee/category/bankAccount.companyId
 *   - Escopo "Contas a Pagar": PAYABLE (a pagar) OR EFFECTED que nasceu de PAYABLE
 *     (paga via mark_paid ou Excel isPaid). Identificada por dueDate IS NOT NULL
 *     + type=DEBIT + reconciledWithId IS NULL. Bug-fix 28/05/2026.
 *   - Filtros aplicados condicionalmente
 *   - Período no campo escolhido (dataField)
 *   - Busca textual case-insensitive em description + supplier
 *
 * IMPORTANTE: NUNCA retornar where sem o lifecycle scope E o OR multi-tenant.
 */
export function buildPayableListWhere(
  input: ListPayableInput,
  now: Date = new Date(),
): Record<string, unknown> {
  const { empresaId } = input

  // Escopo "Contas a Pagar" (lifecycle scope):
  //   - PAYABLE: contas pendentes, comportamento original
  //   - EFFECTED com dueDate+type=DEBIT+sem conciliação: contas que JÁ foram
  //     pagas mas nasceram como conta a pagar (via mark_paid ou Excel isPaid).
  //     Antes do bug-fix 28/05/2026 ficavam PAYABLE+paymentDate. Após o fix
  //     viram EFFECTED. Mantemos visíveis aqui pra UX de histórico.
  //     reconciledWithId IS NULL exclui as conciliadas com OFX (que aparecem
  //     em /movimentacoes).
  /**
   * ⭐⭐⭐ 26/09 — **AS CONCILIADAS ENTRAM QUANDO O DONO PEDE, e só então.**
   *
   * **A decisão dele:** *"o cartão vira PAGAS · SETEMBRO com TODAS as contas pagas no mês,
   * não importa o meio. Clicar no cartão filtra a lista pra TODAS as pagas do mês."*
   *
   * **MEDIDO EM PROD antes de mexer, e o tamanho justifica:** em setembro há **236 pagas**
   * (R$ 292.743,50) e o cartão mostrava **40** (R$ 25.441,86) — **8,7% do que ele pagou**.
   * As outras **196** (R$ 267.301,64) são `EFFECTED` com vencimento, ou seja **passariam no
   * escopo se não fosse o `reconciledWithId: null`**.
   *
   * ⚠️⚠️ **E A DECISÃO DE 28/05 CONTINUA DE PÉ ONDE ELA IMPORTA.** Ela existe pra a mesma
   * linha não viver em duas telas — e por isso o relaxamento é **só sob o escopo PAGA**,
   * que só nasce de um GESTO (clicar no cartão / escolher no dropdown). ⭐ *O default da
   * lista segue sem as conciliadas: não é duplicação permanente, é o dono pedindo pra ver.*
   */
  const querAsPagas = input.escopo === 'PAGA' || input.escopo === 'PAGA_CONCILIADA'
  const lifecycleScope = {
    OR: [
      { lifecycle: 'PAYABLE' },
      {
        lifecycle: 'EFFECTED',
        dueDate: { not: null },
        type: 'DEBIT',
        ...(querAsPagas ? {} : { reconciledWithId: null }),
      },
    ],
  }

  // Multi-tenant guard — bankAccountId pode ser null em PAYABLE.
  const multiTenantOR = ramosDaEmpresaEmContaAPagar(empresaId)

  // Combina via AND (lifecycleScope precisa do próprio OR + multi-tenant tem o seu)
  const where: Record<string, unknown> = {
    AND: [{ OR: multiTenantOR }, lifecycleScope],
  }

  // Status
  if (input.status && input.status !== 'TODOS') {
    where.status = input.status
  }
  /**
   * ⭐⭐ O RECORTE VEM DO DONO ÚNICO — o mesmo `whereDoStatus` dos stats e do aging.
   *
   * ⚠️ Entra no `AND` (nunca por spread): o fragmento de A_PAGAR tem `OR` próprio, e
   * spread apagaria o OR multi-tenant — o Bug #1 de 5.0.3.1, que já vazou tx de outra
   * empresa uma vez.
   */
  if (input.escopo) {
    ;(where.AND as Array<Record<string, unknown>>).push(whereDoStatus(input.escopo, now, input.mes))
  } else if (input.vencidasOnly) {
    // ⚠️ o caminho velho segue vivo pra link antigo, mas lendo a MESMA régua — não dá
    // pra ele voltar a discordar do card
    ;(where.AND as Array<Record<string, unknown>>).push(whereDoStatus('VENCIDA', now))
  }
  /**
   * ⚠️ A FAIXA LEGADA é TRADUZIDA pro estado que ela subdividia e entra pelo MESMO
   * `whereDoStatus` — ela não tem régua própria nenhuma (ver o topo do arquivo).
   *
   * ⛔ Nunca por spread, pelo mesmo motivo do escopo: o fragmento do `A_PAGAR` tem `OR`
   * próprio e o spread apagaria o OR multi-tenant (o Bug #1 de 5.0.3.1, que já vazou
   * transação de outra empresa).
   */
  if (input.faixa) {
    const escopoDaFaixa = FAIXA_LEGADA_PARA_ESCOPO[input.faixa]
    if (escopoDaFaixa) {
      ;(where.AND as Array<Record<string, unknown>>).push(whereDoStatus(escopoDaFaixa, now))
    }
  }

  // ⭐ R159③ — o meio entra no AND (nunca por spread: o fragmento tem OR/NOT próprios)
  if (input.meio) {
    ;(where.AND as Array<Record<string, unknown>>).push(whereDoMeio(input.meio) as Record<string, unknown>)
  }

  // Período no campo escolhido
  if (input.dataDe || input.dataAte) {
    const range: Record<string, Date> = {}
    if (input.dataDe) range.gte = new Date(`${input.dataDe}T00:00:00.000Z`)
    if (input.dataAte) range.lte = new Date(`${input.dataAte}T23:59:59.999Z`)
    where[input.dataField] = range
  }

  // Multi-selects (in[])
  if (input.supplierIds?.length)
    where.supplierId = { in: input.supplierIds }
  if (input.employeeIds?.length)
    where.employeeId = { in: input.employeeIds }
  if (input.categoryIds?.length)
    where.categoryId = { in: input.categoryIds }
  // ⭐ lei v3 (30/11) — o banner "dar nome": só as SEM categoria (R85, a categoria se dá na linha)
  else if (input.semCategoria) where.categoryId = null
  if (input.bankAccountIds?.length)
    where.bankAccountId = { in: input.bankAccountIds }
  if (input.origins?.length) where.origin = { in: input.origins }

  // Busca textual: description OR supplier.razaoSocial OR employee.nome
  // Bug-fix 28/05/2026: where.AND já contém [multiTenantOR, lifecycleScope].
  // Adicionamos um terceiro elemento com o OR da busca.
  if (input.q && input.q.trim()) {
    const q = input.q.trim()
    const existingAND = where.AND as Array<Record<string, unknown>>
    existingAND.push({
      OR: [
        { description: { contains: q, mode: 'insensitive' } },
        { notes: { contains: q, mode: 'insensitive' } },
        {
          supplier: {
            OR: [
              { razaoSocial: { contains: q, mode: 'insensitive' } },
              { nomeFantasia: { contains: q, mode: 'insensitive' } },
            ],
          },
        },
        { employee: { nome: { contains: q, mode: 'insensitive' } } },
        // ⭐ R93 (30/11) — valor, vencimento e Nº DA NOTA (ids resolvidos pela rota: `idsDaNota`)
        ...orDaBusca(q, input.idsDaNota ?? [], now),
      ],
    })
  }

  // Valor (amount range)
  if (input.valorMin !== undefined || input.valorMax !== undefined) {
    const range: Record<string, number> = {}
    if (input.valorMin !== undefined) range.gte = input.valorMin
    if (input.valorMax !== undefined) range.lte = input.valorMax
    where.amount = range
  }

  return where
}

/**
 * Map sortBy → input.orderBy (compat com Prisma). Fica em func separada pra
 * permitir sort em campos relacionados no futuro (ex: supplier.razaoSocial).
 */
export function buildPayableOrderBy(
  input: ListPayableInput,
): Array<Record<string, 'asc' | 'desc'>> {
  return [
    { [input.sortBy]: input.sortDir },
    { createdAt: 'desc' }, // tiebreaker estável
  ]
}
