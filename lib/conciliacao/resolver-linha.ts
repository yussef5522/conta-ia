// ⭐⭐⭐ O CHOKE-POINT DOS GESTOS DO BALCÃO — TODO GESTO EFETIVA (15/09/2026).
//
// ═══ A REGRA NOVA DA CASA, palavras do dono ═══
//
//   ***Gesto que ESCOLHE um alvo e não EFETIVA o vínculo é MEIA-PONTE — proibido.***
//   O guard clica o gesto e confere o **EFEITO NO DESTINO**, nunca a etiqueta na linha.
//
// ⛔⛔ **O DEFEITO QUE A CRIOU, medido em 15/09:** no `pendentes-client.tsx`, o seletor de
// tipo oferecia *"Pgto cartão"* e *"Pgto empréstimo"* e o `onChange` era:
//
//     if (k === 'TRANSFER') setVincularBase(t)
//     else if (k === 'IGNORAR') ignorarTransacao(t.id)
//
// As outras duas opções **caíam no vazio** — guardavam um rótulo num `useState` local que
// não ia a lugar nenhum. O dono escolhia o cartão e a fatura não baixava; escolhia o
// contrato e o cronograma não mudava. *Não era meia-ponte: era ponte que não começa.*
//
// ⭐ **NENHUM MOTOR NOVO NASCE AQUI.** Cada ação despacha pro motor que já existe e já é
// provado — é o que garante que o balcão e as telas antigas gravem o MESMO fato:
//   CASAR_PAGAR ............ `reconcileTransactions` (a régua dos degraus, 12/09)
//   PGTO_CARTAO ............ `casarPagamentoDeCartao` (o motor do cartão, extraído 15/09)
//   PARCELA_EMPRESTIMO ..... `vincularPagamentoDeParcela` (a porta única, 11/09)
//   TRANSFERENCIA_* ........ `applyTransferCandidate` (o motor único de par)
//   CATEGORIA / VENDA ...... o update + `recomputeVendasSeVenda` (o gatilho de 25/08)
//   IGNORAR ................ `ignoredAt`

import type { PrismaClient } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { carimbarSeTemVinculo } from './carimbar-vinculo'
import { casarPagamentoDeCartao, CasarPagamentoError } from '@/lib/credit-card-pj/casar-pagamento'
import { vincularPagamentoDeParcela, VinculoDeParcelaError } from '@/lib/loans/vincular-pagamento'
import { aprenderJurosDeCheque } from '@/lib/loans/cheque-especial'
import { registrarAporte, AporteError } from '@/lib/investimentos/registrar-aporte'
import { recomputeVendasSeVenda } from '@/lib/vendas/recompute-hook'
import { conviteDaPonte } from './convite-da-ponte'
import { acaoValePraSentido, precisaCasarComOSentido, sentidoDaLinha, type AcaoDoBalcao } from './caixa-de-entrada'
import { reconcileTransactions, ReconciliationError } from './reconcile'
import { portaDaDiferenca } from './diferenca-financeira'
import { sweepDaLinha, detectCdbNature, TRAVA_DA_VENDA_EM_SWEEP, CODIGO_DA_VENDA_EM_SWEEP } from '@/lib/cdb/detect'
import { dadosDaPernaDoBolso } from '@/lib/cdb/bolso'
import type { MotivoDaDiferenca } from './regua-da-diferenca'
import type { AuthContext } from '@/lib/auth/rbac'
import { logAudit } from '@/lib/audit'
import { estacaoRelida } from './leitura-da-caixa'
import { recordIgnored } from '@/lib/transfers/suggestion-events'
import { dadosDeSairDoAguardandoPar } from '@/lib/transfers/aguardando-par'
import { textoDoMotivo } from './regua-da-diferenca'

/**
 * ⭐ O CONTEXTO QUE O RECONCILE EXIGE — e a recusa aqui **ENSINA** em vez de estourar.
 *
 * ⛔ Chamar sem contexto é erro de PROGRAMAÇÃO (a rota sempre tem um), então a mensagem é
 * pra quem lê o log — mas ela é uma `ResolverError`, e por isso vira **422 com corpo**, não
 * um 500 mudo. *A tela nunca mais fica sem saber o que falhou.*
 */
function ctxDoReconcile(input: ResolverInput): AuthContext {
  const c = input.authCtx
  if (!c?.company?.id || typeof c.requirePermission !== 'function') {
    throw new ResolverError(
      'Não consegui conciliar: o contexto da sessão não chegou completo ao servidor. Tente de novo.',
      'CONTEXTO_INCOMPLETO',
    )
  }
  return c
}

export class ResolverError extends Error {
  /** ⭐ o código deixa a tela oferecer o gesto certo (ex.: abrir o chip de categoria) */
  readonly code?: string
  constructor(message: string, code?: string) { super(message); this.name = 'ResolverError'; this.code = code }
}

export interface ResolverInput {
  companyId: string
  txId: string
  acao: AcaoDoBalcao
  userId?: string
  /**
   * ⛔⛔⛔ **O CONTEXTO REAL — e a ausência dele foi o defeito de 20/09.**
   *
   * O `CASAR_PAGAR` montava `{ userId, companyId } as never` pro `reconcileTransactions`.
   * Só que ele usa **`ctx.company?.id`** e **`ctx.requirePermission()`** — nenhum dos dois
   * existe naquele objeto. O ***`as never` calou o compilador*** e o gesto estourava em
   * runtime, virando **500 sem corpo** e *"Não consegui carregar."* na tela do dono.
   *
   * ⚠️ E os MEUS testes não pegaram porque **mockavam o `reconcileTransactions`** — o mock
   * escondeu o contrato. *Guard que substitui a peça não prova o encaixe dela.*
   */
  authCtx?: AuthContext
  /** o alvo escolhido — qual deles vale depende da ação */
  cardId?: string
  invoiceMonth?: string | null
  loanId?: string
  installmentNumber?: number
  categoryId?: string
  /** ⭐ R65 (25/11) — veio do palpite de juros de cheque especial: confirmar vira regra (conta + descrição) */
  aprenderCheque?: boolean
  /** ⭐⭐ R125 ① — a DUPLA confirmação: o dono disse "sim, é venda" numa linha que o detector marca como sweep */
  vendaEmSweep?: boolean
  /** a saída original que este crédito estorna */
  estornoDeTxId?: string
  /** o par da transferência (a linha da outra conta) */
  parTxId?: string
  /** ⭐ a(s) conta(s) a pagar/receber escolhida(s) — o palpite já as traz POR ID */
  contaIds?: string[]
  /** o aceite da diferença nomeada (juros/tarifa), quando ela existe */
  diferencaAceita?: number
  /** ⭐ 25/09 — os dias de atraso/adiantamento que o dono confirmou no card */
  distanciaAceita?: number
  /** ⭐ 25/09 — o contrato de investimento que esta linha aporta */
  contractId?: string
  /** a competência do aporte (AAAA-MM); sem ela, deriva da data da linha */
  competencia?: string
  /** ⭐ 24/09 — o motivo que o dono deu à diferença (vai pro rastro da conta) */
  motivoDaDiferenca?: MotivoDaDiferenca | null
  motivoLivre?: string | null
  /** ⭐ R171 ③ — OUTRO: a categoria do lançamento da diferença */
  categoriaDoOutro?: string | null
}

export interface ResolverResultado {
  /** ⭐ o que MUDOU NO DESTINO — é isto que o guard confere, nunca a etiqueta */
  efeito: string
  /**
   * ⭐⭐⭐ R128 — a linha saiu da caixa de entrada? **LIDO DA ESTAÇÃO relida depois do gesto**
   * (`estacaoRelida`), nunca declarado pelo ramo — `executarGesto` nem tem o campo no tipo.
   */
  saiuDaCaixa: boolean
  /** ⭐ R128 — quando a linha FICA: a frase de por quê (a tela mostra; nunca "saiu" calado) */
  porQueFica?: string | null
  /**
   * ⭐⭐⭐ A CONSEQUÊNCIA DA CATEGORIA, DECIDIDA NO SERVIDOR (30/09).
   *
   * **A régua do dono:** *"toda categoria com consequência DISPARA a consequência"*.
   *
   * ⛔⛔ **Por que ela saiu da TELA:** o convite da ponte era derivado no cliente
   * (`categorias.find(...)` + `conviteDaPonte`). Isso amarra uma CONSEQUÊNCIA DE DINHEIRO a
   * duas coisas frágeis — a lista de categorias ter carregado (`cargas.categorias` pode
   * dizer `FALHOU`) e o `dreGroup` estar no payload. Se qualquer uma faltar, o convite
   * **nunca abre e a retirada fica meia-ponte, em silêncio** — que é exatamente o que
   * aconteceu com a linha da COOPERATIVA.
   *
   * ⭐ Agora quem sabe é quem GRAVOU. A tela só desenha o que o servidor devolveu.
   */
  consequencia?: { tipo: 'PONTE_PJ_PF'; titulo: string; ondeReabrir: string; tipoDeRetirada: 'PRO_LABORE' | 'DISTRIBUICAO' | null } | null
}

/**
 * ⭐⭐ RESOLVE UMA LINHA. Uma porta, todas as ações, todos os efeitos.
 *
 * ⛔ **A LEI DO SENTIDO É CHECADA AQUI, NO SERVIDOR** — não basta a tela oferecer o menu
 * certo: esconder o botão não impede a chamada (a lição de 06/09 e 09/09). Crédito pedindo
 * `CASAR_PAGAR` é recusado com a frase que ensina.
 */
export async function resolverLinha(input: ResolverInput, db: PrismaClient = defaultPrisma): Promise<ResolverResultado> {
  const executado = await executarGesto(input, db)
  // o campo nasce falso e SÓ a estação relida (lá embaixo, depois do carimbo) o acende
  let r: ResolverResultado = { ...executado, saiuDaCaixa: false }
  /**
   * ⭐⭐⭐ 25/09 — **A AUDITORIA DA CAIXA, NUM CHOKE-POINT SÓ.**
   *
   * **O buraco, medido no mapa do problema 3:** as duas linhas do CASPER de 21/09 estavam
   * conciliadas e a auditoria tinha **0 eventos pelo id da linha** — *"dá pra ver o estado,
   * mas não quem o produziu"*. O dono ficou sem saber se tinha sido ele às 00:27.
   *
   * ⛔ E ela vai **AQUI**, envolvendo o `switch`, não dentro de cada ramo: são **11 ações** e
   * o próximo gesto nasceria sem rastro. É a doença *"N caminhos, 1 esquecido"* — a mesma que
   * custou o gatilho de vendas e o split do empréstimo — evitada por construção.
   *
   * ⚠️ **FAIL-SOFT**: rastro que derruba o gesto seria pior que rastro nenhum. O gesto do
   * dono já gravou quando chegamos aqui; se o audit falhar, o efeito continua valendo.
   */
  /**
   * ⭐⭐⭐ 27/09 — **O GESTO TERMINA O SERVIÇO: a linha com vínculo nunca mais fica "Pendente".**
   *
   * ⛔ **O defeito, nas palavras do dono:** *"Concilio pelo gesto 🏦/💳/📈 e a transação fica
   * «Sem categoria · Pendente» na tela de Transações — mas o Fluxo já mostra ela como «Parcela
   * de empréstimo» lendo o vínculo. **Dois andares lendo réguas diferentes: um sabe, o outro
   * cobra.**"* Medido: **58 linhas** nesse estado (R$ 192.679,93).
   *
   * ⭐ E ele vai **AQUI**, envolvendo o `switch`, pelo MESMO motivo do audit logo abaixo: são
   * 11 ações, e dentro dos ramos o próximo gesto nasceria sem carimbo. O carimbo é **derivado
   * do vínculo que o gesto deixou** — gesto que não vincula não é afetado, e o gesto NOVO é
   * carimbado de graça.
   *
   * ⚠️ **FAIL-SOFT, MAS NUNCA SILENCIOSO.** O gesto do dono JÁ GRAVOU quando chegamos aqui;
   * derrubar faria ele ler *"nada aconteceu"* sobre algo que aconteceu (o defeito de 19/09) e
   * repetir um gesto que os três motores recusam duplicar. Então a falha entra no **efeito** e
   * no **audit** — e o retroativo, que é idempotente, conserta.
   */
  /**
   * ⭐⭐ A CONSEQUÊNCIA VAI AQUI, envolvendo o `switch` — pelo MESMO motivo do audit e do
   * carimbo logo abaixo: são 12 ações, e dentro dos ramos o próximo gesto que gravasse
   * categoria nasceria **sem** disparar a ponte. *"N caminhos, 1 esquecido"* evitado por
   * construção — e é justamente o que faltava quando a avulsa engoliu a categoria escolhida.
   */
  if (input.categoryId) {
    try {
      const cat = await db.category.findFirst({
        where: { id: input.categoryId, companyId: input.companyId },
        select: { id: true, name: true, dreGroup: true },
      })
      const convite = conviteDaPonte(cat)
      if (convite) {
        // ⛔ e só oferece se a linha AINDA não tem ponte: oferecer de novo faria o dono
        // criar a segunda ponte pro mesmo dinheiro.
        const jaTemPonte = await db.pJtoPFBridge.findFirst({ where: { pjTransactionId: input.txId }, select: { id: true } })
        if (!jaTemPonte) {
          r = {
            ...r,
            consequencia: {
              tipo: 'PONTE_PJ_PF',
              titulo: convite.titulo,
              ondeReabrir: convite.ondeReabrir,
              tipoDeRetirada: convite.tipo,
            },
          }
        }
      }
    } catch (e) {
      // ⚠️ fail-soft: o gesto já gravou. Mas NUNCA silencioso — o dono precisa saber que a
      // ponte não foi oferecida, senão a retirada fica meia e ele não descobre.
      r = { ...r, efeito: `${r.efeito} · ⚠️ não consegui oferecer o passo 2 da retirada — reabra em Retiradas pendentes` }
      void e
    }
  }

  let carimbo: { selo: string | null; carimbou: boolean; falhou?: string } = { selo: null, carimbou: false }
  try {
    const c = await carimbarSeTemVinculo(db, input.txId, input.companyId)
    carimbo = { selo: c.selo?.curto ?? null, carimbou: c.carimbou }
  } catch (e) {
    carimbo = { selo: null, carimbou: false, falhou: e instanceof Error ? e.message : 'erro' }
    r = { ...r, efeito: `${r.efeito} · ⚠️ a linha segue marcada como pendente (o carimbo falhou) — o retroativo conserta` }
  }

  /**
   * ⭐⭐⭐ R128 (v12) — O OK NUNCA MENTE. Depois do gesto E do carimbo (que também muda a
   * estação), relê a linha pela MESMA régua que desenha a caixa. ⛔ Falhar a releitura NUNCA
   * vira "saiu": a resposta diz que não conferiu.
   */
  try {
    const e = await estacaoRelida(db, input.txId, input.companyId)
    r = { ...r, saiuDaCaixa: e.estacao === 'ARQUIVO', porQueFica: e.porQueFica }
  } catch {
    r = { ...r, saiuDaCaixa: false, porQueFica: 'gravou, mas não consegui reler a linha — recarregue a mesa' }
  }

  if (input.authCtx?.company) {
    await logAudit(input.authCtx, {
      action: 'UPDATE',
      entityType: 'Transaction',
      // ⭐ o id da LINHA — é por ele que o dono procura ("o que houve com esta linha?")
      entityId: input.txId,
      metadata: {
        gesto: input.acao,
        efeito: r.efeito,
        saiuDaCaixa: r.saiuDaCaixa,
        ...(input.contaIds?.length ? { contaIds: input.contaIds } : {}),
        ...(input.categoryId ? { categoryId: input.categoryId } : {}),
        // ⭐ R125 — a venda em sweep fica ESCRITA no rastro (o dono mandou, nunca por engano)
        ...(input.vendaEmSweep === true ? { vendaEmSweep: true } : {}),
        ...(input.diferencaAceita !== undefined ? { diferencaAceita: input.diferencaAceita, motivoDaDiferenca: input.motivoDaDiferenca ?? null } : {}),
        ...(input.distanciaAceita !== undefined ? { distanciaAceita: input.distanciaAceita } : {}),
        // ⭐ o carimbo no rastro: "o gesto resolveu E marcou" vs "marcou antes" vs "falhou"
        carimbo,
        ...(r.consequencia ? { consequencia: r.consequencia.tipo } : {}),
        origem: 'caixa-de-entrada',
      },
    }).catch(() => {})
  }
  return r
}

/**
 * ⭐⭐ R173 ② (11/12, `docs/mesa-emenda-referencia-v3.html`) — A TRAVA "NADA SAI DA CAIXA SEM CATEGORIA" TEM DONO.
 * ⛔ Ela morava inline no CASAR, e o lote legado do `bulk-confirmar` (`pairs`, o wizard) chamava o
 * reconcile DIRETO — o buraco por onde uma conta sem categoria saía conciliada. Agora os dois perguntam aqui.
 */
export async function contasSemCategoria(db: Pick<PrismaClient, 'transaction'>, contaIds: string[]) {
  if (!contaIds.length) return []
  return db.transaction.findMany({ where: { id: { in: contaIds }, categoryId: null }, select: { id: true, description: true } })
}
export function fraseDoPedeCategoria(c: { description: string | null }): string {
  return `A conta «${c.description ?? 'sem descrição'}» não tem categoria — `
    + 'diga qual é pra eu conciliar. Ela fica gravada na conta, e a próxima do mesmo fornecedor já vem com ela.'
}

/** ⭐ R128 — o que um ramo do gesto PODE dizer: o efeito. Se a linha saiu, quem diz é a estação. */
type GestoExecutado = Omit<ResolverResultado, 'saiuDaCaixa' | 'porQueFica'>

async function executarGesto(input: ResolverInput, db: PrismaClient): Promise<GestoExecutado> {
  const tx = await db.transaction.findFirst({
    where: { id: input.txId, bankAccount: { companyId: input.companyId } },
    select: { id: true, type: true, amount: true, date: true, bankAccountId: true, categoryId: true, ignoredAt: true, description: true, pendingTransfer: true, notes: true },
  })
  if (!tx) throw new ResolverError('Linha do extrato não encontrada.')

  const sentido = sentidoDaLinha(tx.type)
  // ⛔ a lei do sentido é do DESFECHO; a volta desfaz e por isso não tem sentido próprio
  if (precisaCasarComOSentido(input.acao) && !acaoValePraSentido(input.acao, sentido)) {
    throw new ResolverError(
      sentido === 'ENTRADA'
        ? 'Esta linha é dinheiro que ENTROU — ela não paga conta nem fatura. Use os caminhos de entrada (receber, venda, transferência, estorno).'
        : 'Esta linha é dinheiro que SAIU — ela não recebe. Use os caminhos de saída (pagar, fatura, parcela, transferência).',
    )
  }

  switch (input.acao) {
    case 'PGTO_CARTAO': {
      if (!input.cardId) throw new ResolverError('Escolha o cartão cuja fatura este pagamento quita.')
      try {
        // ⭐ 24/11 — a diferença A MAIOR declarada no card vai pela MESMA porta (o motivo da lista fechada)
        const dam = input.diferencaAceita !== undefined && input.motivoDaDiferenca
          ? { valor: Math.abs(input.diferencaAceita), motivo: textoDoMotivo(input.motivoDaDiferenca, input.motivoLivre), chave: input.motivoDaDiferenca }
          : null
        const r = await casarPagamentoDeCartao({ companyId: input.companyId, cardId: input.cardId, txId: tx.id, invoiceMonth: input.invoiceMonth, diferencaAMaior: dam }, db)
        // ⭐ o efeito NOMEIA a fatura que baixou — "marquei como pagamento" não seria efeito
        return { efeito: `fatura ${r.paidInvoiceMonth ?? '(sem competência)'} do cartão quitada por esta linha` }
      } catch (e) {
        if (e instanceof CasarPagamentoError) throw new ResolverError(e.message)
        throw e
      }
    }

    case 'PARCELA_EMPRESTIMO': {
      if (!input.loanId || input.installmentNumber == null) throw new ResolverError('Escolha o contrato e a parcela que esta linha paga.')
      /**
       * ⛔⛔ **A RECUSA DO VÍNCULO VIRAVA 500 SEM CORPO** (19/09). `VinculoDeParcelaError`
       * não é `ResolverError`, então escapava pelo `throw e` da rota — o cliente recebia um
       * 500 vazio e a tela dizia o genérico. **O dono leu isso como "nada aconteceu".**
       * Traduzir aqui é o mesmo desenho do tradutor 422 do estoque: erro de domínio vira
       * mensagem; o que ninguém previu continua 500, que ali é honesto.
       */
      try {
        const r = await vincularPagamentoDeParcela({
          db, companyId: input.companyId, loanId: input.loanId,
          installmentNumber: input.installmentNumber, transactionIds: [tx.id],
        })
        return { efeito: `parcela ${input.installmentNumber} ${r.status === 'PAID' ? 'PAGA' : 'parcialmente paga'} · split ${r.splitInjected ? 'aplicado' : 'não aplicável'}` }
      } catch (e) {
        if (e instanceof VinculoDeParcelaError) throw new ResolverError(e.message)
        throw e
      }
    }

    /**
     * ⭐⭐ 25/09 — **O APORTE: o espelho do empréstimo, do lado do ativo.**
     *
     * ⛔ Ele NÃO passa pelo `reconcileTransactions`: não há conta a pagar pra casar. O
     * consórcio e a capitalização **debitam direto** — por isso o grupo entrou na lista
     * fechada dos que a categoria resolve (`categoria-nao-quita.ts`).
     *
     * ⚠️ E o erro de domínio vira **mensagem**, como no empréstimo: `AporteError` não é
     * `ResolverError`, e sem traduzir ele escaparia pelo `throw e` da rota como **500 sem
     * corpo** — o defeito de 19/09 que o dono leu como *"nada aconteceu"*.
     */
    case 'APORTE_INVESTIMENTO': {
      if (!input.contractId) throw new ResolverError('Escolha o contrato de investimento que esta linha aporta.')
      try {
        const r = await registrarAporte({
          db, companyId: input.companyId, contractId: input.contractId,
          txId: tx.id, competencia: input.competencia ?? null, criadoPorId: input.userId ?? null,
        })
        // ⭐ o efeito NOMEIA o contrato e a competência — "registrei o aporte" não seria efeito
        return {
          efeito: `aporte de ${r.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} no ${r.contratoNome} (${r.competencia}) — já aportado: ${r.totalAportado.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`,
        }
      } catch (e) {
        if (e instanceof AporteError) throw new ResolverError(e.message)
        throw e
      }
    }

    case 'CATEGORIA':
    case 'RECEBIMENTO_VENDA': {
      if (!input.categoryId) throw new ResolverError('Escolha a categoria.')
      /**
       * ⛔⛔ R125 · O SWEEP NUNCA É VENDA (v11, 03/12). Linha que o detector DECLARADO marca como aplicação/
       * resgate automático do CDB + categoria de RECEITA = só com a DUPLA confirmação do dono. A trava mora
       * AQUI (a porta única): a mesa, o lote e o /cdb-reclass passam por ela — tela nenhuma a contorna.
       * ⭐ E a perna certa (Aplicação/Resgate) vincula ao BOLSO no MESMO update (R127).
       */
      const cdb = detectCdbNature(tx.description)
      const sweep = sweepDaLinha(tx.description, tx.type)
      const catDoGesto = cdb ? await db.category.findFirst({ where: { id: input.categoryId, companyId: input.companyId }, select: { name: true, type: true } }) : null
      if (sweep && catDoGesto?.type === 'INCOME' && input.vendaEmSweep !== true) {
        throw new ResolverError(TRAVA_DA_VENDA_EM_SWEEP, CODIGO_DA_VENDA_EM_SWEEP)
      }
      const doBolso = sweep ? await dadosDaPernaDoBolso(db, input.companyId, tx, catDoGesto) : {}
      /**
       * ⭐⭐⭐ R131 ② — o gesto de venda/categoria LIMPA o "aguardando o par": o dono disse o que a linha é,
       * e não é transferência. ⛔ Só quando a categoria NÃO é de transferência (aí a marca é a verdade).
       */
      const grupoDoGesto = tx.pendingTransfer
        ? (await db.category.findFirst({ where: { id: input.categoryId, companyId: input.companyId }, select: { dreGroup: true } }))?.dreGroup ?? null
        : null
      const saiDoAguardando = tx.pendingTransfer && grupoDoGesto !== 'TRANSFERENCIA' ? dadosDeSairDoAguardandoPar(tx.notes) : {}
      await db.transaction.update({
        where: { id: tx.id },
        data: {
          ...saiDoAguardando,
          categoryId: input.categoryId, status: 'RECONCILED',
          // ⭐ R127 · 3.4 — a linha do CDB (aplicação/resgate/IOF/rendimento) grava o que o /cdb-reclass antigo gravava
          ...(cdb ? { classificationSource: 'MANUAL' } : {}),
          ...doBolso,
        },
      })
      // ⭐⭐ R65 (25/11/2026) — confirmado UMA vez, o juros de cheque vira regra aprendida da conta.
      // ⛔ A regra só faz PALPITE (palpites-da-caixa); ninguém marca linha sozinho por ela.
      if (input.aprenderCheque && input.acao === 'CATEGORIA' && tx.type === 'DEBIT' && tx.bankAccountId) {
        await aprenderJurosDeCheque(db, input.companyId, tx.bankAccountId, tx.description)
      }
      /**
       * ⭐⭐ O GATILHO DE VENDAS RODA AQUI (a régua de 25/08: *"listar os caminhos que
       * CRIAM, não só os que importam"*). ⚠️ Ele é **fail-soft** e no-op quando a categoria
       * não é de venda — o juiz noturno pega o que escapar.
       */
      await recomputeVendasSeVenda(db, input.companyId, [input.categoryId], 'balcao').catch(() => {})
      return { efeito: input.acao === 'RECEBIMENTO_VENDA' ? 'receita do dia registrada' : 'categoria gravada' }
    }

    case 'ESTORNO': {
      if (!input.categoryId) throw new ResolverError('Escolha a categoria do estorno.')
      /**
       * ⚠️ O VÍNCULO COM A SAÍDA ORIGINAL É OPCIONAL, por decisão do dono (15/09): *"quando
       * houver par; sem par, categoria 'estorno' e segue"*. Exigir o par travaria o estorno
       * de uma compra que nunca entrou no extrato.
       */
      await db.transaction.update({ where: { id: tx.id }, data: { categoryId: input.categoryId, status: 'RECONCILED' } })
      if (input.estornoDeTxId) {
        const orig = await db.transaction.findFirst({
          where: { id: input.estornoDeTxId, bankAccount: { companyId: input.companyId } },
          select: { id: true, type: true, amount: true, notes: true },
        })
        if (!orig) throw new ResolverError('A saída original não foi encontrada.')
        // ⛔ estorno é CRÉDITO contra um DÉBITO: o sentido oposto é o que define o par
        if (orig.type !== 'DEBIT') throw new ResolverError('O estorno aponta pra uma SAÍDA — a linha escolhida é uma entrada.')
        const marca = `estornada pela entrada de ${tx.date.toISOString().slice(0, 10)} (R$ ${tx.amount.toFixed(2)})`
        await db.transaction.update({ where: { id: orig.id }, data: { notes: orig.notes ? `${orig.notes} · ${marca}` : marca } })
        return { efeito: `estorno amarrado à saída original · rastro gravado nela` }
      }
      return { efeito: 'estorno categorizado (sem par no extrato)' }
    }

    case 'IGNORAR': {
      await db.transaction.update({ where: { id: tx.id }, data: { ignoredAt: new Date() } })
      return { efeito: 'linha fora das filas, reversível' }
    }

    /**
     * ⭐⭐⭐ 25/09 — **"É DESPESA AVULSA — NÃO TEM NOTA"**: a porta da linha de fornecedor.
     *
     * ⚠️ Ela grava a DECISÃO (com autor e data), nunca mexe na linha: o que muda é que a lei
     * da estação passa a ter um fato pra declarar a linha resolvida, com selo PRÓPRIO
     * (*"avulsa confirmada"*). ⛔ Reusar o selo *"categorizada"* misturaria *"o dono disse
     * que não tem nota"* com *"ninguém olhou ainda"* — e é justamente essa mistura que
     * escondeu os R$ 16.201,01.
     *
     * ⭐ `upsert` porque confirmar duas vezes é o dono clicando duas vezes, não um erro.
     */
    case 'AVULSA_CONFIRMADA': {
      /**
       * ⛔⛔⛔ AGORA ELA EXIGE CATEGORIA (30/09) — e o defeito era grande.
       *
       * ⚠️ **Medido em prod: 1 de 1 avulsa confirmada estava SEM categoria.** O gesto era
       * marcado ESTRUTURAL com a premissa *"ela só existe depois de a linha já ter
       * categoria"* — falsa: o chip é oferecido a QUALQUER linha da caixa. Resultado: a
       * linha saía pro arquivo com `categoryId = null` e **não entrava em DRE nenhum** — o
       * furo do selo *"categorizada"* renascendo (o mesmo que escondeu R$ 16.201,01).
       *
       * ⭐ E o caso real é pior: o dono **tinha escolhido** «Distribuição de Lucros» no
       * seletor e a avulsa **jogou a escolha no lixo**. Agora ela GRAVA a categoria — o
       * gesto responde *"não tem nota"* E carrega a resposta de *"o que é isto"*.
       */
      if (!input.categoryId) {
        throw new ResolverError(
          'Diga a categoria antes: «avulsa» responde "não tem nota", não "o que é isto" — ' +
            'sem categoria a despesa sai da caixa e não entra em DRE nenhum.',
        )
      }
      await db.transaction.update({
        where: { id: tx.id },
        data: { categoryId: input.categoryId, status: 'RECONCILED' },
      })
      await db.conciliacaoAvulsaConfirmada.upsert({
        where: { transactionId: tx.id },
        create: {
          companyId: input.companyId, transactionId: tx.id,
          motivo: input.motivoLivre?.trim() || null, confirmadoPorId: input.userId ?? null,
        },
        update: {},
      })
      // ⚠️ o gatilho de vendas também roda aqui: a avulsa pode ser uma RECEITA avulsa, e o
      // calendário não pode depender de por qual chip a categoria entrou (fail-soft).
      await recomputeVendasSeVenda(db, input.companyId, [input.categoryId], 'balcao').catch(() => {})
      return { efeito: 'arquivada como despesa avulsa — sem nota a casar' }
    }

    /**
     * ⭐⭐ DESFAZER A AVULSA (30/09) — a volta que faltava.
     *
     * **A queixa do dono:** *"as duas SUMIRAM e NÃO estão em «Já conciliadas»"*. O gesto
     * arquivava e **não tinha volta nem endereço**: o `historico` lista `reconciledWithId`,
     * e a avulsa não tem vínculo nenhum, então ela era literalmente **inencontrável**.
     *
     * ⛔ Apagar só o registro devolve a linha pra caixa — e a CATEGORIA fica, de propósito:
     * o dono disse o que a linha é; desfazer o *"não tem nota"* não desfaz o *"o que é"*.
     * Zerar a categoria aqui faria o gesto de volta apagar trabalho que ele já tinha feito.
     */
    /**
     * ⭐⭐⭐ R129 (v12, 07/12) — NÃO SÃO PAR: a recusa FICA GRAVADA na memória que já existe
     * (TransferSuggestionEvent/IGNORED — antes só o unpair de um par JÁ casado gravava) e o pareador
     * nunca mais sugere a dupla (`acharPares` pula a chave). As duas linhas seguem na caixa, cada uma
     * pro seu caminho individual — a estação relida diz isso (R128).
     */
    case 'NAO_SAO_PAR': {
      if (!input.parTxId || input.parTxId === tx.id) throw new ResolverError('Diga qual é a outra linha do par.')
      const outro = await db.transaction.findFirst({
        where: { id: input.parTxId, bankAccount: { companyId: input.companyId } },
        select: { id: true, type: true },
      })
      if (!outro) throw new ResolverError('A outra linha do par não é desta empresa.')
      if (outro.type === tx.type) throw new ResolverError('As duas linhas vão no mesmo sentido — não há par pra recusar.')
      const [debitTxId, creditTxId] = tx.type === 'DEBIT' ? [tx.id, outro.id] : [outro.id, tx.id]
      await recordIgnored(db as never, input.companyId, [{ debitTxId, creditTxId }])
      return { efeito: 'não são par — a dupla nunca mais é sugerida; cada linha volta ao seu caminho' }
    }

    case 'DESFAZER_AVULSA': {
      const apagou = await db.conciliacaoAvulsaConfirmada.deleteMany({ where: { transactionId: tx.id } })
      if (apagou.count === 0) {
        throw new ResolverError('Esta linha não está marcada como despesa avulsa.')
      }
      return { efeito: 'de volta na caixa de entrada — a categoria ficou' }
    }

    /**
     * ⛔⛔ AS TRÊS QUE NÃO GRAVAM AQUI — e isso é DESENHO, não buraco.
     *
     * `CASAR_PAGAR`, `CASAR_RECEBER` e as duas transferências precisam do **alvo escolhido
     * na tela do par** (qual nota, quais notas, qual linha da outra conta) — e essa escolha
     * já tem casa própria, provada: o card do "escolher na mão" e o `/parear`. Mandar o
     * balcão gravar por baixo seria a **segunda porta** do mesmo vínculo.
     *
     * ⚠️ Por isso elas devolvem um `href` em vez de um efeito — e o guard sabe disso: ele
     * exige que a ação **leve ao lugar onde o vínculo acontece**, nunca que ela cale.
     */
    /**
     * ⭐ CASAR pede o alvo **na própria caixa** (o painel abre embaixo da linha desde
     * 17/09) — então, chamado sem alvo, o servidor recusa **ensinando**, como todos os
     * outros gestos que pedem alvo. Ele nunca mais devolve um caminho: os dois que ele
     * devolvia estavam quebrados (um 404, o outro recarregando a própria tela).
     */
    /**
     * ⭐⭐⭐ COM O ALVO, EFETIVA AQUI MESMO (20/09) — o fim da segunda régua.
     *
     * ⛔⛔ **O defeito, na descrição do dono:** a linha da ELIANE acendia o palpite
     * (*"eliane · valor exato · 1 dia depois do vencimento"*) e o botão verde abria o
     * painel **VAZIO** — *"0 ranqueados · nenhuma conta bate com ELIANE GARCIA"*.
     *
     * **A causa:** o palpite tinha o candidato **POR ID** (`alvo.contaId`) e o botão o
     * **descartava**, mandando reabrir a busca — que procura **POR NOME** do extrato. Medido
     * em prod: não existe fornecedor nem conta a pagar com "eliane" no nome. *Duas réguas
     * pra mesma pergunta, e a segunda jogava fora a resposta que a primeira já tinha.*
     *
     * ⭐ **E ISTO NÃO É UMA SEGUNDA PORTA DE GRAVAÇÃO:** delega ao MESMO
     * `reconcileTransactions` que o Find & Match usa — o balcão passa o id, a régua é a de
     * sempre (degraus, teto, diferença nomeada). Sem alvo, a recusa continua ENSINANDO.
     */
    case 'CASAR_PAGAR':
    case 'CASAR_RECEBER': {
      const contas = input.contaIds ?? []
      if (!contas.length) {
        throw new ResolverError(
          input.acao === 'CASAR_PAGAR'
            ? 'Escolha a(s) conta(s) a pagar no painel desta linha.'
            : 'Escolha a(s) conta(s) a receber no painel desta linha.',
        )
      }
      /**
       * ⛔⛔⛔ NADA SAI DA CAIXA SEM CATEGORIA (20/09) — regra do dono.
       *
       * A linha conciliada **HERDA a categoria da conta** (é o que o reconcile já faz). Mas
       * se a conta casada **não tem categoria**, a linha sairia da caixa sem nenhuma — e a
       * despesa não apareceria em DRE nenhum. *Resolver é terminar com a linha classificada;
       * o contrário é empurrar o trabalho pra frente e esquecer dele.*
       *
       * ⭐ E a recusa ENSINA, com o `categoryId` do gesto sendo gravado **NA CONTA**: a
       * próxima nota daquele fornecedor já vem classificada (aprende, não repete a pergunta).
       */
      const semCategoria = await contasSemCategoria(db, contas)
      if (semCategoria.length && !input.categoryId) {
        throw new ResolverError(fraseDoPedeCategoria(semCategoria[0]), 'PEDE_CATEGORIA')
      }
      /**
       * ⚠️ A ORDEM É FORÇADA: o reconcile faz **backfill cooperativo** (a linha do banco
       * herda a categoria da conta), então a categoria tem que estar na conta ANTES dele.
       */
      const aprendidas = semCategoria.map((c) => c.id)
      if (aprendidas.length && input.categoryId) {
        // ⭐ grava NA CONTA (aprende), não só na linha do banco
        await db.transaction.updateMany({ where: { id: { in: aprendidas } }, data: { categoryId: input.categoryId } })
      }

      const grupo = contas.length > 1 ? `caixa-${input.txId}` : null
      /**
       * ⭐⭐⭐ R172 ① (11/12, `docs/mesa-emenda-referencia-v3.html`) — O SOMA-FECHA HONESTO.
       * ⛔ Antes o N:1 chamava o reconcile com `allowMultiReconcile`, que PULA a régua do valor — e o
       * endpoint que conferia a soma "mais acima" já não existia: a soma do N:1 não era conferida por
       * ninguém no servidor. Agora ela passa pela MESMA `portaDaDiferenca` do 1:1 (±0,02 fecha e lança
       * sozinho · acima só nomeada, com sinal e teto), ANTES de gravar qualquer coisa.
       * ⭐ R173 ③ — a MAIOR conta vai PRIMEIRO: a linha herda a categoria dela (antes valia "a primeira")
       * e o filho da diferença (R172 ②) nasce no átomo dela, com a marca dela (o desfazer acha).
       */
      let ordem = contas
      let lancarNoGrupo: { diferenca: number; motivo: MotivoDaDiferenca | null } | null = null
      if (contas.length > 1) {
        const valores = await db.transaction.findMany({ where: { id: { in: contas } }, select: { id: true, amount: true } })
        if (valores.length !== contas.length) throw new ResolverError('Alguma das contas marcadas não existe mais — recarregue a mesa.')
        const soma = Math.round(valores.reduce((a, v) => a + v.amount, 0) * 100) / 100
        const v = portaDaDiferenca({
          valorDaLinha: tx.amount, somaMarcada: soma, sentido: tx.type === 'DEBIT' ? 'SAIDA' : 'ENTRADA',
          diferencaAceita: input.diferencaAceita, motivo: input.motivoDaDiferenca, categoriaDoOutro: input.categoriaDoOutro,
        })
        if (!v.ok) {
          // ⛔ NADA GRAVA PELA METADE — a categoria aprendida volta (a mesma compensação do catch abaixo)
          if (aprendidas.length && input.categoryId) await db.transaction.updateMany({ where: { id: { in: aprendidas } }, data: { categoryId: null } }).catch(() => {})
          throw new ResolverError(`A soma não fecha — linha R$ ${tx.amount.toFixed(2)} × ${contas.length} contas R$ ${soma.toFixed(2)}: ${v.erro}`, 'RECONCILE_RECUSOU')
        }
        lancarNoGrupo = v.lancar ? { diferenca: v.lancar.diferenca, motivo: v.lancar.motivo } : null
        ordem = [...valores].sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id)).map((x) => x.id)
      }
      try {
        for (const contaId of ordem) {
          await reconcileTransactions({
            ofxTransactionId: input.txId, candidateId: contaId,
            allowMultiReconcile: contas.length > 1, reconcileGroupId: grupo,
            diferencaAceita: input.diferencaAceita,
            distanciaAceita: input.distanciaAceita,
            motivoDaDiferenca: input.motivoDaDiferenca,
            motivoLivre: input.motivoLivre,
            categoriaDoOutro: input.categoriaDoOutro ?? null,
            ...(contas.length > 1 && contaId === ordem[0] ? { lancarNoGrupo } : {}),
            // ⭐ R115 — a conta que ganhou nome NESTE gesto estava sem categoria; o rastro guarda isso
            ...(aprendidas.includes(contaId) ? { categoriaAntesDoGesto: null } : {}),
          }, ctxDoReconcile(input))
        }
      } catch (e) {
        /**
         * ⛔⛔ **NADA GRAVA PELA METADE** — a exigência do dono, e ela precisa de compensação
         * porque `reconcileTransactions` usa o prisma global e **não entra numa `$transaction`
         * nossa** (envolvê-lo exigiria ele aceitar client transacional — refactor grande).
         *
         * ⭐ A compensação é EXATA: só desfaz o que este gesto escreveu, e só nas contas que
         * estavam com `categoryId: null` — voltar a `null` é restaurar o estado anterior, não
         * apagar decisão de ninguém.
         */
        if (aprendidas.length && input.categoryId) {
          await db.transaction.updateMany({ where: { id: { in: aprendidas } }, data: { categoryId: null } }).catch(() => {})
        }
        // ⭐ erro de domínio do reconcile vira recusa que a TELA entende (nunca 500 mudo)
        if (e instanceof ReconciliationError) {
          throw new ResolverError(`A conciliação não gravou: ${e.message}`, 'RECONCILE_RECUSOU')
        }
        throw e
      }
      return { efeito: `linha conciliada com ${contas.length} conta(s)` }
    }

    case 'TRANSFERENCIA_ENVIADA':
    case 'TRANSFERENCIA_RECEBIDA':
      throw new ResolverError('DEEP_LINK')
  }
}

/**
 * ⭐ PRA ONDE A AÇÃO LEVA — e **todo destino daqui é provado** (rota existe E a tela
 * consome o parâmetro). O guard de família cobra os dois lados.
 *
 * ⛔⛔ **DUAS PORTAS PINTADAS MORRERAM AQUI (17/09), as duas medidas em prod:**
 *
 *  1. `CASAR_RECEBER` apontava pra `/empresas/<id>/contas-a-receber` — **rota que não
 *     existe** (a tela real é `/contas-a-receber`, global). O chip dava **404**.
 *  2. `CASAR_PAGAR` apontava pra `/conciliacao?abrir=` — a rota existe e o card abre, mas
 *     é a **PRÓPRIA TELA**: o `window.location` recarregava tudo, o cartão ≍ fechava, o
 *     scroll ia pro topo e o painel ficava abaixo da dobra. *"Não abre painel nenhum —
 *     pior: a tela SAI/fecha o cartão."*
 *
 * ⭐ As duas agora resolvem **onde o gesto nasceu** (o `FindAndMatchPanel` embaixo da
 * própria linha), então elas deixam de ser caminho e voltam a ser o que sempre foram: um
 * gesto que **precisa do alvo**. A recusa ENSINA, como as outras — nunca aponta pro vazio.
 *
 * ⚠️ Só as transferências continuam levando pra outra tela, porque o par mora mesmo lá —
 * e o `/parear` passou a **consumir o `?abrir=`** no mesmo commit; deep-link que abre a
 * tela sem o alvo é porta pintada na parede (a régua de 13/09).
 */
export function destinoDaAcao(acao: AcaoDoBalcao, empresaId: string, txId: string): string | null {
  switch (acao) {
    case 'TRANSFERENCIA_ENVIADA':
    case 'TRANSFERENCIA_RECEBIDA': return `/empresas/${empresaId}/transferencias/parear?abrir=${txId}`
    default: return null
  }
}
