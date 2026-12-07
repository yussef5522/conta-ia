/**
 * ⭐⭐⭐ R76 — O PAREADOR DE LEI (29/11/2026, lei `docs/conciliacao-referencia.html`).
 *
 * **O buraco que o criou (raio-X de 29/11):** o PIX de 2.500 do banrisul (OFX, 27/11) e a
 * entrada do banco caixa (PDF, chegou 29/11) nunca se encontraram. O pareamento só rodava no
 * import **OFX** — o PDF não rodava NADA — e quando o lado novo chegava depois, o lado velho
 * já tinha passado. *O formato do arquivo decidia se o par existia.*
 *
 * ⭐ A LEI: o par se reconhece pelo **DINHEIRO** — valor ±0,015 · direções opostas · duas contas
 * da casa · D±3. Descrição/CNPJ só AUMENTAM a confiança. E ele roda em TODA chegada de linha
 * (OFX, PDF, manual), olhando pra trás: o lado que chegou depois acha o que já estava lá.
 *
 * ⛔ PAR AUTOMÁTICO SÓ CAMADA 1 (CNPJ/CPF próprio no memo + mesmo dia + valor exato) — o resto
 * vira SUGESTÃO na mesa (⇄). E todo par automático LOGA no audit, com autor "sistema" (a cura do
 * 4.400, que casou às 21:53 sem deixar rastro). A gravação do par é a MESMA porta do botão do
 * `/parear` (`applyTransferCandidate`) — R87: a casca muda, a porta não.
 */
import type { PrismaClient } from '@prisma/client'
import { prisma as prismaPadrao } from '@/lib/db'
import { applyTransferCandidate } from '@/lib/conciliation/active-transfer-detector'
import { classifyTransferPair as classificarCamada } from './unified-transfer-engine'
import { scorePair, CENT_TOLERANCE, MAX_DELTA_DAYS } from './score-pair'
import { loadOwnEntityRefs } from './load-own-entity-refs'
import { loadIgnoredKeys, pairKey } from './suggestion-events'
import { normalizeAccountKind } from '@/lib/accounts/kind'

/** a linha do jeito que o pareador enxerga — só dinheiro, conta, dia */
export interface LinhaDoPar {
  id: string
  bankAccountId: string
  /** conta cadastrada da empresa (a "casa") — fora dela não há par de lei */
  contaDaCasa: boolean
  type: 'DEBIT' | 'CREDIT' | string
  amount: number
  /** dia de negócio AAAA-MM-DD */
  dia: string
  description: string
  /** dia em que a linha CHEGOU no sistema (createdAt) — o "chegou N dias depois" */
  chegouEm?: string
}

const diaIdx = (dia: string) => Math.round(Date.parse(`${dia}T00:00:00Z`) / 86_400_000)
export const diaDe = (d: Date) => d.toISOString().slice(0, 10)

/** ⭐ R76 — o par é lei do DINHEIRO. Texto nenhum entra aqui. */
export function parDeLei(a: LinhaDoPar, b: LinhaDoPar): boolean {
  if (a.id === b.id) return false
  if (a.bankAccountId === b.bankAccountId) return false
  if (!a.contaDaCasa || !b.contaDaCasa) return false
  const opostas = (a.type === 'DEBIT' && b.type === 'CREDIT') || (a.type === 'CREDIT' && b.type === 'DEBIT')
  if (!opostas) return false
  if (Math.abs(Math.abs(a.amount) - Math.abs(b.amount)) > CENT_TOLERANCE) return false
  return Math.abs(diaIdx(a.dia) - diaIdx(b.dia)) <= MAX_DELTA_DAYS
}

/** quantos dias depois do próprio dia a linha chegou (0 = chegou no dia) */
export function diasDeAtraso(l: LinhaDoPar): number {
  if (!l.chegouEm) return 0
  return Math.max(0, diaIdx(l.chegouEm) - diaIdx(l.dia))
}

export interface ParSugerido {
  debitoId: string
  creditoId: string
  confianca: number
  /** os selos da mesa (R82) — por que o sistema acha que é par */
  evidencias: string[]
  /** "chegou 2 dias depois — retroativo ✓" quando um lado chegou atrasado */
  retroativo: string | null
  camada1: boolean
}

type Refs = Awaited<ReturnType<typeof loadOwnEntityRefs>>

export const ALERTA_CNPJ_DE_TERCEIRO = 'CNPJ de terceiro no texto ⚠'
export const ALERTA_BOLETO_X_PIX = 'BOLETO × PIX ⚠'
/** quanto cada alerta derruba da confiança (R129) — o par segue sugerido, mas nunca com cara de certo */
export const PESO_DO_ALERTA = 0.25

const cnpjsDoTexto = (t: string): string[] =>
  [...t.replace(/(\d)[.\/-](?=\d)/g, '$1').matchAll(/(?<!\d)(\d{14})(?!\d)/g)].map((m) => m[1])

/**
 * ⭐⭐ R129 (v12, 07/12/2026) — O TEXTO PESA CONTRA O PAR. ⛔ O caso real: −129,89 "PAGAMENTO BOLETO"
 * (Banrisul) × +129,90 "RECEBIMENTO PIX-CX … <CNPJ de terceiro> …" (Sicredi) — o par de lei casava
 * (valor ±1 centavo, D+1) e o texto, que gritava "não é você", só podia AUMENTAR a confiança.
 * ⚠️ O `parDeLei` continua só dinheiro (R76): o texto não proíbe o par, ele ACENDE o alerta e derruba
 * a confiança — a decisão é do dono, na porta "⊘ não são par".
 */
export function sinaisContraOPar(
  debito: string, credito: string, refs: { cnpj: string | null },
): string[] {
  const alertas: string[] = []
  const proprio = (refs.cnpj ?? '').replace(/\D/g, '')
  if ([...cnpjsDoTexto(debito), ...cnpjsDoTexto(credito)].some((c) => c !== proprio)) alertas.push(ALERTA_CNPJ_DE_TERCEIRO)
  const D = debito.toUpperCase(), C = credito.toUpperCase()
  if ((/\bBOLETO\b/.test(D) && /\bPIX\b/.test(C)) || (/\bPIX\b/.test(D) && /\bBOLETO\b/.test(C))) alertas.push(ALERTA_BOLETO_X_PIX)
  return alertas
}

/**
 * ⭐ ACHA OS PARES (puro) — guloso 1:1, melhor confiança primeiro, depois o dia mais colado.
 * ⛔ Par que o dono já disse "não é" (`ignorados`) nunca volta.
 */
export function acharPares(linhas: readonly LinhaDoPar[], refs: Refs, ignorados: ReadonlySet<string> = new Set()): ParSugerido[] {
  const debitos = linhas.filter((l) => l.type === 'DEBIT')
  const creditos = linhas.filter((l) => l.type === 'CREDIT')
  const cands: Array<ParSugerido & { delta: number }> = []
  for (const d of debitos) {
    for (const c of creditos) {
      if (!parDeLei(d, c)) continue
      if (ignorados.has(pairKey(d.id, c.id))) continue
      const dd = new Date(`${d.dia}T12:00:00Z`)
      const dc = new Date(`${c.dia}T12:00:00Z`)
      const s = scorePair(
        { description: d.description, amount: Math.abs(d.amount), type: 'DEBIT', date: dd },
        { description: c.description, amount: Math.abs(c.amount), type: 'CREDIT', date: dc },
        refs,
      )
      const camada = classificarCamada(
        { id: d.id, bankAccountId: d.bankAccountId, date: dd, type: 'DEBIT', amount: Math.abs(d.amount), description: d.description },
        { id: c.id, bankAccountId: c.bankAccountId, date: dc, type: 'CREDIT', amount: Math.abs(c.amount), description: c.description },
        { refs, matchOwnerName: true },
      )
      const delta = Math.abs(diaIdx(d.dia) - diaIdx(c.dia))
      const evid = [
        Math.abs(Math.abs(d.amount) - Math.abs(c.amount)) <= 0.005 ? 'valor exato ✓' : 'valor ±1 centavo ✓',
        delta === 0 ? 'mesmo dia ✓' : `D±${delta} ✓`,
        'direções opostas ✓',
        'duas contas tuas ✓',
      ]
      if (camada?.signals.ownEntity) evid.push('CNPJ da casa no texto ✓')
      // ⭐⭐ R129 — e o texto agora também pesa CONTRA (cada alerta derruba PESO_DO_ALERTA)
      const alertas = sinaisContraOPar(d.description, c.description, refs)
      evid.push(...alertas)
      const atraso = Math.max(diasDeAtraso(d), diasDeAtraso(c))
      const base = Math.max(0.7, Math.round(s.confidence * 100) / 100)
      cands.push({
        debitoId: d.id, creditoId: c.id,
        // ⚠️ sem sinal de texto nenhum o par de lei vale 0,70; o alerta o derruba (nunca abaixo de 0,2)
        confianca: alertas.length ? Math.max(0.2, Math.round((base - PESO_DO_ALERTA * alertas.length) * 100) / 100) : base,
        evidencias: evid,
        retroativo: atraso > 0 ? `chegou ${atraso} dia${atraso === 1 ? '' : 's'} depois — retroativo ✓` : null,
        // ⛔ par com alerta NUNCA é automático, nem na camada 1
        camada1: camada?.layer === 'DETERMINISTIC' && alertas.length === 0,
        delta,
      })
    }
  }
  cands.sort((a, b) => (b.confianca - a.confianca) || (a.delta - b.delta))
  const usados = new Set<string>()
  const out: ParSugerido[] = []
  for (const c of cands) {
    if (usados.has(c.debitoId) || usados.has(c.creditoId)) continue
    usados.add(c.debitoId); usados.add(c.creditoId)
    const { delta: _d, ...par } = c
    void _d
    out.push(par)
  }
  return out
}

/** o universo do par: linhas EFETIVAS órfãs (sem par, sem vínculo, não ignoradas) da casa */
const WHERE_ORFA = {
  lifecycle: 'EFFECTED',
  transferGroupId: null,
  type: { in: ['DEBIT', 'CREDIT'] },
  origin: { in: ['OFX', 'PDF', 'MANUAL'] },
  ignoredAt: null,
  reconciledWithId: null,
  reconciledFrom: { none: {} },
  isCardPayment: false,
  loanInstallmentPayments: { none: {} },
  investmentContribution: { is: null },
  loanInstallmentPaid: { is: null },
} as const

export async function lerLinhasDoPar(
  db: PrismaClient, companyId: string, janela: { de: string; ate: string }, ids?: readonly string[],
): Promise<LinhaDoPar[]> {
  const contas = await db.bankAccount.findMany({ where: { companyId }, select: { id: true, accountKind: true } })
  const daCasa = new Set(contas.filter((c) => normalizeAccountKind(c.accountKind) === 'PJ').map((c) => c.id))
  const rows = await db.transaction.findMany({
    where: {
      ...WHERE_ORFA,
      bankAccountId: { in: contas.map((c) => c.id) },
      ...(ids ? { id: { in: [...ids] } } : { date: { gte: new Date(`${janela.de}T00:00:00Z`), lte: new Date(`${janela.ate}T23:59:59.999Z`) } }),
    } as never,
    select: { id: true, bankAccountId: true, type: true, amount: true, date: true, description: true, createdAt: true },
  })
  return rows.map((r) => ({
    id: r.id, bankAccountId: r.bankAccountId!, contaDaCasa: daCasa.has(r.bankAccountId!),
    type: r.type, amount: r.amount, dia: diaDe(r.date), description: r.description ?? '',
    chegouEm: diaDe(r.createdAt),
  }))
}

const somaDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

/** ⭐ a gravação do par — UMA porta (a do botão do /parear) + o rastro, sempre */
export async function aplicarParComRastro(
  db: PrismaClient,
  args: { companyId: string; debitoId: string; creditoId: string; confianca: number; autor: { id: string | null; nome: string; email: string }; gesto: 'PAR_AUTOMATICO' | 'PAREAR_TRANSFERENCIA'; origem: string; camada?: string },
): Promise<string> {
  const [d, c] = await Promise.all([
    db.transaction.findUniqueOrThrow({ where: { id: args.debitoId }, select: { id: true, type: true, amount: true, date: true, paymentDate: true, description: true, bankAccountId: true } }),
    db.transaction.findUniqueOrThrow({ where: { id: args.creditoId }, select: { id: true, type: true, amount: true, date: true, paymentDate: true, description: true, bankAccountId: true } }),
  ])
  const { transferGroupId } = await applyTransferCandidate({
    debit: d as never, credit: c as never, confidence: args.confianca, matchType: 'WITHIN_3DAYS', daysApart: 0,
  } as never)
  // ⛔ o rastro é por LINHA (é por ela que o dono pergunta "o que houve com esta?") — as duas
  for (const [id, par] of [[d.id, c.id], [c.id, d.id]] as const) {
    await db.auditLog.create({
      data: {
        companyId: args.companyId, userId: args.autor.id, userName: args.autor.nome, userEmail: args.autor.email,
        action: 'UPDATE', entityType: 'Transaction', entityId: id,
        metadata: JSON.stringify({ gesto: args.gesto, efeito: 'transferência entre contas casada', par, transferGroupId, confianca: args.confianca, ...(args.camada ? { camada: args.camada } : {}), origem: args.origem }),
      },
    }).catch(() => {})
  }
  return transferGroupId
}

export const AUTOR_SISTEMA = { id: null, nome: 'sistema', email: 'sistema@contaia.com.br' } as const

/**
 * ⭐⭐ RODA NA CHEGADA — chamado pelo import OFX, pelo import PDF e pelo lançamento manual.
 * Olha D±3 em volta de cada linha nova. Casa sozinho SÓ a camada 1 (com rastro); o resto fica
 * como sugestão, que a mesa calcula na leitura (`sugestoesDePar`).
 * ⚠️ Fail-soft é do CHAMADOR (o import não pode cair por causa do par).
 */
export async function parearNaChegada(
  companyId: string, idsNovos: readonly string[], origem: 'OFX' | 'PDF' | 'MANUAL', db: PrismaClient = prismaPadrao,
): Promise<{ automaticos: number; sugeridos: number }> {
  if (!idsNovos.length) return { automaticos: 0, sugeridos: 0 }
  const novas = await lerLinhasDoPar(db, companyId, { de: '', ate: '' }, idsNovos)
  if (!novas.length) return { automaticos: 0, sugeridos: 0 }
  const dias = novas.map((n) => n.dia).sort()
  const janela = { de: somaDias(dias[0], -MAX_DELTA_DAYS), ate: somaDias(dias[dias.length - 1], MAX_DELTA_DAYS) }
  const [universo, refs, ignorados] = await Promise.all([
    lerLinhasDoPar(db, companyId, janela),
    loadOwnEntityRefs(db as never, companyId),
    loadIgnoredKeys(db as never, companyId),
  ])
  const novosSet = new Set(idsNovos)
  const pares = acharPares(universo, refs, ignorados).filter((p) => novosSet.has(p.debitoId) || novosSet.has(p.creditoId))
  let automaticos = 0
  for (const p of pares) {
    if (!p.camada1) continue
    await aplicarParComRastro(db, {
      companyId, debitoId: p.debitoId, creditoId: p.creditoId, confianca: 0.99,
      autor: AUTOR_SISTEMA, gesto: 'PAR_AUTOMATICO', origem: `chegada ${origem}`, camada: '1',
    })
    // ⭐ a linha que o dono marcou "aguarda o par" sai da espera (o que o auto-par do OFX já fazia)
    await db.transaction.updateMany({
      where: { id: { in: [p.debitoId, p.creditoId] } },
      data: { pendingTransfer: false, pendingTransferDirection: null, pendingTransferSince: null },
    })
    automaticos++
  }
  return { automaticos, sugeridos: pares.length - automaticos }
}

/** ⭐ as sugestões da mesa (⇄) — lidas na hora, nunca gravadas */
export async function sugestoesDePar(
  db: PrismaClient, companyId: string, janela: { de: string; ate: string },
): Promise<ParSugerido[]> {
  const [universo, refs, ignorados] = await Promise.all([
    lerLinhasDoPar(db, companyId, { de: somaDias(janela.de, -MAX_DELTA_DAYS), ate: somaDias(janela.ate, MAX_DELTA_DAYS) }),
    loadOwnEntityRefs(db as never, companyId),
    loadIgnoredKeys(db as never, companyId),
  ])
  return acharPares(universo, refs, ignorados)
}
