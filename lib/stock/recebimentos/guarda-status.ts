// ⭐⭐ R178 ④ — A GUARDA DE STATUS (lei docs/recebimentos-referencia-v3.html)
//
// Todo gesto que MUDA uma nota da fila (confirmar, recusar, adiar, arquivar) pergunta aqui
// primeiro. Nota CONFIRMADA ou ARQUIVADA (ou recusada/histórica) → 409 e NADA muda.
// Morre o POST-fantasma: um segundo envio da mesma tela (aba velha, duplo clique, retry do
// navegador) não toca nota que já saiu da fila.
//
// ⚠️ Esta checagem é a da PORTA (resposta clara antes de qualquer trabalho). A trava que não
// falha mora DENTRO da transação de cada gesto: troca de status condicional
// (`updateMany where status = 'AGUARDANDO_MERCADORIA'`, count tem que ser 1).
import type { PrismaClient, Prisma } from '@prisma/client'
import { naoSeRecebe, type NaoSeRecebe } from './nao-se-recebe'

type Db = PrismaClient | Prisma.TransactionClient
const ddmmBR = (d: Date) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }).format(d)

export class StatusDaNotaError extends Error {
  constructor(message: string, readonly http: 404 | 409 | 422 = 409) {
    super(message)
    this.name = 'StatusDaNotaError'
  }
}

const FRASE: Record<string, string> = {
  CONFIRMADA: 'Esta nota já foi recebida — nada foi alterado.',
  ARQUIVADA: 'Esta nota está arquivada — desarquive antes de mexer nela. Nada foi alterado.',
  HISTORICA: 'Esta nota é anterior à data de corte e não está na fila — nada foi alterado.',
}

/** Lança `StatusDaNotaError` (404/409) se a nota não está NA FILA agora. Devolve o básico dela. */
export async function exigirNotaNaFila(db: Db, companyId: string, nfeId: string): Promise<{ id: string; chave: string }> {
  const nfe = await db.stockNfe.findFirst({ where: { id: nfeId, companyId }, select: { id: true, chave: true, status: true, cSitNFe: true } })
  if (!nfe) throw new StatusDaNotaError('Nota não encontrada nesta empresa.', 404)
  if (nfe.status !== 'AGUARDANDO_MERCADORIA') {
    throw new StatusDaNotaError(FRASE[nfe.status] ?? 'Esta nota não está na fila — nada foi alterado.', 409)
  }
  // cinto: recusa ativa sem arquivamento (legado de antes da migração das 34)
  const recusa = await db.stockNfeRecusa.findFirst({ where: { companyId, nfeId, reabertaEm: null }, select: { id: true } })
  if (recusa) throw new StatusDaNotaError('Esta nota foi recusada — reabra antes de mexer nela. Nada foi alterado.', 409)
  // ⭐ A4 (22/12) + B2 (23/12) — nota que NÃO SE RECEBE (a régua única), nem por aba velha, nem desarquivada
  const r = await naoSeRecebe(db, companyId, { chave: nfe.chave, cSitNFe: nfe.cSitNFe })
  if (r) throw new StatusDaNotaError(fraseDoNaoSeRecebe(r), 409)
  return { id: nfe.id, chave: nfe.chave }
}

/** ⭐ a frase do "não se recebe" — UMA dona (a guarda dos gestos e o desarquivar, R238 ②) */
export function fraseDoNaoSeRecebe(r: NaoSeRecebe): string {
  const dia = r.em ? ` · ${ddmmBR(r.em)}` : ''
  return r.motivo === 'CANCELADA_PELO_FORNECEDOR'
    ? `Nota cancelada pelo fornecedor${dia} — não se recebe. Nada foi alterado.`
    : `Nota cancelada ou negada${dia} — não se recebe.`
}

/** Resposta HTTP padrão pras rotas: StatusDaNotaError vira o código dela; o resto, `null`. */
export function respostaDoStatus(e: unknown): { status: number; body: { erro: string; codigo: 'STATUS_DA_NOTA' } } | null {
  if (e instanceof StatusDaNotaError) return { status: e.http, body: { erro: e.message, codigo: 'STATUS_DA_NOTA' } }
  return null
}
