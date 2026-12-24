// ⭐⭐⭐ R178 ② + R187 ② — A PORTA ÚNICA DO ARQUIVO (lei docs/recebimentos-referencia-v3.html)
//
// Arquivar = `stock_nfe.status = 'ARQUIVADA'` + o fato datado em `stock_nfe_arquivamento`.
// Desarquivar = o MESMO registro ganha `desfeitaEm` e a nota volta pro `statusAnterior`.
// Toda tela/rota/script que tira nota da fila passa por aqui (recusa, par, migração das 34).
//
// ⛔ NENHUM evento SEFAZ nasce aqui. A manifestação é decisão separada (R178 ③).
// ⛔ VALOR IGUAL NÃO É PROVA: arquivar par PROVÁVEL exige `confirmoQueEPar: true` (o clique
//    humano na pergunta). Par cuja compra original já foi RECEBIDA não arquiva — propõe estorno.
// ⛔ A troca de status é CONDICIONAL (`updateMany where status = X`): dois cliques simultâneos
//    não arquivam duas vezes, e uma nota confirmada no meio do caminho não é arquivada.
import type { PrismaClient, Prisma } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { acharPar, chavesReferenciadas, gestoDoPar, type NotaParaNatureza } from './natureza'
import { StatusDaNotaError, fraseDoNaoSeRecebe } from './guarda-status'
import { naoSeRecebePorChave } from './nao-se-recebe'
import { cancelarManifestacaoAgendada } from '../sefaz/manifestacao'
import { naoEParVivos } from './nao-e-par'

type Tx = Prisma.TransactionClient

export const MOTIVOS_DE_ARQUIVO = ['NAO_E_MINHA', 'RECUSADA_NA_ENTREGA', 'NAO_CHEGOU', 'PAR_DEVOLUCAO', 'CANCELADA_PELO_FORNECEDOR', 'CANCELADA_OU_NEGADA'] as const
export type MotivoDeArquivo = (typeof MOTIVOS_DE_ARQUIVO)[number]

export const NA_FILA = 'AGUARDANDO_MERCADORIA'
export const ARQUIVADA = 'ARQUIVADA'

/**
 * Arquiva UMA nota DENTRO de uma transação já aberta (a recusa e o par chamam daqui).
 * Só nota NA FILA arquiva — qualquer outro status é 409 e nada muda.
 */
export async function arquivarNaTransacao(tx: Tx, input: {
  companyId: string
  nfeId: string
  motivo: MotivoDeArquivo
  userId?: string | null
  recusaId?: string | null
  par?: { nfeId: string; prova: 'PROVADO' | 'PROVAVEL' } | null
  origem?: 'GESTO' | 'MIGRACAO_R178' | 'CANCELAMENTO_SEFAZ'
}): Promise<{ arquivamentoId: string; chave: string }> {
  if (!MOTIVOS_DE_ARQUIVO.includes(input.motivo)) throw new StatusDaNotaError('Motivo de arquivo inválido.', 422)
  const nfe = await tx.stockNfe.findFirst({ where: { id: input.nfeId, companyId: input.companyId }, select: { id: true, chave: true, status: true } })
  if (!nfe) throw new StatusDaNotaError('Nota não encontrada nesta empresa.', 404)
  const troca = await tx.stockNfe.updateMany({ where: { id: nfe.id, companyId: input.companyId, status: NA_FILA }, data: { status: ARQUIVADA } })
  if (troca.count !== 1) throw new StatusDaNotaError(`Esta nota não está na fila (está ${rotuloDoStatus(nfe.status)}) — nada foi arquivado.`, 409)
  const row = await tx.stockNfeArquivamento.create({
    data: {
      companyId: input.companyId, nfeId: nfe.id, chave: nfe.chave, motivo: input.motivo, statusAnterior: NA_FILA,
      parNfeId: input.par?.nfeId ?? null, parProva: input.par?.prova ?? null,
      recusaId: input.recusaId ?? null, origem: input.origem ?? 'GESTO',
      arquivadaPorId: input.userId ?? null, ativa: nfe.id,
    },
    select: { id: true },
  })
  return { arquivamentoId: row.id, chave: nfe.chave }
}

export async function notaParaNatureza(db: PrismaClient | Tx, companyId: string, nfeId: string): Promise<NotaParaNatureza | null> {
  const n = await db.stockNfe.findFirst({
    where: { id: nfeId, companyId },
    select: { id: true, chave: true, emitCnpj: true, vNF: true, tpNF: true, status: true, docXml: true, dataEmissao: true },
  })
  if (!n) return null
  const itens = await db.stockNfeItem.findMany({ where: { companyId, nfeId }, select: { cfop: true } })
  return {
    id: n.id, chave: n.chave, emitCnpj: n.emitCnpj, vNF: n.vNF, tpNF: n.tpNF, status: n.status, dataEmissao: n.dataEmissao,
    cfops: itens.map((i) => i.cfop).filter((c): c is string => !!c), refs: chavesReferenciadas(n.docXml),
  }
}

/**
 * R187 ② — ARQUIVAR O PAR (venda × devolução, as duas na fila), num gesto só.
 * O servidor RECALCULA o par (nunca confia no que a tela mandou): as duas notas têm que se
 * achar uma à outra pelos detectores. PROVÁVEL sem `confirmoQueEPar` = 422 (a pergunta é a porta).
 */
export async function arquivarPar(input: {
  companyId: string
  nfeId: string
  parNfeId: string
  confirmoQueEPar?: boolean
  userId?: string | null
}, db: PrismaClient = defaultPrisma): Promise<{ arquivadas: string[]; prova: 'PROVADO' | 'PROVAVEL' }> {
  const [a, b] = await Promise.all([notaParaNatureza(db, input.companyId, input.nfeId), notaParaNatureza(db, input.companyId, input.parNfeId)])
  if (!a || !b) throw new StatusDaNotaError('Nota não encontrada nesta empresa.', 404)
  // ⭐ R191 ③ — par que o dono negou não arquiva como par
  const par = acharPar(a, [a, b], await naoEParVivos(db, input.companyId, [a.id, b.id]))
  if (!par || par.outraId !== b.id) throw new StatusDaNotaError('Estas duas notas não formam um par de venda e devolução.', 422)
  const gesto = gestoDoPar(par)
  // a compra original já recebida: o gesto é `arquivarDevolucaoDeCompraRecebida` (só a devolução sai; a compra fica)
  if (gesto === 'PROPOR_ESTORNO') throw new StatusDaNotaError('A compra desta devolução já foi recebida — arquive só a devolução, pelo ⋯ da linha.', 409)
  if (a.status !== NA_FILA || b.status !== NA_FILA) throw new StatusDaNotaError('As duas notas do par precisam estar na fila — nada foi arquivado.', 409)
  if (par.prova === 'PROVAVEL' && input.confirmoQueEPar !== true) {
    throw new StatusDaNotaError('Mesmo valor e mesmo fornecedor não provam que é par — confirme que esta devolução anula aquela venda.', 422)
  }
  await db.$transaction(async (tx) => {
    await arquivarNaTransacao(tx, { companyId: input.companyId, nfeId: a.id, motivo: 'PAR_DEVOLUCAO', userId: input.userId, par: { nfeId: b.id, prova: par.prova } })
    await arquivarNaTransacao(tx, { companyId: input.companyId, nfeId: b.id, motivo: 'PAR_DEVOLUCAO', userId: input.userId, par: { nfeId: a.id, prova: par.prova } })
  })
  return { arquivadas: [a.id, b.id], prova: par.prova }
}

/**
 * ⭐ R191 ④ — DEVOLUÇÃO DE COMPRA JÁ RECEBIDA (a Oderich): o dono arquiva SÓ a devolução, pelo ⋯ da linha.
 * Gesto humano, com rastro (`arquivadaPorId`); a compra fica como está (estoque e conta intocados — o estorno de compra
 * paga ainda não existe). O registro guarda a compra em `parNfeId`, então o desarquivar devolve só esta nota
 * (a compra não tem arquivamento). ⛔ Nenhum evento SEFAZ: PAR_DEVOLUCAO não manifesta.
 */
export async function arquivarDevolucaoDeCompraRecebida(input: { companyId: string; nfeId: string; userId?: string | null }, db: PrismaClient = defaultPrisma): Promise<{ arquivadas: string[] }> {
  const a = await notaParaNatureza(db, input.companyId, input.nfeId)
  if (!a) throw new StatusDaNotaError('Nota não encontrada nesta empresa.', 404)
  // o universo do par: a compra citada pelo refNFe (ou a de mesmo fornecedor + valor) — recalculado no servidor
  const cand = await db.stockNfe.findMany({
    where: { companyId: input.companyId, id: { not: a.id }, OR: [...(a.refs.length ? [{ chave: { in: a.refs } }] : []), ...(a.emitCnpj && a.vNF ? [{ emitCnpj: a.emitCnpj, vNF: a.vNF }] : [])] },
    select: { id: true },
  })
  const universo = (await Promise.all(cand.map((c) => notaParaNatureza(db, input.companyId, c.id)))).filter((x): x is NotaParaNatureza => !!x)
  const par = acharPar(a, [a, ...universo], await naoEParVivos(db, input.companyId, [a.id, ...universo.map((u) => u.id)]))
  if (!par || gestoDoPar(par) !== 'PROPOR_ESTORNO') throw new StatusDaNotaError('Esta nota não é devolução de uma compra já recebida.', 422)
  await db.$transaction(async (tx) => {
    await arquivarNaTransacao(tx, { companyId: input.companyId, nfeId: a.id, motivo: 'PAR_DEVOLUCAO', userId: input.userId, par: { nfeId: par.outraId, prova: par.prova } })
  })
  return { arquivadas: [a.id] }
}

/**
 * DESARQUIVAR em 1 clique. Volta a nota pro `statusAnterior`; se foi um par, volta as DUAS;
 * se nasceu de uma recusa, reabre a recusa junto (o rastro fica nos dois registros).
 */
export async function desarquivarNota(input: { companyId: string; nfeId: string; userId?: string | null; motivo?: string | null }, db: PrismaClient = defaultPrisma): Promise<{ voltaram: string[]; continuamNaSefaz: Array<{ nfeId: string; tpEvento: string }> }> {
  return db.$transaction(async (tx) => desarquivarNaTransacao(tx, input))
}

export async function desarquivarNaTransacao(tx: Tx, input: { companyId: string; nfeId: string; userId?: string | null; motivo?: string | null }): Promise<{ voltaram: string[]; continuamNaSefaz: Array<{ nfeId: string; tpEvento: string }> }> {
  const arq = await tx.stockNfeArquivamento.findFirst({ where: { companyId: input.companyId, ativa: input.nfeId } })
  if (!arq) throw new StatusDaNotaError('Esta nota não está arquivada.', 409)
  const alvos = [arq]
  if (arq.parNfeId) {
    const outro = await tx.stockNfeArquivamento.findFirst({ where: { companyId: input.companyId, ativa: arq.parNfeId, parNfeId: arq.nfeId } })
    if (outro) alvos.push(outro)
  }
  // ⭐⭐ R238 ② (v4, 23/12) — nota cancelada ou negada NÃO volta pra fila: a régua única (nao-se-recebe.ts) decide,
  // pra nota e pro par dela. 409 e nada muda.
  const notasDosAlvos = await tx.stockNfe.findMany({ where: { companyId: input.companyId, id: { in: alvos.map((r) => r.nfeId) } }, select: { chave: true, cSitNFe: true } })
  const barradas = await naoSeRecebePorChave(tx, input.companyId, notasDosAlvos)
  const barrada = [...barradas.values()][0]
  if (barrada) throw new StatusDaNotaError(`${fraseDoNaoSeRecebe(barrada).replace(/ Nada foi alterado\.$/, '')} Não volta pra fila — nada foi alterado.`, 409)
  const agora = new Date()
  for (const r of alvos) {
    const volta = await tx.stockNfe.updateMany({ where: { id: r.nfeId, companyId: input.companyId, status: ARQUIVADA }, data: { status: r.statusAnterior } })
    if (volta.count !== 1) throw new StatusDaNotaError('A nota mudou de estado enquanto isso — nada foi desfeito.', 409)
    await tx.stockNfeArquivamento.update({ where: { id: r.id }, data: { desfeitaEm: agora, desfeitaPorId: input.userId ?? null, ativa: null } })
    // ⭐ R178 ③ — o que ainda não saiu pra SEFAZ morre junto (desfazer = um caminho só)
    await cancelarManifestacaoAgendada(tx, { companyId: input.companyId, chave: r.chave })
    if (r.recusaId) {
      await tx.stockNfeRecusa.updateMany({
        where: { id: r.recusaId, reabertaEm: null },
        data: { reabertaEm: agora, reabertaPorId: input.userId ?? null, reaberturaMotivo: input.motivo?.trim() || null },
      })
    }
  }
  // ⭐ o que JÁ saiu pra SEFAZ não volta com o desarquivar: a tela diz que o evento continua lá (trocar é outra
  // manifestação, dentro do limite oficial — 2 por tipo, 90 dias)
  const enviados = await tx.stockSefazEvent.findMany({
    where: { companyId: input.companyId, chave: { in: alvos.map((r) => r.chave) }, status: 'ENVIADO', tpEvento: { in: ['210220', '210240'] } },
    select: { chave: true, tpEvento: true },
  })
  const nfeDaChave = new Map(alvos.map((r) => [r.chave, r.nfeId]))
  return { voltaram: alvos.map((r) => r.nfeId), continuamNaSefaz: enviados.map((e) => ({ nfeId: nfeDaChave.get(e.chave)!, tpEvento: e.tpEvento })) }
}

export function rotuloDoStatus(status: string): string {
  switch (status) {
    case NA_FILA: return 'na fila'
    case 'CONFIRMADA': return 'recebida'
    case ARQUIVADA: return 'arquivada'
    case 'HISTORICA': return 'anterior à data de corte'
    default: return status.toLowerCase()
  }
}
