'use client'

/**
 * ⭐⭐ R197 ①②③ — O TOPO E OS CARTÕES (lei `docs/cap-referencia-v2.html`, 16/12/2026).
 *
 * Topo: CONTAS A PAGAR · o MÊS (o navegador volta — R203 ④: ele governa só o que é FLUXO) · ⓘ · removidas · CSV ·
 * imprimir · importar · nova conta ⌄ (avulsa · folha em lote · recorrente). DDA desligado: a pílula não se desenha.
 *
 * EM ABERTO (herói) = vencidas + hoje + a vencer, com a barra de 3 segmentos na proporção — é a SOMA dos 3
 * escopos que a tela já tem (nenhum número novo) e a trava ⛔ do Σ (R152 ③ · R160 ④) acusa AQUI.
 * Os 4 cartões seguem soberanos (R160 ③) e clicáveis: rótulo + número + 1 linha; PAGAS com a tríade.
 */
import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { mesVizinho, rotuloDoMes } from '@/lib/periodo/mes-corrente'
import type { EscopoEmAberto, MedidaDoTempo } from '@/lib/contas-pagar/rotulo-do-tempo'
import type { TriadeDasPagas } from '@/lib/contas-pagar/lista-da-lei'
import { Conta } from '@/components/contas-pagar/lei/MesaViva'
import { ExportButton } from '@/components/contas-pagar/ExportButton'
import { MenuDaFamilia } from '@/components/familia/menu-da-familia'
import { IcAlerta, IcCalendario, IcCheck, IcChevB, IcChevD, IcChevE, IcImprimir, IcMais, IcRelogio, IcRemovidas, IcSubir } from './icones'
import { useRef } from 'react'

const contas = (n: number) => `${n} ${n === 1 ? 'conta' : 'contas'}`
const pct = (v: number, t: number) => (t > 0 ? `${((v / t) * 100).toFixed(1)}%` : '0%')

/** ⓘ da família: o "porquê" mora aqui, nunca em prosa na tela (R190) */
export function Inf({ children, titulo }: { children: ReactNode; titulo: string }) {
  const [aberto, setAberto] = useState(false)
  const ref = useRef<HTMLDivElement | null>(null)
  return (
    <span className="relative inline-flex" data-inf={titulo}>
      <button type="button" className="inf" aria-label={titulo} aria-expanded={aberto} onClick={(e) => { e.stopPropagation(); setAberto((x) => !x) }}>i</button>
      {aberto && (
        <span className="absolute left-0 top-[calc(100%+6px)] z-20" style={{ width: 300 }}>
          <MenuDaFamilia ref={ref} onFechar={() => setAberto(false)} pararClique>
            <span className="block px-[10px] py-[7px] text-[12.5px] leading-[1.45]" style={{ color: 'var(--rcb-ink2)' }}>{children}</span>
          </MenuDaFamilia>
        </span>
      )}
    </span>
  )
}

export function TopoDasContas({ empresaId, mes, onMes, filtersQS, selecionadas, escreve, onFolha, onRecorrente }: {
  empresaId: string
  mes: string
  onMes: (m: string) => void
  filtersQS: string
  selecionadas: string[]
  escreve: boolean
  onFolha: () => void
  onRecorrente: () => void
}) {
  const [nova, setNova] = useState(false)
  const ref = useRef<HTMLDivElement | null>(null)
  return (
    <header className="top" data-inv="A" data-cabecalho>
      <h1 className="ttl">CONTAS A PAGAR</h1>
      {/* ⭐ R203 ④ — o mês do topo: governa as PAGAS, o POR FORNECEDOR e a FOLHA; o que está em aberto nunca recorta */}
      <span className="mes num" data-inv="G1" data-mes={mes}>
        <button type="button" aria-label="mês anterior" onClick={() => onMes(mesVizinho(mes, -1))} data-mes-anterior><i><IcChevE /></i></button>
        <span className="capitalize">{rotuloDoMes(mes).split(' ')[0]}</span>
        <button type="button" aria-label="mês seguinte" onClick={() => onMes(mesVizinho(mes, 1))} data-mes-seguinte><i><IcChevD /></i></button>
      </span>
      <Inf titulo="o mês do topo">O mês recorta só o que é fluxo: as pagas, o por fornecedor e a folha. Vencidas, hoje e a vencer mostram tudo que está em aberto.</Inf>
      <span className="sp" />
      <a className="btn ghost" href="/contas-a-pagar/removidas" data-inv="A3"><IcRemovidas /><span>removidas</span></a>
      <ExportButton empresaId={empresaId} filtersQS={filtersQS} selectedIds={selecionadas.length ? selecionadas : undefined} disabled={!empresaId} />
      <button type="button" className="btn ghost" onClick={() => window.print()} disabled={!empresaId} data-testid="print-button" data-inv="A5"><IcImprimir /><span>imprimir</span></button>
      {escreve && <Link className="btn ghost" href={empresaId ? `/empresas/${empresaId}/contas-pagar/import` : '#'} aria-label="Importar Excel" data-inv="A6"><IcSubir /><span>importar</span></Link>}
      {escreve && (
        <span className="relative inline-flex">
          <button type="button" className="btn pri" onClick={() => setNova((x) => !x)} disabled={!empresaId} aria-label="Nova conta a pagar" aria-expanded={nova} data-testid="nova-conta-menu" data-inv="A7">
            <IcMais />nova conta<IcChevB s={12} w={2.4} />
          </button>
          {nova && (
            <span className="absolute right-0 top-[calc(100%+6px)] z-30" style={{ width: 232 }}>
              <MenuDaFamilia ref={ref} onFechar={() => setNova(false)}>
                <Link role="menuitem" className="mi" href={`/contas-a-pagar/nova${empresaId ? `?empresaId=${empresaId}` : ''}`} data-testid="nova-avulsa">avulsa</Link>
                <button type="button" role="menuitem" className="mi" onClick={() => { setNova(false); onFolha() }} data-testid="nova-folha">folha em lote</button>
                <button type="button" role="menuitem" className="mi" onClick={() => { setNova(false); onRecorrente() }} data-testid="nova-recorrente">recorrente</button>
              </MenuDaFamilia>
            </span>
          )}
        </span>
      )}
    </header>
  )
}

export interface PagasDoTopo { rotulo: string; total: number; contagem: number; triade: TriadeDasPagas; ativo: boolean; onEscolher: () => void }

export function CartoesDasContas({ medidas, totalEmAberto, escopoAtivo, onEscolherEscopo, onVerVencidas, pagas, diaDeHoje }: {
  medidas: Partial<Record<EscopoEmAberto, MedidaDoTempo>>
  /** o total em aberto que a página já mede (a trava do Σ confere contra ele) */
  totalEmAberto: number
  escopoAtivo?: string
  onEscolherEscopo: (e: EscopoEmAberto | undefined) => void
  /** "ver" do VENCIDAS: a aba vencidas já ordenada por valor, maior primeiro (R153 ⑤) */
  onVerVencidas: () => void
  pagas: PagasDoTopo
  /** "TER 15" — o rótulo do VENCE HOJE */
  diaDeHoje: string
}) {
  const m = (e: EscopoEmAberto) => medidas[e] ?? { contagem: 0, total: 0, rotulo: '' }
  const venc = m('VENCIDA'), hoje = m('VENCE_HOJE'), av = m('A_PAGAR')
  // ⭐ R197 ② — EM ABERTO é a SOMA dos 3 escopos que a tela já tem
  const emAberto = { n: venc.contagem + hoje.contagem + av.contagem, v: Math.round((venc.total + hoje.total + av.total) * 100) / 100 }
  const fecha = Math.abs(emAberto.v - totalEmAberto) < 0.02
  const vitoria = venc.contagem === 0
  const clica = (e: EscopoEmAberto) => () => onEscolherEscopo(escopoAtivo === e ? undefined : e)
  const tecla = (f: () => void) => (ev: React.KeyboardEvent) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); f() } }
  const pagasT = pagas.triade.conciliadas + pagas.triade.noCaixa + pagas.triade.aguardando
  return (
    <section className="kpis cap" data-cartoes-do-topo>
      <div className="hero vivo num" data-card="EM ABERTO" data-inv="B1" data-testid="cartao-em-aberto">
        <i className="veil v1" />
        <i className="veil v2" />
        <div className="kl">EM ABERTO</div>
        <div className="kn disp" data-valor-do-hero><Conta v={emAberto.v} i={0} /></div>
        <div className="km" data-em-aberto-n={emAberto.n}>{contas(emAberto.n)}</div>
        <div className="seg" data-barra-em-aberto>
          <i className="s-venc" style={{ width: pct(venc.total, emAberto.v) }} data-seg="VENCIDA" />
          <i className="s-hoje" style={{ width: pct(hoje.total, emAberto.v) }} data-seg="VENCE_HOJE" />
          <i className="s-av" style={{ width: pct(av.total, emAberto.v) }} data-seg="A_PAGAR" />
        </div>
        {/* ⛔ R152 ③ · R160 ④ — a trava do Σ acusa AQUI (só acende em defeito real: os cards são soberanos) */}
        {!fecha && <div className="km" data-soma-nao-fecha>⛔ a Σ não fecha com o total em aberto · R$ {totalEmAberto.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</div>}
      </div>

      {/* ⛔ R152 ② (de pé na v2) — VENCIDAS ZERADA é VITÓRIA: verde-calmo, "R$ 0,00" · "0 contas ✓"; nunca rose, nunca palavra */}
      <div className="kpi num" style={{ ['--glow' as string]: vitoria ? 'var(--rcb-verbg)' : 'var(--rcb-rosbg)' }} role="button" tabIndex={0} onClick={clica('VENCIDA')} onKeyDown={tecla(clica('VENCIDA'))}
        aria-pressed={escopoAtivo === 'VENCIDA'} data-on={escopoAtivo === 'VENCIDA' || undefined} data-card="VENCIDAS" data-inv="B1a" data-testid="cartao-escopo-VENCIDA" data-tom={vitoria ? 'verde' : 'ros'}>
        <div className="kh"><span className="kl" style={{ color: vitoria ? 'var(--rcb-ver)' : 'var(--rcb-ros)' }}>VENCIDAS</span><span className="sp" />
          <span className="tile" style={vitoria ? { background: 'var(--rcb-verbg)', color: 'var(--rcb-ver)' } : { background: 'var(--rcb-rosbg)', color: 'var(--rcb-ros)' }}>{vitoria ? <IcCheck /> : <IcAlerta />}</span></div>
        <div className="kn disp" data-valor-do-hero><Conta v={venc.total} i={1} /></div>
        <div className="km">{vitoria ? <>0 contas ✓</> : <>{contas(venc.contagem)} · <button type="button" className="lk" onClick={(e) => { e.stopPropagation(); onVerVencidas() }} data-testid="vencidas-ver">ver</button></>}</div>
        <div className="bar"><i style={{ width: pct(venc.total, emAberto.v), background: 'var(--rcb-rosfill)' }} /></div>
      </div>

      <div className="kpi num" style={{ ['--glow' as string]: 'var(--rcb-ambbg)' }} role="button" tabIndex={0} onClick={clica('VENCE_HOJE')} onKeyDown={tecla(clica('VENCE_HOJE'))}
        aria-pressed={escopoAtivo === 'VENCE_HOJE'} data-on={escopoAtivo === 'VENCE_HOJE' || undefined} data-card="VENCE HOJE" data-inv="B1b" data-testid="cartao-escopo-VENCE_HOJE">
        <div className="kh"><span className="kl" style={{ color: 'var(--rcb-amb)' }}>VENCE HOJE<span className="x"> · {diaDeHoje}</span></span><span className="sp" /><span className="tile" style={{ background: 'var(--rcb-ambbg)', color: 'var(--rcb-amb)' }}><IcRelogio /></span></div>
        <div className="kn disp" data-valor-do-hero><Conta v={hoje.total} i={2} /></div>
        <div className="km">{contas(hoje.contagem)}{hoje.contagem > 0 && <> · <span className="lk">ver</span></>}</div>
        <div className="bar"><i style={{ width: pct(hoje.total, emAberto.v), background: 'var(--rcb-ambfill)' }} /></div>
      </div>

      <div className="kpi num" style={{ ['--glow' as string]: 'var(--rcb-indbg)' }} role="button" tabIndex={0} onClick={clica('A_PAGAR')} onKeyDown={tecla(clica('A_PAGAR'))}
        aria-pressed={escopoAtivo === 'A_PAGAR'} data-on={escopoAtivo === 'A_PAGAR' || undefined} data-card="A VENCER" data-inv="B1c" data-testid="cartao-escopo-A_PAGAR">
        <div className="kh"><span className="kl" style={{ color: 'var(--rcb-ind)' }}>A VENCER</span><span className="sp" /><span className="tile" style={{ background: 'var(--rcb-indbg)', color: 'var(--rcb-ind)' }}><IcCalendario /></span></div>
        <div className="kn disp" data-valor-do-hero><Conta v={av.total} i={3} /></div>
        <div className="km">{contas(av.contagem)}{av.contagem > 0 && <> · <span className="lk">ver</span></>}</div>
        <div className="bar"><i style={{ width: pct(av.total, emAberto.v), background: 'var(--rcb-indfill)' }} /></div>
      </div>

      <div className="kpi num" style={{ ['--glow' as string]: 'var(--rcb-verbg)' }} role="button" tabIndex={0} onClick={pagas.onEscolher} onKeyDown={tecla(pagas.onEscolher)}
        aria-pressed={pagas.ativo} data-on={pagas.ativo || undefined} data-card="PAGAS" data-inv="B1d" data-testid="cartao-pagas">
        <div className="kh"><span className="kl" style={{ color: 'var(--rcb-ver)' }}>{pagas.rotulo}</span><span className="sp" /><span className="tile" style={{ background: 'var(--rcb-verbg)', color: 'var(--rcb-ver)' }}><IcCheck /></span></div>
        <div className="kn disp" data-valor-do-hero><Conta v={pagas.total} i={4} /></div>
        {/* ⭐ R156 + R197 ③ — a tríade mora AQUI (e saiu do cabeçalho do grupo) */}
        <div className="km" data-triade><span className="nw">banco {pagas.triade.conciliadas} ·</span> <span className="nw">caixa {pagas.triade.noCaixa} ·</span> <span className="nw">aguard. {pagas.triade.aguardando}</span></div>
        <div className="bar"><span className="duo2">
          <i style={{ width: pct(pagas.triade.conciliadas + pagas.triade.aguardando, pagasT), background: 'var(--rcb-verfill)' }} />
          <i style={{ width: pct(pagas.triade.noCaixa, pagasT), background: 'var(--rcb-verline)' }} />
        </span></div>
      </div>
    </section>
  )
}
