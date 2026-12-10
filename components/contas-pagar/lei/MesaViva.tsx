'use client'

/**
 * ⭐⭐⭐ CONTAS A PAGAR v1.3 — "A MESA VIVA" (10/12/2026, lei `docs/cap-referencia-v1-3.html`, R152–R158).
 * ⭐⭐ v1.4 (10/12 13:52, lei `docs/cap-referencia-v1-4.html`): R153⑤ VENCIDAS na MESMA régua dos dias (a cor
 *   destaca, a altura obedece; dia de R$ 0 = "0" sem barra) · PELE ④ os 3 de aberto GRANDES com dado vivo
 *   (vencidas dentro + "resolver →", o próximo dia, o pico) · o "TAMBÉM VENCE" mora no fluxo (ponte no rodapé).
 *
 * As peças da tela nova, na ORDEM da emenda v1.2: os 4 cartões → O RADAR (14 dias, clique abre o dia) →
 * QUANDO VENCE (semanas do mês) → banner + VARRER → [a mesa: ListaDaLei] → POR FORNECEDOR → recorrência/folha.
 *
 * ⛔ R152 — número onde cabe número: zero é "R$ 0,00 · 0 contas"; VENCIDAS zerada é VITÓRIA (verde-calmo ✓).
 * ⛔ Zero prosa em card: rótulo e número; a explicação mora no ⓘ.
 * ⭐ R158 — o movimento: os números CONTAM de 0 ao FATO (~700ms, pt-BR), as barras crescem (classes `cap-*` do
 *   globals), hover levanta; reduced-motion → o número já nasce no destino. Cor só por token `--cap-*`.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Info } from '@/components/emprestimos/visual'
import { fetchComTimeout } from '@/lib/http/fetch-com-timeout'
import { proximoDiaComConta, picoDosProximos, type Radar, type DiaDoRadar, type ContaDoCard } from '@/lib/contas-pagar/radar'
import type { QuandoVence, CaixaQuandoVence } from '@/lib/contas-pagar/quando-vence'
import type { LinhaDoFornecedor } from '@/lib/contas-pagar/por-fornecedor'
import type { Varrer, LinhaDoVarrer } from '@/lib/contas-pagar/regra-do-fornecedor'
import type { EscopoEmAberto, MedidaDoTempo } from '@/lib/contas-pagar/rotulo-do-tempo'
import { textoDaTriade, type TriadeDasPagas } from '@/lib/contas-pagar/lista-da-lei'
import { ROTULO_DO_MEIO, type Meio } from '@/lib/contas-pagar/meio'
import { MeioNaLinha } from './MeioDaConta'

// ─────────────────────────── números ───────────────────────────
export const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const brl = (n: number) => `R$ ${fmt(n)}`
const mil = (n: number) => Math.round(n).toLocaleString('pt-BR')
const contas = (n: number) => `${n} ${n === 1 ? 'conta' : 'contas'}`
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const DOW = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const dow = (iso: string) => DOW[new Date(`${iso}T12:00:00Z`).getUTCDay()]

/**
 * ⭐ R158② — OS NÚMEROS CONTAM: de 0 ao FATO em ~700ms easeOut (a mesma curva do `<script>` da lei: 1−(1−p)³,
 * 700 + i·25 ms), formato pt-BR ao centavo, tabular. ⛔ UMA vez, na montagem: dado que recarrega PULA pro
 * número novo (nada re-anima). reduced-motion → o número nasce no destino. No servidor (e no teste) o render é
 * o FATO (o efeito de layout não roda lá).
 */
export function Conta({ v, como = 'brl', i = 0 }: { v: number; como?: 'brl' | 'fmt' | 'mil' | 'int'; i?: number }) {
  const formatar = (x: number) => (como === 'brl' ? brl(x) : como === 'fmt' ? fmt(x) : como === 'mil' ? mil(x) : String(Math.round(x)))
  const [mostra, setMostra] = useState(v)
  const animou = useRef(false)
  const alvo = useRef(v)
  alvo.current = v
  const useLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect
  useLayout(() => {
    if (animou.current) { setMostra(v); return }
    animou.current = true
    const calmo = typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (calmo || v === 0) { setMostra(v); return }
    const dur = 700 + i * 25
    let t0: number | null = null
    let raf = 0
    const tick = (t: number) => {
      if (t0 === null) t0 = t
      const p = Math.min(1, (t - t0) / dur)
      const e = 1 - Math.pow(1 - p, 3)
      setMostra(p < 1 ? alvo.current * e : alvo.current)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    setMostra(0)
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [v])
  return <span className="tabular-nums" data-conta={v}>{formatar(mostra)}</span>
}

const card = 'cap-vivo rounded-[18px] px-[18px] py-4'
const cardStyle = { background: 'var(--cap-card)', boxShadow: 'var(--cap-sh)' }
const bl = 'text-[10px] font-extrabold tracking-[.08em]'
const amo = 'rounded-full px-[10px] py-1 text-[10.5px] font-bold tabular-nums'
const amoStyle = { background: 'var(--cap-amo)', color: 'var(--cap-ink3)' }

/** a pílula HOJE — o ÚNICO ponto vivo da tela (R158⑤) */
export function PilulaHoje() {
  return <span className="cap-hoje ml-1 inline-block rounded-full px-[7px] py-px text-[8.5px] font-extrabold text-white align-[1px]" style={{ background: 'var(--cap-amb)' }} data-pilula-hoje>HOJE</span>
}

// ─────────────────────────── os 4 cartões ───────────────────────────
export interface PagasDoTopo { label: string; total: number; contagem: number; triade: TriadeDasPagas; ativo: boolean; onEscolher: () => void }

export function CartoesDoTopo({ medidas, totalEmAberto, escopoAtivo, onEscolherEscopo, pagas, radar, onResolver }: {
  medidas: Partial<Record<EscopoEmAberto, MedidaDoTempo>>
  totalEmAberto: number
  escopoAtivo?: string
  onEscolherEscopo: (e: EscopoEmAberto | undefined) => void
  pagas: PagasDoTopo
  /** ⭐ v1.4 — os chips dos cards são leituras do MOTOR do radar (nunca número recalculado aqui) */
  radar: Radar | null
  /** "resolver →" do card VENCIDAS: abre o painel das vencidas no radar */
  onResolver: () => void
}) {
  const m = (e: EscopoEmAberto) => medidas[e] ?? { contagem: 0, total: 0, rotulo: '' }
  const venc = m('VENCIDA')
  const hoje = m('VENCE_HOJE')
  const aVencer = m('A_PAGAR')
  const soma = venc.total + hoje.total + aVencer.total
  const fecha = Math.abs(soma - totalEmAberto) < 0.02
  const vitoria = venc.contagem === 0
  const k = (props: { id: string; tom: 'verde' | 'amb' | 'hero' | 'ros'; kl: string; v: number; ks: ReactNode; mini?: ReactNode; big: boolean; ativo: boolean; onClick: () => void; i: number; cls?: string }) => {
    const tom = {
      verde: { background: 'var(--cap-k-verde)', border: '1px solid var(--cap-k-verde-borda)', kv: 'var(--cap-k-verde-kv)', ks: 'var(--cap-k-verde-ks)', kl: 'var(--cap-ink3)', sombra: 'var(--cap-sh)' },
      amb: { background: 'var(--cap-k-amb)', border: '1px solid var(--cap-k-amb-borda)', kv: 'var(--cap-amb)', ks: 'var(--cap-k-amb-ks)', kl: 'var(--cap-ink3)', sombra: 'var(--cap-sh)' },
      hero: { background: 'var(--cap-k-hero)', border: '0', kv: 'var(--cap-k-hero-kv)', ks: 'var(--cap-k-hero-ks)', kl: 'var(--cap-k-hero-kl)', sombra: 'var(--cap-sh)' },
      // ⭐ PELE ④ — rose VIVO com o fio no topo (o `.k.rosv` da lei)
      ros: { background: 'var(--cap-k-ros)', border: '1.5px solid var(--cap-k-ros-borda)', kv: 'var(--cap-ros)', ks: 'var(--cap-k-ros-ks)', kl: 'var(--cap-k-ros-kl)', sombra: 'inset 0 3px 0 var(--cap-k-ros-fio), var(--cap-sh)' },
    }[props.tom]
    const tamanho = props.big ? (props.tom === 'hero' ? 'text-[26px] md:text-[34px]' : 'text-[24px] md:text-[30px]') : 'text-[20px] md:text-[26px]'
    return (
      <div role="button" tabIndex={0} onClick={props.onClick} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); props.onClick() } }}
        aria-pressed={props.ativo} data-testid={props.id} data-tom={props.tom} data-big={props.big || undefined}
        className={`cap-vivo flex cursor-pointer flex-col justify-between rounded-[18px] px-[18px] py-4 text-left ${props.big ? 'min-h-[152px]' : 'min-h-[118px]'} ${props.cls ?? ''}`}
        style={{ background: tom.background, border: tom.border, boxShadow: tom.sombra, outline: props.ativo ? '3px solid var(--cap-ind)' : undefined, color: props.tom === 'hero' ? 'var(--cap-k-hero-kv)' : undefined }}>
        <span className="text-[9.5px] font-extrabold tracking-[.08em]" style={{ color: tom.kl }}>{props.kl}</span>
        <span className={`mt-1 whitespace-nowrap font-extrabold tracking-[-.02em] ${tamanho}`} style={{ color: tom.kv }} data-valor-do-hero><Conta v={props.v} i={props.i} /></span>
        {props.mini && <span className="mt-[6px] flex flex-wrap gap-[7px]" data-kmini>{props.mini}</span>}
        <span className="mt-[5px] truncate text-[11px] font-bold tabular-nums" style={{ color: tom.ks }}>{props.ks}</span>
      </div>
    )
  }
  const chip = (hero: boolean, conteudo: ReactNode, attrs?: Record<string, string | boolean>) => (
    <span className="max-w-full truncate rounded-full px-[9px] py-[3px] text-[10.5px] font-extrabold tabular-nums"
      style={hero ? { background: 'var(--cap-kmini-hero)', color: 'var(--cap-kmini-hero-ink)' } : { background: 'var(--cap-kmini)', color: 'var(--cap-ink2)' }} {...attrs}>{conteudo}</span>
  )
  const ver = <span className="font-extrabold">ver →</span>
  const diaCurto = (d: DiaDoRadar) => d.rotulo.toLowerCase()
  const nomeDoCard = (c: ContaDoCard) => (c.semDono ? `"${c.nome}"` : c.nome)
  // ⭐ PELE ④ — os dados vivos (todos do motor do radar)
  const vencidas = radar && !vitoria ? radar.vencido : null
  const proximo = radar ? proximoDiaComConta(radar) : null
  const pico = radar ? picoDosProximos(radar) : null
  let ordem = 4
  return (
    <div data-cartoes-do-topo>
      <div className="grid grid-cols-2 items-stretch gap-[10px] md:grid-cols-[1.18fr_1.14fr_1.42fr_1fr] md:gap-3">
        {k({ id: 'cartao-escopo-VENCIDA', tom: vitoria ? 'verde' : 'ros', big: true, kl: (venc.rotulo || 'VENCIDAS').toUpperCase(), v: venc.total, i: 0,
          // ⛔ R152 — zerada é VITÓRIA: "R$ 0,00 · 0 contas ✓", SEM chips
          mini: vencidas && vencidas.maiores.length > 0 ? <>
            {vencidas.maiores.map((c, j) => chip(false, <>{nomeDoCard(c)} · <Conta v={c.v} como="fmt" i={ordem++} /></>, { 'data-vencida-no-card': String(j) }))}
            {vencidas.n >= 3 && chip(false, `+${vencidas.n - 2} contas`, { 'data-vencidas-mais': true })}
          </> : undefined,
          ks: vitoria ? <>0 contas ✓</> : <>
            {contas(venc.contagem)}{vencidas?.desde ? <> · desde {dow(vencidas.desde)} {vencidas.desde.slice(8, 10)}</> : null} · <button type="button" className="font-extrabold underline-offset-2 hover:underline" data-testid="vencidas-resolver" onClick={(e) => { e.stopPropagation(); onResolver() }}>resolver →</button>
          </>,
          ativo: escopoAtivo === 'VENCIDA', onClick: () => onEscolherEscopo(escopoAtivo === 'VENCIDA' ? undefined : 'VENCIDA') })}
        {k({ id: 'cartao-escopo-VENCE_HOJE', tom: 'amb', big: true, kl: (hoje.rotulo || 'VENCE HOJE').toUpperCase(), v: hoje.total, i: 1,
          // "amanhã" só quando HOJE tem conta E o próximo é literalmente amanhã; senão "próxima"
          mini: proximo ? chip(false, <>{hoje.contagem > 0 && proximo.amanha ? 'amanhã' : 'próxima'} · {diaCurto(proximo.dia)} · <Conta v={proximo.dia.v} como="fmt" i={ordem++} /></>, { 'data-proximo-dia': proximo.dia.dia }) : undefined,
          ks: <>{contas(hoje.contagem)}{hoje.contagem ? <> · {ver}</> : null}</>,
          ativo: escopoAtivo === 'VENCE_HOJE', onClick: () => onEscolherEscopo(escopoAtivo === 'VENCE_HOJE' ? undefined : 'VENCE_HOJE') })}
        {k({ id: 'cartao-escopo-A_PAGAR', tom: 'hero', big: true, cls: 'col-span-2 md:col-span-1', kl: (aVencer.rotulo || 'A VENCER').toUpperCase(), v: aVencer.total, i: 2,
          mini: radar ? <>
            {pico && chip(true, <>pico · {diaCurto(pico)} · <Conta v={pico.v} como="mil" i={ordem++} /></>, { 'data-pico': pico.dia })}
            {chip(true, <>semana {radar.semana.n} · <Conta v={radar.semana.v} como="fmt" i={ordem++} /></>, { 'data-semana': true })}
          </> : undefined,
          ks: <>{contas(aVencer.contagem)}{aVencer.contagem ? <> · {ver}</> : null}</>,
          ativo: escopoAtivo === 'A_PAGAR', onClick: () => onEscolherEscopo(escopoAtivo === 'A_PAGAR' ? undefined : 'A_PAGAR') })}
        {k({ id: 'cartao-pagas', tom: 'verde', big: false, cls: 'col-span-2 md:col-span-1', kl: pagas.label.toUpperCase(), v: pagas.total, i: 3,
          ks: <span data-triade>{pagas.contagem} · {textoDaTriade(pagas.triade, true)}</span>,
          ativo: pagas.ativo, onClick: pagas.onEscolher })}
      </div>
      {/* ⛔ a trava da Σ (R152③): só aparece quando NÃO fecha */}
      {!fecha && (
        <div className="mt-2 text-[10.5px] font-semibold tabular-nums" style={{ color: 'var(--cap-ros)' }} data-soma-nao-fecha>
          ⛔ a Σ dos estados ({brl(soma)}) não fecha com o total em aberto ({brl(totalEmAberto)}) — me avise
        </div>
      )}
    </div>
  )
}

// ─────────────────────────── O RADAR · 14 DIAS ───────────────────────────
/** o gabarito v1.4: o maior dia = 112px (sex 18 · 18.041); o além agregado = 116px, fora da régua */
export const TETO = 116
export const ALTURA_MAX_DIA = 112
/** o piso do gabarito: valor > 0 nunca some (dom 13 · 222 = 3px na lei); R$ 0 = sem barra */
export const PISO_DA_BARRA = 3

export function RadarDasContas({ radar, diaAberto, onDia, onVencidas, onAlem, painel }: {
  radar: Radar
  diaAberto: string | null
  onDia: (d: DiaDoRadar) => void
  onVencidas: () => void
  onAlem: () => void
  painel: ReactNode
}) {
  // ⛔ R153⑤ (v1.4) — A COR DESTACA, A ALTURA OBEDECE: VENCIDAS entra na MESMA régua proporcional dos dias
  // (base zero). Só o ALÉM (agregado de N dias) fica fora, com teto fixo e tracejado.
  const maxDia = Math.max(0, radar.vencido.v, ...radar.dias.map((d) => d.v))
  const h = (v: number) => (v <= 0 || maxDia <= 0 ? 0 : Math.max(PISO_DA_BARRA, Math.round((v / maxDia) * ALTURA_MAX_DIA)))
  const resto = radar.dias.slice(1, 7)
  const coluna = (key: string, opts: { rv: string; altura: number; fundo: string; borda?: string; rl: ReactNode; rn: string; titulo: string; onClick: () => void; ativo?: boolean; cor?: string; attrs?: Record<string, string | boolean | undefined> }) => (
    <button type="button" key={key} onClick={opts.onClick} title={opts.titulo} className="cap-rd flex min-w-[46px] flex-1 flex-col items-center text-center" {...opts.attrs}>
      <span className="mb-1 text-[10.5px] font-extrabold tabular-nums" style={{ color: opts.cor ?? 'var(--cap-ink)' }}>{opts.rv}</span>
      {/* ⛔ R152/R153⑤ — dia de R$ 0: o "0" em cima, SEM barra */}
      {opts.altura > 0
        ? <span className="cap-rbar block w-full rounded-[7px_7px_0_0]" style={{ height: `${opts.altura}px`, background: opts.fundo, border: opts.borda, outline: opts.ativo ? '2px solid var(--cap-amb)' : undefined }} data-altura={opts.altura} />
        : <span className="block w-full" data-sem-barra />}
      <span className="mt-[6px] whitespace-nowrap text-[9.5px] font-extrabold tracking-[.04em]" style={{ color: opts.cor ?? 'var(--cap-ink3)' }}>{opts.rl}</span>
      <span className="text-[9px] font-bold tabular-nums" style={{ color: 'var(--cap-ink3)' }}>{opts.rn}</span>
    </button>
  )
  return (
    <section className={card} style={cardStyle} id="radar-das-contas" data-radar>
      <div className="flex flex-wrap items-center gap-[10px]">
        <span className={bl} style={{ color: 'var(--cap-ink3)' }}>O RADAR · {radar.dias.length} DIAS</span>
        <Info titulo="O radar"><p>Quanto vence em cada um dos próximos 14 dias (só contas em aberto). Clique num dia para ver as contas dele e agir ali mesmo.</p><p>As vencidas ficam na mesma régua dos dias: a altura é o valor, a listra é o destaque.</p><p>A coluna “além” soma tudo depois do 14º dia: ela é um agregado e não entra na régua de altura dos dias.</p></Info>
        <span className="flex-1" />
        <span className="rounded-full px-[10px] py-[3px] text-[10.5px] font-extrabold tabular-nums" style={{ background: 'var(--cap-indbg)', color: 'var(--cap-ligar-ink)' }} data-legenda-semana>
          semana {resto[0]?.rotulo.slice(0, 3).toLowerCase()}→{resto[resto.length - 1]?.rotulo.slice(0, 3).toLowerCase()} · {radar.semana.n} · {fmt(radar.semana.v)}
        </span>
        <span className="rounded-full px-[10px] py-[3px] text-[10.5px] font-extrabold tabular-nums" style={{ background: 'var(--cap-indbg)', color: 'var(--cap-ind)' }} data-legenda-alem>
          além {ddmm(radar.alem.de)}→ · {radar.alem.n} · {fmt(radar.alem.v)}
        </span>
      </div>
      <div className="mt-[14px] overflow-x-auto pb-1">
        <div className="flex min-w-[720px] items-end gap-[7px] md:gap-[9px]">
          {radar.vencido.n > 0 && coluna('vencido', {
            rv: mil(radar.vencido.v), altura: h(radar.vencido.v), fundo: 'var(--cap-venc-listra)', rl: 'VENCIDAS', rn: contas(radar.vencido.n), cor: 'var(--cap-ros)',
            titulo: `vencidas · ${brl(radar.vencido.v)}`, onClick: onVencidas, ativo: diaAberto === DIA_DAS_VENCIDAS, attrs: { 'data-coluna-vencidas': true },
          })}
          {radar.dias.map((d) => coluna(d.dia, {
            rv: mil(d.v), altura: h(d.v), fundo: 'var(--cap-rbar)', rl: <>{d.rotulo}{d.hoje && <PilulaHoje />}</>, rn: contas(d.n),
            titulo: `${d.nome} · ${brl(d.v)}`, onClick: () => onDia(d), ativo: diaAberto === d.dia, attrs: { 'data-dia-radar': d.dia, 'data-hoje': d.hoje || undefined },
          }))}
          {coluna('alem', {
            rv: mil(radar.alem.v), altura: TETO, fundo: 'var(--cap-rbar-alem)', borda: '1.5px dashed var(--cap-rbar-alem-borda)', rl: `${ddmm(radar.alem.de)} →`, rn: contas(radar.alem.n),
            titulo: `além · soma de ${radar.alem.dias} ${radar.alem.dias === 1 ? 'dia' : 'dias'} · ${brl(radar.alem.v)}`, onClick: onAlem, attrs: { 'data-coluna-alem': true },
          })}
        </div>
      </div>
      {painel}
    </section>
  )
}

/** ⭐ R153① — o painel do DIA: as contas dele com as ações inline (a gravação é a de sempre, pelos handlers da tela) */
export interface LinhaDoDia { id: string; favorecido: string; semNome: boolean; valor: number }
/** ⭐ v1.4 — o painel das VENCIDAS é o painel do dia com a chave própria (o "resolver →" do card abre ele) */
export const DIA_DAS_VENCIDAS = 'vencidas'
export function diaDasVencidas(r: Radar): DiaDoRadar {
  return { dia: DIA_DAS_VENCIDAS, rotulo: 'VENCIDAS', nome: 'vencidas', hoje: false, n: r.vencido.n, v: r.vencido.v }
}
export function PainelDoDia({ dia, linhas, carregando, onFechar, acoes }: {
  dia: DiaDoRadar
  linhas: LinhaDoDia[] | null
  carregando: boolean
  onFechar: () => void
  acoes: (id: string) => ReactNode
}) {
  const total = (linhas ?? []).reduce((s, l) => s + l.valor, 0)
  const venc = dia.dia === DIA_DAS_VENCIDAS
  return (
    <div className="mt-[14px] scroll-mt-24 rounded-[14px] px-[15px] py-3" id="painel-do-dia"
      style={venc ? { background: 'var(--cap-dia-venc)', border: '1.5px solid var(--cap-dia-venc-borda)' } : { background: 'var(--cap-dia-aberto)', border: '1.5px solid var(--cap-dia-aberto-borda)' }} data-painel-do-dia={dia.dia}>
      <div className="mb-1 flex items-center gap-[9px]">
        <span className={bl} style={{ color: venc ? 'var(--cap-ros)' : 'var(--cap-ligar-ink)' }}>{venc ? 'VENCIDAS' : `${dia.rotulo}/${dia.dia.slice(5, 7)}${dia.hoje ? ' · HOJE' : ''}`} · {brl(linhas ? total : dia.v)} · {contas(linhas ? linhas.length : dia.n)}</span>
        <span className="flex-1" />
        <button type="button" onClick={onFechar} className="text-[10px] font-extrabold" style={{ color: 'var(--cap-ink3)' }}>fechar ×</button>
      </div>
      {carregando && !linhas && <div className="py-2 text-[12px]" style={{ color: 'var(--cap-ink3)' }}>lendo o dia…</div>}
      {(linhas ?? []).map((l, i) => (
        <div key={l.id} className="flex flex-wrap items-center gap-[10px] py-[7px] text-[12px] font-bold" style={{ borderTop: i ? '1px dashed var(--cap-dia-fio)' : undefined }} data-linha-do-dia={l.id}>
          <span className="rounded-full px-[9px] py-[3px] text-[9.5px] font-extrabold" style={venc ? { background: 'var(--cap-rosbg)', color: 'var(--cap-ros)' } : { background: 'var(--cap-indbg)', color: 'var(--cap-ligar-ink)' }}>{venc ? 'vencida' : 'conta'}</span>
          <span className="min-w-0 truncate">{l.favorecido}</span>
          {l.semNome && <span className="rounded-full px-2 py-[2px] text-[9.5px] font-extrabold" style={{ background: 'var(--cap-ambbg)', color: 'var(--cap-amb)' }}>dar nome ⚠</span>}
          <span className="flex-1" />
          {acoes(l.id)}
          <b className="tabular-nums">{fmt(l.valor)}</b>
        </div>
      ))}
    </div>
  )
}

/** a ação inline (o estilo `.act` da lei) */
export function Acao({ children, tom, onClick, href, testid }: { children: ReactNode; tom?: 'verde' | 'rose'; onClick?: () => void; href?: string; testid?: string }) {
  const style = tom === 'verde'
    ? { background: 'var(--cap-verbg)', color: 'var(--cap-k-verde-kv)', border: '1px solid var(--cap-act-verde-borda)' }
    : tom === 'rose'
      ? { background: 'var(--cap-rosbg)', color: 'var(--cap-ros)', border: '1px solid var(--cap-act-rose-borda)' }
      : { background: 'var(--cap-act)', color: 'var(--cap-act-ink)', border: '1px solid var(--cap-act-borda)' }
  const cls = 'cap-act whitespace-nowrap rounded-full px-[9px] py-[3px] text-[10px] font-extrabold'
  return href ? <a href={href} className={cls} style={style} data-testid={testid}>{children}</a>
    : <button type="button" onClick={onClick} className={cls} style={style} data-testid={testid}>{children}</button>
}

// ─────────────────────────── QUANDO VENCE ───────────────────────────
const MESES_NOME = ['JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO']

export function QuandoVenceCard({ q, totalEmAberto, onCaixa, ativa }: { q: QuandoVence; totalEmAberto: number; onCaixa: (c: CaixaQuandoVence) => void; ativa: string | null }) {
  const max = Math.max(0, ...q.caixas.map((c) => c.v))
  const fecha = Math.abs(q.total.v - totalEmAberto) < 0.02
  const faixas = q.faixas.map((f) => `${f.id}d: ${f.n} · ${fmt(f.v)}`).join(' · ')
  return (
    <section className={card} style={cardStyle} data-quando-vence>
      <div className="flex flex-wrap items-center gap-[10px]">
        <span className={bl} style={{ color: 'var(--cap-ink3)' }}>QUANDO VENCE · SEMANAS DE {MESES_NOME[Number(q.mes.slice(5, 7)) - 1]}</span>
        <Info titulo="Quando vence"><p>As contas em aberto pela semana do mês em que vencem; depois, o mês seguinte em diante. Cada caixa filtra a lista.</p><p>Por prazo a partir de hoje: {faixas}.</p></Info>
        <span className="flex-1" />
        <span className={amo} style={fecha ? { background: 'var(--cap-verbg)', color: 'var(--cap-k-verde-kv)' } : { background: 'var(--cap-rosbg)', color: 'var(--cap-ros)' }} data-soma-semanas>
          Σ {fmt(q.total.v)} · {contas(q.total.n)} {fecha ? '✓' : '⛔'}
        </span>
      </div>
      <div className="mt-[11px] grid grid-cols-2 gap-[10px] md:grid-cols-[repeat(auto-fit,minmax(130px,1fr))]">
        {q.caixas.map((c, i) => {
          const vitoria = c.passada && c.n === 0
          const vencida = c.passada && c.n > 0
          const cor = vitoria ? 'var(--cap-k-verde-kv)' : vencida ? 'var(--cap-ros)' : c.temHoje ? 'var(--cap-amb)' : 'var(--cap-ligar-ink)'
          const barra = vitoria ? 'var(--cap-ver)' : vencida ? 'var(--cap-ros)' : c.temHoje ? 'var(--cap-hoje)' : 'var(--cap-aberta)'
          const clicavel = c.id !== 'SEM_DATA'
          return (
            <button type="button" key={c.id} disabled={!clicavel} onClick={() => onCaixa(c)} aria-pressed={ativa === c.id}
              className="cap-vivo rounded-[13px] px-[13px] py-[10px] text-left"
              style={{ border: `1px solid ${c.temHoje ? 'var(--cap-k-amb-borda)' : 'var(--cap-line)'}`, background: c.temHoje ? 'var(--cap-abox-hoje)' : 'var(--cap-card)', outline: ativa === c.id ? '2px solid var(--cap-ind)' : undefined }}
              data-caixa={c.id}>
              <span className="block text-[9.5px] font-extrabold tracking-[.06em]" style={{ color: c.temHoje ? 'var(--cap-abox-hoje-ink)' : 'var(--cap-ink3)' }}>{c.rotulo}{c.temHoje && <PilulaHoje />}</span>
              <span className="mt-[2px] block text-[18px] font-extrabold" style={{ color: cor }}><Conta v={c.v} como="fmt" i={i} /></span>
              <span className="block text-[10.5px] font-bold" style={{ color: 'var(--cap-ink3)' }}>{contas(c.n)}{vitoria ? ' ✓' : ''}</span>
              <span className="mt-[7px] block h-[6px] overflow-hidden rounded-[4px]" style={{ background: 'var(--cap-abar)' }}>
                <span className="cap-hbar block h-full rounded-[4px]" style={{ width: `${max > 0 ? Math.round((c.v / max) * 100) : 0}%`, background: barra }} />
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

// ─────────────────────────── banner + VARRER ───────────────────────────
export function BannerVarrer({ total, maior, onAbrir, aberto }: { total: { n: number; v: number }; maior: LinhaDoVarrer | null; onAbrir: () => void; aberto: boolean }) {
  if (total.n <= 0) return null
  return (
    <button type="button" onClick={onAbrir} aria-expanded={aberto} className="cap-vivo flex w-full flex-wrap items-center gap-3 rounded-[14px] px-4 py-[11px] text-left text-[12.5px] font-extrabold"
      style={{ background: 'var(--cap-banner)', border: '1px solid var(--cap-banner-borda)', color: 'var(--cap-ink)' }} data-banner-sem-categoria>
      <span className="inline-flex h-[26px] min-w-[26px] items-center justify-center rounded-full px-1 text-[11px] font-extrabold text-white" style={{ background: 'var(--cap-amb)' }}>{total.n}</span>
      <span className="tabular-nums">{contas(total.n)} sem categoria · {brl(total.v)}{maior ? ` · maior: ${maior.nome} ${fmt(maior.valor)}` : ''}</span>
      <span className="flex-1" />
      <span style={{ color: 'var(--cap-amb)' }} data-dar-nome>{aberto ? 'fechar ×' : `varrer as ${total.n} →`}</span>
    </button>
  )
}

interface CategoriaSimples { id: string; name: string; type?: string }
/** ⭐ R159 — o gesto feito: de NOME (categoria) ou de MEIO; as ofertas (aplicar às N · lembrar · desfazer) valem pros dois */
type Feito = { chave: string; campo: 'nome' | 'meio'; contaId: string; categoria: string; supplierId: string | null; nome: string; outras: number; categoryId: string; meio?: Meio; aplicadas?: string[]; regraId?: string }

/**
 * ⭐⭐⭐ R157② — o VARRER: cada conta sem nome com o seletor (1 clique), busca no seletor, sugestão SÓ com
 * história (marcada), a OFERTA depois do 1º clique (aplicar às outras N · lembrar p/ as próximas) e DESFAZER
 * na cara. Contador vivo; zerou → o banner some (a tela relê o total).
 */
export function PainelVarrer({ empresaId, categorias, onMudou, onFechar, foco = 'nome', onFoco }: { empresaId: string; categorias: CategoriaSimples[]; onMudou: () => void; onFechar: () => void; foco?: 'nome' | 'meio'; onFoco?: (f: 'nome' | 'meio') => void }) {
  const [d, setD] = useState<Varrer | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aberta, setAberta] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [feitos, setFeitos] = useState<Feito[]>([])
  const [ocupado, setOcupado] = useState(false)
  const carregar = useCallback(async () => {
    const r = await fetchComTimeout<Varrer>(`/api/empresas/${empresaId}/contas-pagar/varrer`)
    if (r.ok && r.data) setD(r.data); else setErro('não consegui ler as contas sem nome')
  }, [empresaId])
  useEffect(() => { void carregar() }, [carregar])
  const post = async <T,>(corpo: Record<string, unknown>) => fetchComTimeout<T>(`/api/empresas/${empresaId}/contas-pagar/varrer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
  const nomeDa = (id: string) => categorias.find((c) => c.id === id)?.name ?? 'categoria'
  const cats = categorias.filter((c) => (!c.type || c.type === 'EXPENSE') && c.name.toLowerCase().includes(busca.toLowerCase()))

  async function dar(l: LinhaDoVarrer, categoryId: string) {
    setOcupado(true); setErro(null)
    const r = await post<{ oferta: { supplierId: string | null; outras: number } }>({ acao: 'dar', contaId: l.id, categoryId })
    setOcupado(false)
    if (!r.ok || !r.data) { setErro(r.erro ?? 'não gravou'); return }
    setFeitos((f) => [{ chave: `nome:${l.id}`, campo: 'nome', contaId: l.id, categoria: nomeDa(categoryId), categoryId, supplierId: r.data!.oferta.supplierId, nome: l.nome, outras: r.data!.oferta.outras }, ...f])
    setAberta(null); setBusca('')
    await carregar(); onMudou()
  }
  /** ⭐ R159 — o MEIO na mesma passada: 1 clique grava SÓ esta conta (porta `darMeio`) e devolve a oferta */
  async function darMeioAqui(l: LinhaDoVarrer, meio: Meio) {
    setOcupado(true); setErro(null)
    const r = await post<{ oferta: { supplierId: string | null; outras: number } }>({ acao: 'dar-meio', contaId: l.id, meio })
    setOcupado(false)
    if (!r.ok || !r.data) { setErro(r.erro ?? 'não gravou'); return }
    setFeitos((f) => [{ chave: `meio:${l.id}`, campo: 'meio', contaId: l.id, categoria: ROTULO_DO_MEIO[meio], categoryId: '', meio, supplierId: r.data!.oferta.supplierId, nome: l.nome, outras: r.data!.oferta.outras }, ...f])
    await carregar(); onMudou()
  }
  async function aplicar(f: Feito) {
    if (!f.supplierId) return
    setOcupado(true)
    const r = await post<{ gravadas: Array<{ contaId: string }> }>(f.campo === 'meio'
      ? { acao: 'aplicar-outras-meio', supplierId: f.supplierId, meio: f.meio, exceto: [f.contaId] }
      : { acao: 'aplicar-outras', supplierId: f.supplierId, categoryId: f.categoryId, exceto: [f.contaId] })
    setOcupado(false)
    if (!r.ok || !r.data) { setErro(r.erro ?? 'não aplicou'); return }
    setFeitos((x) => x.map((y) => (y.chave === f.chave ? { ...y, aplicadas: r.data!.gravadas.map((g) => g.contaId) } : y)))
    await carregar(); onMudou()
  }
  async function lembrar(f: Feito) {
    if (!f.supplierId) return
    setOcupado(true)
    // a regra guarda o campo deste gesto; o outro que ela já sabia fica (a lib mescla)
    const r = await post<{ regraId: string }>(f.campo === 'meio' ? { acao: 'lembrar', supplierId: f.supplierId, meio: f.meio } : { acao: 'lembrar', supplierId: f.supplierId, categoryId: f.categoryId })
    setOcupado(false)
    if (!r.ok || !r.data) { setErro(r.erro ?? 'não lembrou'); return }
    setFeitos((x) => x.map((y) => (y.chave === f.chave ? { ...y, regraId: r.data!.regraId } : y)))
  }
  async function desfazer(f: Feito) {
    setOcupado(true)
    const ids = [f.contaId, ...(f.aplicadas ?? [])]
    const r = await post<unknown>({ acao: f.campo === 'meio' ? 'desfazer-meio' : 'desfazer', ids })
    if (r.ok && f.regraId) await post<unknown>({ acao: 'desfazer-regra', regraId: f.regraId })
    setOcupado(false)
    if (!r.ok) { setErro(r.erro ?? 'não desfez'); return }
    setFeitos((x) => x.filter((y) => y.chave !== f.chave))
    await carregar(); onMudou()
  }

  const restam = foco === 'meio' ? d?.semMeio.n ?? 0 : d?.total.n ?? 0
  const linhas = (d?.linhas ?? []).filter((l) => (foco === 'meio' ? !l.meio : l.semCategoria))
  return (
    <section id="painel-varrer" className={`${card} mt-3 scroll-mt-24`} style={{ background: 'var(--cap-varrer)', border: '1.5px solid var(--cap-banner-borda)', boxShadow: 'var(--cap-sh)' }} data-painel-varrer data-foco={foco}>
      <div className="flex flex-wrap items-center gap-[10px]">
        <span className={bl} style={{ color: 'var(--cap-abox-hoje-ink)' }}>VARRER · {restam} {foco === 'meio' ? 'SEM MEIO' : 'SEM NOME'}</span>
        {onFoco && d && (
          <span className="flex gap-1" role="tablist" data-foco-do-varrer>
            {(['nome', 'meio'] as const).map((f) => (
              <button key={f} type="button" role="tab" aria-selected={foco === f} onClick={() => onFoco(f)} className={amo}
                style={foco === f ? { background: 'var(--cap-indbg)', color: 'var(--cap-ligar-ink)' } : amoStyle} data-foco={f}>
                sem {f} · {f === 'meio' ? d.semMeio.n : d.total.n}
              </button>
            ))}
          </span>
        )}
        <Info titulo="Varrer"><p>Dê a categoria aqui mesmo, um clique por conta. Depois do primeiro, dá para aplicar às outras contas do mesmo fornecedor e lembrar para as próximas — sempre pelo seu clique, e tudo se desfaz.</p><p>A conciliação continua categorizando também: os dois balcões gravam na mesma conta.</p></Info>
        <span className="flex-1" />
        <span className={amo} style={amoStyle} data-restam>restam · {restam}</span>
        <button type="button" onClick={onFechar} className="text-[10px] font-extrabold" style={{ color: 'var(--cap-ink3)' }}>fechar ×</button>
      </div>
      {erro && <div className="mt-2 text-[12px] font-bold" style={{ color: 'var(--cap-ros)' }}>{erro}</div>}
      {feitos.map((f) => (
        <div key={f.chave} className="mt-2 flex flex-wrap items-center gap-2 rounded-[12px] px-3 py-2 text-[11.5px] font-extrabold" style={{ background: 'var(--cap-card)' }} data-feito={f.contaId}>
          <span style={{ color: 'var(--cap-k-verde-kv)' }}>✓ {f.nome} → {f.categoria}</span>
          <span className="flex-1" />
          {f.supplierId && f.outras > 0 && !f.aplicadas && <Sel destaque onClick={() => void aplicar(f)} disabled={ocupado} testid={f.campo === 'meio' ? 'aplicar-outras-meio' : 'aplicar-outras'}>+ aplicar às outras {f.outras} deste fornecedor</Sel>}
          {f.aplicadas && <span style={{ color: 'var(--cap-k-verde-kv)' }}>✓ {f.aplicadas.length} aplicadas</span>}
          {f.supplierId && !f.regraId && <Sel destaque onClick={() => void lembrar(f)} disabled={ocupado} testid="lembrar-regra">+ lembrar p/ as próximas</Sel>}
          {f.regraId && <span style={{ color: 'var(--cap-k-verde-kv)' }}>✓ lembrado</span>}
          <Sel onClick={() => void desfazer(f)} disabled={ocupado} testid="desfazer-varrer">↺ desfazer</Sel>
        </div>
      ))}
      <div className="mt-2 max-h-[420px] overflow-y-auto">
        {linhas.map((l, i) => {
          const sug = l.semCategoria ? l.sugestao : null
          const sugMeio = l.sugestaoMeio
          return (
            <div key={l.id} style={{ borderTop: i ? '1px dashed var(--cap-varrer-fio)' : undefined }} data-linha-varrer={l.id}>
              <div className="flex flex-wrap items-center gap-[10px] py-2 text-[12px] font-extrabold">
                <span className="min-w-0 truncate">{l.nome}{l.vencimento ? ` · ${dow(l.vencimento)} ${ddmm(l.vencimento)}` : ''}</span>
                {l.semDono && <span className="rounded-full px-2 py-[2px] text-[9.5px] font-extrabold" style={{ background: 'var(--cap-ambbg)', color: 'var(--cap-amb)' }}>dar fornecedor ⚠</span>}
                <span className="flex-1" />
                {sug && <Sel destaque onClick={() => void dar(l, sug.categoryId)} disabled={ocupado} testid="sugestao">✓ {nomeDa(sug.categoryId)} · sugestão</Sel>}
                {l.semCategoria
                  ? <Sel onClick={() => { setAberta(aberta === l.id ? null : l.id); setBusca('') }} disabled={ocupado} testid="escolher-categoria">escolher categoria ⌄</Sel>
                  : <span className="text-[10px] font-bold" style={{ color: 'var(--cap-k-verde-kv)' }} data-tem-categoria>categoria ✓</span>}
                {/* ⭐ R159 — o meio na MESMA passada: sugestão só com história; sem base → "meio ⌄" */}
                {!l.meio && sugMeio && <Sel destaque onClick={() => void darMeioAqui(l, sugMeio.meio)} disabled={ocupado} testid="sugestao-meio">✓ {ROTULO_DO_MEIO[sugMeio.meio]} · sugestão</Sel>}
                <MeioNaLinha meio={l.meio} fato={false} onEscolher={(m) => void darMeioAqui(l, m)} testid={`varrer-meio-${l.id}`} />
                {foco === 'meio' ? (l.outrasSemMeio > 0 && <span className="text-[10px] font-bold" style={{ color: 'var(--cap-ink3)' }}>+{l.outrasSemMeio} do mesmo fornecedor</span>)
                  : (l.outras > 0 && <span className="text-[10px] font-bold" style={{ color: 'var(--cap-ink3)' }}>+{l.outras} do mesmo fornecedor</span>)}
                <b className="text-[12.5px] tabular-nums">{fmt(l.valor)}</b>
              </div>
              {aberta === l.id && (
                <div className="mb-2 flex flex-wrap gap-2 rounded-[12px] p-[10px]" style={{ background: 'var(--cap-card)' }} data-seletor-categoria={l.id}>
                  <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="buscar categoria…" className="rounded-full px-[13px] py-[6px] text-[12px] outline-none" style={{ background: 'var(--cap-indbg)', color: 'var(--cap-ink)' }} />
                  {cats.slice(0, 16).map((c) => <button key={c.id} type="button" disabled={ocupado} onClick={() => void dar(l, c.id)} className="cap-act rounded-full px-[12px] py-[6px] text-[12px] font-bold" style={{ background: 'var(--cap-act)', color: 'var(--cap-ink2)' }} data-opcao-categoria={c.id}>{c.name}</button>)}
                  <span className="py-[6px] text-[11px] font-bold tabular-nums" style={{ color: 'var(--cap-ink3)' }}>{cats.length} de {categorias.length} categorias</span>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

function Sel({ children, onClick, disabled, destaque, testid }: { children: ReactNode; onClick: () => void; disabled?: boolean; destaque?: boolean; testid?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} data-testid={testid}
      className="cap-act rounded-full px-[11px] py-1 text-[10.5px] font-extrabold disabled:opacity-60"
      style={destaque ? { background: 'var(--cap-indbg)', color: 'var(--cap-ligar-ink)', border: '1px solid var(--cap-ligar-borda)' } : { background: 'var(--cap-card)', color: 'var(--cap-ink2)', border: '1px solid var(--cap-sel-borda)' }}>
      {children}
    </button>
  )
}

// ─────────────────────────── POR FORNECEDOR ───────────────────────────
export function PorFornecedorCard({ linhas, mes, onBuscar }: { linhas: LinhaDoFornecedor[]; mes: string; onBuscar: (l: LinhaDoFornecedor) => void }) {
  const max = Math.max(0, ...linhas.map((l) => l.total))
  return (
    <section className={card} style={cardStyle} data-por-fornecedor>
      <div className="flex flex-wrap items-center gap-[10px]">
        <span className={bl} style={{ color: 'var(--cap-ink3)' }}>POR FORNECEDOR · {MESES_NOME[Number(mes.slice(5, 7)) - 1]}</span>
        <Info titulo="Por fornecedor"><p>Os 8 maiores do mês: o que já foi pago (pagas no mês) e o que falta pagar (em aberto com vencimento no mês). Clique para ver as contas dele.</p></Info>
        <span className="flex-1" />
        <span className="rounded-full px-[10px] py-[3px] text-[10.5px] font-extrabold" style={{ background: 'var(--cap-verbg)', color: 'var(--cap-k-verde-kv)' }}>■ pago</span>
        <span className="rounded-full px-[10px] py-[3px] text-[10.5px] font-extrabold" style={{ background: 'var(--cap-indbg)', color: 'var(--cap-ligar-ink)' }}>■ a pagar</span>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-x-[22px] gap-y-[9px] md:grid-cols-2">
        {linhas.map((l, i) => (
          <button type="button" key={l.chave} onClick={() => onBuscar(l)} className="flex items-center gap-[10px] text-left text-[11.5px] font-bold" title={`${l.nome} · pago ${fmt(l.pago)} · a pagar ${fmt(l.aPagar)}`} data-fornecedor={l.chave}>
            <span className="w-[150px] truncate md:w-[218px]">{l.semDono ? `"${l.nome}"` : l.nome}{l.semDono && <span className="ml-1 rounded-full px-2 py-[2px] text-[9.5px] font-extrabold" style={{ background: 'var(--cap-ambbg)', color: 'var(--cap-amb)' }}>dar nome ⚠</span>}</span>
            <span className="h-[13px] flex-1 overflow-hidden rounded-[5px]" style={{ background: 'var(--cap-abar)' }}>
              <span className="cap-hbar flex h-full overflow-hidden rounded-[5px]" style={{ width: `${max > 0 ? ((l.total / max) * 100).toFixed(1) : 0}%` }}>
                {l.pago > 0 && <i className="block h-full" style={{ width: `${((l.pago / l.total) * 100).toFixed(1)}%`, background: 'var(--cap-ver)' }} />}
                {l.aPagar > 0 && <i className="block h-full" style={{ width: `${((l.aPagar / l.total) * 100).toFixed(1)}%`, background: 'var(--cap-ind)' }} />}
              </span>
            </span>
            <span className="w-[92px] text-right font-extrabold"><Conta v={l.total} como="fmt" i={i} /></span>
          </button>
        ))}
        {linhas.length === 0 && <span className="text-[11.5px] font-bold tabular-nums" style={{ color: 'var(--cap-ink3)' }}>0 fornecedores · R$ 0,00</span>}
      </div>
    </section>
  )
}

// ─────────────────────────── recorrência + folha ───────────────────────────
export interface CandidatoComProva { supplierId: string; fornecedor: string; valor: number; aproximado: boolean; dia: number; categoryId: string | null; vezes: number; meses: number; datas: string[]; certeiro: boolean }
export interface Ligada { id: string; fornecedor: string; valor: number; dia: number | null; geradas: number }
export interface DadosDaRecorrencia { candidatos: CandidatoComProva[]; certeiros: number; ligadas: Ligada[]; folha: Array<{ mes: string; folhas: number; contas: number }> }

const MESES_CURTO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

export function RecorrenciaEFolha({ empresaId, onMudou, folha, onAbrirFolha }: { empresaId: string; onMudou: () => void; folha: ReactNode; onAbrirFolha: () => void }) {
  const [d, setD] = useState<DadosDaRecorrencia | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const carregar = useCallback(async () => {
    const r = await fetchComTimeout<DadosDaRecorrencia>(`/api/empresas/${empresaId}/contas-pagar/recorrencia`)
    if (r.ok && r.data) setD(r.data); else setErro('não consegui ler as repetições')
  }, [empresaId])
  useEffect(() => { void carregar() }, [carregar])
  const post = async (corpo: Record<string, unknown>, chave: string) => {
    setOcupado(chave); setErro(null)
    const r = await fetchComTimeout<unknown>(`/api/empresas/${empresaId}/contas-pagar/recorrencia`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
    setOcupado(null)
    if (!r.ok) { setErro(r.erro ?? 'não gravou'); return }
    await carregar(); onMudou()
  }
  const usos = (d?.folha ?? []).reduce((s, f) => s + f.folhas, 0)
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-[1.5fr_1fr]">
      <section className={card} style={cardStyle} id="painel-recorrencia" data-painel-recorrencia>
        <div className="flex flex-wrap items-center gap-[10px]">
          <span className={bl} style={{ color: 'var(--cap-ink3)' }}>O MÊS QUE SE REPETE</span>
          <Info titulo="O mês que se repete"><p>ligar gera as 3 próximas contas — editáveis, com rastro; valor ~ quando varia. Nunca liga sozinho.</p><p>Desligar para de gerar; as contas que já nasceram ficam.</p></Info>
          <span className="flex-1" />
          <span className={amo} style={amoStyle} data-contagem-recorrencia>ligadas · {d?.ligadas.length ?? 0} · detectados · {d?.candidatos.length ?? 0}</span>
        </div>
        {erro && <div className="mt-2 text-[12px] font-bold" style={{ color: 'var(--cap-ros)' }}>{erro}</div>}
        <div className="mt-[11px] flex max-h-[300px] flex-wrap gap-[10px] overflow-y-auto">
          {(d?.ligadas ?? []).map((l) => (
            <div key={l.id} className="cap-vivo flex items-center gap-3 rounded-[13px] px-[14px] py-[10px]" style={{ border: '1px solid var(--cap-act-verde-borda)', background: 'var(--cap-verbg)' }} data-ligada={l.id}>
              <span><span className="block text-[15px] font-extrabold tabular-nums">{l.fornecedor} {fmt(l.valor)}</span>
                <span className="block text-[10px] font-bold tabular-nums" style={{ color: 'var(--cap-ink3)' }}>ligada ✓ · dia {String(l.dia ?? 0).padStart(2, '0')} · {l.geradas} geradas</span></span>
              <Sel onClick={() => void post({ acao: 'desligar', scheduleId: l.id }, l.id)} disabled={ocupado === l.id} testid="desligar">desligar</Sel>
            </div>
          ))}
          {(d?.candidatos ?? []).map((c) => (
            <div key={c.supplierId} className="cap-vivo flex items-center gap-3 rounded-[13px] px-[14px] py-[10px]" style={{ border: '1px solid var(--cap-line)' }} data-candidato={c.supplierId}>
              <span><span className="block text-[15px] font-extrabold tabular-nums">{c.fornecedor} {c.aproximado ? '~' : ''}{fmt(c.valor)}</span>
                <span className="block text-[10px] font-bold tabular-nums" style={{ color: 'var(--cap-ink3)' }} data-prova>visto {c.vezes}× · {c.meses} meses · {c.datas.map(ddmm).join(' · ')}</span></span>
              <button type="button" disabled={ocupado === c.supplierId} onClick={() => void post({ supplierId: c.supplierId, valor: c.valor, dia: c.dia, categoryId: c.categoryId, aproximado: c.aproximado }, c.supplierId)}
                className="cap-act rounded-full px-[11px] py-1 text-[10.5px] font-extrabold" style={{ background: 'var(--cap-indbg)', color: 'var(--cap-ligar-ink)', border: '1px solid var(--cap-ligar-borda)' }} data-ligar>ligar ⌄</button>
            </div>
          ))}
        </div>
      </section>
      <section className={card} style={cardStyle} data-folha-card>
        <div className="flex flex-wrap items-center gap-[10px]">
          <span className={bl} style={{ color: 'var(--cap-ink3)' }}>FOLHA EM LOTE</span>
          <Info titulo="Folha em lote"><p>repete a folha do mês passado ou cola a lista (nome; valor) — cada conta nasce ligada ao funcionário.</p></Info>
          <span className="flex-1" />
          <span className={amo} style={amoStyle} data-usos-folha>usos · {usos}</span>
        </div>
        <div className="mt-[11px] flex flex-wrap gap-[10px]">
          <div className="cap-vivo flex items-center gap-3 rounded-[13px] px-[14px] py-[10px]" style={{ border: '1px solid var(--cap-line)' }}>
            <span>{(d?.folha ?? []).map((f, i) => (
              <span key={f.mes} className={i === 0 ? 'block text-[15px] font-extrabold tabular-nums' : 'block text-[10px] font-bold tabular-nums'} style={i ? { color: 'var(--cap-ink3)' } : undefined} data-folha-mes={f.mes}>
                {MESES_CURTO[Number(f.mes.slice(5, 7)) - 1]} · {f.folhas} {f.folhas === 1 ? 'folha' : 'folhas'}
              </span>
            ))}</span>
            <button type="button" onClick={onAbrirFolha} className="cap-act rounded-full px-[11px] py-1 text-[10.5px] font-extrabold" style={{ background: 'var(--cap-indbg)', color: 'var(--cap-ligar-ink)', border: '1px solid var(--cap-ligar-borda)' }} data-abrir-folha>abrir →</button>
          </div>
        </div>
        {folha}
      </section>
    </div>
  )
}
