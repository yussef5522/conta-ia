// ⭐⭐ R138 — A CENTRAL DE COBRANÇA, a leitura (Sprint Admin v2, 08/12/2026; lei docs/admin-referencia.html v2, SALA 5).
// Os 7 órgãos, TODOS do banco real (decisão do dono 08/12: nada de cenário de amostra em prod):
//   ① placar (cada número é um FILTRO da lista) · ② recebido por mês (6) · ③ por que falha · ④ sucesso por tentativa ·
//   ⑤ próximos 7 dias · ⑥ a lista (risco primeiro) · ⑦ a fita (os marcos de cada fatura).
// Mês = mês do BRASIL; "a receber" é por vencimento (o dia do cliente); "recebido" é por data do pagamento.
import type { PrismaClient } from '@prisma/client'
import { diaBR, diaBaseDaFatura, instanteDoDia, somarDiasAoDia, venceuHaDias, valorDaFatura, type Ciclo } from './regua'
import { reguaDaFatura } from './regua-do-dono'
import { rotuloDaRecusa } from './recusas'

const r2 = (n: number) => Math.round(n * 100) / 100
const num = (d: { toString(): string } | null) => (d === null ? 0 : r2(Number(d.toString())))
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

export type Chip = 'receber' | 'pagas' | 'retry' | 'suspensas' | 'recuperadas'
export type Tom = 'ver' | 'amb' | 'ros' | 'ind' | 'gry' | 'rox'

export interface EventoDaFita { tipo: string; marco: string; origem: string; em: Date; detalhe: Record<string, unknown> | null; motivo: { rotulo: string; tipo: string } | null }
export interface LinhaDaCentral {
  id: string; companyId: string; empresa: string; planId: string; ciclo: string; mesDoCiclo: string
  vencimento: Date; forma: string; cartao: string | null; valor: number; precoBase: number; desconto: number; descontoDescricao: string | null
  status: string; estado: { texto: string; tom: Tom; detalhe: string | null }
  emRisco: boolean; chips: Chip[]; tentativas: number; diasRetry: number[]; diaSuspensao: number
  proxima: Date | null; retryPausado: boolean; recusa: { rotulo: string; tipo: string } | null
  pagaOrigem: string | null; pagaPor: string | null; pagaEm: Date | null; gatewayPaymentId: string | null
  avisos: { banner: boolean; sininho: boolean; telaDoSuspenso: boolean }
  podeCobrarAgora: boolean; aberta: boolean
  fita: EventoDaFita[]
}
export interface Central {
  mes: string
  placar: Record<Chip, { n: number; valor: number }> & { taxa: { pct: number | null; recuperadas: number; falhas: number } }
  recebidoPorMes: Array<{ mes: string; valor: number }>
  porQueFalha: Array<{ chave: string; rotulo: string; tipo: string; n: number }>
  sucessoPorTentativa: Array<{ tentativa: number; n: number }>
  proximos7: { dias: Array<{ dia: string; rotulo: string; empresa: string; valor: number; prevista: boolean }>; total: number; n: number }
  linhas: LinhaDaCentral[]
  foraDoMapa: string[]
}

const TIPOS_DE_FALHA = new Set(['FALHOU', 'RETRY_TENTADO'])

function json(s: string | null): Record<string, unknown> | null {
  if (!s) return null
  try {
    const d = JSON.parse(s) as Record<string, unknown>
    for (const k of Object.keys(d)) if (/token|senha|secret|chave/i.test(k)) delete d[k]
    return d
  } catch { return null }
}

function diaCurto(d: string): string {
  const [, m, dd] = d.split('-')
  return `${dd}/${m}`
}

export async function lerCentral(db: PrismaClient, agora: Date): Promise<Central> {
  const hoje = diaBR(agora)
  const mesAtual = hoje.slice(0, 7)
  const faturas = await db.faturaPlataforma.findMany({ orderBy: { vencimento: 'desc' }, take: 500, include: { eventos: { orderBy: { em: 'asc' } } } })
  const ids = [...new Set(faturas.map((f) => f.companyId))]
  const [empresas, subs] = await Promise.all([
    db.company.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, suspensaPor: true, suspensaEm: true } }),
    db.subscription.findMany({ where: { companyId: { not: null } }, select: { id: true, companyId: true, status: true, planId: true, precoContratado: true, cicloContratado: true, formaDeCobranca: true, currentPeriodEnd: true, cartaoToken: true, cartaoInvalidoEm: true, cartaoUltimos4: true, cartaoBandeira: true, descontoTipo: true, descontoValor: true, descontoAte: true, mesesGratisAte: true } }),
  ])
  const nomeDe = new Map(empresas.map((e) => [e.id, e.name]))
  const subDe = new Map(subs.map((s) => [s.id, s]))

  const linhas: LinhaDaCentral[] = faturas.map((f) => {
    const sub = subDe.get(f.subscriptionId)
    const regua = reguaDaFatura(f)
    const base = diaBaseDaFatura(f)
    const aberta = ['EMITIDA', 'FALHOU', 'VENCIDA', 'ESTORNADA', 'AGENDADA'].includes(f.status)
    const suspensa = !!f.suspendeuEm && aberta
    const falhou = f.eventos.some((e) => TIPOS_DE_FALHA.has(e.tipo))
    const emRetry = f.status === 'FALHOU' && !f.recusaDefinitiva && !!f.proximaTentativaEm && !suspensa
    const recusa = rotuloDaRecusa(f.ultimaRecusa)
    const proxima = f.proximaTentativaEm
    let estado: LinhaDaCentral['estado']
    if (f.status === 'PAGA') estado = { texto: 'PAGA ✓', tom: 'ver', detalhe: f.tentativas > 0 ? `na ${f.tentativas + 1}ª tentativa` : null }
    else if (f.status === 'CORTESIA') estado = { texto: 'CORTESIA', tom: 'rox', detalhe: f.descontoDescricao }
    else if (suspensa) estado = { texto: `SUSPENSA · D+${venceuHaDias(base, hoje)}`, tom: 'ros', detalhe: recusa ? `"${recusa.rotulo}" ${recusa.tipo === 'DEFINITIVA' ? 'definitiva' : 'passageira'}` : null }
    else if (f.status === 'ESTORNADA') estado = { texto: 'ESTORNADA', tom: 'ros', detalhe: `reaberta ${diaCurto(base)} · régua correndo` }
    else if (f.status === 'FALHOU' && f.recusaDefinitiva) estado = { texto: 'RECUSA DEFINITIVA — sem retry', tom: 'ros', detalhe: recusa ? `"${recusa.rotulo}" · pedido de cartão novo` : null }
    else if (emRetry) estado = { texto: `${f.retryPausado ? '‖ PAUSADA · ' : ''}EM RETRY · ${f.tentativas} de ${regua.diasRetry.length}`, tom: 'amb', detalhe: `${recusa ? `"${recusa.rotulo}" · ` : ''}próxima ${diaCurto(diaBR(proxima!))}` }
    else if (f.status === 'FALHOU') estado = { texto: 'RETRIES ESGOTADOS', tom: 'ros', detalhe: `suspende D+${regua.diaSuspensao}` }
    else if (f.status === 'VENCIDA') estado = { texto: `VENCIDA · há ${venceuHaDias(base, hoje)}d`, tom: 'amb', detalhe: `suspende D+${regua.diaSuspensao}` }
    else if (f.status === 'AGENDADA') estado = { texto: 'AGENDADA', tom: 'gry', detalhe: 'esperando o gateway' }
    else estado = { texto: `ABERTA — vence ${diaCurto(base)}`, tom: 'ind', detalhe: null }
    const ultimoLembrete = [...f.eventos].reverse().find((e) => e.tipo === 'LEMBRETE')
    if (!estado.detalhe && ultimoLembrete) estado.detalhe = `lembrete ${ultimoLembrete.marco.split('@')[0]} enviado ✓`
    const chips: Chip[] = []
    if (diaBR(f.vencimento).startsWith(mesAtual) && f.status !== 'CANCELADA') chips.push('receber')
    if (f.status === 'PAGA' && diaBR(f.pagaEm ?? f.vencimento).startsWith(mesAtual)) chips.push('pagas')
    if (emRetry) chips.push('retry')
    if (suspensa) chips.push('suspensas')
    if (f.status === 'PAGA' && falhou && diaBR(f.pagaEm ?? f.vencimento).startsWith(mesAtual)) chips.push('recuperadas')
    const comToken = !!sub?.cartaoToken && !sub.cartaoInvalidoEm
    return {
      id: f.id, companyId: f.companyId, empresa: nomeDe.get(f.companyId) ?? '(empresa excluída)', planId: f.planId, ciclo: f.ciclo,
      mesDoCiclo: MES[Number(diaBR(f.periodoInicio).slice(5, 7)) - 1], vencimento: f.vencimento, forma: f.formaDeCobranca,
      cartao: f.formaDeCobranca === 'CREDIT_CARD' && sub?.cartaoUltimos4 ? `·••• ${sub.cartaoUltimos4}` : null,
      valor: num(f.valor), precoBase: num(f.precoBase), desconto: num(f.desconto), descontoDescricao: f.descontoDescricao,
      status: f.status, estado, emRisco: aberta && (f.status === 'FALHOU' || f.status === 'VENCIDA' || f.status === 'ESTORNADA' || suspensa),
      chips, tentativas: f.tentativas, diasRetry: regua.diasRetry, diaSuspensao: regua.diaSuspensao, proxima, retryPausado: f.retryPausado,
      recusa, pagaOrigem: f.pagaOrigem, pagaPor: f.pagaPor, pagaEm: f.pagaEm, gatewayPaymentId: f.gatewayPaymentId,
      avisos: {
        banner: f.eventos.some((e) => e.tipo === 'AVISO' && json(e.detalhe)?.banner === true),
        sininho: f.eventos.some((e) => e.tipo === 'LEMBRETE' || (e.tipo === 'AVISO' && json(e.detalhe)?.sininho === true)),
        telaDoSuspenso: suspensa,
      },
      podeCobrarAgora: f.formaDeCobranca === 'CREDIT_CARD' && comToken && !!f.gatewayPaymentId && ['EMITIDA', 'FALHOU', 'VENCIDA'].includes(f.status),
      aberta: aberta && f.status !== 'AGENDADA',
      fita: f.eventos.map((e) => {
        const d = json(e.detalhe)
        return { tipo: e.tipo, marco: e.marco, origem: e.origem, em: e.em, detalhe: d, motivo: typeof d?.motivo === 'string' ? rotuloDaRecusa(d.motivo as string) : null }
      }),
    }
  })

  // ⑥ risco primeiro (o maior dinheiro em risco no topo), o resto pelo vencimento mais novo
  linhas.sort((a, b) => (a.emRisco === b.emRisco ? (a.emRisco ? b.valor - a.valor : b.vencimento.getTime() - a.vencimento.getTime()) : a.emRisco ? -1 : 1))

  // ① placar
  const soma = (c: Chip) => { const l = linhas.filter((x) => x.chips.includes(c)); return { n: l.length, valor: r2(l.reduce((s, x) => s + x.valor, 0)) } }
  const placar = { receber: soma('receber'), pagas: soma('pagas'), retry: soma('retry'), suspensas: soma('suspensas'), recuperadas: soma('recuperadas') }
  const falhas = placar.recuperadas.n + placar.retry.n + placar.suspensas.n // a régua da lei: recuperadas ÷ (recuperadas + em retry + suspensas)

  // ② recebido por mês (6, pela data do pagamento; cortesia não é dinheiro)
  const meses: string[] = []
  for (let i = 5; i >= 0; i--) {
    const [a, m] = mesAtual.split('-').map(Number)
    const t = a * 12 + (m - 1) - i
    meses.push(`${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`)
  }
  const recebidoPorMes = meses.map((m) => ({
    mes: `${MES[Number(m.slice(5)) - 1]}${m === mesAtual ? '·' : ''}`,
    valor: r2(faturas.filter((f) => f.status === 'PAGA' && f.pagaEm && diaBR(f.pagaEm).startsWith(m)).reduce((s, f) => s + num(f.valor), 0)),
  }))

  // ③ por que falha (as tentativas recusadas do mês, por motivo do mapa)
  const motivos = new Map<string, { chave: string; rotulo: string; tipo: string; n: number }>()
  const foraDoMapa = new Set<string>()
  for (const f of faturas) for (const e of f.eventos) {
    if (!TIPOS_DE_FALHA.has(e.tipo) || !diaBR(e.em).startsWith(mesAtual)) continue
    const d = json(e.detalhe)
    const chave = typeof d?.motivo === 'string' ? d.motivo : 'FORA_DO_MAPA'
    if (d?.foraDoMapa && typeof d.codigo === 'string') foraDoMapa.add(d.codigo)
    const r = rotuloDaRecusa(chave) ?? { rotulo: chave, tipo: 'PASSAGEIRA' }
    const m = motivos.get(chave) ?? { chave, rotulo: r.rotulo, tipo: r.tipo, n: 0 }
    m.n++
    motivos.set(chave, m)
  }

  // ④ sucesso por tentativa: em qual retry o dinheiro voltou (pago com origem RETRY no mês; tentativas = retries antes do sucesso)
  const sucesso = [1, 2, 3].map((t) => ({
    tentativa: t,
    n: faturas.filter((f) => f.status === 'PAGA' && f.pagaOrigem === 'RETRY' && f.tentativas === t && f.pagaEm && diaBR(f.pagaEm).startsWith(mesAtual)).length,
  }))

  // ⑤ próximos 7 dias: faturas que vencem + ciclos que ainda vão nascer (previstos, "~")
  const fim = somarDiasAoDia(hoje, 7)
  const dias: Central['proximos7']['dias'] = []
  for (const f of faturas) {
    const v = diaBR(f.vencimento)
    if (v >= hoje && v <= fim && ['AGENDADA', 'EMITIDA'].includes(f.status)) dias.push({ dia: v, rotulo: '', empresa: nomeDe.get(f.companyId) ?? '—', valor: num(f.valor), prevista: false })
  }
  const jaTem = new Set(faturas.map((f) => `${f.companyId}|${f.periodoInicio.toISOString()}`))
  for (const s of subs) {
    if (!s.currentPeriodEnd || !s.precoContratado || !s.cicloContratado || !s.formaDeCobranca || !['ACTIVE', 'PAST_DUE'].includes(s.status)) continue
    const v = diaBR(s.currentPeriodEnd)
    if (v < hoje || v > fim || jaTem.has(`${s.companyId}|${s.currentPeriodEnd.toISOString()}`)) continue
    const val = valorDaFatura(num(s.precoContratado), s.cicloContratado as Ciclo, { descontoTipo: s.descontoTipo, descontoValor: s.descontoValor ? num(s.descontoValor) : null, descontoAte: s.descontoAte, mesesGratisAte: s.mesesGratisAte }, s.currentPeriodEnd)
    if (val.valor > 0) dias.push({ dia: v, rotulo: '', empresa: (await db.company.findUnique({ where: { id: s.companyId! }, select: { name: true } }))?.name ?? '—', valor: val.valor, prevista: true })
  }
  dias.sort((a, b) => a.dia.localeCompare(b.dia))
  for (const d of dias) d.rotulo = `${SEMANA[instanteDoDia(d.dia).getUTCDay()]} ${diaCurto(d.dia)}`

  return {
    mes: `${MES[Number(mesAtual.slice(5)) - 1]}/${mesAtual.slice(0, 4)}`,
    placar: { ...placar, taxa: { pct: falhas === 0 ? null : Math.round((100 * placar.recuperadas.n) / falhas), recuperadas: placar.recuperadas.n, falhas } },
    recebidoPorMes,
    porQueFalha: [...motivos.values()].sort((a, b) => b.n - a.n),
    sucessoPorTentativa: sucesso,
    proximos7: { dias, total: r2(dias.reduce((s, d) => s + d.valor, 0)), n: dias.length },
    linhas,
    foraDoMapa: [...foraDoMapa],
  }
}
