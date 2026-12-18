// Sprint 4.0.1.a — Contas a Pagar (PAYABLE).
// Sprint 5.0.2.4 — KPI Pagas no GET.
// Sprint 5.0.3.0a — Filtros completos (período, multi-select, busca, sort).
//
// POST cria nova conta a pagar. GET lista paginado com filtros expandidos.

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { contaAPagarCreateSchema } from '@/lib/validations/contas-ap-ar'
import { ContaCreateError } from '@/lib/contas-ap-ar/create'
import { criarPelaPorta, PortaError } from '@/lib/contas-pagar/porta-rapida'
import { PagarError } from '@/lib/contas-pagar/pagar'
import { notasDasLinhas } from '@/lib/contas-pagar/anexo'
import {
  buildPayableListWhere, baseDosKpisDePagas, baseSoberanaDosCards, whereDoCartaoEmAberto,
  buildPayableOrderBy,
  listPayableSchema,
} from '@/lib/contas-pagar/list-filters'
import { notasDeOrigem, type NotaDeOrigem } from '@/lib/stock/ponte/nota-de-origem'
import { whereDoStatus } from '@/lib/contas-pagar/escopo'
import { ordemDoGrupo, ordemDaColuna } from '@/lib/contas-pagar/lista-da-lei'
import {
  ESCOPOS_EM_ABERTO,
  rotuloDoCard,
} from '@/lib/contas-pagar/rotulo-do-tempo'
import { saldoDeCaixaAgora } from '@/lib/balance/serie-de-saldo'
import { mesCorrente } from '@/lib/periodo/mes-corrente'
import { idsDaNota } from '@/lib/contas-pagar/busca'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const data = contaAPagarCreateSchema.parse(body)

    const ctx = await getAuthContext(request, data.companyId)
    ctx.requirePermission('transaction.create')

    // ⭐ R161 — a PORTA RÁPIDA: única · rateio · parcelada · repete, com ou sem "já paguei".
    // Legado: `paymentDate` + `bankAccountId` no topo = o mesmo "já paguei".
    const jaPaguei = data.jaPaguei
      ?? (data.paymentDate && data.bankAccountId ? { paymentDate: data.paymentDate, bankAccountId: data.bankAccountId } : null)
    const r = await criarPelaPorta(prisma, ctx, {
      companyId: data.companyId, description: data.description, amount: data.amount, dueDate: data.dueDate,
      supplierId: data.supplierId ?? null, categoryId: data.categoryId ?? null, meioPlanejado: data.meioPlanejado ?? null,
      contaPrevistaId: data.contaPrevistaId ?? null, notes: data.notes ?? null, numeroNota: data.numeroNota ?? null,
      jaPaguei, modo: data.modo,
    })

    return NextResponse.json({ transaction: r.criadas[0], ...r }, { status: 201 })
  } catch (error) {
    // ⭐ R161 ⑦ — o erro diz QUAL campo (a tela vira chip "faltou: …")
    if (error instanceof PortaError) {
      return NextResponse.json({ erro: error.message, code: error.code, campos: error.campo ? { [error.campo]: error.message } : {} }, { status: error.status })
    }
    if (error instanceof PagarError) {
      return NextResponse.json({ erro: error.message, code: error.code, campos: { jaPaguei: error.message } }, { status: error.status })
    }
    if (error instanceof ContaCreateError) {
      return NextResponse.json({ erro: error.reason, campos: error.campo ? { [error.campo]: error.reason } : {} }, { status: error.status })
    }
    return handleApiError(error)
  }
}

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams
    const empresaId = sp.get('empresaId')
    if (!empresaId) {
      return NextResponse.json(
        { erro: 'empresaId obrigatório', code: 'EMPRESA_REQUIRED' },
        { status: 400 },
      )
    }

    const ctx = await getAuthContext(request, empresaId)
    ctx.requirePermission('transaction.view')

    // Parse + valida todos os filtros via Zod (defesa em profundidade)
    const input = listPayableSchema.parse(
      Object.fromEntries(sp.entries()),
    )
    // ⭐ R93 (30/11) — o nº da nota acha de verdade (a rota resolve os ids; o where é síncrono)
    if (input.q?.trim()) input.idsDaNota = await idsDaNota(prisma, empresaId, input.q)

    const now = new Date()
    // ⭐ o mês vem da tela; sem ele, o corrente — nunca "desde sempre"
    const mesDoRecorte = input.mes ?? mesCorrente(now)
    // ⚠️ a LISTA recebe o mês JÁ RESOLVIDO — se ela caísse no default por conta própria,
    // card e lista poderiam recortar meses diferentes (o defeito que este sprint fecha)
    const whereList = buildPayableListWhere({ ...input, mes: mesDoRecorte }, now)
    const orderBy = input.coluna
      ? ordemDaColuna(input.coluna, input.sortDir)
      : input.ordem === 'lei' && input.escopo ? ordemDoGrupo(input.escopo) : buildPayableOrderBy(input)
    const incluir = {
      category: { select: { id: true, name: true, color: true } },
      supplier: { select: { id: true, razaoSocial: true, nomeFantasia: true } },
      employee: { select: { id: true, nome: true } },
      bankAccount: { select: { id: true, name: true, bankName: true, accountType: true } },
    }
    /**
     * ⭐ R97 — o GRUPO da lista da lei: só as linhas (lote da rolagem contínua) + o total do grupo
     * pelo MESMO `whereList`. ⛔ Nada de KPI aqui: os cartões têm a chamada deles.
     */
    if (input.soLinhas) {
      const [linhas, totalG, somaG] = await Promise.all([
        prisma.transaction.findMany({ where: whereList, orderBy: orderBy as never, skip: (input.page - 1) * input.limit, take: input.limit, include: incluir }),
        prisma.transaction.count({ where: whereList }),
        prisma.transaction.aggregate({ where: whereList, _sum: { amount: true } }),
      ])
      let notasG = new Map<string, NotaDeOrigem>()
      try {
        const ids = linhas.filter((t) => t.origin === 'ESTOQUE_NF').map((t) => t.id)
        if (ids.length) notasG = await notasDeOrigem(empresaId, ids, prisma)
      } catch { /* sem link, nunca sem lista */ }
      // ⭐ R161 — a nota anexada (📎) e a conta PREVISTA da aberta; falha macia: sem elas, nunca sem lista
      let anexosG = new Map<string, { href: string }>()
      let previstasG = new Map<string, { id: string; name: string }>()
      try {
        anexosG = await notasDasLinhas(prisma, empresaId, linhas)
        const pids = [...new Set(linhas.map((t) => t.contaPrevistaId).filter((x): x is string => !!x))]
        if (pids.length) {
          const cs = await prisma.bankAccount.findMany({ where: { id: { in: pids }, companyId: empresaId }, select: { id: true, name: true, bankName: true } })
          previstasG = new Map(cs.map((c) => [c.id, { id: c.id, name: c.bankName ?? c.name }]))
        }
      } catch { /* sem nota, nunca sem lista */ }
      return NextResponse.json({
        items: linhas.map((t) => ({
          ...t, notaOrigem: notasG.get(t.id) ?? null,
          notaAnexo: anexosG.get(t.id) ?? null,
          contaPrevista: t.contaPrevistaId ? previstasG.get(t.contaPrevistaId) ?? null : null,
        })),
        paginacao: { total: totalG, totalValor: somaG._sum.amount ?? 0, page: input.page, limit: input.limit, totalPages: Math.max(1, Math.ceil(totalG / input.limit)) },
      })
    }

    /**
     * ⭐⭐⭐ R160③ — OS CARDS SÃO SOBERANOS (lei v1.7): a base dos 4 cartões é o QUADRO INTEIRO, sempre —
     * só a empresa e o mês das pagas (`baseSoberanaDosCards`, lista BRANCA). Período/status/busca/recorte/meio/
     * sem-categoria são da MESA. ⛔ Morre o "Bug #2" de 5.0.3.1 (cards medidos dentro do período): era ele que
     * escrevia "A VENCER · 11 A 14/12" e acendia o ⛔ da Σ das semanas.
     */
    const kpiBaseInput = baseSoberanaDosCards({ empresaId, mes: mesDoRecorte })
    // ⭐ 18/12 — a base dos cartões de aberto mora em `whereDoCartaoEmAberto` (dono único, o selo do menu usa a MESMA)
    /**
     * ⭐⭐⭐ 26/09 — O BASE DAS PAGAS, e ele é **o coração do acerto**.
     *
     * ⛔ O `whereBase` carrega o `lifecycleScope` com `reconciledWithId: null`, então os KPIs
     * de pagas contavam **só as sem vínculo**: medido em setembro, **40 de 236** — 8,7% do
     * que o dono pagou. *O cartão respondia "quanto eu paguei sem o banco", que não é a
     * pergunta que ele faz.*
     *
     * ⭐ Forçando `escopo: 'PAGA'`, o mesmo builder devolve o escopo relaxado — **uma porta,
     * duas respostas**, em vez de um `where` montado à mão aqui (que seria a 2ª régua de
     * multi-tenant, onde o vazamento entre empresas nasce).
     */
    const whereBasePagas = baseDosKpisDePagas(kpiBaseInput, now)

    const [
      items, total, totalDoFiltro, kpiPagas, kpiPendentes, kpiVencidas, kpiVenceHoje,
      kpiConciliadas, kpiNoCaixa, kpiAguardando, medidasDoTempo, saldoCaixa,
    ] = await Promise.all([
        prisma.transaction.findMany({
          where: whereList,
          orderBy: orderBy as never,
          skip: (input.page - 1) * input.limit,
          take: input.limit,
          include: {
            category: { select: { id: true, name: true, color: true } },
            supplier: {
              select: { id: true, razaoSocial: true, nomeFantasia: true },
            },
            employee: { select: { id: true, nome: true } },
            bankAccount: {
              select: { id: true, name: true, bankName: true },
            },
          },
        }),
        prisma.transaction.count({ where: whereList }),
        /**
         * ⭐⭐⭐ O TOTAL EM R$ DO FILTRO INTEIRO (item 1 de 1.2, 23/10).
         *
         * **O dono:** *"ao lado de «81 contas no filtro» entra o valor — 81 contas ·
         * R$ 97.313,25. É agregado do SERVIDOR sobre o filtro inteiro (nunca soma da
         * página). Muda o filtro, muda o número."*
         *
         * ⛔⛔ **É `whereList`, o MESMO `where` do `findMany` e do `count` logo acima** — e é
         * isso que faz o par *"N contas · R$ X"* fechar **por construção**. ⚠️ Até hoje
         * `whereList` era usado em exatamente dois lugares (listar e contar) e **nenhum
         * agregado de VALOR existia sobre ele**: todos os `_sum` da rota usam `whereBase`,
         * que **ignora `status`/`q`/`escopo` de propósito** (é a base dos cartões). Somar
         * por lá daria um número do painel, não do filtro.
         *
         * ⛔ E **nunca a soma da página**: a lista pagina em 50 e o dono tem 81 — somar o
         * visível diria R$ 52 mil onde o filtro vale R$ 97 mil, com os dois números a dez
         * centímetros um do outro (a doença que esta casa mais paga).
         */
        prisma.transaction.aggregate({ where: whereList, _sum: { amount: true } }),
        // PAGAS = paymentDate preenchida (status RECONCILED ou EFFECTED)
        /**
         * ⭐⭐ PAGAS É FLUXO: recorta no MÊS (padrão, o corrente).
         * ⛔ Antes somava **desde sempre** — R$ 220 mil que não respondem pergunta nenhuma
         * do mês. Os outros dois seguem sem mês: são ESTOQUE (ver `whereDoStatus`).
         */
        prisma.transaction.aggregate({
          // ⭐ 26/09 — TODAS as pagas do mês, por qualquer meio (ver `whereBasePagas`)
          where: { AND: [whereBasePagas, whereDoStatus('PAGA', now, mesDoRecorte)] },
          _sum: { amount: true },
          _count: { _all: true },
        }),
        /**
         * ⭐⭐⭐ OS STATS SAEM DO DONO ÚNICO (13/09/2026) — `whereDoStatus`.
         *
         * ⛔ Antes cada card tinha a sua régua aqui, e elas **brigavam com o aging e com a
         * lista**: o KPI comparava `dueDate < now` (um TIMESTAMP) e o aging por DIA. O
         * print do dono: `VENCIDAS 34 · R$ 48.502,57` × `inadimplência 9 · R$ 20.635,54`.
         * A diferença eram as **25 que vencem HOJE** (R$ 27.867,03) — fecha ao centavo.
         *
         * ⚠️ Sprint 5.0.3.1 (Bug #1) preservado: **AND explícito**, nunca spread — spread
         * com `OR` próprio APAGA o OR multi-tenant do `whereBase` e a aggregate roda no
         * banco inteiro (já vazou tx de outra empresa uma vez).
         */
        prisma.transaction.aggregate({
          where: whereDoCartaoEmAberto(empresaId, 'A_PAGAR', now),
          _sum: { amount: true },
          _count: { _all: true },
        }),
        prisma.transaction.aggregate({
          where: whereDoCartaoEmAberto(empresaId, 'VENCIDA', now),
          _sum: { amount: true },
          _count: { _all: true },
        }),
        /**
         * ⭐⭐ 26/09 — VENCE HOJE, o 4º card (decisão do dono).
         *
         * ⛔ Ele NÃO é o *"a vencer (3d)"* que morreu em 13/09: aquele era **subconjunto**
         * de A PAGAR (dupla contagem); este é **PARTIÇÃO** — o `whereDoStatus('A_PAGAR')`
         * passou a começar em AMANHÃ. ⭐ E a Σ dos três de aberto continua sendo o total em
         * aberto, o que o guard afirma.
         */
        prisma.transaction.aggregate({
          where: whereDoCartaoEmAberto(empresaId, 'VENCE_HOJE', now),
          _sum: { amount: true },
          _count: { _all: true },
        }),
        /**
         * ⭐⭐ 26/09 — A DIVISÃO HONESTA DAS PAGAS (*"X conciliadas com o banco · Y sem
         * vínculo"*), como **detalhe dentro do cartão**, nunca como recorte.
         *
         * ⚠️ **`whereBasePagas` e não `whereBase`:** o escopo da lista só deixa a conciliada
         * entrar sob o escopo PAGA, e sem isso a metade "conciliadas" viria **ZERO** — o
         * número seria plausível e falso, que é pior que ausência.
         *
         * ⛔ E as duas metades derivam do MESMO ramo `PAGA` (por recursão, na lib): duas
         * definições de *"paga no mês"* fariam a soma das partes não dar o total.
         */
        prisma.transaction.aggregate({
          where: { AND: [whereBasePagas, whereDoStatus('PAGA_CONCILIADA', now, mesDoRecorte)] },
          _sum: { amount: true },
          _count: { _all: true },
        }),
        // ⭐ R156 (09/12) — a tríade: o "sem vínculo" virou CAIXA ✓ + AGUARDANDO EXTRATO ⚠ (partição de PAGA)
        prisma.transaction.aggregate({
          where: { AND: [whereBasePagas, whereDoStatus('PAGA_NO_CAIXA', now, mesDoRecorte)] },
          _sum: { amount: true },
          _count: { _all: true },
        }),
        prisma.transaction.aggregate({
          where: { AND: [whereBasePagas, whereDoStatus('PAGA_AGUARDANDO', now, mesDoRecorte)] },
          _sum: { amount: true },
          _count: { _all: true },
        }),
        /**
         * ⭐⭐⭐ OS TRÊS ESTADOS DE ABERTO, MEDIDOS COM RÓTULO (21/10 · recortados 23/10).
         *
         * ⛔⛔ **Σ dos três == total em aberto, por CONSTRUÇÃO** — eles são a PARTIÇÃO do
         * `whereDoStatus` desde 26/09 (`]-∞,hoje[ · [hoje,amanhã[ · [amanhã,+∞[` mais a
         * sem-vencimento, que o `A_PAGAR` carrega no `OR`). Não há faixa a somar nem a
         * esconder: é o invariante que o guard afirma.
         *
         * ⚠️ Em 21/10 isto media **6 faixas** (as três de data subdividindo o `A_PAGAR`). O
         * dono aposentou a subdivisão em 23/10 (*"janelas deslizantes que o dono não
         * entende"*), e com ela morreu o 2º vocabulário — `whereDaFaixa` era cópia do
         * `whereDoStatus`.
         *
         * ⚠️ `whereBase`, igual aos cartões — o AND explícito, nunca spread (o fragmento do
         * `A_PAGAR` tem `OR` próprio e o spread apagaria o OR multi-tenant).
         *
         * ⛔⛔ **O RÓTULO VEM DAQUI, NUNCA DA TELA — um relógio só manda.** O agregado é
         * medido com o `now` do SERVIDOR; se o cartão derivasse a data no cliente, um
         * aparelho com a hora torta mostraria *"A VENCER · 24 a 31/10"* sobre um número que o
         * servidor contou de outra janela. É a cicatriz do cronômetro do tablet (08/09) e do
         * mês default do PF (30/09), aplicada ao rótulo.
         */
        Promise.all(
          ESCOPOS_EM_ABERTO.map(async (escopo) => {
            const r = await prisma.transaction.aggregate({
              where: whereDoCartaoEmAberto(empresaId, escopo, now),
              _sum: { amount: true },
              _count: { _all: true },
            })
            return [
              escopo,
              {
                contagem: r._count._all,
                total: r._sum.amount ?? 0,
                rotulo: rotuloDoCard(escopo, now),
              },
            ] as const
          }),
        ),
        /**
         * ⭐⭐ O SALDO DE CAIXA — **a MESMA porta da mesa ①** (`saldoDeCaixaAgora`, sobre a
         * `regua-do-caixa`), pra a barra da seleção dizer *"pagando fica R$ Y"*.
         *
         * ⚠️ Vem **no payload da lista**, não numa 2ª chamada: duas requisições viriam de
         * instantes diferentes e a régua poderia falar de um saldo que o topo não mostra
         * (a lição de *"uma leitura, um instante"* da mesa ②).
         *
         * ⛔ **FAIL-SOFT pra `null`, nunca `0`:** *"não consegui ler"* ≠ *"não tem
         * dinheiro"*, e diagnóstico não derruba a tela de dinheiro (a régua do selo de
         * conferência). A barra DIZ *"saldo a apurar"*.
         */
        saldoDeCaixaAgora(empresaId, prisma).then(
          (r) => r.saldoAgora as number | null,
          () => null,
        ),
      ])

    // ⭐ "VER NOTA DE ORIGEM" (30/08) — a seta de volta da ponte. Só as linhas desta
    // página, e FAIL-SOFT: se o estoque estiver indisponível a lista abre sem o link.
    // Diagnóstico não derruba a tela de dinheiro (a mesma régua do selo de conferência).
    let notas = new Map<string, NotaDeOrigem>()
    try {
      const idsDoEstoque = items.filter((t) => t.origin === 'ESTOQUE_NF').map((t) => t.id)
      if (idsDoEstoque.length) notas = await notasDeOrigem(empresaId, idsDoEstoque, prisma)
    } catch { /* sem link, nunca sem lista */ }

    return NextResponse.json({
      items: items.map((t) => ({ ...t, notaOrigem: notas.get(t.id) ?? null })),
      paginacao: {
        total,
        /**
         * ⭐ O VALOR do filtro inteiro, ao lado da contagem — o par que a tela imprime.
         * ⚠️ Mesmo `where` do `total` acima: os dois fecham por construção.
         */
        totalValor: totalDoFiltro._sum.amount ?? 0,
        page: input.page,
        limit: input.limit,
        totalPages: Math.max(1, Math.ceil(total / input.limit)),
      },
      kpis: {
        /**
         * ⭐ OS QUATRO CARDS: PAGAS (do mês, TODAS) · VENCE HOJE · A PAGAR · VENCIDAS.
         *
         * ⚠️ O rótulo *"(sem conciliar)"* saiu daqui em 26/09 porque deixou de ser verdade:
         * o card conta as pagas por **qualquer meio**, e a ressalva desceu pra a linha
         * pequena (`countPagasConciliadas` / `countPagasSemVinculo`).
         *
         * ⛔ *"A VENCER (3d)"* morreu em 13/09 e **não voltou**: ele era um SUBCONJUNTO de
         * A PAGAR (a mesma conta contada 2×) e *"3 dias"* é número escolhido a dedo, não
         * estado. ⭐ `VENCE HOJE` é **partição**: a conta de hoje SAI do A PAGAR, e a Σ dos
         * três de aberto continua sendo o total em aberto.
         */
        // ⭐ a tela ecoa o mês que o servidor usou — se ela adivinhasse, o card e a lista
        // poderiam recortar meses diferentes
        mes: mesDoRecorte,
        totalPagas: kpiPagas._sum.amount ?? 0,
        countPagas: kpiPagas._count._all,
        totalPendente: kpiPendentes._sum.amount ?? 0,
        countPendente: kpiPendentes._count._all,
        totalVencido: kpiVencidas._sum.amount ?? 0,
        countVencido: kpiVencidas._count._all,
        totalVenceHoje: kpiVenceHoje._sum.amount ?? 0,
        countVenceHoje: kpiVenceHoje._count._all,
        /** ⭐ a divisão que vai na linha pequena embaixo do total do cartão PAGAS */
        countPagasConciliadas: kpiConciliadas._count._all,
        countPagasNoCaixa: kpiNoCaixa._count._all,
        countPagasAguardando: kpiAguardando._count._all,
      },
      /**
       * ⭐⭐ OS TRÊS ESTADOS DE ABERTO — contagem, total e RÓTULO de cada um, medidos pelo
       * mesmo `whereDoStatus` dos cartões. A tela ecoa; ela não soma nada por conta própria.
       */
      medidasDoTempo: Object.fromEntries(medidasDoTempo),
      /**
       * ⭐ O saldo de caixa de AGORA — a régua da barra da seleção.
       * ⚠️ `null` quando a leitura falhou: a barra DIZ *"a apurar"* em vez de afirmar zero.
       */
      saldoCaixa,
      // Sprint 5.0.3.0a — Echo dos filtros parseados (UI sincroniza state)
      appliedFilters: {
        dataDe: input.dataDe,
        dataAte: input.dataAte,
        dataField: input.dataField,
        status: input.status,
        // ⭐ a faixa volta ecoada, como todo filtro — a tela sincroniza o chip aceso
        faixa: input.faixa,
        vencidasOnly: input.vencidasOnly,
        supplierIds: input.supplierIds,
        employeeIds: input.employeeIds,
        categoryIds: input.categoryIds,
        bankAccountIds: input.bankAccountIds,
        origins: input.origins,
        q: input.q,
        valorMin: input.valorMin,
        valorMax: input.valorMax,
        sortBy: input.sortBy,
        sortDir: input.sortDir,
      },
    })
  } catch (error) {
    return handleApiError(error)
  }
}
