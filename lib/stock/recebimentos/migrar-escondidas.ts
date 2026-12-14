// ⭐⭐ R178 ② — o miolo da migração AUTORIZADA das notas escondidas (decisão do dono, 13/12/2026).
// O script `scripts/r178-arquivar-as-escondidas.ts` é só a casca de CLI; a lógica (e a prova) mora aqui.
//
// ⛔ Trava de contagem E valor: o achado tem que bater EXATO com o esperado, senão aborta sem gravar.
// ⛔ SEM EVENTO SEFAZ: a contagem de `stock_sefaz_event` é conferida DENTRO da transação.
// ⛔ Tudo ou nada: uma transação só.
import type { PrismaClient } from '@prisma/client'
import { arquivarNaTransacao, type MotivoDeArquivo } from './arquivar'

export interface AlvoDaMigracao { nfeId: string; chave: string; motivo: string; centavos: number; recusaId: string }

export async function alvosDaMigracao(db: PrismaClient, companyId: string): Promise<AlvoDaMigracao[]> {
  const recusas = await db.stockNfeRecusa.findMany({ where: { companyId, reabertaEm: null }, orderBy: { criadoEm: 'asc' } })
  const notas = await db.stockNfe.findMany({ where: { companyId, id: { in: recusas.map((r) => r.nfeId) } }, select: { id: true, chave: true, status: true, vNF: true } })
  const porId = new Map(notas.map((x) => [x.id, x]))
  return recusas
    .filter((r) => porId.get(r.nfeId)?.status === 'AGUARDANDO_MERCADORIA')
    .map((r) => ({ nfeId: r.nfeId, chave: porId.get(r.nfeId)!.chave, motivo: r.motivo, centavos: Math.round((porId.get(r.nfeId)!.vNF ?? 0) * 100), recusaId: r.id }))
}

export class MigracaoAbortada extends Error { constructor(m: string) { super(`ABORTA: ${m}`); this.name = 'MigracaoAbortada' } }

export interface ResultadoDaMigracao {
  alvos: AlvoDaMigracao[]
  centavos: number
  aplicou: boolean
  /** nominais que JÁ NÃO estão escondidas (voltaram pra fila, ou já arquivadas): não migram, vão pro relatório */
  naoMigraram: Array<{ chave: string; motivo: string }>
  /** recusadas na tela antiga DEPOIS do dossiê: migram pela mesma regra (autorizado 13/12) e vão pro relatório */
  posDossie: AlvoDaMigracao[]
}

/**
 * ⭐ A MIGRAÇÃO PINADA PELAS CHAVES (decisão do dono, 13/12):
 *  - `nominais`: as 34 chaves do dossiê. A soma delas no banco tem que ser `esperado.centavos` e a contagem `esperado.n`
 *    — senão a lista não é a do dono e ABORTA.
 *  - nominal ainda escondida → migra; nominal que voltou pra fila / já saiu → NÃO migra, reportada.
 *  - escondida que NÃO está na lista: recusada depois de `corteDoDossie` → migra e é reportada; antes → ABORTA.
 * Sem `nominais` = o modo antigo (contagem + valor de tudo o que está escondido).
 */
export async function migrarEscondidas(db: PrismaClient, companyId: string, esperado: { n: number; centavos: number; nominais?: string[]; corteDoDossie?: Date }, aplicar: boolean): Promise<ResultadoDaMigracao> {
  const escondidas = await alvosDaMigracao(db, companyId)
  let alvos: AlvoDaMigracao[] = escondidas
  const naoMigraram: ResultadoDaMigracao['naoMigraram'] = []
  let posDossie: AlvoDaMigracao[] = []
  if (esperado.nominais) {
    const nominais = [...new Set(esperado.nominais)]
    if (nominais.length !== esperado.n) throw new MigracaoAbortada(`a lista tem ${nominais.length} chaves, esperado ${esperado.n}`)
    const notas = await db.stockNfe.findMany({ where: { companyId, chave: { in: nominais } }, select: { chave: true, vNF: true, status: true } })
    if (notas.length !== nominais.length) throw new MigracaoAbortada(`${nominais.length - notas.length} chave(s) da lista não existem nesta empresa`)
    const somaLista = notas.reduce((t, x) => t + Math.round((x.vNF ?? 0) * 100), 0)
    if (somaLista !== esperado.centavos) throw new MigracaoAbortada(`as ${nominais.length} chaves somam ${somaLista} centavos, esperado ${esperado.centavos}`)
    const daLista = new Set(nominais)
    const escondidaPorChave = new Map(escondidas.map((a) => [a.chave, a]))
    for (const n of notas) if (!escondidaPorChave.has(n.chave)) naoMigraram.push({ chave: n.chave, motivo: n.status === 'ARQUIVADA' ? 'já arquivada' : n.status === 'AGUARDANDO_MERCADORIA' ? 'voltou pra fila (recusa reaberta)' : `está ${n.status.toLowerCase()}` })
    const fora = escondidas.filter((a) => !daLista.has(a.chave))
    if (fora.length) {
      if (!esperado.corteDoDossie) throw new MigracaoAbortada(`${fora.length} escondida(s) fora da lista e sem corte do dossiê`)
      const recusas = await db.stockNfeRecusa.findMany({ where: { id: { in: fora.map((a) => a.recusaId) } }, select: { id: true, criadoEm: true } })
      const antes = recusas.filter((r) => r.criadoEm <= esperado.corteDoDossie!)
      if (antes.length) throw new MigracaoAbortada(`${antes.length} escondida(s) fora da lista recusada(s) ANTES do dossiê — diferença não autorizada`)
      posDossie = fora
    }
    alvos = [...escondidas.filter((a) => daLista.has(a.chave)), ...posDossie]
  } else {
    const c = escondidas.reduce((t, a) => t + a.centavos, 0)
    if (escondidas.length !== esperado.n || c !== esperado.centavos) {
      throw new MigracaoAbortada(`esperado ${esperado.n} notas / ${esperado.centavos} centavos, achado ${escondidas.length} / ${c}`)
    }
  }
  const centavos = alvos.reduce((s2, a) => s2 + a.centavos, 0)
  if (!aplicar) return { alvos, centavos, aplicou: false, naoMigraram, posDossie }
  const eventosAntes = await db.stockSefazEvent.count({ where: { companyId } })
  await db.$transaction(async (tx) => {
    for (const a of alvos) {
      await arquivarNaTransacao(tx, { companyId, nfeId: a.nfeId, motivo: a.motivo as MotivoDeArquivo, recusaId: a.recusaId, origem: 'MIGRACAO_R178', userId: null })
    }
    const ev = await tx.stockSefazEvent.count({ where: { companyId } })
    if (ev !== eventosAntes) throw new MigracaoAbortada(`stock_sefaz_event mudou (${eventosAntes} → ${ev}) — nenhum evento pode nascer daqui`)
  }, { timeout: 60_000 })
  return { alvos, centavos, aplicou: true, naoMigraram, posDossie }
}
