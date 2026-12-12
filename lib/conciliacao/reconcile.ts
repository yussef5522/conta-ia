// Sprint 4.0.2 + Sprint A-effected (03/06/2026) — orquestrador atomic de
// conciliação OFX ↔ candidato.
//
// 2 MODOS de candidato suportados:
//
//   CLASSIC (Sprint 4.0.2):
//     - Candidato é PAYABLE/RECEIVABLE pendente (status='PENDING', sem link)
//     - Estratégia LINK: candidato vira EFFECTED + recebe paymentDate=OFX.date +
//       bankAccountId=OFX.bankAccountId + reconciledWithId=OFX.id + status=RECONCILED
//     - OFX permanece intacto (preserva FITID, dedupHash, importId)
//
//   ORPHAN (Sprint A-effected — NOVO):
//     - Candidato já é EFFECTED órfão (Excel pago ou Manual EFFECTED + sem link)
//     - Estratégia LINK SIMPLES: candidato só ganha reconciledWithId=OFX.id +
//       status=RECONCILED. NÃO mexer em lifecycle/paymentDate/date/bankAccountId/
//       amount/description (Excel/Manual já tem a verdade contábil dessas).
//     - OFX recebe BACKFILL COOPERATIVO de categoryId/supplierId (só se OFX
//       estiver com esses campos NULL — preserva classificação que o Yussef já
//       fez na AP Excel, senão a despesa cairia em "Sem categoria" no DRE).
//     - Audit metadata grava `mode=EFFECTED_ORPHAN` + estado anterior do OFX
//       (`ofxBefore`) + status anterior do candidato pra UNDO restaurar.
//
// Anti-dup no DRE caixa (filtro `lifecycle='EFFECTED' AND reconciledWithId IS NULL`):
//   - CLASSIC: candidato vira EFFECTED + link → fica fora; OFX continua → conta
//   - ORPHAN: candidato já era EFFECTED + agora ganha link → sai do DRE; OFX
//     continua → conta. Despesa para de dobrar.
//
// Pré-validações cumulativas (defesa em profundidade):
//   - |OFX.amount - candidato.amount| < 0,01 (valor exato)
//   - distância de datas: ≤ 5 dias passa direto; 6..45 exige o dono CONFIRMAR o atraso
//     (`distanciaAceita`, que tem que bater com os dias reais); acima de 45 recusa
//     nomeando o caminho manual (Find & Match com `windowDays: 'all'`, que não tem teto)
//   - Mesma direção (DEBIT/CREDIT)
//   - Mesma empresa (multi-tenant)
//   - ORPHAN: candidato.origin IN (IMPORT_EXCEL, MANUAL) — nunca OFX-vs-OFX

import { portaDaDiferenca, lancarDiferencaFinanceira, apagarDiferencaFinanceira } from './diferenca-financeira'
import { processadoraDaLinha, chaveDoPadrao } from './processadora-de-boleto'
import { textoDoMotivo, type MotivoDaDiferenca } from './regua-da-diferenca'
import { avaliarDistanciaDeDatas, JANELA_ESTENDIDA_DIAS } from './regua-da-data'
import { montarRastro } from './rastro-da-conciliacao'
import { prisma } from '@/lib/db'
import { logAudit } from '@/lib/audit'
import type { AuthContext } from '@/lib/auth/rbac'
import { statusFromCategoryId } from '@/lib/transacoes/needs-review'

export class ReconciliationError extends Error {
  constructor(public readonly reason: string, public readonly status: number = 422) {
    super(reason)
    this.name = 'ReconciliationError'
  }
}

export interface ReconcileInput {
  ofxTransactionId: string
  candidateId: string
  force?: boolean
  // Sprint A-effected Fase B.3 — N:1 support
  // Quando true, relaxa o guard de reverse link (permite várias candidates
  // apontarem pra mesma OFX). Default false: mantém defesa de 1:1.
  // SÓ deve ser true quando chamador validou soma das candidates == OFX.amount
  // (responsabilidade do endpoint /find-and-match/reconcile).
  allowMultiReconcile?: boolean
  // groupId compartilhado entre N candidates do mesmo Find & Match (pra
  // undo agrupado). Null quando 1:1.
  reconcileGroupId?: string | null
  /**
   * ⭐⭐ A DIFERENÇA QUE O DONO VIU E ACEITOU (07/09/2026) — juros/tarifa de boleto.
   *
   * ⛔ NÃO é um `force` disfarçado. `force` desliga TODAS as pré-validações e
   * existe pra backfill interno; este campo carrega **o número exato** que a tela
   * mostrou, e a conciliação só passa se ele **bater ao centavo** com a diferença
   * real. Assim o cliente não consegue "ignorar a checagem" — ele só consegue
   * confirmar uma diferença que ele de fato enxergou.
   *
   * Nasce do caso Cancian: boleto R$ 230,81, pago R$ 232,81. Recusar o par seria
   * deixar o mesmo dinheiro em duas linhas; casar sozinho seria inventar juros.
   */
  diferencaAceita?: number
  /**
   * ⭐ 24/09 — **O MOTIVO da diferença**, escolhido pelo dono. Vai pro rastro da conta.
   *
   * ⛔ Antes o texto era cravado em *"juros/tarifa de boleto"*, então um **DESCONTO** — que
   * é o oposto — ficava gravado como juros. ***Número no rastro com o nome errado é pior
   * que número sem nome.*** Sem motivo, o texto segue o genérico honesto de antes.
   */
  motivoDaDiferenca?: MotivoDaDiferenca | null
  /** o texto do dono quando o motivo é OUTRO */
  motivoLivre?: string | null
  /**
   * ⭐⭐ 25/09 — **OS DIAS DE DISTÂNCIA QUE O DONO CONFIRMOU** (a LAMANA: venc 15/09, pago
   * 21/09). *"Atraso é rotina de caixa; a régua de datas existe pra evitar casamento
   * ERRADO, não pra proibir atraso VERDADEIRO."*
   *
   * ⛔ **Não é um `force`:** tem que BATER com os dias reais, exatamente como o
   * `diferencaAceita` bate com a diferença real. Número qualquer não abre a porta.
   */
  distanciaAceita?: number
  /**
   * ⭐ R115 (01/12) — a categoria que a CONTA tinha antes do GESTO. O casamento R113 grava a
   * categoria na conta UM passo antes do reconcile (o backfill exige a ordem), então aqui ela já
   * chega nova — quem deu o nome informa o que havia antes. Ausente = a da conta neste momento.
   */
  categoriaAntesDoGesto?: string | null
  /** ⭐ R171 ③ — OUTRO: a categoria que o dono escolheu pro lançamento da diferença */
  categoriaDoOutro?: string | null
  /**
   * ⭐ R172 ② — no N:1, o resolver já passou a SOMA pela `portaDaDiferenca` e manda o filho na
   * chamada da conta-dona (a MAIOR), pra ele nascer no MESMO átomo do casar dela.
   */
  lancarNoGrupo?: { diferenca: number; motivo: MotivoDaDiferenca | null } | null
}

/**
 * ⭐⭐ R115 — O QUE O CASAR GUARDA PRO DESFAZER DEVOLVER (01/12/2026, lei v6).
 *
 * ⛔ O desfazer de antes devolvia 60%: a data da conta ficava a do extrato, a nota da diferença
 * ficava pendurada, a linha do banco ficava RECONCILED e a categoria anterior não ficava em lugar
 * nenhum. Agora o casar grava o ANTES no MESMO metadata do rastro onde já mora o `ofxBefore`
 * (aditivo, JSON, sem migration). Casamento antigo não tem isto — e o desfazer DECLARA o que não
 * pôde devolver (`naoDevolvido`), nunca inventa.
 */
export interface AntesDoCasar {
  /** a `date` da conta antes do CLASSIC sobrescrevê-la com a data do extrato (ISO) */
  dateBefore: string
  /** a categoria da conta antes do gesto (o desfazer NÃO a devolve — fica no rastro) */
  categoryBefore: string | null
  /** o texto EXATO anexado em `notes` (null = nada foi anexado) */
  notaAnexada: string | null
}

export function antesDoCasar(candidate: { date: Date; categoryId: string | null }, categoriaAntesDoGesto: string | null | undefined, notaAnexada: string | null): AntesDoCasar {
  return {
    dateBefore: candidate.date.toISOString(),
    categoryBefore: categoriaAntesDoGesto !== undefined ? categoriaAntesDoGesto : candidate.categoryId,
    notaAnexada: notaAnexada || null,
  }
}

/** ⭐ R115 — tira de `notes` EXATAMENTE o texto anexado (nada mais); `null` quando sobra vazio */
export function notasSemOAnexo(notes: string | null, anexo: string): { notes: string | null; achou: boolean } {
  const atual = notes ?? ''
  if (atual === anexo) return { notes: null, achou: true }
  const fim = ` · ${anexo}`
  if (atual.endsWith(fim)) return { notes: atual.slice(0, -fim.length) || null, achou: true }
  const partes = atual.split(' · ')
  const i = partes.lastIndexOf(anexo)
  if (i < 0) return { notes: notes, achou: false }
  partes.splice(i, 1)
  return { notes: partes.join(' · ') || null, achou: true }
}

/**
 * ⚠️ **`MAX_DAYS_APART = 5` e `daysBetween` MORRERAM AQUI em 25/09** — os dois viraram
 * `PASSA_DIRETO_DIAS` e `diasEntre` em `regua-da-data.ts`, onde a TELA também os lê.
 * ⛔ Deixá-los como constante órfã seria a segunda régua esperando alguém religar.
 * ⚠️ E `AMOUNT_EQ_TOLERANCE = 0.01` MORREU em 11/12 (R171 ①) pelo mesmo motivo: a régua é `portaDaDiferenca`.
 */

function resolveCandidateDate(candidate: {
  paymentDate: Date | null
  dueDate: Date | null
  date: Date
}): Date {
  return candidate.paymentDate ?? candidate.dueDate ?? candidate.date
}

/**
 * ⭐⭐ DESFAZER DEVOLVE A LINHA AO ESTADO ANTERIOR — **um helper, os dois modos** (20/09).
 *
 * ⛔ O backfill cooperativo passou a existir no CLASSIC também, e sem isto o desfazer
 * deixaria na linha uma categoria que ela **nunca escolheu** — a conciliação sumiria e a
 * classificação ficaria. *Desfazer pela metade é pior que não desfazer.*
 *
 * ⚠️ Ele só restaura o que ESTE vínculo escreveu (lê do audit), então categoria posta pelo
 * dono depois não é tocada.
 */
async function restaurarOfxDoBackfill(
  trx: { transaction: { update: (a: { where: { id: string }; data: Record<string, string | null> }) => Promise<unknown> } },
  metadata: AuditMetadata,
): Promise<void> {
  const backfilled = metadata.ofxBackfilled ?? {}
  const ofxBefore = metadata.ofxBefore
  if (!metadata.ofxTransactionId || !ofxBefore || Object.keys(backfilled).length === 0) return
  const restoreData: Record<string, string | null> = {}
  if ('categoryId' in backfilled) {
    restoreData.categoryId = ofxBefore.categoryId
    /**
     * ⭐ R115 — o STATUS volta junto: o backfill subiu a linha pra RECONCILED ao dar a categoria,
     * e ela ficava RECONCILED pra sempre depois do desfazer. Casamento antigo (sem o status
     * guardado) deriva da categoria devolvida pela escada da casa — e o rastro declara.
     */
    restoreData.status = ofxBefore.status ?? statusFromCategoryId(ofxBefore.categoryId)
  }
  if ('supplierId' in backfilled) restoreData.supplierId = ofxBefore.supplierId
  if (Object.keys(restoreData).length > 0) {
    await trx.transaction.update({ where: { id: metadata.ofxTransactionId }, data: restoreData })
  }
}

export async function reconcileTransactions(
  input: ReconcileInput,
  ctx: AuthContext,
) {
  const [ofx, candidate] = await Promise.all([
    prisma.transaction.findUnique({
      where: { id: input.ofxTransactionId },
      include: {
        bankAccount: { select: { companyId: true } },
        // Sprint A-effected Fase 2-fix — reverso (Excel apontando pra OFX)
        reconciledFrom: { select: { id: true }, take: 1 },
      },
    }),
    prisma.transaction.findUnique({
      where: { id: input.candidateId },
      include: {
        bankAccount: { select: { companyId: true } },
        supplier: { select: { companyId: true } },
        customer: { select: { companyId: true } },
        category: { select: { companyId: true } },
      },
    }),
  ])

  if (!ofx) throw new ReconciliationError('Transação OFX não encontrada', 404)
  if (!candidate) throw new ReconciliationError('Conta pendente não encontrada', 404)

  if (ofx.lifecycle !== 'EFFECTED' || !ofx.bankAccountId) {
    throw new ReconciliationError('Transação OFX inválida (precisa lifecycle=EFFECTED)')
  }
  if (ofx.reconciledWithId) {
    throw new ReconciliationError('Transação OFX já está conciliada')
  }
  // Sprint A-effected Fase B.3: o guard de reverse link bloqueia N:1 acidental
  // (1:1 auto-match). Quando chamador valida soma e pede explicitamente N:1
  // via allowMultiReconcile, o guard relaxa.
  if (ofx.reconciledFrom.length > 0 && !input.allowMultiReconcile) {
    throw new ReconciliationError(
      'Tx OFX já tem outra conta conciliada com ela (link reverso)',
    )
  }
  if (candidate.reconciledWithId) {
    throw new ReconciliationError('Candidato já está conciliado com outra OFX')
  }

  // Determina MODO do candidato
  let candidateMode: 'CLASSIC' | 'ORPHAN'
  if (candidate.lifecycle === 'PAYABLE' || candidate.lifecycle === 'RECEIVABLE') {
    candidateMode = 'CLASSIC'
  } else if (candidate.lifecycle === 'EFFECTED') {
    candidateMode = 'ORPHAN'
    // Defesa: nunca conciliar OFX-vs-OFX (mesma decisão do find-candidates Sprint A).
    // ⭐ ESTOQUE_NF entrou em 07/09/2026: a conta a pagar nascida da conferência de
    // NF-e vira EFFECTED quando o dono a marca como paga, e aí é EXATAMENTE a mesma
    // forma de um órfão de Excel — mesma dupla contagem, mesma saída. Ficar de fora
    // da lista era o motivo de a costura do Cancian só existir como script.
    const ORIGENS_ORFAS = ['IMPORT_EXCEL', 'MANUAL', 'ESTOQUE_NF']
    if (!ORIGENS_ORFAS.includes(candidate.origin)) {
      throw new ReconciliationError(
        `Candidato EFFECTED só pode ser conciliado se origin=${ORIGENS_ORFAS.join('/')} (recebeu ${candidate.origin})`,
      )
    }
  } else {
    throw new ReconciliationError(
      `Candidato inválido — lifecycle ${candidate.lifecycle} (esperado PAYABLE/RECEIVABLE/EFFECTED)`,
    )
  }

  // Coerência de direção
  // CLASSIC: OFX DEBIT ↔ PAYABLE / OFX CREDIT ↔ RECEIVABLE
  // ORPHAN: direção pelo type da própria tx (Excel/Manual têm type DEBIT/CREDIT igual OFX)
  if (candidateMode === 'CLASSIC') {
    if (ofx.type === 'DEBIT' && candidate.lifecycle !== 'PAYABLE') {
      throw new ReconciliationError('OFX DEBIT só concilia com PAYABLE')
    }
    if (ofx.type === 'CREDIT' && candidate.lifecycle !== 'RECEIVABLE') {
      throw new ReconciliationError('OFX CREDIT só concilia com RECEIVABLE')
    }
  } else {
    // ORPHAN
    if (ofx.type !== candidate.type) {
      throw new ReconciliationError(
        `Direção divergente — OFX ${ofx.type} vs candidato EFFECTED ${candidate.type}`,
      )
    }
  }

  // Multi-tenant: ambas têm que estar na mesma empresa
  const ofxCompanyId = ofx.bankAccount!.companyId
  const candidateCompanyId =
    candidate.bankAccount?.companyId ??
    candidate.supplier?.companyId ??
    candidate.customer?.companyId ??
    candidate.category?.companyId
  if (!candidateCompanyId || candidateCompanyId !== ofxCompanyId) {
    throw new ReconciliationError('OFX e candidato pertencem a empresas diferentes')
  }
  if (ctx.company?.id !== ofxCompanyId) {
    throw new ReconciliationError('Contexto de autenticação não corresponde à empresa')
  }
  ctx.requirePermission('transaction.update')

  // Pré-validações cumulativas (Sprint A-effected — defesa em profundidade)
  // Aplica nos 2 modos pra prevenir reconcile errôneo via API direta.
  // Sprint A-effected Fase B.3: pula validação de valor exato no N:1 (cada
  // candidate individual NÃO bate com OFX; a soma das N bate, validada
  // upstream no endpoint /find-and-match/reconcile).
  /** ⭐ R171/R172 — o filho que a porta mandou lançar (1:1 pela régua; N:1 pelo resolver, na conta-dona) */
  let lancarDaPorta: { diferenca: number; motivo: MotivoDaDiferenca | null } | null = input.lancarNoGrupo ?? null
  if (!input.force && !input.allowMultiReconcile) {
    /**
     * ⭐⭐⭐ R171 ① (11/12, `docs/mesa-emenda-referencia-v1.html`) — A RÉGUA É UMA: a da TELA.
     * ⛔ Antes: `AMOUNT_EQ_TOLERANCE = 0.01` aqui, `FECHA_AO_CENTAVO = 0.02` na tela — a eletrosul
     * (40,02 × 40,00) aparecia "✓ fecha" e o servidor recusava sem porta. Agora a porta é UMA
     * (`portaDaDiferenca`): ±0,02 passa e lança sozinho; acima, só nomeada, com sinal e teto.
     */
    const veredicto = portaDaDiferenca({
      valorDaLinha: ofx.amount, somaMarcada: candidate.amount, sentido: ofx.type === 'DEBIT' ? 'SAIDA' : 'ENTRADA',
      diferencaAceita: input.diferencaAceita, motivo: input.motivoDaDiferenca, categoriaDoOutro: input.categoriaDoOutro,
    })
    if (!veredicto.ok) {
      throw new ReconciliationError(
        `Valor divergente — OFX R$ ${ofx.amount.toFixed(2)} vs candidato R$ ${candidate.amount.toFixed(2)}: ${veredicto.erro}`,
      )
    }
    lancarDaPorta = veredicto.lancar
    /**
     * ⭐⭐⭐ 25/09 — **A DISTÂNCIA VIRA PERGUNTA, NÃO MURO.**
     *
     * ⛔ Antes: `days > 5` → recusa seca, **sem porta**. A LAMANA (venc 15/09, paga 21/09)
     * era a conta CERTA, paga com 6 dias de atraso — e não havia como dizer isso.
     * ⭐ Agora a régua mora num lugar só (`avaliarDistanciaDeDatas`), a TELA faz a mesma
     * pergunta que o servidor exige, e a resposta vem no gesto.
     */
    const candidateDate = resolveCandidateDate(candidate)
    const vd = avaliarDistanciaDeDatas(ofx.date, candidateDate, input.distanciaAceita)
    if (!vd.podeFechar) {
      throw new ReconciliationError(
        vd.degrau === 'RECUSA'
          ? `Datas muito distantes — ${vd.dias} dias entre o pagamento (${ofx.date.toISOString().slice(0, 10)})`
            + ` e a conta (${candidateDate.toISOString().slice(0, 10)}), acima dos ${JANELA_ESTENDIDA_DIAS} dias do atalho.`
            + ` Se é esta conta mesmo, use "procurar outra" e busque sem janela de data.`
          : `Datas distantes — ${vd.dias} dias entre o pagamento (${ofx.date.toISOString().slice(0, 10)})`
            + ` e a conta (${candidateDate.toISOString().slice(0, 10)}).`
            + ` Confirme na tela que ${vd.sentido === 'ADIANTAMENTO' ? 'foi pago adiantado' : 'foi pago com atraso'} pra conciliar.`,
      )
    }
  }

  // Operação atomic — branch por modo
  /**
   * ⭐⭐ O RASTRO DA DIFERENÇA, PARA OS **DOIS** RAMOS (12/09/2026).
   *
   * ⛔⛔ Ele vivia só no ramo `EFFECTED_ORPHAN` — o caso do Cancian (07/09), que era uma
   * ex-payable já marcada como paga. **A conta em aberto normal segue o ramo CLASSIC**, e
   * por ali a diferença confirmada não deixava rastro nenhum: a OESA fechou com os 54,15
   * aceitos e o `notes` ficou sem uma linha explicando.
   *
   * ⚠️ É a família "N caminhos, 1 esquecido" — a mesma do estorno de cartão e do gatilho de
   * vendas. Agora o texto é montado UMA vez, antes da bifurcação.
   */
  /**
   * ⭐⭐ 25/09 — **AS DUAS CONFIRMAÇÕES NO MESMO RASTRO, porque elas vêm no mesmo gesto.**
   *
   * O caso comum é exatamente o combinado: *atrasou E pagou juros*. Montar dois rastros
   * (ou deixar um sobrescrever o outro) faria a conta contar metade da história — e é o
   * contador que lê isso em três meses.
   */
  const rastroDaDiferenca = (() => {
    const cd = resolveCandidateDate(candidate)
    const vd = avaliarDistanciaDeDatas(ofx.date, cd, input.distanciaAceita)
    return montarRastro({
      dataDaLinha: ofx.date.toISOString().slice(0, 10),
      valorDaLinha: ofx.amount,
      diferenca: input.diferencaAceita !== undefined
        ? { valor: input.diferencaAceita, motivo: input.motivoDaDiferenca, livre: input.motivoLivre }
        : null,
      distancia: input.distanciaAceita != null ? { dias: vd.dias, sentido: vd.sentido } : null,
    })
  })()

  const updated = await prisma.$transaction(async (trx) => {
    /**
     * ⭐⭐⭐ R88 (30/11) — JUROS/MULTA DECLARADOS VIRAM DESPESA FINANCEIRA, no MESMO átomo do casar.
     * ⛔ Antes a diferença virava só texto nas notas e o DRE perdia os juros. Só 1:1 (o N:1 do
     * Find & Match tem os ajustes próprios — `adjustments` — e nunca passa por aqui).
     */
    if (lancarDaPorta && ofx.type === 'DEBIT') {
      await lancarDiferencaFinanceira(trx, {
        companyId: ofxCompanyId,
        linha: { id: ofx.id, bankAccountId: ofx.bankAccountId, date: ofx.date, amount: ofx.amount },
        donoId: candidate.id, descricaoDoDono: candidate.description, supplierId: candidate.supplierId,
        valor: lancarDaPorta.diferenca, motivo: lancarDaPorta.motivo, categoriaDoOutro: input.categoriaDoOutro ?? null,
        autor: { id: ctx.user?.id, name: ctx.user?.name, email: ctx.user?.email },
      })
    }
    if (candidateMode === 'CLASSIC') {
      // FLUXO ANTIGO Sprint 4.0.2 — PAYABLE/RECEIVABLE vira EFFECTED + link
      const candidateUpdated = await trx.transaction.update({
        where: { id: candidate.id },
        data: {
          lifecycle: 'EFFECTED',
          paymentDate: ofx.date,
          date: ofx.date,
          bankAccountId: ofx.bankAccountId,
          reconciledWithId: ofx.id,
          status: 'RECONCILED',
          // ⭐ o rastro da diferença vale AQUI TAMBÉM (12/09) — ver o comentário acima
          ...(rastroDaDiferenca
            ? { notes: [candidate.notes, rastroDaDiferenca].filter(Boolean).join(' · ') }
            : {}),
          // Sprint A-effected Fase B.3 — groupId pra undo agrupado N:1
          ...(input.reconcileGroupId !== undefined
            ? { reconcileGroupId: input.reconcileGroupId }
            : {}),
        },
        include: {
          category: { select: { id: true, name: true, color: true } },
          bankAccount: { select: { id: true, name: true, bankName: true } },
        },
      })

      /**
       * ⛔⛔⛔ **O BACKFILL COOPERATIVO FALTAVA AQUI — e isto era metade da régua de hoje.**
       *
       * *"Casar com conta a pagar → a linha HERDA a categoria da conta"* é a regra do dono
       * (20/09), e eu a escrevi no código dizendo *"é o que o reconcile já faz"*. **Ele fazia
       * só no ORPHAN MODE.** No CLASSIC — que é o caminho COMUM (conta a pagar em aberto) —
       * a conta virava EFFECTED e **a linha do banco ficava sem categoria nenhuma**.
       *
       * **Medido em prod com a ELIANE:** conciliou certo (conta RECONCILED, vínculo ok) e a
       * linha saiu pro arquivo aparecendo como **"A CLASSIFICAR"** no Fluxo de Caixa —
       * exatamente o vermelho que a régua existe pra impedir.
       *
       * ⚠️ E é **cooperativo**: só preenche o que está VAZIO. Categoria que o dono já pôs na
       * linha não é sobrescrita por conciliação nenhuma.
       */
      const backfillClassic: Record<string, string> = {}
      if (ofx.categoryId === null && candidate.categoryId !== null) backfillClassic.categoryId = candidate.categoryId
      if (ofx.supplierId === null && candidate.supplierId !== null) backfillClassic.supplierId = candidate.supplierId
      if (Object.keys(backfillClassic).length > 0) {
        await trx.transaction.update({
          where: { id: ofx.id },
          // ⭐ ganhou categoria → sobe pra RECONCILED (a escada de 28/06: linha categorizada
          //   não pode continuar com o badge "Pendente" em /movimentacoes)
          data: 'categoryId' in backfillClassic ? { ...backfillClassic, status: 'RECONCILED' as const } : backfillClassic,
        })
      }

      await logAudit(
        ctx,
        {
          action: 'UPDATE',
          entityType: 'Reconciliation',
          entityId: candidate.id,
          fieldsChanged: {
            lifecycle: { before: candidate.lifecycle, after: 'EFFECTED' },
            paymentDate: { before: null, after: ofx.date.toISOString() },
            bankAccountId: { before: candidate.bankAccountId, after: ofx.bankAccountId },
            reconciledWithId: { before: null, after: ofx.id },
          },
          metadata: {
            mode: 'CLASSIC',
            ofxTransactionId: ofx.id,
            ofxDescription: ofx.description,
            ofxAmount: ofx.amount,
            candidateDescription: candidate.description,
            candidateAmount: candidate.amount,
            diferencaAceita: input.diferencaAceita ?? null,
            reconcileGroupId: input.reconcileGroupId ?? null,
            /**
             * ⭐ o que a linha do banco GANHOU — sem isto o desfazer não tem como devolver
             * a linha ao estado anterior (e deixaria uma categoria que ela nunca escolheu).
             */
            ofxBefore: { categoryId: ofx.categoryId, supplierId: ofx.supplierId, status: ofx.status },
            ofxBackfilled: backfillClassic,
            // ⭐ R115 — o antes da CONTA (data, categoria, nota anexada) pro desfazer devolver
            antes: antesDoCasar(candidate, input.categoriaAntesDoGesto, rastroDaDiferenca),
            motivoDaDiferenca: input.motivoDaDiferenca ?? null,
          },
        },
        trx,
      )

      return candidateUpdated
    }

    // ORPHAN MODE (Sprint A-effected) — EFFECTED já efetivado, só cria link
    // + backfill cooperativo do OFX (categoryId/supplierId só se OFX vazio).
    const ofxBefore = {
      categoryId: ofx.categoryId,
      supplierId: ofx.supplierId,
      status: ofx.status,
    }
    const ofxBackfill: Record<string, string> = {}
    if (ofx.categoryId === null && candidate.categoryId !== null) {
      ofxBackfill.categoryId = candidate.categoryId
    }
    if (ofx.supplierId === null && candidate.supplierId !== null) {
      ofxBackfill.supplierId = candidate.supplierId
    }

    // ⭐ o rastro da diferença fica NA CONTA, escrito, não só no audit — é o que
    // o dono lê seis meses depois quando perguntar "por que 232,81 e não 230,81?".
    // ⚠️ montado UMA vez lá em cima, pros dois ramos (12/09).

    const candidateUpdated = await trx.transaction.update({
      where: { id: candidate.id },
      data: {
        reconciledWithId: ofx.id,
        status: 'RECONCILED',
        ...(rastroDaDiferenca
          ? { notes: [candidate.notes, rastroDaDiferenca].filter(Boolean).join(' · ') }
          : {}),
        // Sprint A-effected Fase B.3 — groupId pra undo agrupado N:1
        ...(input.reconcileGroupId !== undefined
          ? { reconcileGroupId: input.reconcileGroupId }
          : {}),
        // NÃO mexer em: lifecycle, paymentDate, date, bankAccountId,
        // amount, description, categoryId, supplierId.
      },
      include: {
        category: { select: { id: true, name: true, color: true } },
        bankAccount: { select: { id: true, name: true, bankName: true } },
      },
    })

    if (Object.keys(ofxBackfill).length > 0) {
      // Sprint Escada-Status (28/06/2026): se backfill setou categoryId,
      // sobe status pra RECONCILED na mesma operação. OFX que ganha categoria
      // do candidate Excel não pode ficar PENDING (badge "Pendente" enganador
      // em /movimentacoes mesmo tendo "Matéria-Prima"/"Frete"/etc atribuído).
      // 43 das 57 tx Cacula invertidas vinham deste fluxo.
      // ofxBackfill só inclui supplierId (sem categoryId) → mantém status atual.
      const ofxBackfillWithStatus =
        'categoryId' in ofxBackfill
          ? { ...ofxBackfill, status: 'RECONCILED' as const }
          : ofxBackfill
      await trx.transaction.update({
        where: { id: ofx.id },
        data: ofxBackfillWithStatus,
      })
    }

    await logAudit(
      ctx,
      {
        action: 'UPDATE',
        entityType: 'Reconciliation',
        entityId: candidate.id,
        fieldsChanged: {
          reconciledWithId: { before: null, after: ofx.id },
          status: { before: candidate.status, after: 'RECONCILED' },
        },
        metadata: {
          mode: 'EFFECTED_ORPHAN',
          ofxTransactionId: ofx.id,
          ofxDescription: ofx.description,
          ofxAmount: ofx.amount,
          candidateDescription: candidate.description,
          candidateAmount: candidate.amount,
          // Estado prévio pra UNDO restaurar (não roda dado contábil aqui)
          ofxBefore,
          ofxBackfilled: ofxBackfill,
          candidateStatusBefore: candidate.status,
          diferencaAceita: input.diferencaAceita ?? null,
          reconcileGroupId: input.reconcileGroupId ?? null,
          // ⭐ R115 — o antes da CONTA (o ORPHAN não mexe na data, mas a nota e a categoria contam)
          antes: antesDoCasar(candidate, input.categoriaAntesDoGesto, rastroDaDiferenca),
          motivoDaDiferenca: input.motivoDaDiferenca ?? null,
        },
      },
      trx,
    )

    /**
     * ⭐⭐ O VÍNCULO ENSINA O PADRÃO DA PROCESSADORA (11/09/2026) — ordem do dono:
     * *"EU confirmo, e o vínculo ensina o padrão ('PJBANK costuma ser o boleto do
     * aluguel')"*.
     *
     * ⚠️ FAIL-SOFT de propósito: aprender é bônus. Se a gravação do padrão falhar, o
     * VÍNCULO — que é o fato — já está gravado, e derrubá-lo por causa da memória seria
     * trocar dinheiro conciliado por conveniência futura.
     */
    const proc = processadoraDaLinha(ofx.description)
    if (proc) {
      const chave = chaveDoPadrao(proc, candidate.description)
      const companyIdDoPar = ofxCompanyId
      if (companyIdDoPar) {
        await trx.conciliacaoPadraoProcessadora.upsert({
          where: { companyId_chave: { companyId: companyIdDoPar, chave } },
          create: { companyId: companyIdDoPar, processadora: proc, chave, contaDescricao: candidate.description, criadoPorId: null },
          update: { vezes: { increment: 1 }, ultimoEm: new Date() },
        }).catch(() => null)
      }
    }

    return candidateUpdated
  })

  return { candidate: updated, ofx }
}

interface AuditFieldsChanged {
  lifecycle?: { before?: unknown; after?: unknown }
}

interface AuditMetadata {
  mode?: 'CLASSIC' | 'EFFECTED_ORPHAN'
  ofxTransactionId?: string
  /** ⭐ R115 — `status` só existe nos casamentos de 01/12 em diante */
  ofxBefore?: { categoryId: string | null; supplierId: string | null; status?: string }
  ofxBackfilled?: Record<string, string>
  candidateStatusBefore?: string
  /** ⭐ R115 — só nos casamentos de 01/12 em diante (os antigos desfazem com o que têm) */
  antes?: AntesDoCasar
}

function parseAuditJSON<T>(raw: unknown): T | null {
  if (typeof raw !== 'string' || !raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

/** ⭐ R115 — o que o rastro DESFEZ registra além do de sempre: a categoria (que fica) e o que não voltou */
function rastroDoDesfazer(antes: AntesDoCasar | undefined, categoriaAtual: string | null, devolvido: { date?: Date; notes?: string | null }, naoDevolvido: string[]) {
  return {
    categoriaAnterior: antes ? antes.categoryBefore : null,
    categoriaFica: categoriaAtual,
    devolvido: { data: devolvido.date ? devolvido.date.toISOString() : null, notaLimpa: 'notes' in devolvido },
    naoDevolvido,
  }
}

export async function undoReconciliation(
  candidateId: string,
  ctx: AuthContext,
) {
  const tx = await prisma.transaction.findUnique({
    where: { id: candidateId },
    include: {
      bankAccount: { select: { companyId: true } },
      supplier: { select: { companyId: true } },
      customer: { select: { companyId: true } },
      category: { select: { companyId: true } },
    },
  })

  if (!tx) throw new ReconciliationError('Transação não encontrada', 404)
  if (!tx.reconciledWithId) {
    throw new ReconciliationError('Transação não está conciliada')
  }

  // Última conciliação (mais recente) — usado pra detectar modo e restaurar
  // estado anterior (CLASSIC ou ORPHAN).
  const lastAudit = await prisma.auditLog.findFirst({
    where: { entityType: 'Reconciliation', entityId: candidateId, action: 'UPDATE' },
    orderBy: { timestamp: 'desc' },
  })
  if (!lastAudit) {
    throw new ReconciliationError(
      'Não foi possível desfazer (audit log da conciliação não encontrado)',
    )
  }

  const companyId =
    tx.bankAccount?.companyId ??
    tx.supplier?.companyId ??
    tx.customer?.companyId ??
    tx.category?.companyId
  if (!companyId) throw new ReconciliationError('Empresa não resolvida', 422)
  if (ctx.company?.id !== companyId) {
    throw new ReconciliationError('Contexto de autenticação não corresponde à empresa')
  }
  ctx.requirePermission('transaction.update')

  const fieldsChanged = parseAuditJSON<AuditFieldsChanged>(lastAudit.fieldsChanged) ?? {}
  const metadata = parseAuditJSON<AuditMetadata>(lastAudit.metadata) ?? {}
  const mode = metadata.mode ?? 'CLASSIC'

  /**
   * ⭐⭐ R115 — O QUE MAIS O DESFAZER DEVOLVE, e o que ele DECLARA que não pôde devolver.
   * Casamento com `antes` (01/12 em diante): data original + nota limpa. Casamento antigo: devolve
   * o que tem e o rastro diz o que não voltou — nunca inventa valor, nunca quebra.
   * ⚠️ A CATEGORIA FICA NA CONTA (decisão do dono: o nome é conhecimento sobre a conta, não sobre o
   * casamento); o rastro guarda qual era antes.
   */
  const antes = metadata.antes
  const naoDevolvido: string[] = []
  const devolverDaConta: { date?: Date; notes?: string | null } = {}
  if (antes) {
    if (mode === 'CLASSIC') devolverDaConta.date = new Date(antes.dateBefore)
    if (antes.notaAnexada) {
      const n = notasSemOAnexo(tx.notes, antes.notaAnexada)
      if (n.achou) devolverDaConta.notes = n.notes
      else naoDevolvido.push('nota da diferença já não estava em notes')
    }
  } else {
    if (mode === 'CLASSIC') naoDevolvido.push('data original não guardada à época')
    if (tx.notes) naoDevolvido.push('nota anexada não guardada à época')
    naoDevolvido.push('categoria anterior não guardada à época')
  }
  if (metadata.ofxBefore && 'categoryId' in (metadata.ofxBackfilled ?? {}) && metadata.ofxBefore.status === undefined) {
    naoDevolvido.push('status da linha não guardado à época — derivado da categoria devolvida')
  }

  const reverted = await prisma.$transaction(async (trx) => {
    // ⭐ R88 — o filho de juros/multa que ESTE casar gerou sai junto (nunca fica órfão na linha)
    await apagarDiferencaFinanceira(trx, candidateId, companyId, { id: ctx.user?.id, name: ctx.user?.name, email: ctx.user?.email })
    if (mode === 'CLASSIC') {
      const originalLifecycle = fieldsChanged.lifecycle?.before as
        | 'PAYABLE'
        | 'RECEIVABLE'
        | undefined
      if (originalLifecycle !== 'PAYABLE' && originalLifecycle !== 'RECEIVABLE') {
        throw new ReconciliationError('Lifecycle original inválido no audit')
      }
      const updated = await trx.transaction.update({
        where: { id: candidateId },
        data: {
          lifecycle: originalLifecycle,
          paymentDate: null,
          bankAccountId: null,
          reconciledWithId: null,
          reconcileGroupId: null, // Fase B.3 — limpa groupId no undo
          status: 'PENDING',
          ...devolverDaConta, // ⭐ R115 — a data original e a nota limpa
        },
      })
      // ⭐ desfazer devolve a linha ao estado anterior — inclusive a categoria herdada (e o status, R115)
      await restaurarOfxDoBackfill(trx, metadata)
      await logAudit(
        ctx,
        {
          action: 'UPDATE',
          entityType: 'Reconciliation',
          entityId: candidateId,
          metadata: {
            undone: true, mode: 'CLASSIC', restoredLifecycle: originalLifecycle,
            ...rastroDoDesfazer(antes, tx.categoryId, devolverDaConta, naoDevolvido),
          },
        },
        trx,
      )
      return updated
    }

    // ORPHAN mode — undo: limpa link + status volta pro anterior +
    // restaura OFX.categoryId/supplierId se houve backfill.
    const statusBefore = metadata.candidateStatusBefore ?? 'PENDING'
    const updated = await trx.transaction.update({
      where: { id: candidateId },
      data: {
        reconciledWithId: null,
        reconcileGroupId: null, // Fase B.3 — limpa groupId no undo
        status: statusBefore,
        ...devolverDaConta, // ⭐ R115 — a nota limpa (o ORPHAN nunca mexeu na data)
        // NÃO toca em lifecycle (já era EFFECTED), paymentDate, bankAccountId, etc.
      },
    })

    // Restaura OFX se houve backfill cooperativo (⭐ MESMO helper do CLASSIC)
    await restaurarOfxDoBackfill(trx, metadata)

    await logAudit(
      ctx,
      {
        action: 'UPDATE',
        entityType: 'Reconciliation',
        entityId: candidateId,
        metadata: {
          undone: true,
          mode: 'EFFECTED_ORPHAN',
          restoredStatus: statusBefore,
          ofxRestored: metadata.ofxBackfilled ?? {},
          ...rastroDoDesfazer(antes, tx.categoryId, devolverDaConta, naoDevolvido),
        },
      },
      trx,
    )

    return updated
  })

  return reverted
}
