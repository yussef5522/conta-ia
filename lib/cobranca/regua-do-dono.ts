// ⭐⭐ R140 — A RÉGUA É DO DONO (Sprint Admin v2, 08/12/2026; lei docs/admin-referencia-v4.html v2).
// Os dias de retry e o dia da suspensão são DADO com vigência (tabela regua_da_cobranca), editável no Catálogo.
// ⛔ Mudar = INSERIR versão nova (nunca UPDATE). ⛔ NUNCA retroativo: a fatura COPIA a régua vigente quando nasce
// (`faturas_plataforma.diasRetry/diaSuspensao`) e segue nela. Sem versão no banco → o PADRÃO (1,3,7 · 15) declarado.
import type { PrismaClient } from '@prisma/client'
import { gravarRastro, type Db } from '@/lib/admin/rastro'
import type { Autor, Resultado } from '@/lib/admin/acoes'
import { DIAS_DO_RETRY, DIAS_ATE_SUSPENDER } from './regua'

export const ACAO_REGUA = 'REGUA_NOVA_VERSAO'

export interface ReguaVigente { diasRetry: number[]; diaSuspensao: number; versaoId: string | null; desde: string | null }

export const REGUA_PADRAO: ReguaVigente = { diasRetry: [...DIAS_DO_RETRY], diaSuspensao: DIAS_ATE_SUSPENDER, versaoId: null, desde: null }

export function lerDias(s: string | null | undefined): number[] | null {
  if (!s) return null
  const d = s.split(',').map((x) => Number(x.trim()))
  return d.every((n) => Number.isInteger(n) && n > 0) ? d : null
}

/** a régua de UMA fatura: a que ela copiou na emissão; fatura antiga (sem cópia) = o padrão */
export function reguaDaFatura(f: { diasRetry: string | null; diaSuspensao: number | null }): { diasRetry: number[]; diaSuspensao: number } {
  return { diasRetry: lerDias(f.diasRetry) ?? [...DIAS_DO_RETRY], diaSuspensao: f.diaSuspensao ?? DIAS_ATE_SUSPENDER }
}

export async function lerReguaVigente(db: Db, agora: Date = new Date()): Promise<ReguaVigente> {
  const v = await (db as PrismaClient).reguaDaCobranca.findFirst({ where: { validFrom: { lte: agora } }, orderBy: { validFrom: 'desc' } })
  if (!v) return REGUA_PADRAO
  return { diasRetry: lerDias(v.diasRetry) ?? [...DIAS_DO_RETRY], diaSuspensao: v.diaSuspensao, versaoId: v.id, desde: v.validFrom.toISOString() }
}

/** a forma que a lei aceita: 1 a 5 retries crescentes entre 1 e 30, suspensão depois do último e até 60 */
export function recusaDaRegua(diasRetry: number[], diaSuspensao: number): string | null {
  if (diasRetry.length < 1 || diasRetry.length > 5) return 'de 1 a 5 dias de retry'
  if (!diasRetry.every((d) => Number.isInteger(d) && d >= 1 && d <= 30)) return 'cada retry entre D+1 e D+30'
  if (!diasRetry.every((d, i) => i === 0 || d > diasRetry[i - 1])) return 'os dias de retry vão em ordem crescente'
  if (!Number.isInteger(diaSuspensao) || diaSuspensao > 60) return 'suspensão até D+60'
  if (diaSuspensao <= diasRetry[diasRetry.length - 1]) return 'a suspensão vem DEPOIS do último retry'
  return null
}

export async function mudarRegua(
  db: PrismaClient, autor: Autor, pedido: { diasRetry: number[]; diaSuspensao: number; motivo?: string | null }, agora: Date = new Date(),
): Promise<Resultado<{ versaoId: string }>> {
  const e = recusaDaRegua(pedido.diasRetry, pedido.diaSuspensao)
  if (e) return { ok: false, status: 400, erro: e }
  return db.$transaction(async (tx) => {
    const antes = await lerReguaVigente(tx, agora)
    if (antes.diasRetry.join(',') === pedido.diasRetry.join(',') && antes.diaSuspensao === pedido.diaSuspensao) {
      return { ok: false as const, status: 400, erro: 'nada mudou — nenhuma versão nova' }
    }
    const v = await tx.reguaDaCobranca.create({ data: { diasRetry: pedido.diasRetry.join(','), diaSuspensao: pedido.diaSuspensao, validFrom: agora, criadoPor: autor.gerenciadorId } })
    const emitidas = await tx.faturaPlataforma.count({ where: { status: { in: ['EMITIDA', 'FALHOU', 'VENCIDA', 'ESTORNADA'] } } })
    await gravarRastro(tx, {
      gerenciadorId: autor.gerenciadorId, acao: ACAO_REGUA, entidade: { tipo: 'ReguaDaCobranca', id: v.id }, origem: autor.origem,
      metadata: {
        quem: autor.nome, vigenteDesde: agora.toISOString(),
        de: { diasRetry: antes.diasRetry, diaSuspensao: antes.diaSuspensao, versao: antes.versaoId },
        para: { diasRetry: pedido.diasRetry, diaSuspensao: pedido.diaSuspensao },
        impacto: { faturasEmAberto: emitidas, alcancadas: 0, regra: 'vale pra fatura emitida DAQUI pra frente' },
        motivo: pedido.motivo?.trim() || null,
      },
    })
    return { ok: true as const, versaoId: v.id }
  })
}
