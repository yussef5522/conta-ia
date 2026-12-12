/**
 * ⭐⭐⭐ R167 — A CONFERÊNCIA AO CENTAVO: "BATEU NO BANCO?" (lei `docs/vendas-referencia-v2.html`, 12/12/2026).
 *
 * ESPERADO = vendeu (PDV, por meio) − taxa vigente do contrato · CAIU = o que o extrato atribuiu ao
 * mesmo LOTE · DIFERENÇA = caiu − esperado (aritmética de números reais, nada mais).
 *
 * O LOTE é o do banco, não o do calendário: as linhas EXTRATO_INFERIDO já carregam a competência pelo
 * PRAZO do perfil (cartão D+1, PIX do fim de semana cai na segunda como bloco sex→dom). Linhas do mesmo
 * meio que se SOBREPÕEM formam um lote só (ex.: o PIX da Stone da sexta + o bloco Sicredi sex→dom —
 * os 6 pares do dossiê): conferir um sem o outro acusaria diferença que não existe.
 *
 * Os 3 estados (R167 ③):
 *   OK        — R$ 0,00 ✓ verde
 *   A_MENOS   — "entrou a menos −R$ X →" vermelho, clicável, abre as transações do lote
 *   AMBAR     — a conferência ainda NÃO pode fechar, com o MOTIVO nomeado e a porta de cura inline
 * ⛔ SÓ FATOS: sem taxa cadastrada a conferência é no BRUTO e o motivo DIZ que a diferença inclui as taxas.
 */
import { feriadosNacionaisAnos } from './feriados-nacionais'
import { isDiaUtil } from './dias-uteis'
import { taxasVigentesEm, type VersaoDasTaxas } from './taxas-do-contrato'

export type MeioConferido = 'PIX' | 'CARTAO' | 'DINHEIRO'
export const MEIOS_CONFERIDOS: readonly MeioConferido[] = ['CARTAO', 'PIX', 'DINHEIRO']

export interface TxDoLote { id: string; dia: string; conta: string; valor: number }
export interface LinhaDoExtratoNoLote { ini: string; fim: string; meio: string; valor: number; txs: TxDoLote[] }
export interface RegraDoMeio { meio: string; contaId: string; conta: string; diasUteisAtraso: number; recebeSabDom: boolean }

export type EstadoDaConferencia = 'OK' | 'A_MENOS' | 'AMBAR'
export interface Porta { rotulo: string; href: string }

export interface LoteConferido {
  meio: MeioConferido
  ini: string
  fim: string
  /** os dias de venda do lote (com PDV) */
  dias: string[]
  vendeu: number
  /** taxa efetiva do lote (média ponderada pelo PDV); `null` = sem taxa cadastrada → bruto */
  taxaPct: number | null
  bruto: boolean
  esperado: number
  caiu: number
  dif: number
  estado: EstadoDaConferencia
  motivo: string | null
  porta: Porta | null
  txs: TxDoLote[]
}

export interface EntradaDaConferencia {
  companyId: string
  /** o vendido do PDV por dia e meio (só dias cuja fonte é o PDV) */
  pdvPorDia: ReadonlyMap<string, Readonly<Record<string, number>>>
  linhas: readonly LinhaDoExtratoNoLote[]
  taxas: readonly VersaoDasTaxas[]
  /** cartão por dia, em centavos, separado pela própria Suit (`lancamento` do pagamento) */
  cartaoPorTipo: ReadonlyMap<string, { creditoCent: number; debitoCent: number }>
  regras: readonly RegraDoMeio[]
  /** último dia de extrato importado, por conta */
  extratoAtePorConta: ReadonlyMap<string, string>
  hoje: string
}

const cent = (v: number) => Math.round(v * 100)
const real = (c: number) => c / 100
const DIA_MS = 86_400_000
const dt = (s: string) => new Date(`${s}T00:00:00.000Z`)
const str = (d: Date) => d.toISOString().slice(0, 10)
const mais = (s: string, n: number) => str(new Date(dt(s).getTime() + n * DIA_MS))
const ddmm = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`

/** quando a venda do dia `d` CHEGA no banco pela regra (dias úteis de atraso; sem sáb/dom → próximo útil) */
export function diaDeChegada(d: string, r: Pick<RegraDoMeio, 'diasUteisAtraso' | 'recebeSabDom'>, feriados: Set<string>): string {
  let x = dt(d)
  const util = (y: Date) => (r.recebeSabDom ? !feriados.has(str(y)) : isDiaUtil(y, feriados))
  for (let n = r.diasUteisAtraso; n > 0;) {
    x = new Date(x.getTime() + DIA_MS)
    if (util(x)) n--
  }
  while (!util(x)) x = new Date(x.getTime() + DIA_MS)
  return str(x)
}

/** a taxa de um dia/meio (cartão: ponderada por débito × crédito da Suit); `null` = sem taxa → bruto */
function taxaDoDia(e: EntradaDaConferencia, d: string, meio: MeioConferido): { pct: number | null; semSeparacao: boolean } {
  // ⭐ dinheiro não passa por maquininha nem banco: 0 % é FATO, não default (o mock da lei: "0 %")
  if (meio === 'DINHEIRO') return { pct: 0, semSeparacao: false }
  const v = taxasVigentesEm(e.taxas, d)
  if (!v) return { pct: null, semSeparacao: false }
  if (meio === 'PIX') return { pct: v.pixPct, semSeparacao: false }
  const { debitoPct: db, creditoPct: cr } = v
  if (db == null && cr == null) return { pct: null, semSeparacao: false }
  if (db != null && cr != null && db !== cr) {
    const sep = e.cartaoPorTipo.get(d)
    const tot = sep ? sep.creditoCent + sep.debitoCent : 0
    // ⛔ o PDV não separou débito × crédito neste dia: escolher uma das duas seria inventar
    if (!sep || tot === 0) return { pct: null, semSeparacao: true }
    return { pct: (sep.creditoCent * cr + sep.debitoCent * db) / tot, semSeparacao: false }
  }
  return { pct: db ?? cr, semSeparacao: false }
}

/** PURA — monta os lotes conferidos de todos os meios */
export function conferirAoCentavo(e: EntradaDaConferencia): LoteConferido[] {
  const anos = new Set<number>()
  for (const d of e.pdvPorDia.keys()) { anos.add(Number(d.slice(0, 4))); anos.add(Number(d.slice(0, 4)) + 1) }
  const feriados = feriadosNacionaisAnos([...anos])
  const out: LoteConferido[] = []

  for (const meio of MEIOS_CONFERIDOS) {
    // 1. os componentes de linhas que se sobrepõem (o lote do banco)
    const doMeio = e.linhas.filter((l) => l.meio === meio).map((l) => ({ ...l })).sort((a, b) => a.ini.localeCompare(b.ini) || a.fim.localeCompare(b.fim))
    const grupos: { ini: string; fim: string; linhas: LinhaDoExtratoNoLote[] }[] = []
    for (const l of doMeio) {
      const g = grupos[grupos.length - 1]
      if (g && l.ini <= g.fim) { g.linhas.push(l); if (l.fim > g.fim) g.fim = l.fim } else grupos.push({ ini: l.ini, fim: l.fim, linhas: [l] })
    }
    // 2. cada dia de venda do PDV vai pro lote que o cobre; o dia que nenhum cobre é um lote vazio (nada caiu ainda)
    const diasDoMeio = [...e.pdvPorDia].filter(([, pm]) => (pm[meio] ?? 0) > 0).map(([d]) => d).sort()
    const lotes = new Map<string, { ini: string; fim: string; dias: string[]; linhas: LinhaDoExtratoNoLote[] }>()
    for (const d of diasDoMeio) {
      const g = grupos.find((x) => d >= x.ini && d <= x.fim)
      const chave = g ? `${g.ini}|${g.fim}` : `${d}|${d}`
      const lote = lotes.get(chave) ?? { ini: g?.ini ?? d, fim: g?.fim ?? d, dias: [], linhas: g?.linhas ?? [] }
      lote.dias.push(d)
      lotes.set(chave, lote)
    }
    const regrasDoMeio = e.regras.filter((r) => r.meio === meio)

    for (const lote of lotes.values()) {
      let vendeuC = 0
      let esperadoC = 0
      let semTaxa = false
      let semSeparacao = false
      for (const d of lote.dias) {
        const v = cent(e.pdvPorDia.get(d)?.[meio] ?? 0)
        const t = taxaDoDia(e, d, meio)
        vendeuC += v
        if (t.pct == null) { semTaxa = true; esperadoC += v; if (t.semSeparacao) semSeparacao = true } else { esperadoC += v - Math.round((v * t.pct) / 100) }
      }
      const caiuC = lote.linhas.reduce((s, l) => s + cent(l.valor), 0)
      const difC = caiuC - esperadoC
      const txs = lote.linhas.flatMap((l) => l.txs).sort((a, b) => a.dia.localeCompare(b.dia))
      const bruto = semTaxa
      const taxaPct = bruto ? null : vendeuC === 0 ? 0 : ((vendeuC - esperadoC) / vendeuC) * 100

      // 3. o estado, com o motivo nomeado (a ordem é a da cura: primeiro o que falta, depois o que sobra)
      let estado: EstadoDaConferencia = 'OK'
      let motivo: string | null = null
      let porta: Porta | null = null
      const diasSemPdv: string[] = []
      for (let d = lote.ini; d <= lote.fim; d = mais(d, 1)) if (!e.pdvPorDia.has(d) && d < e.hoje) diasSemPdv.push(d)
      // a chegada esperada do último dia do lote, por conta do meio; a conta cujo extrato não chegou lá é a que falta
      const falta = regrasDoMeio
        .map((r) => ({ r, chega: diaDeChegada(lote.fim, r, feriados) }))
        .filter(({ r, chega }) => (e.extratoAtePorConta.get(r.contaId) ?? '') < chega)
      if (difC !== 0) {
        if (falta.length > 0 && difC < 0) {
          estado = 'AMBAR'
          const f = falta[0]
          motivo = `extrato ${f.r.conta} ${f.chega.slice(5, 7) === lote.fim.slice(5, 7) ? `de ${ddmm(f.chega)}` : `até ${ddmm(f.chega)}`} falta`
          porta = { rotulo: 'importar →', href: `/empresas/${e.companyId}/contas/${f.r.contaId}` }
        } else if (meio === 'DINHEIRO' && difC < 0) {
          estado = 'AMBAR'
          motivo = 'no caixa'
          const cofre = regrasDoMeio[0]
          porta = { rotulo: 'registrar depósito →', href: cofre ? `/empresas/${e.companyId}/contas/${cofre.contaId}` : `/empresas/${e.companyId}/contas` }
        } else if (diasSemPdv.length > 0) {
          estado = 'AMBAR'
          motivo = `${diasSemPdv.length} dia(s) do lote sem PDV`
          porta = { rotulo: 'importar vendas →', href: `/empresas/${e.companyId}/estoque/vendas` }
        } else if (semSeparacao) {
          estado = 'AMBAR'
          motivo = 'o PDV não separou débito × crédito — conferido no bruto'
        } else if (difC > 0) {
          estado = 'AMBAR'
          // o lote do banco junta vendas de dias que o PDV pôs em outro lote (ex.: cartão D+1 pagando 2 dias num crédito)
          const chegadas = new Set(txs.map((t) => t.dia))
          const juntos = new Set<string>()
          for (const r of regrasDoMeio) {
            for (let d = mais(lote.ini, -7); d <= lote.fim; d = mais(d, 1)) if (chegadas.has(diaDeChegada(d, r, feriados))) juntos.add(d)
          }
          const atraso = Math.max(0, ...regrasDoMeio.map((r) => r.diasUteisAtraso))
          motivo = juntos.size >= 2 ? `lote D+${atraso} junta ${juntos.size} dias` : 'entrou a mais no lote'
        } else {
          estado = 'A_MENOS'
          motivo = bruto ? 'inclui as taxas (sem taxa cadastrada)' : null
        }
      }
      out.push({
        meio, ini: lote.ini, fim: lote.fim, dias: lote.dias,
        vendeu: real(vendeuC), taxaPct: taxaPct == null ? null : Math.round(taxaPct * 100) / 100, bruto,
        esperado: real(esperadoC), caiu: real(caiuC), dif: real(difC), estado, motivo, porta, txs,
      })
    }
  }
  return out.sort((a, b) => b.ini.localeCompare(a.ini) || MEIOS_CONFERIDOS.indexOf(a.meio) - MEIOS_CONFERIDOS.indexOf(b.meio))
}
