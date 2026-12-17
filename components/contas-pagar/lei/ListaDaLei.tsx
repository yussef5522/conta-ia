'use client'

/**
 * ⭐⭐⭐ A MESA v2 (lei `docs/cap-referencia-v2.html`, R197 ⑥ · R198 · R199 · R204 ②, 16/12/2026).
 *
 * R97 (de pé) — os grupos VENCIDAS → VENCE HOJE → A VENCER → PAGAS; cada um pede à rota com `escopo` + `ordem=lei`
 *   e abre INTEIRO por rolagem contínua (lotes de 100). ⛔ Não existe botão de página.
 * R198 — A LINHA CALMA: ☐ · favorecido (avatar + nome + origem) · vence (data + relativo) · pagamento · categoria ·
 *   conta de saída · valor · gestos. O estado é o FILETE; no máximo 1 pílula e só na paga; ZERO aviso na linha
 *   (célula sem dado é "—" ou o ícone-fantasma que abre o MESMO seletor de hoje); valor sem sinal, rose só na vencida.
 * R199 — A CONTA ABERTA: o clique na linha abre NOTA · RASTRO e os gestos POR EXTENSO no mesmo anel.
 * R204 ② — o menu ⋯ é a peça da família (`MenuDaFamilia`), 8 itens, ícone de traço, zero emoji.
 *
 * ⛔ Só casca: os gestos sobem pra página, que grava pelas portas de sempre. Nada aqui grava sozinho.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fetchJson } from '@/lib/http/fetch-json'
import { fetchComTimeout } from '@/lib/http/fetch-com-timeout'
import {
  LOTE_DA_ROLAGEM, aindaTem, linhaDaLei, placarDoGrupo, paramsDoGrupo,
  type Grupo, type LinhaDaLei as Linha, type LinhaFonte, type ColunaDaLei, type TriadeDasPagas,
} from '@/lib/contas-pagar/lista-da-lei'
import { origemDaConta } from '@/lib/contas-pagar/pele-das-contas'
import { CLASSE_DO_GRUPO, PILULA_DA_PAGA, iniciais, origemCurta, quandoDaLinha, tomDoAvatar, valorCalmo } from '@/lib/contas-pagar/linha-calma'
import { diaEmBrasilia } from '@/lib/datas/relogio-de-brasilia'
import type { EscopoDaLista } from '@/lib/contas-pagar/escopo'
import type { SelecaoDoFiltro } from '@/lib/contas-pagar/selecao-do-filtro'
import type { AtoDaHistoria } from '@/lib/contas-pagar/historia'
import type { PayableRow } from '@/components/contas-pagar/PayableTable'
import { MEIOS, ROTULO_DO_MEIO, ehMeio, type Meio } from '@/lib/contas-pagar/meio'
import { CategoryCombobox } from '@/components/transacoes/category-combobox'
import { MenuDaFamilia } from '@/components/familia/menu-da-familia'
import {
  IcBanco, IcBusca, IcCheck, IcChevB, IcDesmarcar, IcDuplicar, IcEditar, IcEtiqueta, IcExcluir, IcHistorico, IcOrdenar,
  IcPontos, IcRepetir, IcSeta, IcSemMeio, MEIO_DA_LEI,
} from '@/components/contas-pagar/v2/icones'

const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export interface GestosDaLinha {
  onEdit: (r: PayableRow) => void
  onMarkPaid: (r: PayableRow) => void
  onMarkUnpaid: (r: PayableRow) => void
  onEfetivar: (r: PayableRow) => void
  onAgendarRepeticao: (r: PayableRow) => void
  onDuplicate: (r: PayableRow) => void
  onDelete: (r: PayableRow) => void
  onCategoria: (r: PayableRow, categoryId: string) => Promise<void> | void
  onDeclarar: (r: PayableRow, bankAccountId: string) => Promise<void> | void
  /** ⭐ R159 — o meio inline na coluna PAGAMENTO (grava pela porta `darMeio`) */
  onMeio?: (r: PayableRow, meio: Meio) => Promise<void> | void
}

export interface ListaDaLeiProps extends GestosDaLinha {
  empresaId: string
  grupos: Grupo[]
  /** os params do filtro SEM escopo/status (busca, período, mês, sem categoria…) */
  paramsBase: () => URLSearchParams
  status: string
  /** sob a aba PAGAS, o recorte (conciliadas / sem vínculo) */
  recorteDasPagas?: EscopoDaLista
  coluna: { c: ColunaDaLei; dir: 'asc' | 'desc' } | null
  onColuna: (c: { c: ColunaDaLei; dir: 'asc' | 'desc' } | null) => void
  versao: number
  fechados: Set<Grupo>
  onAlternar: (g: Grupo) => void
  selection: Record<string, boolean>
  onSelection: (s: Record<string, boolean>) => void
  onValores: (pares: Array<{ id: string; amount: number }>) => void
  /** as linhas que chegaram (pra exportar a seleção com o retrato de cada uma) */
  onLinhas: (rows: PayableRow[]) => void
  onTotal: (g: Grupo, t: { n: number; v: number } | null) => void
  /** ⭐ R197 ③ — a tríade das pagas mora no CARTÃO; o grupo diz só nome · N · R$ */
  pagasMeta: { mes: string; triade: TriadeDasPagas }
  /** ⭐ R152 — o número do grupo ANTES da lista chegar é o do cartão (nunca '…') */
  totaisIniciais?: Partial<Record<Grupo, { n: number; v: number }>>
  categorias: Array<{ id: string; name: string; type?: string | null; dreGroup?: string | null; color?: string | null }>
  contas: Array<{ id: string; name: string }>
  /** ⭐ R95 — "selecionar todas do filtro" (a caixa do cabeçalho) */
  selecaoDoFiltro: { estado: 'NENHUMA' | 'PARCIAL' | 'TODAS' | 'CARREGANDO'; marcarTodas: () => void; limpar: () => void }
  /** a conta aberta (R199): o histórico pedido pelo menu abre ela */
  abrirLinha: string | null
  onAbrirLinha: (id: string | null) => void
  /** ⭐ R203 ⑦ — quem só pode ver não enxerga botão de escrita (a trava de verdade segue no servidor) */
  escreve?: boolean
  /** ⭐ R203 ③ — a linha com o foco do teclado (J/K) */
  focoId?: string | null
}

/** R198 ① — as colunas ordenáveis (o "estado" não é coluna: a ordem da lei JÁ É por estado) */
const CABECALHO: Array<{ c: ColunaDaLei; rotulo: string; r?: boolean }> = [
  { c: 'favorecido', rotulo: 'Favorecido' }, { c: 'vence', rotulo: 'Vence' }, { c: 'pagamento', rotulo: 'Pagamento' },
  { c: 'categoria', rotulo: 'Categoria' }, { c: 'conta', rotulo: 'Conta de saída' }, { c: 'valor', rotulo: 'Valor', r: true },
]

/** o tom do cabeçalho do grupo (`.gh.g-*`) */
const TOM_DO_GRUPO: Record<Grupo, string> = { VENCIDA: 'g-ros', VENCE_HOJE: 'g-amb', A_PAGAR: 'g-ind', PAGA: 'g-ver' }
/** a letra do estado (o rastro e outras telas ainda leem por ela) */
export const LETRA_DO_GRUPO: Record<Grupo, 'v' | 'h' | 'a' | 'p'> = { VENCIDA: 'v', VENCE_HOJE: 'h', A_PAGAR: 'a', PAGA: 'p' }

export function ListaDaLei(p: ListaDaLeiProps) {
  const sf = p.selecaoDoFiltro
  const proxima = (c: ColunaDaLei) => {
    const on = p.coluna?.c === c
    p.onColuna(on ? (p.coluna!.dir === 'asc' ? { c, dir: 'desc' } : null) : { c, dir: 'asc' })
  }
  return (
    <div data-lista-da-lei>
      {/* R198 ② — o cabeçalho: a caixa = TODAS do filtro; cada coluna ordena asc → desc → a ordem da lei; diz VENCE */}
      <div className="cth" data-cabecalho-da-lei>
        <button type="button" role="checkbox" className={`ck${sf.estado === 'TODAS' || sf.estado === 'PARCIAL' ? ' on' : ''}`}
          aria-checked={sf.estado === 'TODAS' ? true : sf.estado === 'PARCIAL' ? 'mixed' : false} disabled={sf.estado === 'CARREGANDO'}
          onClick={() => (sf.estado === 'NENHUMA' ? sf.marcarTodas() : sf.limpar())} data-selecionar-todas-do-filtro aria-label="Selecionar todas do filtro" />
        {CABECALHO.map((h) => {
          const on = p.coluna?.c === h.c
          return (
            // R196 ⑤ (v2.1): a porta é <button class="ch"> e a CLASSE carrega o MAIÚSCULO e a esquerda (a do valor, "ch r": direita)
            <button key={h.c} type="button" className={h.r ? 'ch r' : 'ch'} onClick={() => proxima(h.c)} data-ordenar={h.c} aria-sort={on ? (p.coluna!.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
              style={on ? { color: 'var(--rcb-ink)' } : undefined}>
              {h.r && <IcOrdenar />}{h.rotulo}{!h.r && <IcOrdenar />}
            </button>
          )
        })}
        <span />
      </div>
      {p.coluna && (
        <div className="mais num">
          <span>ordenado por {CABECALHO.find((h) => h.c === p.coluna!.c)?.rotulo.toLowerCase() ?? p.coluna.c} · {p.coluna.dir === 'asc' ? 'crescente' : 'decrescente'}</span>
          <button type="button" className="lk" onClick={() => p.onColuna(null)} data-volta-ordem-da-lei>voltar à ordem da lei</button>
        </div>
      )}
      {p.grupos.map((g) => <GrupoDaLei key={g} grupo={g} {...p} />)}
    </div>
  )
}

function GrupoDaLei(p: ListaDaLeiProps & { grupo: Grupo }) {
  const { grupo: g } = p
  const [linhas, setLinhas] = useState<PayableRow[]>([])
  const [total, setTotal] = useState<{ n: number; v: number } | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState(false)
  const pagina = useRef(0)
  const fim = useRef<HTMLDivElement | null>(null)
  const aberto = !p.fechados.has(g)
  const params = useCallback(
    () => paramsDoGrupo(p.paramsBase(), g, p.status, p.recorteDasPagas),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.paramsBase, g, p.status, p.recorteDasPagas],
  )
  const chave = `${params().toString()}|${p.coluna?.c ?? ''}|${p.coluna?.dir ?? ''}|${p.versao}`

  const carregar = useCallback(async (zerar: boolean) => {
    setCarregando(true); setErro(false)
    const n = zerar ? 1 : pagina.current + 1
    const qs = params()
    qs.set('soLinhas', '1'); qs.set('page', String(n)); qs.set('limit', String(LOTE_DA_ROLAGEM))
    if (p.coluna) { qs.set('coluna', p.coluna.c); qs.set('sortDir', p.coluna.dir) } else qs.set('ordem', 'lei')
    const r = await fetchJson<{ items: PayableRow[]; paginacao: { total: number; totalValor: number } }>(`/api/contas-a-pagar?${qs}`)
    setCarregando(false)
    if (!r.ok || !r.data) { setErro(true); return }
    pagina.current = n
    setLinhas((prev) => (zerar ? r.data!.items : [...prev, ...r.data!.items.filter((x) => !prev.some((y) => y.id === x.id))]))
    const t = { n: r.data.paginacao.total, v: r.data.paginacao.totalValor }
    setTotal(t); p.onTotal(g, t)
    p.onValores(r.data.items.map((x) => ({ id: x.id, amount: x.amount })))
    p.onLinhas(r.data.items)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave])

  useEffect(() => { pagina.current = 0; void carregar(true) }, [carregar])
  useEffect(() => () => p.onTotal(g, null), []) // eslint-disable-line react-hooks/exhaustive-deps

  const temMais = total !== null && aindaTem(linhas.length, total.n)
  // ⭐ R97 — rolagem contínua: quando o fim do grupo aparece, o próximo lote chega sozinho
  useEffect(() => {
    if (!aberto || !temMais || carregando || !fim.current || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) void carregar(false) }, { rootMargin: '600px' })
    io.observe(fim.current)
    return () => io.disconnect()
  }, [aberto, temMais, carregando, carregar])

  const placar = placarDoGrupo(g, new Date())
  const tot = total ?? p.totaisIniciais?.[g] ?? { n: 0, v: 0 }
  const marcadasDoGrupo = linhas.filter((l) => p.selection[l.id]).length
  const [marcando, setMarcando] = useState(false)
  async function marcarGrupo() {
    if (marcadasDoGrupo > 0 && total && marcadasDoGrupo >= Math.min(total.n, linhas.length)) {
      const next = { ...p.selection }
      for (const l of linhas) delete next[l.id]
      p.onSelection(next); return
    }
    setMarcando(true)
    const r = await fetchJson<SelecaoDoFiltro>(`/api/contas-a-pagar/ids?${params()}`)
    setMarcando(false)
    if (!r.ok || !r.data) return
    p.onValores(r.data.pares)
    const next = { ...p.selection }
    for (const par of r.data.pares) next[par.id] = true
    p.onSelection(next)
  }
  // ⭐ R197 ③ — o grupo diz NOME · N · R$ · período; a tríade das pagas mora no cartão (cada fato, uma casa)
  const sub = g === 'PAGA' ? '' : placar.sub

  return (
    <section data-grupo={g} id={`grupo-${g}`}>
      <div className={`gh ${TOM_DO_GRUPO[g]} num`} role="button" tabIndex={0} onClick={() => p.onAlternar(g)}
        onKeyDown={(e) => { if (e.key === 'Enter') p.onAlternar(g) }} data-placar={g} data-recolher={g} aria-expanded={aberto}>
        <button type="button" role="checkbox" className={`ck${marcadasDoGrupo ? ' on' : ''}`} aria-checked={marcadasDoGrupo > 0} disabled={marcando}
          onClick={(e) => { e.stopPropagation(); void marcarGrupo() }} aria-label={`Selecionar o grupo ${placar.nome}`} data-marcar-grupo={g} />
        <i className="gd" />
        <span className="gl">{placar.nome}</span>
        <span className="gm" data-contagem-do-grupo={g}>{tot.n} · <span data-total-do-grupo={g}>R$ {fmt(tot.v)}</span>{sub ? ` · ${sub}` : ''}</span>
        <span className="gx" style={aberto ? undefined : { transform: 'rotate(-90deg)' }}><IcChevB s={13} w={2.3} /></span>
      </div>

      {aberto && (
        <>
          {blocosDaNota(linhas).map((b) => (b.irmas.length > 1
            ? <IrmasDaNota key={`nota-${b.chave}`} irmas={b.irmas} {...p} />
            : <LinhaDaLeiView key={b.irmas[0]!.id} row={b.irmas[0]!} {...p} />))}
          {erro && <div className="mais"><span className="w-ros">não consegui ler este grupo</span><button type="button" className="lk" onClick={() => void carregar(linhas.length === 0)}>tentar de novo</button></div>}
          {total && total.n === 0 && !carregando && <div className="mais num" data-grupo-vazio={g}>0 contas · R$ 0,00</div>}
          {temMais && (
            <div ref={fim} className="mais num" data-rolagem-continua={g}>
              <button type="button" className="lk" onClick={() => void carregar(false)} disabled={carregando}>
                {carregando ? 'trazendo as próximas' : `abrir as outras ${total!.n - linhas.length}`}<IcChevB s={12} w={2.3} />
              </button>
            </div>
          )}
          {!temMais && carregando && <div className="mais">lendo</div>}
        </>
      )}
    </section>
  )
}

/**
 * ⭐ R161 ⑬ — as IRMÃS do rateio (uma nota, N contas de categoria) andam JUNTAS na mesa: o bloco nasce na posição
 * da 1ª irmã do lote e expande para as linhas comuns (cada uma segue selecionável, pagável, com o seu histórico).
 * Irmã sozinha no lote (a outra caiu em outro grupo/página) é linha comum — nunca um bloco de 1.
 */
export function blocosDaNota<T extends { id: string; grupoDaNota?: string | null }>(linhas: readonly T[]): Array<{ chave: string; irmas: T[] }> {
  const por = new Map<string, T[]>()
  for (const r of linhas) if (r.grupoDaNota) por.set(r.grupoDaNota, [...(por.get(r.grupoDaNota) ?? []), r])
  const vistos = new Set<string>()
  const out: Array<{ chave: string; irmas: T[] }> = []
  for (const r of linhas) {
    const g = r.grupoDaNota
    if (g && (por.get(g)?.length ?? 0) > 1) {
      if (vistos.has(g)) continue
      vistos.add(g); out.push({ chave: g, irmas: por.get(g)! })
    } else out.push({ chave: r.id, irmas: [r] })
  }
  return out
}

function IrmasDaNota(p: ListaDaLeiProps & { irmas: PayableRow[] }) {
  const [aberto, setAberto] = useState(false)
  const r0 = p.irmas[0]!
  const l0 = linhaDaLei(r0 as unknown as LinhaFonte)
  const total = p.irmas.reduce((s, r) => s + Math.round(r.amount * 100), 0) / 100
  const nota = r0.numeroNota ? `NF ${r0.numeroNota}` : null
  return (
    <div data-irmas-da-nota={r0.grupoDaNota}>
      <div className={`crow ${CLASSE_DO_GRUPO[l0.estado]}`} role="button" tabIndex={0} onClick={() => setAberto((x) => !x)}
        onKeyDown={(e) => { if (e.key === 'Enter') setAberto((x) => !x) }} aria-expanded={aberto}>
        <i className="ck0" />
        <span className="who"><span className={`ava a-${tomDoAvatar(l0.favorecido)}`}>{iniciais(l0.favorecido)}</span>
          <span className="wn"><b>{l0.favorecido}</b><small className="num">{nota && <span className="nf">{nota}</span>}{nota ? ' · ' : ''}<span data-irmas-n={p.irmas.length}>{p.irmas.length} linhas</span></small></span></span>
        <span className="vc num dk"><b>{l0.vence ?? '—'}</b></span>
        <span className="dk trc">—</span><span className="dk trc">—</span><span className="dk trc">—</span>
        <span className="num r val cv" data-irmas-total>{valorCalmo(total)}</span>
        <span className="cac"><span className="gx" style={aberto ? undefined : { transform: 'rotate(-90deg)' }}><IcChevB s={13} w={2.3} /></span></span>
        <span className="mb num">{l0.vence ?? '—'} · {p.irmas.length} linhas</span>
      </div>
      {aberto && p.irmas.map((r) => <LinhaDaLeiView key={r.id} row={r} {...p} />)}
    </div>
  )
}

/** R198 ⑤ — célula sem dado NÃO é aviso, é LUGAR: o ícone-fantasma; o <select> de hoje mora por cima, transparente */
function CelulaDoMeio({ l, r, onMeio, escreve }: { l: Linha; r: PayableRow; onMeio?: ListaDaLeiProps['onMeio']; escreve: boolean }) {
  const m = l.meio.meio
  const d = MEIO_DA_LEI[m ?? 'sem']
  const visual = m
    ? <span className={`pm ${d.cls}`} data-meio={m} data-meio-fato={l.meio.fato || undefined}><d.Ic />{d.rotulo}{l.meio.fato && <IcCheck s={12} w={2.6} />}</span>
    : <span className="vz" data-inv="D-meio" data-meio="sem"><IcSemMeio s={14} /></span>
  // ⛔ o FATO (paga no caixa = dinheiro) não se edita; quem não escreve só vê
  if (l.meio.fato || !onMeio || !escreve) return <span data-meio-da-linha>{visual}</span>
  return (
    <span className="relative inline-flex" data-meio-da-linha onClick={(e) => e.stopPropagation()}>
      {visual}
      <select aria-label="como vamos pagar" value={m ?? ''} data-testid={`row-meio-${r.id}`} data-meio-na-linha={m ?? 'sem'}
        onChange={(e) => { if (ehMeio(e.target.value)) void onMeio(r, e.target.value) }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
        {!m && <option value="">meio</option>}
        {MEIOS.map((x) => <option key={x} value={x}>{ROTULO_DO_MEIO[x]}</option>)}
      </select>
    </span>
  )
}

export function LinhaDaLeiView(p: ListaDaLeiProps & { row: PayableRow }) {
  const r = p.row
  const escreve = p.escreve !== false
  const l = useMemo(() => linhaDaLei(r as unknown as LinhaFonte), [r])
  const hoje = useMemo(() => diaEmBrasilia(new Date()), [])
  const q = useMemo(() => quandoDaLinha(r, l.estado, hoje), [r, l.estado, hoje])
  const o = useMemo(() => origemCurta({ origem: origemDaConta(r), nNF: r.notaOrigem?.nNF, numeroNota: r.numeroNota, description: r.description, installmentNumber: r.installmentNumber, installmentTotal: r.installmentTotal }), [r])
  const aberta = p.abrirLinha === r.id
  const [painel, setPainel] = useState<'categoria' | 'declarar' | null>(null)
  const [menu, setMenu] = useState(false)
  const refMenu = useRef<HTMLDivElement | null>(null)
  const fecharMenu = useCallback(() => setMenu(false), [])
  const [salvando, setSalvando] = useState(false)
  const marcada = !!p.selection[r.id]
  const paga = l.estado === 'PAGA'
  const alternar = () => { const n = { ...p.selection }; if (marcada) delete n[r.id]; else n[r.id] = true; p.onSelection(n) }
  // ⭐ R176 — o catálogo de despesa INTEIRO (a busca, os grupos e o rodapé são do Escolhedor)
  const cats = p.categorias.filter((c) => !c.type || c.type === 'EXPENSE')
  async function escolherCategoria(id: string) { setSalvando(true); try { await p.onCategoria(r, id); setPainel(null) } finally { setSalvando(false) } }
  async function declarar(id: string) { setSalvando(true); try { await p.onDeclarar(r, id); setPainel(null) } finally { setSalvando(false) } }
  const para = (f: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); f() }
  const pede = (x: 'categoria' | 'declarar') => para(() => setPainel(painel === x ? null : x))

  // categoria: o nome · sem ela, o fantasma (na conta aberta, "escolher categoria"); o gesto abre o Escolhedor de hoje
  const categoria = l.categoria
    ? (escreve ? <button type="button" className="cat" onClick={pede('categoria')} data-categoria>{l.categoria}</button> : <span className="cat" data-categoria>{l.categoria}</span>)
    : !escreve ? <span className="trc">—</span>
    : aberta ? <button type="button" className="sel inl" onClick={pede('categoria')} data-inv="D-cat" data-dar-nome><IcEtiqueta s={12} />escolher categoria<IcChevB s={11} w={2.3} /></button>
    : <button type="button" className="vz" onClick={pede('categoria')} data-inv="D-cat0" data-dar-nome aria-label="escolher categoria"><IcEtiqueta /></button>
  // conta de saída: "—" na aberta (só se declara ao pagar); a paga diz a conta ✓; paga sem conta = "declarar conta"
  const cs = l.contaDeSaida
  const conta = cs.tipo === 'conta'
    ? <span className={`sai${paga ? ' ok' : ''}`} data-conta-saida>{cs.nome}{cs.confere ? ' ✓' : ''}</span>
    : cs.tipo === 'prevista' ? <span className="sai" data-conta-saida="prevista">prevista · {cs.nome}</span>
    : l.declarar && escreve ? <button type="button" className="lk" onClick={pede('declarar')} data-declarar-conta={r.id}>declarar conta</button>
    : <span className="trc" data-conta-saida="vazia">—</span>
  const valorRose = l.estado === 'VENCIDA'
  const pilula = paga && l.pagaComo ? PILULA_DA_PAGA[l.pagaComo] : null
  const cls = ['crow', CLASSE_DO_GRUPO[l.estado], aberta ? 'foco aberta' : p.focoId === r.id ? 'foco' : '', marcada ? 'marcada' : '', menu ? 'com-menu' : ''].filter(Boolean).join(' ')
  const relTom = q.tom === 'venc' ? 'w-ros' : q.tom === 'hoje' ? 'w-amb' : ''

  return (
    <div className={cls} data-linha-da-lei={r.id} data-estado={l.estado} onClick={() => p.onAbrirLinha(aberta ? null : r.id)}>
      <button type="button" role="checkbox" className={`ck${marcada ? ' on' : ''}`} aria-checked={marcada} aria-label={`Selecionar ${l.favorecido}`}
        onClick={para(alternar)} data-selecionar={r.id} data-inv="D-ck" />
      <span className="who">
        <span className={`ava a-${tomDoAvatar(l.favorecido)}`} aria-hidden>{iniciais(l.favorecido)}</span>
        <span className="wn"><b data-favorecido>{l.favorecido}</b>
          <small className="num" data-origem>{o.nf && <span className="nf" data-nf>{o.nf}</span>}{o.nf && o.resto ? ' · ' : ''}{o.resto}</small></span>
      </span>
      <span className={`vc num dk${q.tom === 'venc' ? ' r-venc' : q.tom === 'hoje' ? ' r-hoje' : ''}`} data-vence><b>{q.dia ?? '—'}</b>{q.rel && <small>{q.rel}</small>}</span>
      <span className="dk" data-pagamento><CelulaDoMeio l={l} r={r} onMeio={p.onMeio} escreve={escreve} /></span>
      <span className="dk" onClick={(e) => e.stopPropagation()}>{categoria}</span>
      <span className="dk" onClick={(e) => e.stopPropagation()}>{conta}</span>
      <span className={`num r val cv${valorRose ? ' w-ros' : ''}`} data-valor-da-linha>{valorCalmo(l.valorNum)}</span>
      <span className="cac" onClick={(e) => e.stopPropagation()}>
        {pilula && <span className={`pill ${pilula.cls}`} data-pilula={l.pagaComo}><IcCheck s={12} w={2.4} />{pilula.texto}</span>}
        {aberta && !paga && escreve && <button type="button" className="btn go sm" onClick={() => p.onMarkPaid(r)} data-inv="D-paga" data-testid={`row-paga-${r.id}`}><IcCheck s={13} w={2.4} />paga<span className="kbd k-on">↵</span></button>}
        <a className="ib" href={`/conciliacao?conta=${r.id}`} title="procurar no extrato" aria-label={`Procurar no extrato: ${l.favorecido}`} data-testid={`row-procurar-extrato-${r.id}`} data-inv="D-extrato"><IcBusca /></a>
        <button type="button" className={`ib${menu ? ' on' : ''}`} aria-label="Ações da conta" aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu((x) => !x)} data-testid={`row-actions-${r.id}`} data-inv="D-menu"><IcPontos /></button>
      </span>
      <span className="mb num"><span className={relTom}>{q.dia ?? '—'}</span>{q.rel && <> · <span className={relTom}>{q.rel}</span></>}
        {l.meio.meio && <> · <span className={`pm ${MEIO_DA_LEI[l.meio.meio].cls}`}>{MEIO_DA_LEI[l.meio.meio].rotulo}</span></>}
        {o.nf && <> · <span className="nf">{o.nf}</span></>}</span>

      {menu && (
        <MenuDaFamilia ref={refMenu} onFechar={fecharMenu} pararClique testid={`menu-da-conta-${r.id}`}>
          <MenuDaConta r={r} paga={paga} aberta={aberta} escreve={escreve} p={p} fechar={fecharMenu} />
        </MenuDaFamilia>
      )}

      {/* o Escolhedor de hoje (R176) e o "saiu de qual conta?" — inline, no anel da linha */}
      {painel === 'categoria' && (
        <div className="det d2" onClick={(e) => e.stopPropagation()} data-menu-dar-nome={r.id}>
          <div className="dz" style={{ gridColumn: '1/-1' }}>
            <span className="kl">CATEGORIA</span>
            <div className="ld" style={{ maxWidth: 420 }}><CategoryCombobox value={r.category?.id ?? null} categorias={cats} allowClear={false} disabled={salvando} gatilho="busca"
              placeholder="buscar categoria" ariaLabel="categoria da conta" dataTestId="dar-nome-categoria" onChange={(id) => { if (id) void escolherCategoria(id) }} /></div>
          </div>
        </div>
      )}
      {painel === 'declarar' && (
        <div className="det d2" onClick={(e) => e.stopPropagation()} data-menu-declarar={r.id}>
          <div className="dz" style={{ gridColumn: '1/-1' }}>
            <span className="kl">SAIU DE QUAL CONTA</span>
            <div className="ld">{p.contas.map((c) => <button key={c.id} type="button" className="sel inl" disabled={salvando} onClick={() => void declarar(c.id)} data-opcao-conta={c.id}>{c.name}</button>)}</div>
          </div>
        </div>
      )}

      {/* ⭐ R199 — a conta aberta: NOTA · RASTRO e os gestos por extenso, no mesmo anel (nada de modal) */}
      {aberta && <ContaAberta empresaId={p.empresaId} row={r} l={l} nf={o.nf} resto={o.resto} paga={paga} escreve={escreve} p={p} />}
    </div>
  )
}

/** R204 ② — os 8 gestos da aberta, na ordem de hoje; na paga, "marcar como não paga" no lugar de pagar/efetivar */
function MenuDaConta({ r, paga, aberta, escreve, p, fechar }: { r: PayableRow; paga: boolean; aberta: boolean; escreve: boolean; p: ListaDaLeiProps; fechar: () => void }) {
  const f = (g: () => void) => () => { fechar(); g() }
  return (
    <>
      {escreve && <button type="button" role="menuitem" className="mi" onClick={f(() => p.onEdit(r))} data-testid="row-action-edit" data-inv="M-editar"><IcEditar />editar</button>}
      {escreve && !paga && <button type="button" role="menuitem" className="mi" onClick={f(() => p.onMarkPaid(r))} data-testid="row-action-mark-paid" data-inv="M-paga"><IcCheck s={14} />marcar como paga</button>}
      {escreve && paga && <button type="button" role="menuitem" className="mi" onClick={f(() => p.onMarkUnpaid(r))} data-testid="row-action-mark-unpaid" data-inv="M-nao-paga"><IcDesmarcar />marcar como não paga</button>}
      <a role="menuitem" className="mi" href={`/conciliacao?conta=${r.id}`} data-testid="row-action-procurar-extrato" data-inv="M-extrato"><IcBusca />procurar no extrato</a>
      {escreve && !paga && <button type="button" role="menuitem" className="mi" onClick={f(() => p.onEfetivar(r))} data-testid="row-action-efetivar" data-inv="M-efetivar"><IcBanco />efetivar com banco</button>}
      <button type="button" role="menuitem" className="mi" onClick={f(() => p.onAbrirLinha(aberta ? null : r.id))} data-testid="row-action-historico" data-inv="M-historico"><IcHistorico />histórico da conta</button>
      {escreve && !r.recurringScheduleId && <button type="button" role="menuitem" className="mi" onClick={f(() => p.onAgendarRepeticao(r))} data-testid="row-action-agendar" data-inv="M-agendar"><IcRepetir />agendar repetição</button>}
      {escreve && <button type="button" role="menuitem" className="mi" onClick={f(() => p.onDuplicate(r))} data-testid="row-action-duplicate" data-inv="M-duplicar"><IcDuplicar />duplicar</button>}
      {escreve && <><hr /><button type="button" role="menuitem" className="mi dng" onClick={f(() => p.onDelete(r))} data-testid="row-action-delete" data-inv="M-excluir"><IcExcluir />excluir</button></>}
    </>
  )
}

function ContaAberta({ empresaId, row, l, nf, resto, paga, escreve, p }: { empresaId: string; row: PayableRow; l: Linha; nf: string | null; resto: string | null; paga: boolean; escreve: boolean; p: ListaDaLeiProps }) {
  const [atos, setAtos] = useState<AtoDaHistoria[] | null>(null)
  const [erro, setErro] = useState(false)
  useEffect(() => {
    let vivo = true
    void fetchComTimeout<{ atos: AtoDaHistoria[] }>(`/api/empresas/${empresaId}/contas-pagar/${row.id}/historia`).then((r) => { if (vivo) { if (r.ok && r.data) setAtos(r.data.atos); else setErro(true) } })
    return () => { vivo = false }
  }, [empresaId, row.id])
  const linkDaNota = row.notaAnexo?.href ?? row.notaOrigem?.href ?? null
  const quando = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '')
  return (
    <div className="det d2" onClick={(e) => e.stopPropagation()} data-acordeao={row.id} data-inv="D-acordeao">
      <div className="dz">
        <span className="kl">NOTA</span>
        <div className="dn num">{nf ? <><span className="nf">{nf}</span>{resto ? ` · ${resto}` : ''}</> : (resto ?? '—')}</div>
        {l.descricao && <div className="dm" data-descricao>{l.descricao}</div>}
        {row.notes && <div className="dm" data-notas>{row.notes}</div>}
        {linkDaNota && <div className="dm"><a className="lk" href={linkDaNota} target="_blank" rel="noopener" data-abrir-nota={row.id} data-inv="D-nota">abrir a nota<IcSeta s={12} /></a></div>}
      </div>
      <div className="dz" data-historia data-inv="D-historico">
        <span className="kl">RASTRO</span>
        {erro && <div className="rt w-ros">não consegui ler o rastro</div>}
        {!atos && !erro && <div className="rt muted">lendo o rastro</div>}
        {atos?.map((a, i) => <div key={i} className="rt num"><i className={i === 0 ? '' : 'n'} />{a.ato}{a.quando || a.quem ? <span className="muted"> · {quando(a.quando)}{a.quem ? ` · ${a.quem}` : ''}</span> : null}</div>)}
      </div>
      {escreve && (
        <div className="dacts">
          <button type="button" className="tb2" onClick={() => p.onEdit(row)} data-inv="D-editar" data-gesto="editar"><IcEditar />editar</button>
          {!paga && <button type="button" className="tb2" onClick={() => p.onEfetivar(row)} data-inv="D-efetivar" data-gesto="efetivar"><IcBanco />efetivar com banco</button>}
          {paga && <button type="button" className="tb2" onClick={() => p.onMarkUnpaid(row)} data-gesto="nao-paga"><IcDesmarcar />marcar como não paga</button>}
          {!row.recurringScheduleId && <button type="button" className="tb2" onClick={() => p.onAgendarRepeticao(row)} data-inv="D-agendar" data-gesto="agendar"><IcRepetir />agendar repetição</button>}
          <button type="button" className="tb2" onClick={() => p.onDuplicate(row)} data-inv="D-duplicar" data-gesto="duplicar"><IcDuplicar />duplicar</button>
          <span className="sp" />
          <button type="button" className="tb2 dng" onClick={() => p.onDelete(row)} data-inv="D-excluir" data-gesto="excluir"><IcExcluir />excluir</button>
        </div>
      )}
    </div>
  )
}
