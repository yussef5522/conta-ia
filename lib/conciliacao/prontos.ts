/**
 * ⭐⭐⭐ R77 — OS PRONTOS DE VERDADE + O CORPO DO GESTO (29/11/2026, lei `docs/conciliacao-referencia.html`).
 *
 * **O defeito (raio-X de 29/11):** o filtro ⭐ prontos contava `caso.tipo === 'PALPITE'` e
 * **nenhum caminho criava esse caso** — o filtro era eternamente 0, e o botão de lote
 * (`/api/conciliacao/bulk-confirmar`) existia sem ninguém chamar.
 *
 * ⭐ PRONTO = palpite de confiança ALTA que o OK resolve **sem pergunta nenhuma**: a diferença
 * fecha (≤ R$ 0,02), a categoria vem do gesto ou da conta casada, e o gesto não pede escolha
 * extra (fatura de cartão pergunta antes de quitar → nunca entra no lote).
 *
 * ⛔⛔ R87 — O CORPO DO GESTO É UM SÓ (`corpoDoGesto`): a mesa, o turbo e o lote montam o corpo
 * do `/api/conciliacao/resolver` por AQUI, com a MESMA normalização que o botão velho fazia
 * (`contaId` → `contaIds`, a categoria escolhida, a diferença e a distância aceitas). A prova de
 * equivalência executa os dois e compara o registro no banco campo a campo.
 */
import { comAntesDoGesto } from './antes-do-gesto'
import type { PrismaClient } from '@prisma/client'
import type { AuthContext } from '@/lib/auth/rbac'
import type { AcaoDoBalcao } from './caixa-de-entrada'
import { estacaoDaLinha } from './caixa-de-entrada'
import type { PalpiteDaLinha } from './palpite-da-linha'
import { lerCaixa, paraLei } from './leitura-da-caixa'
import { palpitesDaCaixa } from './palpites-da-caixa'
import { resolverLinha, ResolverError } from './resolver-linha'
import { resolverDaFila } from '@/lib/fluxo-caixa/resolver-fila'
import type { MotivoDaDiferenca } from './regua-da-diferenca'

/** os gestos que o lote pode confirmar — todos sem pergunta extra no OK */
export const ACOES_DO_LOTE: readonly AcaoDoBalcao[] = [
  'CASAR_PAGAR', 'CASAR_RECEBER', 'PARCELA_EMPRESTIMO', 'APORTE_INVESTIMENTO', 'CATEGORIA', 'RECEBIMENTO_VENDA',
]

const CASAR: readonly string[] = ['CASAR_PAGAR', 'CASAR_RECEBER']

/** ⭐ R120 — o palpite da TRAVA DE OURO (a casa pagando a si mesma): grava pela porta da fila, nunca o resolver */
export const ehDaPropriaEmpresa = (p: PalpiteDaLinha | null | undefined): boolean => p?.alvo?.propriaEmpresa === true

/** ⭐ R123 — o palpite de FAMÍLIA (operação + conta + direção) */
export const ehDaFamilia = (p: PalpiteDaLinha | null | undefined): boolean => p?.alvo?.familia === true

/**
 * ⛔⛔ R123 — A FAMÍLIA NUNCA CONFIRMA SOZINHA, em NENHUMA confiança: ela nunca é "pronto" (nem o
 * caso PALPITE da caixa). A ÚNICA porta dela é a PRÉVIA do lote, onde o dono carimba linha a linha.
 */
export function daFamiliaNoLote(p: PalpiteDaLinha | null | undefined): boolean {
  return !!p && ehDaFamilia(p) && p.alvo.familiaNoLote === true && Math.abs(p.diferencaValor ?? 0) <= 0.02
}

/** ⭐ o que a prévia do L mostra: os prontos + a família (que só entra por aqui) */
export function entraNoLote(p: PalpiteDaLinha | null | undefined, ctx: { categoriaDaConta: string | null }): boolean {
  return ehPronto(p, ctx) || daFamiliaNoLote(p)
}

export function ehPronto(p: PalpiteDaLinha | null | undefined, ctx: { categoriaDaConta: string | null }): boolean {
  if (ehDaFamilia(p)) return false
  if (!p || p.confianca !== 'ALTA') return false
  if (ehDaPropriaEmpresa(p)) return true
  if (!ACOES_DO_LOTE.includes(p.acao)) return false
  if (Math.abs(p.diferencaValor ?? 0) > 0.02) return false
  // ⛔ casar com conta SEM categoria pede categoria (PEDE_CATEGORIA) — pergunta, não pronto
  if (CASAR.includes(p.acao) && !ctx.categoriaDaConta) return false
  // ⛔ casar sem o id da conta abre o painel — também não é pronto
  if (CASAR.includes(p.acao) && !idsDoAlvo(p.alvo).length) return false
  return true
}

/**
 * ⭐⭐ R77 — O CASO PALPITE NASCE AQUI (a rota da caixa chama). ⛔ Antes nenhum caminho o criava
 * e o ⭐ prontos era eternamente 0. Só a linha que está na CAIXA e cujo palpite é pronto.
 */
export function casoDoPalpite(
  p: PalpiteDaLinha | null | undefined, naCaixa: boolean, categoriaDaConta: string | null,
): { tipo: 'PALPITE'; hospeda: true } | null {
  if (!naCaixa || !ehPronto(p, { categoriaDaConta })) return null
  return { tipo: 'PALPITE', hospeda: true }
}

function idsDoAlvo(alvo: Record<string, unknown>): string[] {
  if (Array.isArray(alvo.contaIds)) return (alvo.contaIds as unknown[]).filter((x): x is string => typeof x === 'string')
  return typeof alvo.contaId === 'string' ? [alvo.contaId] : []
}

export interface EscolhasDoGesto {
  /** a categoria que o dono escolheu no seletor (R85) */
  categoryId?: string | null
  /** o aceite da diferença nomeada */
  diferenca?: { valor: number; motivo: MotivoDaDiferenca; livre?: string; categoriaDoOutro?: string | null } | null
  /** os dias de distância que o dono confirmou */
  distanciaAceita?: number | null
}

/**
 * ⭐ O CORPO DO GESTO — exatamente o que o botão velho mandava (`gesto` + `comDiferenca(comCategoria(alvo))`
 * em `components/conciliacao/caixa-de-entrada.tsx`). ⛔ Mudar aqui muda o registro no banco: a
 * prova de equivalência morde.
 */
export function corpoDoGesto(
  empresaId: string, txId: string, acao: AcaoDoBalcao, alvoBruto: Record<string, unknown> = {}, e: EscolhasDoGesto = {},
): Record<string, unknown> {
  let alvo: Record<string, unknown> = e.categoryId ? { ...alvoBruto, categoryId: e.categoryId } : { ...alvoBruto }
  if (e.diferenca) {
    alvo = { ...alvo, diferencaAceita: e.diferenca.valor, motivoDaDiferenca: e.diferenca.motivo, ...(e.diferenca.motivo === 'OUTRO' ? { motivoLivre: e.diferenca.livre, ...(e.diferenca.categoriaDoOutro ? { categoriaDoOutro: e.diferenca.categoriaDoOutro } : {}) } : {}) }
  }
  if (e.distanciaAceita != null) alvo = { ...alvo, distanciaAceita: e.distanciaAceita }
  const ids = idsDoAlvo(alvo)
  if (ids.length) alvo = { ...alvo, contaIds: ids, contaId: undefined }
  // ⚠️ o que só serve à tela não viaja (o zod recortaria de qualquer jeito)
  delete alvo.regraId
  delete alvo.regraRotulo
  delete alvo.familia
  delete alvo.familiaNoLote
  // ⭐ R125 — a etiqueta e o bolso do CDB são da tela (a trava e o vínculo o servidor decide sozinho)
  delete alvo.cdb
  delete alvo.bolso
  delete alvo.bolsoSaldo
  return JSON.parse(JSON.stringify({ empresaId, txId, acao, ...alvo }))
}

/** o corpo, já como `ResolverInput` (o que a rota faz depois do zod) */
export function entradaDoResolver(corpo: Record<string, unknown>, ctx: AuthContext) {
  const { empresaId, ...resto } = corpo as { empresaId: string } & Record<string, unknown>
  return { ...(resto as Record<string, unknown>), companyId: empresaId, userId: ctx.user?.id, authCtx: ctx } as unknown as Parameters<typeof resolverLinha>[0]
}

export interface ResultadoDoLote {
  confirmadas: number
  /** já não estavam na caixa (confirmar 2× é idempotente) ou deixaram de ser prontas */
  puladas: number
  erros: Array<{ txId: string; erro: string }>
}

/**
 * ⭐⭐ CONFIRMAR N PRONTOS — o servidor RE-LÊ a caixa e só confirma o que AINDA está na caixa e
 * AINDA é pronto. ⛔ O cliente manda ids, nunca o gesto: lote não é atalho pra gravar o que a
 * tela inventou. Cada item vai pela MESMA porta do OK (`resolverLinha`), com o MESMO corpo.
 */
export async function confirmarProntos(
  db: PrismaClient, empresaId: string, txIds: readonly string[], ctx: AuthContext,
): Promise<ResultadoDoLote> {
  const { rows } = await lerCaixa(empresaId, db)
  const pedidos = new Set(txIds)
  const naCaixa = rows.filter((r) => pedidos.has(r.id) && estacaoDaLinha(paraLei(r)) === 'CAIXA')
  const palpites = await palpitesDaCaixa(empresaId, naCaixa, db)
  const contasAlvo = [...palpites.values()].flatMap((p) => idsDoAlvo(p.alvo))
  const catDaConta = new Map(
    (contasAlvo.length
      ? await db.transaction.findMany({ where: { id: { in: contasAlvo } }, select: { id: true, category: { select: { name: true } } } })
      : []).map((c) => [c.id, c.category?.name ?? null]),
  )
  const out: ResultadoDoLote = { confirmadas: 0, puladas: txIds.length - naCaixa.length, erros: [] }
  for (const r of naCaixa) {
    const p = palpites.get(r.id)
    const primeira = p ? idsDoAlvo(p.alvo)[0] : undefined
    if (!p || !entraNoLote(p, { categoriaDaConta: primeira ? catDaConta.get(primeira) ?? null : null })) { out.puladas++; continue }
    try {
      if (ehDaPropriaEmpresa(p)) {
        // ⛔ R120 — a MESMA porta do "é transferência minha" da linha (R70): a fila do fluxo marca "aguardando o par"
        const f = await resolverDaFila(db, ctx, { acao: 'TRANSFERENCIA_MINHA', txIds: [r.id] })
        if (f.resolvidas > 0) out.confirmadas++
        else out.puladas++
        continue
      }
      await comAntesDoGesto(db, ctx, { companyId: empresaId, txId: r.id, acao: p.acao }, () => resolverLinha(entradaDoResolver(corpoDoGesto(empresaId, r.id, p.acao, p.alvo), ctx), db))
      out.confirmadas++
      // ⭐ R123 — o painel de regras mostra o que a família já pegou (só conta, nunca decide)
      if (ehDaFamilia(p) && typeof p.alvo.regraId === 'string') {
        await db.aiLearningRule.update({ where: { id: p.alvo.regraId }, data: { vezesAplicada: { increment: 1 } } }).catch(() => {})
      }
    } catch (e) {
      out.erros.push({ txId: r.id, erro: e instanceof ResolverError ? e.message : 'falhou no meio — nada gravado nesta linha' })
    }
  }
  return out
}
