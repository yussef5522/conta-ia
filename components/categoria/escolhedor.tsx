'use client'

/**
 * ⭐⭐⭐ R176 (12/12/2026, lei `docs/mesa-emenda-referencia-v4.html`) — O ESCOLHEDOR DE CATEGORIA: UM componente,
 * TODAS as portas (despesa direta · "outro…" da diferença · PEDE_CATEGORIA · edição de regra · VARRER · criar conta ·
 * e cada tela que escolhe categoria — o `CategoryCombobox` de sempre É ele, por apelido).
 *
 * ① UM só. ⛔ Recriar interface parecida fora dele é teste vermelho (`__tests__/categoria/escolhedor-r176.test.tsx`).
 * ② ANCORADO no gatilho (`posicaoDoEscolhedor`, puro): colado embaixo, flip pra cima, largura ≥ gatilho; o painel é
 *    medido a partir do gatilho VIVO a cada rolagem/redimensionar — gatilho que sumiu fecha o painel (nunca 0,0).
 *    No CELULAR (< 640px) vira GAVETA DE BAIXO.
 * ③ A ORDEM é UMA (`secoesDoEscolhedor`): busca → ✨ sugestão (de onde veio) → frequentes · recentes → grupos da DRE
 *    com cabeçalho e bolinha → rodapé "N de M · ↑↓ navega · ↵ escolhe · esc fecha".
 * ④ O conteúdo é IDÊNTICO em toda porta; o que muda é SÓ a sugestão do topo.
 * ⑥ O esqueleto (popover ancorado + busca + grupos + teclado + gaveta) é a base dos irmãos.
 *
 * ⛔ Antes: shadcn/Radix Popover — no gatilho que REMONTA durante a recarga da mesa a âncora se perdia e o painel
 * caía no canto (os prints de 01:12). Agora a âncora é medida pelo próprio Escolhedor, de quem está na tela.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Loader2, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { normalizeText, groupColor, teclaDoCombobox, contadorDoCombobox, type CategoryLite } from '@/lib/transacoes/category-search'
import {
  posicaoDoEscolhedor, secoesDoEscolhedor, idsDoTeclado, categoriaDaChave, achadasNoCatalogo, lembrarRecente,
  CHAVE_DAS_RECENTES, type PosicaoDoEscolhedor, type SecaoDoEscolhedor, type SugestaoDoEscolhedor,
} from '@/lib/categoria/escolhedor'
import { BridgeConviteModal, type BridgeConviteTxContext } from '@/components/bridges/BridgeConviteModal'

export interface EscolhedorProps {
  /** Categoria atualmente selecionada (null = nenhuma). */
  value: string | null
  /** O catálogo inteiro (o MESMO em toda porta — a filtragem é aqui dentro). */
  categorias: CategoryLite[]
  /** ✨ a sugestão do topo, SEMPRE com a fonte (da IA · da regra do fornecedor · frequente). */
  sugestao?: SugestaoDoEscolhedor | null
  /** compat: a sugestão da IA (vira `sugestao` com fonte IA). */
  suggestedCategoryId?: string | null
  onChange: (categoryId: string | null) => void | Promise<void>
  /** criar inline: aparece quando a busca não acha nada com o mesmo nome. */
  onCreate?: (name: string) => Promise<CategoryLite | null>
  disabled?: boolean
  saving?: boolean
  placeholder?: string
  /** "Sem categoria" no fim da lista (vira null). Default: true. */
  allowClear?: boolean
  /** a cara do gatilho: o botão compacto (padrão) ou o CAMPO de busca ("⌕ buscar categoria…", o do gesto) */
  gatilho?: 'botao' | 'busca'
  className?: string
  style?: CSSProperties
  ariaLabel?: string
  dataTestId?: string
  askIfBridge?: boolean
  bridgeContext?: { txId: string; amount: number; description: string; date: string; empresaId: string; defaultSocioPFId?: string | null }
  onBridgeCreated?: (bridgeId: string) => void
}

const NENHUMA = '__NONE__'

function lerRecentes(): string[] {
  try { const v = JSON.parse(window.localStorage.getItem(CHAVE_DAS_RECENTES) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [] } catch { return [] }
}
function gravarRecentes(ids: string[]) {
  try { window.localStorage.setItem(CHAVE_DAS_RECENTES, JSON.stringify(ids)) } catch { /* conveniência por navegador — sem ela, só não há recentes */ }
}

/** a bolinha de cor do grupo da DRE (a MESMA em toda porta) */
export function Bolinha({ cat }: { cat: Pick<CategoryLite, 'color' | 'dreGroup'> }) {
  return <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: cat.color ?? groupColor(cat.dreGroup) }} data-bolinha />
}

/**
 * ⭐ R176 ⑤ — a PELE DE PILL de categoria do sistema (bolinha + nome): os chips de atalho do gesto usam ESTA, não uma
 * cor inventada no canto. `on` = a escolhida.
 */
export function PillDeCategoria({ cat, on, sufixo, onClick, disabled, dados }: {
  cat: Pick<CategoryLite, 'id' | 'name' | 'color' | 'dreGroup'>; on?: boolean; sufixo?: string; onClick: () => void; disabled?: boolean; dados?: Record<string, string | boolean | undefined>
}) {
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onClick() }} disabled={disabled}
      className={cn('inline-flex max-w-full items-center gap-1.5 rounded-full border px-[10px] py-[3px] text-[11px] font-semibold transition-colors disabled:opacity-50',
        on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:bg-muted')}
      data-pill-categoria={cat.id} aria-pressed={!!on} {...dados}>
      <Bolinha cat={cat} />
      <span className="truncate">{on ? '✓ ' : ''}{cat.name}{sufixo ?? ''}</span>
    </button>
  )
}

/**
 * O CONTEÚDO do Escolhedor (a mesma árvore em toda porta — exportado pra a suíte renderizar sem abrir o painel).
 */
export function ConteudoDoEscolhedor({ secoes, total, busca, onBusca, onKeyDown, foco, onFoco, value, onPick, allowClear, criar, criando, onCriar, inputRef }: {
  secoes: SecaoDoEscolhedor<CategoryLite>[]; total: number; busca: string; onBusca: (q: string) => void
  onKeyDown?: (e: React.KeyboardEvent) => void; foco: string | null; onFoco?: (chave: string) => void
  value: string | null; onPick: (id: string | null) => void; allowClear: boolean
  criar: boolean; criando?: boolean; onCriar?: () => void; inputRef?: React.Ref<HTMLInputElement>
}) {
  const vazio = !secoes.some((s) => s.itens.length)
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-conteudo-escolhedor>
      <div className="border-b px-3 py-2">
        <input ref={inputRef} value={busca} onChange={(e) => onBusca(e.target.value)} onKeyDown={onKeyDown} placeholder="⌕ buscar categoria…"
          className="h-8 w-full bg-transparent text-[13px] outline-none placeholder:text-muted-foreground" aria-label="Buscar categoria" data-busca-escolhedor />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto py-1" role="listbox">
        {secoes.map((s) => (
          <div key={s.chave} className={s.tipo === 'SUGESTAO' ? 'border-b bg-primary/5' : 'pt-1'} data-secao-escolhedor={s.tipo} data-secao-chave={s.chave}>
            <div className={cn('flex items-center gap-1.5 px-3 pb-0.5 pt-1.5 text-[10px] font-semibold uppercase tracking-wide', s.tipo === 'SUGESTAO' ? 'text-primary/80' : 'text-muted-foreground')}>
              {s.tipo === 'GRUPO' && <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: s.cor }} />}
              {s.rotulo}
            </div>
            {s.itens.map((it) => {
              const chave = `${s.chave}:${it.cat.id}`
              return (
                <button key={chave} type="button" role="option" aria-selected={foco === chave} onClick={() => onPick(it.cat.id)} onMouseEnter={() => onFoco?.(chave)}
                  className={cn('flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px] hover:bg-muted', foco === chave && 'bg-muted', s.tipo === 'SUGESTAO' && 'font-semibold')}
                  data-opcao-escolhedor={it.cat.id}>
                  <Bolinha cat={it.cat} />
                  <span className="truncate">
                    {it.matchStart >= 0 ? (<>{it.cat.name.slice(0, it.matchStart)}<mark className="bg-transparent font-semibold text-foreground underline decoration-primary/50 underline-offset-2">{it.cat.name.slice(it.matchStart, it.matchEnd)}</mark>{it.cat.name.slice(it.matchEnd)}</>) : it.cat.name}
                  </span>
                  {value === it.cat.id && <Check className="ml-auto h-3 w-3 text-primary" />}
                  {foco === chave && value !== it.cat.id && <span className="ml-auto text-[10px] text-muted-foreground">↵</span>}
                </button>
              )
            })}
          </div>
        ))}
        {vazio && !criar && <div className="px-3 py-4 text-center text-[12px] text-muted-foreground">Nenhuma categoria encontrada</div>}
        {criar && (
          <div className="mt-1 border-t pt-1">
            <button type="button" disabled={criando} onClick={onCriar} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px] hover:bg-muted disabled:opacity-50" data-criar-categoria>
              {criando ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />} Criar &quot;{busca.trim()}&quot;
            </button>
          </div>
        )}
        {allowClear && !busca && (
          <button type="button" onClick={() => onPick(null)} onMouseEnter={() => onFoco?.(NENHUMA)}
            className={cn('mt-1 flex w-full items-center gap-2 border-t px-3 py-1.5 text-left text-[12px] hover:bg-muted', foco === NENHUMA && 'bg-muted')} data-sem-categoria>
            <span className="h-2 w-2 shrink-0 rounded-full border border-muted-foreground/40" />
            <span className="italic text-muted-foreground">Sem categoria</span>
            {!value && <Check className="ml-auto h-3 w-3 text-primary" />}
          </button>
        )}
      </div>
      {/* ⭐ R174 ① / R176 ③ — o rodapé "N de M · ↑↓ navega · ↵ escolhe · esc fecha", sempre à vista */}
      <div className="border-t px-3 py-1 text-[10.5px] tabular-nums text-muted-foreground" data-contador-combobox>
        {contadorDoCombobox(achadasNoCatalogo(secoes), total)}
      </div>
    </div>
  )
}

export function Escolhedor({
  value, categorias, sugestao, suggestedCategoryId, onChange, onCreate, disabled, saving,
  placeholder = 'Escolher categoria…', allowClear = true, gatilho = 'botao', className, style,
  ariaLabel = 'Escolher categoria', dataTestId, askIfBridge, bridgeContext, onBridgeCreated,
}: EscolhedorProps) {
  const [aberto, setAberto] = useState(false)
  const [busca, setBusca] = useState('')
  const [foco, setFoco] = useState<string | null>(null)
  const [criando, setCriando] = useState(false)
  const [recentes, setRecentes] = useState<string[]>([])
  const [pos, setPos] = useState<PosicaoDoEscolhedor | null>(null)
  const [conviteFor, setConviteFor] = useState<BridgeConviteTxContext | null>(null)
  const gatilhoRef = useRef<HTMLButtonElement | null>(null)
  const painelRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const atual = useMemo(() => categorias.find((c) => c.id === value) ?? null, [categorias, value])
  const sug: SugestaoDoEscolhedor | null = sugestao ?? (suggestedCategoryId ? { categoryId: suggestedCategoryId, fonte: 'IA' } : null)
  const secoes = useMemo(() => secoesDoEscolhedor({ categorias, busca, sugestao: sug, recentes }), [categorias, busca, sug?.categoryId, sug?.fonte, recentes]) // eslint-disable-line react-hooks/exhaustive-deps
  const ids = useMemo(() => [...idsDoTeclado(secoes), ...(allowClear && !busca ? [NENHUMA] : [])], [secoes, allowClear, busca])
  const criar = !!onCreate && busca.trim().length > 0 && !categorias.some((c) => normalizeText(c.name) === normalizeText(busca))

  /** ② a âncora: medida do gatilho VIVO; gatilho fora da tela/desmontado → fecha (nunca o canto) */
  const medir = useCallback(() => {
    const g = gatilhoRef.current
    if (!g || !g.isConnected) { setAberto(false); return }
    const r = g.getBoundingClientRect()
    setPos(posicaoDoEscolhedor({ gatilho: { top: r.top, bottom: r.bottom, left: r.left, width: r.width }, tela: { w: window.innerWidth, h: window.innerHeight } }))
  }, [])
  useLayoutEffect(() => { if (aberto) medir() }, [aberto, medir])
  useEffect(() => {
    if (!aberto) { setBusca(''); setFoco(null); return }
    setRecentes(lerRecentes())
    requestAnimationFrame(() => inputRef.current?.focus())
    const fora = (e: PointerEvent) => {
      const t = e.target as Node
      if (painelRef.current?.contains(t) || gatilhoRef.current?.contains(t)) return
      setAberto(false)
    }
    window.addEventListener('resize', medir)
    window.addEventListener('scroll', medir, true)
    document.addEventListener('pointerdown', fora, true)
    return () => { window.removeEventListener('resize', medir); window.removeEventListener('scroll', medir, true); document.removeEventListener('pointerdown', fora, true) }
  }, [aberto, medir])
  useEffect(() => { setFoco(ids[0] ?? null) }, [busca]) // eslint-disable-line react-hooks/exhaustive-deps

  async function pick(catId: string | null) {
    setAberto(false)
    gatilhoRef.current?.focus()
    if (catId) { const r = lembrarRecente(lerRecentes(), catId); gravarRecentes(r); setRecentes(r) }
    if ((catId ?? null) === (atual?.id ?? null)) return
    await onChange(catId)
    // Sprint Fluxo-Unificado-Retirada (30/06/2026): o convite pós-categorização (opt-in), igual ao de antes
    if (!askIfBridge || !catId || !bridgeContext) return
    const c = categorias.find((x) => x.id === catId)
    if (!c) return
    const isRetirada = c.dreGroup === 'DISTRIBUICAO_LUCROS' || (c.dreGroup === 'DESPESAS_PESSOAL' && /pro-labore|pro labore|prolabore/.test(normalizeText(c.name)))
    if (isRetirada) setConviteFor({ txId: bridgeContext.txId, amount: bridgeContext.amount, description: bridgeContext.description, date: bridgeContext.date })
  }
  async function criarAgora() {
    if (!onCreate || !busca.trim()) return
    setCriando(true)
    try { const nova = await onCreate(busca.trim()); if (nova) await pick(nova.id) } finally { setCriando(false) }
  }
  /** ⭐ R174 ① — o teclado mora numa função pura (`teclaDoCombobox`), testada sem DOM */
  function onKeyDown(e: React.KeyboardEvent) {
    const i = foco ? ids.indexOf(foco) : 0
    const g = teclaDoCombobox({ key: e.key, focusIdx: Math.max(0, i), linearIds: ids, podeCriar: criar && achadasNoCatalogo(secoes) === 0 })
    if (!g) return
    e.preventDefault()
    if (g.tipo === 'FOCO') { const k = ids[g.focusIdx] ?? null; setFoco(k); if (k) painelRef.current?.querySelector(`[data-opcao-escolhedor="${categoriaDaChave(k)}"]`)?.scrollIntoView({ block: 'nearest' }) }
    else if (g.tipo === 'ESCOLHER') void pick(g.id === NENHUMA || g.id == null ? null : categoriaDaChave(g.id))
    else if (g.tipo === 'CRIAR') void criarAgora()
    else { setAberto(false); gatilhoRef.current?.focus() }
  }

  const conteudo = (
    <ConteudoDoEscolhedor secoes={secoes} total={categorias.length} busca={busca} onBusca={setBusca} onKeyDown={onKeyDown}
      foco={foco} onFoco={setFoco} value={value} onPick={(id) => void pick(id)} allowClear={allowClear}
      criar={criar} criando={criando} onCriar={() => void criarAgora()} inputRef={inputRef} />
  )
  let painel: ReactNode = null
  if (aberto && pos && typeof document !== 'undefined') {
    painel = createPortal(pos.modo === 'GAVETA' ? (
      <div className="fixed inset-0 z-[80]" data-escolhedor-gaveta>
        <div className="absolute inset-0 bg-black/40" onClick={() => setAberto(false)} aria-hidden />
        <div ref={painelRef} role="dialog" aria-label={ariaLabel}
          className="absolute inset-x-0 bottom-0 flex max-h-[78vh] flex-col rounded-t-2xl border bg-popover text-popover-foreground shadow-2xl"
          style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
          <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/30" aria-hidden />
          {conteudo}
        </div>
      </div>
    ) : (
      <div ref={painelRef} role="dialog" aria-label={ariaLabel} data-escolhedor-ancorado={pos.lado}
        className="fixed z-[80] flex flex-col overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg"
        style={{ top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxHeight }}>
        {conteudo}
      </div>
    ), document.body)
  }

  return (
    <>
      <button ref={gatilhoRef} type="button" role="combobox" aria-label={ariaLabel} aria-expanded={aberto} aria-haspopup="listbox"
        data-testid={dataTestId} data-escolhedor-gatilho={gatilho} disabled={disabled || saving} style={style}
        onClick={(e) => { e.stopPropagation(); setAberto((a) => !a) }}
        onKeyDown={(e) => { if (!aberto && (e.key === 'ArrowDown' || e.key === 'Enter')) { e.preventDefault(); setAberto(true) } }}
        className={cn(gatilho === 'busca'
          ? 'inline-flex h-8 w-full items-center gap-2 rounded-[10px] border bg-background px-3 text-left text-[12px] text-muted-foreground hover:bg-muted/40 disabled:opacity-50'
          : 'inline-flex h-7 min-w-[140px] max-w-[280px] items-center justify-between gap-1.5 rounded-md border border-dashed border-transparent bg-transparent px-2 text-xs font-normal hover:border-border hover:bg-muted/40 disabled:opacity-50',
        className)}>
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
          {saving ? <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" /> : atual ? <Bolinha cat={atual} /> : gatilho === 'busca' ? <span aria-hidden>⌕</span> : null}
          <span className={cn('truncate', atual && 'text-foreground')}>{atual ? atual.name : placeholder}</span>
        </span>
        {gatilho === 'botao' && <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />}
      </button>
      {painel}
      {conviteFor && bridgeContext && (
        <BridgeConviteModal open={!!conviteFor} onClose={() => setConviteFor(null)} empresaId={bridgeContext.empresaId}
          defaultSocioPFId={bridgeContext.defaultSocioPFId ?? null} txContext={conviteFor} onBridgeCreated={onBridgeCreated} />
      )}
    </>
  )
}
