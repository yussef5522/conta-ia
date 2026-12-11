/**
 * ⭐⭐⭐ A LISTA DA LEI v5 (R96–R98, 30/11/2026 15h16 — `docs/contas-referencia.html`).
 *
 * R96 — o filtro mora na mesa da tabela: as ABAS (Todas · Vencidas · Hoje · A vencer · Pagas no mês)
 *       contam pela MESMA régua dos cartões (`medidasDoTempo` do servidor), e o "A vencer 7d" de hoje
 *       vive como ATALHO do período — pela MESMA porta da visão antiga (`SAVED_VIEWS`).
 * R97 — um clique abre tudo na mesma tela: os 4 grupos empilhados VENCIDAS → VENCE HOJE → A VENCER →
 *       PAGAS; cada grupo se carrega por ROLAGEM CONTÍNUA (a paginação "1/12" morreu); a ordem DENTRO
 *       do grupo serve ao dono (vencidas = maior atraso; hoje/a vencer = mais próximas; pagas = MAIS
 *       RECENTES).
 * R98 — a linha da lei vale pra toda linha: `linhaDaLei` é o modelo ÚNICO de qualquer linha, em
 *       qualquer grupo (favorecido não duplica na descrição, "⚠ sem banco" uma vez só, paga mostra
 *       pagamento + conta de saída, paga sem conta oferece "declarar").
 *
 * ⛔ Só CASCA: nada aqui grava. Pagar segue na porta única (`pagar.ts`); declarar conta segue no
 * `set_account` do lote (`declararContaDeSaida`).
 */
import { meioDaLinha, type MeioNaLinha } from './meio'
import type { EscopoDaLista, StatusDaConta } from './escopo'
import { statusDaConta, diasAteVencer, ehRecorteDasPagas } from './escopo'
import { getSavedView } from './saved-views'
import { origemDaConta } from './pele-das-contas'
import { chaveDoDiaEmBrasilia, diaEmBrasilia } from '@/lib/datas/relogio-de-brasilia'

export type Grupo = StatusDaConta // 'VENCIDA' | 'VENCE_HOJE' | 'A_PAGAR' | 'PAGA'

/** ⭐ R97 — a ordem dos grupos É esta, sempre (pagas por último) */
export const ORDEM_DOS_GRUPOS: readonly Grupo[] = ['VENCIDA', 'VENCE_HOJE', 'A_PAGAR', 'PAGA'] as const

export type Aba = 'TODAS' | Grupo
export const ABAS: ReadonlyArray<{ id: Aba; rotulo: string }> = [
  { id: 'TODAS', rotulo: 'Todas' },
  { id: 'VENCIDA', rotulo: 'Vencidas' },
  { id: 'VENCE_HOJE', rotulo: 'Hoje' },
  { id: 'A_PAGAR', rotulo: 'A vencer' },
  { id: 'PAGA', rotulo: 'Pagas no mês' },
]

/** a aba a partir do recorte do filtro (o recorte das pagas — conciliadas/sem vínculo — é a aba PAGA) */
export function abaDoEscopo(escopo: EscopoDaLista | undefined): Aba {
  if (!escopo) return 'TODAS'
  if (ehRecorteDasPagas(escopo)) return 'PAGA'
  return escopo
}

/** ⭐ R97 — "Todas" = os 4 grupos na ordem; a aba de um estado = só aquele grupo */
export function gruposDaAba(aba: Aba): Grupo[] {
  return aba === 'TODAS' ? [...ORDEM_DOS_GRUPOS] : [aba]
}

/**
 * ⭐ R97 — a ordem DENTRO do grupo. ⚠️ `createdAt desc` é só o desempate estável (página N+1 não
 * repete nem pula linha no carregamento contínuo).
 */
export function ordemDoGrupo(grupo: EscopoDaLista): Array<Record<string, unknown>> {
  if (grupo === 'PAGA' || ehRecorteDasPagas(grupo)) {
    return [{ paymentDate: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }]
  }
  // vencidas: dueDate mais ANTIGO = maior atraso primeiro · hoje/a vencer: mais próximas primeiro
  // (a sem vencimento vai pro fim — ela não tem data pra estar perto)
  return [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }, { id: 'asc' }]
}

/**
 * ⭐ O status do filtro dentro de cada grupo. Os 3 grupos em aberto já SÃO pendentes por
 * construção (`whereDoStatus`). No grupo PAGAS, o "Pendentes" de padrão NÃO pode apagar o grupo
 * (a lei: "Todas" = os 4 grupos, pagas por último) — ali ele vira "sem recorte".
 */
export function statusNoGrupo(grupo: Grupo, status: string | undefined): string | undefined {
  if (!status || status === 'TODOS') return undefined
  if (grupo === 'PAGA' && status === 'PENDING') return undefined
  return status
}

/**
 * ⭐ PORTA ÚNICA dos params de um grupo — a lista (linhas) e o "selecionar todas do filtro" (ids)
 * pedem o MESMO conjunto por aqui; duas montagens divergiriam no primeiro ajuste.
 */
export function paramsDoGrupo(base: URLSearchParams, g: Grupo, status: string | undefined, recorteDasPagas?: EscopoDaLista): URLSearchParams {
  const qs = new URLSearchParams(base)
  qs.set('escopo', g === 'PAGA' && recorteDasPagas ? recorteDasPagas : g)
  const st = statusNoGrupo(g, status)
  if (st) qs.set('status', st)
  else qs.delete('status')
  return qs
}

export interface MedidaDaAba { contagem: number; total: number }

/** ⭐ R96 — a conta de cada aba vem da RÉGUA DA TELA (as mesmas medidas dos cartões do hero) */
export function contagemDasAbas(
  medidas: Partial<Record<'VENCIDA' | 'VENCE_HOJE' | 'A_PAGAR', MedidaDaAba>>,
  pagas: MedidaDaAba,
): Record<Aba, number | null> {
  return {
    TODAS: null, // a lei: "Todas" sem número — o total do filtro mora à direita da barra
    VENCIDA: medidas.VENCIDA?.contagem ?? 0,
    VENCE_HOJE: medidas.VENCE_HOJE?.contagem ?? 0,
    A_PAGAR: medidas.A_PAGAR?.contagem ?? 0,
    PAGA: pagas.contagem,
  }
}

/**
 * ⭐ R95 — ordenar por TODA coluna da linha da lei, no SERVIDOR (o grupo inteiro, não a página).
 * O cabeçalho clicado vence a ordem da lei; clicar de novo inverte; a ordem da lei volta no "×".
 */
export const COLUNAS_DA_LEI = ['estado', 'vence', 'favorecido', 'pagamento', 'categoria', 'conta', 'valor'] as const
export type ColunaDaLei = (typeof COLUNAS_DA_LEI)[number]
export function ordemDaColuna(c: ColunaDaLei, dir: 'asc' | 'desc'): Array<Record<string, unknown>> {
  const fim = [{ createdAt: 'desc' }, { id: 'asc' }]
  const nulo = { sort: dir, nulls: 'last' }
  switch (c) {
    case 'estado': return [{ status: dir }, { dueDate: nulo }, ...fim]
    case 'vence': return [{ dueDate: nulo }, ...fim]
    case 'favorecido': return [{ supplier: { razaoSocial: dir } }, { employee: { nome: dir } }, { description: dir }, ...fim]
    case 'pagamento': return [{ paymentDate: nulo }, ...fim]
    case 'categoria': return [{ category: { name: dir } }, ...fim]
    case 'conta': return [{ bankAccount: { name: dir } }, ...fim]
    case 'valor': return [{ amount: dir }, ...fim]
  }
}

export type Atalho = 'hoje' | '7d' | 'mes'

/**
 * ⭐ R96 — os atalhos do período. ⛔ O "7d" É a visão antiga "A vencer 7d" — mesma porta
 * (`SAVED_VIEWS`), nunca uma segunda conta de "7 dias". Dia do BRASIL (R92).
 */
export function periodoDoAtalho(a: Atalho, now: Date = new Date()): { dataDe: string; dataAte: string } {
  if (a === '7d') {
    const f = getSavedView('a-vencer-7d').buildFilters(now)
    return { dataDe: f.dataDe, dataAte: f.dataAte }
  }
  const hoje = diaEmBrasilia(now)
  if (a === 'hoje') return { dataDe: hoje, dataAte: hoje }
  const [y, m] = hoje.split('-').map(Number)
  const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { dataDe: `${hoje.slice(0, 7)}-01`, dataAte: `${hoje.slice(0, 7)}-${String(ultimo).padStart(2, '0')}` }
}

/** ⭐ R97 — carregamento contínuo: tamanho do lote e "ainda tem?" */
export const LOTE_DA_ROLAGEM = 100
export function aindaTem(carregadas: number, total: number): boolean {
  return carregadas < total
}

// ─────────────────────────────────────────── a linha da lei (R98)

export interface LinhaFonte {
  id: string
  description: string
  amount: number
  dueDate: string | null
  paymentDate: string | null
  status: string
  notes?: string | null
  origin?: string | null
  recurringScheduleId?: string | null
  reconciledWithId?: string | null
  category: { id: string; name: string } | null
  supplier: { razaoSocial: string; nomeFantasia: string | null } | null
  employee: { nome: string } | null
  bankAccount: { id: string; name: string; accountType?: string | null } | null
  notaOrigem?: { nNF: string | null; href: string } | null
  /** ⭐ R159 — o meio planejado (null = sem meio) */
  meioPlanejado?: string | null
  /** ⭐ R161 — a porta rápida: nº da nota, as irmãs do rateio, a parcela, a conta PREVISTA e a nota anexada */
  numeroNota?: string | null
  grupoDaNota?: string | null
  installmentNumber?: number | null
  installmentTotal?: number | null
  contaPrevista?: { id: string; name: string } | null
  notaAnexo?: { href: string } | null
}

export type ContaDeSaida =
  | { tipo: 'conta'; nome: string; confere: boolean }
  /** ⭐ R161 ④ — aberta com a conta PREVISTA declarada: mostra de onde vai sair, sem ✓ (nada saiu ainda) */
  | { tipo: 'prevista'; nome: string }
  | { tipo: 'sem-banco' }

export interface LinhaDaLei {
  id: string
  estado: Grupo
  pill: string
  vence: string | null // dd/mm
  atrasoDias: number | null // só nas vencidas
  favorecido: string
  descricao: string | null // null quando só repetiria o favorecido
  chips: Array<{ tipo: 'NF' | 'MANUAL' | 'FOLHA' | 'REPETE' | 'NOTA' | 'PARCELA'; texto: string; href?: string }>
  /** ⭐ R161 ⑬ — as irmãs do rateio se agrupam na mesa por esta chave */
  grupoDaNota: string | null
  pagamento: string | null // dd/mm
  categoria: string | null // null = "dar nome"
  contaDeSaida: ContaDeSaida
  /** quantas vezes o aviso "⚠ sem banco" aparece na linha — a lei: no máximo 1 */
  avisosSemBanco: 0 | 1
  /** paga sem conta de saída: o botão âmbar "declarar conta de saída" */
  declarar: boolean
  valor: string // "− 259,92" (aberta) | "105,00" (paga)
  valorNum: number
  /** ⭐ R156 — a paga é UMA de três (a mesma régua do `whereDoStatus` dos recortes); null = aberta */
  pagaComo: ComoFoiPaga | null
  /** ⭐ R159 — o meio da linha: planejado, ou o FATO (paga no caixa = dinheiro ✓, derivado na leitura) */
  meio: MeioNaLinha
}

export type ComoFoiPaga = 'CONCILIADA' | 'NO_CAIXA' | 'AGUARDANDO'
/**
 * ⭐ R156 — a tríade NA LINHA, pela mesma régua dos recortes (`pedacoDoRecorte` em escopo.ts): vínculo com o
 * extrato → CONCILIADA; conta de saída CASH → NO CAIXA (nunca terá extrato, não é pendência); o resto →
 * AGUARDANDO EXTRATO (a única pendência real). O guard prende as duas réguas juntas.
 */
export function comoFoiPaga(r: { reconciledWithId?: string | null; bankAccount: { accountType?: string | null } | null }): ComoFoiPaga {
  if (r.reconciledWithId) return 'CONCILIADA'
  if (r.bankAccount?.accountType === 'CASH') return 'NO_CAIXA'
  return 'AGUARDANDO'
}
export const PILL_DA_PAGA: Record<ComoFoiPaga, string> = { CONCILIADA: 'CONCILIADA ✓', NO_CAIXA: 'NO CAIXA ✓', AGUARDANDO: 'AGUARD. EXTRATO ⚠' }

const PILL: Record<Grupo, string> = { VENCIDA: 'VENCIDA', VENCE_HOJE: 'VENCE HOJE', A_PAGAR: 'A VENCER', PAGA: 'PAGA' }

const ddmm = (iso: string | null): string | null => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : null)
const brl = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/**
 * ⭐ R98 — a descrição SÓ aparece quando acrescenta algo. O favorecido sai de dentro dela; se
 * sobra só separador, ela some (o "CASPER ALIMENTOS / CASPER ALIMENTOS" duplicado morre).
 */
export function descricaoQueAcrescenta(favorecido: string, descricao: string): string | null {
  const d = descricao.trim()
  if (!d) return null
  const nf = norm(favorecido), nd = norm(d)
  if (!nd || nd === nf || nf.includes(nd)) return null
  if (nf && nd.includes(nf)) {
    // tira o favorecido POR PALAVRA (sem ligar pra acento/caixa/pontuação) e os separadores das pontas
    const alvo = nf.split(' ')
    const palavras = d.split(/\s+/)
    const chaves = palavras.map((p) => norm(p))
    for (let i = 0; i < palavras.length; i++) {
      let k = 0, j = i
      const usadas: number[] = []
      while (j < palavras.length && k < alvo.length) {
        const c = chaves[j]
        if (!c) { j++; continue }
        const partes = c.split(' ')
        if (partes.every((p, x) => p === alvo[k + x])) { usadas.push(j); k += partes.length; j++ } else break
      }
      if (k === alvo.length && usadas.length) {
        const resto = palavras.filter((_, x) => x < usadas[0] || x > usadas[usadas.length - 1]).join(' ')
          .replace(/^[\s\-—–:·|/,.]+|[\s\-—–:·|/,.]+$/g, '').trim()
        // o favorecido pode vir REPETIDO ("CASPER - CASPER") → tira de novo até sobrar só o que acrescenta
        return resto ? descricaoQueAcrescenta(favorecido, resto) : null
      }
    }
  }
  return d
}

export function favorecidoDe(r: Pick<LinhaFonte, 'supplier' | 'employee' | 'description'>): string {
  return r.supplier?.nomeFantasia ?? r.supplier?.razaoSocial ?? r.employee?.nome ?? r.description
}

export function linhaDaLei(r: LinhaFonte, now: Date = new Date()): LinhaDaLei {
  const estado = statusDaConta({ paymentDate: r.paymentDate, status: r.status, dueDate: r.dueDate } as never, now)
  const temFavorecido = !!(r.supplier || r.employee)
  const favorecido = favorecidoDe(r)
  const descricao = temFavorecido ? descricaoQueAcrescenta(favorecido, r.description) : null
  const o = origemDaConta(r)
  const chips: LinhaDaLei['chips'] = []
  if (o === 'NF') chips.push({ tipo: 'NF', texto: r.notaOrigem?.nNF ? `NF ${r.notaOrigem.nNF} ✓` : 'NF ✓', href: r.notaOrigem?.href })
  else if (o === 'FOLHA') chips.push({ tipo: 'FOLHA', texto: 'FOLHA · LOTE' })
  else if (o === 'REPETE') chips.push({ tipo: 'REPETE', texto: 'REPETE' })
  else chips.push({ tipo: 'MANUAL', texto: 'MANUAL' })
  // ⭐ R161 ⑥ ⑪ — a nota da conta: anexada abre (📎); só o número, chip de fato
  if (r.notaAnexo) chips.push({ tipo: 'NOTA', texto: r.numeroNota ? `📎 nº ${r.numeroNota}` : '📎 nota', href: r.notaAnexo.href })
  else if (r.numeroNota && o !== 'NF') chips.push({ tipo: 'NOTA', texto: `nº ${r.numeroNota}` })
  if (r.installmentNumber && r.installmentTotal) chips.push({ tipo: 'PARCELA', texto: `${r.installmentNumber}/${r.installmentTotal}` })
  const paga = estado === 'PAGA'
  const dias = estado === 'VENCIDA' ? diasAteVencer(r.dueDate, now) : null
  const contaDeSaida: ContaDeSaida = r.bankAccount
    ? { tipo: 'conta', nome: r.bankAccount.name, confere: paga }
    : !paga && r.contaPrevista ? { tipo: 'prevista', nome: r.contaPrevista.name }
    : { tipo: 'sem-banco' }
  return {
    id: r.id,
    estado,
    pill: paga ? PILL_DA_PAGA[comoFoiPaga(r)] : PILL[estado],
    pagaComo: paga ? comoFoiPaga(r) : null,
    meio: meioDaLinha(r),
    vence: ddmm(r.dueDate),
    atrasoDias: dias === null ? null : Math.max(1, -dias),
    favorecido,
    descricao,
    chips,
    grupoDaNota: r.grupoDaNota ?? null,
    pagamento: paga ? ddmm(r.paymentDate) : null,
    categoria: r.category?.name ?? null,
    contaDeSaida,
    avisosSemBanco: contaDeSaida.tipo === 'sem-banco' ? 1 : 0,
    declarar: paga && !r.bankAccount,
    valor: paga ? brl(r.amount) : `− ${brl(r.amount)}`,
    valorNum: r.amount,
  }
}

/** ⭐ o corpo do "declarar conta de saída" da LINHA — o MESMO gesto do lote (porta `set_account`) */
export function corpoDoDeclarar(contaId: string, bankAccountId: string) {
  return { action: 'set_account' as const, transactionIds: [contaId], bankAccountId }
}

// ─────────────────────────────────────────── o placar (faixa de grupo)

const DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const MESES = ['JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO']

export interface Placar { nome: string; sub: string; icone: string }

/** ⭐ o placar: nome forte + período visível (a data é do Brasil) */
export interface TriadeDasPagas { conciliadas: number; noCaixa: number; aguardando: number }
/**
 * ⭐ o placar: nome forte + período visível (a data é do Brasil).
 * ⭐ R156 — o PAGAS diz a TRÍADE: banco N ✓ · caixa N ✓ · aguardando extrato N (⚠ só quando > 0).
 * ⛔ PELE v1.1③ — zero prosa no placar ("maior atraso primeiro" e cia. saíram; a ordem mora no ⓘ).
 */
export function placarDoGrupo(g: Grupo, now: Date, extra?: { mes?: string; triade?: TriadeDasPagas }): Placar {
  const hoje = chaveDoDiaEmBrasilia(now)
  const dia = (d: Date) => `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`
  const ontem = new Date(hoje.getTime() - 86_400_000)
  const amanha = new Date(hoje.getTime() + 86_400_000)
  if (g === 'VENCIDA') return { nome: 'VENCIDAS', sub: `até ${dia(ontem)}`, icone: '!' }
  if (g === 'VENCE_HOJE') return { nome: 'VENCE HOJE', sub: `${DIAS_SEMANA[hoje.getUTCDay()]} · ${dia(hoje)}`, icone: '◷' }
  if (g === 'A_PAGAR') return { nome: 'A VENCER', sub: `a partir de ${dia(amanha)}`, icone: '▤' }
  const mes = extra?.mes ?? diaEmBrasilia(now).slice(0, 7)
  const nomeMes = MESES[Number(mes.slice(5, 7)) - 1] ?? mes
  return { nome: `PAGAS · ${nomeMes}`, sub: extra?.triade ? textoDaTriade(extra.triade) : '', icone: '✓' }
}

/** ⭐ R156 — a frase da tríade, UMA porta (card PAGAS e grupo da mesa dizem o mesmo) */
export function textoDaTriade(t: TriadeDasPagas, curto = false): string {
  return `banco ${t.conciliadas} ✓ · caixa ${t.noCaixa} ✓ · ${curto ? 'aguard.' : 'aguardando extrato'} ${t.aguardando}${t.aguardando > 0 ? ' ⚠' : ''}`
}

/** ⭐ R97 — os grupos lembram aberto/fechado (por navegador); padrão: todos abertos */
export const CHAVE_DOS_GRUPOS = 'contas-v5-grupos-fechados'
export function lerFechados(bruto: string | null): Set<Grupo> {
  try {
    const a = JSON.parse(bruto ?? '[]')
    return new Set((Array.isArray(a) ? a : []).filter((g): g is Grupo => (ORDEM_DOS_GRUPOS as readonly string[]).includes(g)))
  } catch {
    return new Set()
  }
}
