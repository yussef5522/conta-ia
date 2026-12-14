// ⭐⭐⭐ R179 ④ — "CORRIGIR ESTA NOTA" (lei docs/recebimentos-referencia-v3.html · decisão do dono 13/12)
//
// Estorna e relança SÓ a linha da nota com o fator certo, com rastro. Mora no RECIBO (depois de
// confirmada), não muda a conferência. ⛔ NÃO toca os mapas (código/nome) nem o catálogo: corrigir
// uma nota não ensina embalagem — quem ensina é a próxima conferência.
//
// ⛔⛔ A ÂNCORA (CONTAGEM = ÂNCORA, 05/10 · "passado fica", 09/11):
//   POSTERIOR — a entrada é DEPOIS da última contagem do item (ou o item nunca foi contado):
//     relança (+Q certo) e estorna (−Q errado). O saldo de hoje muda EXATAMENTE a diferença.
//   ANTERIOR — a contagem veio DEPOIS e já fixou o saldo físico: relança + estorna + uma
//     compensação AJUSTE_CONTAGEM de −Δq — a parte FANTASMA do ajuste que a PRIMEIRA contagem
//     depois da entrada fez, desfeita ao MESMO custo unitário que ela usou (o `custoUnitario` da
//     linha da contagem). O saldo de hoje NÃO muda (pré-contagem não pode descontar em dobro);
//     mudam o histórico e o custo daqui pra frente. Sem segunda régua de custo; baixa passada não
//     se reprocessa. (Conferido na conta: 10 KG lançados por engano a R$ 5, contagem achou 2 KG →
//     corrigido = 2 KG, R$ 50, R$ 25/KG — o mesmo custo do caso POSTERIOR, como tem que ser.)
// O valor pago (custoTotal da entrada) é o mesmo nos dois casos — a nota não mudou de preço.
// ⭐ O preview e o aplicar usam a MESMA simulação (`simular`), e o aplicar REFAZ o preview dentro da
//    transação: se o mundo mudou entre o clique e a gravação, o que grava é o que o banco diz agora.
import type { PrismaClient, Prisma } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { criarMovimento, estornarMovimento } from '../movement'
import { saldoItem } from '../saldo'
import { primeiraContagemDesde } from '../vendas/trava-da-contagem'
import { TIPO_CONTAGEM } from '../contagem-ancora'
import { custoMedioComMemoria } from '../custo-vigente'

type Db = PrismaClient | Prisma.TransactionClient
const r2 = (n: number) => Math.round((n + 1e-9) * 100) / 100
const r4 = (n: number) => Math.round((n + 1e-12) * 10_000) / 10_000
const r6 = (n: number) => Math.round((n + 1e-12) * 1e6) / 1e6

export class CorrigirNotaError extends Error {
  constructor(message: string, readonly http: 404 | 409 | 422 = 422) { super(message); this.name = 'CorrigirNotaError' }
}

export interface PreviewDaCorrecao {
  movimentoId: string
  itemId: string
  caso: 'ANTERIOR' | 'POSTERIOR'
  contagemEm: string | null
  fatorAntigo: number
  fatorNovo: number
  quantidadeAntes: number
  quantidadeDepois: number
  custoUnitarioAntes: number
  custoUnitarioDepois: number
  saldo: { antes: number; depois: number }
  custoMedio: { antes: number | null; depois: number | null }
  compensacao: { quantidade: number; custoUnitario: number; custoTotal: number } | null
}

/** O fator efetivo que o movimento gravou: quantidade ÷ qCom da linha (pelo nItem, ou a linha única/de mesmo valor). */
async function linhaDoMovimento(db: Db, m: { companyId: string; nfeChave: string | null; nItem: number | null; custoTotal: number }) {
  if (!m.nfeChave) return null
  const linhas = await db.stockNfeItem.findMany({ where: { companyId: m.companyId, chave: m.nfeChave }, select: { nItem: true, qCom: true, vProd: true } })
  return m.nItem != null ? linhas.find((l) => l.nItem === m.nItem) ?? null
    : linhas.length === 1 ? linhas[0]
    : linhas.find((l) => l.vProd != null && Math.abs(l.vProd - m.custoTotal) < 0.02) ?? null
}

async function simular(db: Db, companyId: string, movimentoId: string, fatorNovo: number): Promise<PreviewDaCorrecao> {
  if (!(fatorNovo > 0)) throw new CorrigirNotaError('O fator tem que ser maior que zero.')
  const m = await db.stockMovement.findFirst({ where: { id: movimentoId, companyId } })
  if (!m) throw new CorrigirNotaError('Movimento não encontrado nesta empresa.', 404)
  if (m.tipo !== 'ENTRADA_NF') throw new CorrigirNotaError('Só a entrada da nota se corrige por aqui.', 409)
  const ja = await db.stockMovement.findFirst({ where: { companyId, estornoDeId: m.id, tipo: 'ESTORNO' }, select: { id: true } })
  if (ja) throw new CorrigirNotaError('Esta linha já foi estornada — corrija a linha relançada, não a original.', 409)
  const linha = await linhaDoMovimento(db, m)
  if (!linha?.qCom || linha.qCom <= 0) throw new CorrigirNotaError('Não achei a linha da nota deste movimento — a correção não pode adivinhar a quantidade.', 422)
  const fatorAntigo = r4(m.quantidade / linha.qCom)
  if (Math.abs(fatorAntigo - fatorNovo) <= Math.max(fatorAntigo, fatorNovo) * 0.001) throw new CorrigirNotaError('O fator novo é igual ao que já entrou — nada a corrigir.', 422)

  const qDepois = r6((m.quantidade * fatorNovo) / fatorAntigo)
  const dq = r6(qDepois - m.quantidade)
  const custoUnitDepois = r6(m.custoTotal / qDepois)
  const primeira = await primeiraContagemDesde(db, companyId, m.criadoEm, m.itemId)
  const cont = primeira?.contadoEm ?? null
  const caso: 'ANTERIOR' | 'POSTERIOR' = primeira ? 'ANTERIOR' : 'POSTERIOR'

  const s = await saldoItem(db, companyId, m.itemId)
  // depois do relançamento + estorno: o valor é o mesmo (a nota não mudou de preço), a quantidade anda Δq
  const saldoMeio = r6(s.saldo + dq)
  let compensacao: PreviewDaCorrecao['compensacao'] = null
  let saldoDepois = saldoMeio
  let valorDepois = s.valor
  if (caso === 'ANTERIOR') {
    const custoComp = r6(primeira!.custoUnitario)
    const qComp = r6(-dq)
    compensacao = { quantidade: qComp, custoUnitario: custoComp, custoTotal: r2(qComp * custoComp) }
    saldoDepois = r6(saldoMeio + qComp)
    valorDepois = r2(s.valor + compensacao.custoTotal)
  }
  // ⛔ a porta ÚNICA do custo médio (nunca dividir à mão — guard custo-medio-tem-uma-porta-so)
  const custoDepois = custoMedioComMemoria(saldoDepois, valorDepois, custoUnitDepois)
  return {
    movimentoId: m.id, itemId: m.itemId, caso, contagemEm: cont ? cont.toISOString() : null,
    fatorAntigo, fatorNovo: r4(fatorNovo),
    quantidadeAntes: m.quantidade, quantidadeDepois: qDepois,
    custoUnitarioAntes: m.custoUnitario, custoUnitarioDepois: custoUnitDepois,
    saldo: { antes: r6(s.saldo), depois: saldoDepois },
    custoMedio: { antes: s.custoMedio, depois: custoDepois },
    compensacao,
  }
}

export async function previewCorrigirNota(input: { companyId: string; linhas: Array<{ movimentoId: string; fatorNovo: number }> }, db: Db = defaultPrisma): Promise<PreviewDaCorrecao[]> {
  const out: PreviewDaCorrecao[] = []
  for (const l of input.linhas) out.push(await simular(db, input.companyId, l.movimentoId, l.fatorNovo))
  return out
}

export async function corrigirNota(input: { companyId: string; nfeId: string; userId?: string | null; linhas: Array<{ movimentoId: string; fatorNovo: number }> }, db: PrismaClient = defaultPrisma): Promise<PreviewDaCorrecao[]> {
  if (!input.linhas.length) throw new CorrigirNotaError('Diga qual linha corrigir.')
  const nfe = await db.stockNfe.findFirst({ where: { id: input.nfeId, companyId: input.companyId }, select: { id: true, chave: true, status: true } })
  if (!nfe) throw new CorrigirNotaError('Nota não encontrada nesta empresa.', 404)
  if (nfe.status !== 'CONFIRMADA') throw new CorrigirNotaError('Só nota RECEBIDA se corrige — na fila, ajuste na conferência.', 409)
  return db.$transaction(async (tx) => {
    const feitos: PreviewDaCorrecao[] = []
    for (const l of input.linhas) {
      const p = await simular(tx, input.companyId, l.movimentoId, l.fatorNovo)
      const m = (await tx.stockMovement.findUnique({ where: { id: l.movimentoId } }))!
      if (m.nfeChave !== nfe.chave) throw new CorrigirNotaError('Esta linha não é desta nota.', 422)
      // 1) relança com o fator certo (primeiro: o saldo nunca passa por um buraco no meio)
      const novo = await criarMovimento(tx, {
        companyId: input.companyId, itemId: m.itemId, tipo: 'ENTRADA_NF', quantidade: p.quantidadeDepois,
        custoUnitario: p.custoUnitarioDepois, custoTotal: m.custoTotal, receiptId: m.receiptId, nfeChave: m.nfeChave,
        nItem: m.nItem, origem: m.origem, criadoPorId: input.userId ?? null,
      })
      // 2) estorna a original (ledger imutável: correção é estorno + novo)
      const est = await estornarMovimento(tx, m.id, { criadoPorId: input.userId ?? null })
      // 3) ANTERIOR: a compensação que a contagem teria feito — o saldo de hoje fica
      let compId: string | null = null
      if (p.compensacao) {
        const c = await criarMovimento(tx, {
          companyId: input.companyId, itemId: m.itemId, tipo: TIPO_CONTAGEM, quantidade: p.compensacao.quantidade,
          custoUnitario: p.compensacao.custoUnitario, custoTotal: p.compensacao.custoTotal, receiptId: m.receiptId,
          nfeChave: m.nfeChave, nItem: m.nItem, origem: 'CORRECAO_NOTA', criadoPorId: input.userId ?? null,
        })
        compId = c.id
      }
      await tx.stockNotaCorrigida.create({
        data: {
          companyId: input.companyId, nfeId: nfe.id, receiptId: m.receiptId ?? '', itemId: m.itemId,
          movimentoOriginalId: m.id, estornoId: est.id, relancamentoId: novo.id, compensacaoId: compId,
          fatorAntigo: p.fatorAntigo, fatorNovo: p.fatorNovo, caso: p.caso, contagemEm: p.contagemEm ? new Date(p.contagemEm) : null,
          saldoAntes: p.saldo.antes, saldoDepois: p.saldo.depois, custoAntes: p.custoMedio.antes, custoDepois: p.custoMedio.depois,
          criadoPorId: input.userId ?? null,
        },
      })
      feitos.push(p)
    }
    return feitos
  }, { timeout: 30_000 })
}
