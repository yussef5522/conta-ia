'use client'

/**
 * ⭐⭐ O HERO DA LEI v3 (`docs/contas-referencia.html`): os 4 cartões em PESO IGUAL — vencidas rosa,
 * vence hoje âmbar, a vencer índigo, pagas verde ("X conciliadas · Y sem vínculo") — + o RADAR da
 * semana. O cartão É o filtro (clicar de novo volta à lista inteira), como na tela de hoje.
 * ⛔ Zero prosa: só número e rótulo.
 */
import type { EscopoEmAberto, MedidaDoTempo } from '@/lib/contas-pagar/rotulo-do-tempo'
import type { Radar } from '@/lib/contas-pagar/radar'
import { CARTOES_DO_HERO, HERO_FUNDO, HERO_VIDA, PELE_CONTAS, RADAR } from '@/lib/contas-pagar/pele-das-contas'

const brl = (n: number) => `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const mil = (n: number) => Math.round(n).toLocaleString('pt-BR')
const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export interface PagasDoHero { label: string; total: number; contagem: number; conciliadas: number; semVinculo: number; ativo: boolean; onEscolher: () => void }

const ORDEM: EscopoEmAberto[] = ['VENCIDA', 'VENCE_HOJE', 'A_PAGAR']

export function HeroDasContas({ medidas, escopoAtivo, onEscolherEscopo, pagas, radar, totalEmAberto }: {
  medidas: Partial<Record<EscopoEmAberto, MedidaDoTempo>>
  /** ⭐ herdado dos cartões do tempo: a Σ dos 3 estados TEM que fechar com o total em aberto */
  totalEmAberto: number
  escopoAtivo?: string
  onEscolherEscopo: (e: EscopoEmAberto | undefined) => void
  pagas: PagasDoHero
  radar: Radar | null
}) {
  const maxDia = Math.max(1, ...(radar?.dias.map((d) => d.v) ?? [1]))
  const somaDosEstados = ORDEM.reduce((acc, e) => acc + (medidas[e]?.total ?? 0), 0)
  const fecha = Math.abs(somaDosEstados - totalEmAberto) < 0.02
  const cartao = (k: keyof typeof CARTOES_DO_HERO, rotulo: string, valor: string, sub: React.ReactNode, ativo: boolean, onClick: () => void, testId: string) => {
    const c = CARTOES_DO_HERO[k]
    return (
      <button type="button" onClick={onClick} data-testid={testId} data-cartao-hero={k} aria-pressed={ativo}
        className="relative overflow-hidden rounded-[18px] px-[18px] py-[14px] text-left transition-transform hover:-translate-y-0.5"
        style={{ background: c.fundo, outline: ativo ? `3px solid ${c.ver}` : c.contorno, outlineOffset: 0 }}>
        {/* ⭐ v5 — o brilho branco do canto (`.hstat::after`) */}
        <span aria-hidden className="pointer-events-none absolute right-[-50px] top-[-100px] h-[210px] w-[210px] rounded-full" style={{ background: HERO_VIDA.brilhoDoCartao }} data-brilho-do-cartao />
        <div className="relative flex items-center gap-[7px] text-[10.5px] font-extrabold tracking-[.09em]" style={{ color: PELE_CONTAS.ink2 }}>
          <span className="flex h-[24px] w-[24px] flex-none items-center justify-center rounded-full text-[11px] text-white" style={{ background: c.icone, boxShadow: HERO_VIDA.sombraDoIcone }}>{c.marca}</span>
          <span className="truncate">{rotulo}</span>
        </div>
        <div className="relative z-[1] mt-[5px] whitespace-nowrap text-[19px] font-extrabold tabular-nums tracking-[-.02em] md:text-[28px]" style={{ color: c.valor }} data-valor-do-hero>{valor}</div>
        <div className="relative mt-[2px] text-[10.5px] tabular-nums md:text-[11.5px]" style={{ color: PELE_CONTAS.ink2 }}>{sub}</div>
      </button>
    )
  }
  return (
    <div className="relative mb-[14px] overflow-hidden rounded-[20px] px-4 pb-[14px] pt-4 md:rounded-[24px] md:px-[22px] md:pb-[18px] md:pt-5" style={{ background: HERO_FUNDO, boxShadow: PELE_CONTAS.sh }} data-hero-contas>
      <span aria-hidden className="pointer-events-none absolute left-[-80px] top-[-200px] h-[420px] w-[420px] rounded-full" style={{ background: HERO_VIDA.brilhoDoHero }} />
      <div className="relative mb-[12px] grid grid-cols-2 gap-[9px] md:mb-[15px] md:grid-cols-[1fr_1fr_1.1fr_1.25fr] md:gap-[13px]">
        {ORDEM.map((e) => {
          const m = medidas[e]
          const ativo = escopoAtivo === e
          const extra = e === 'A_PAGAR' && radar ? <> · semana: {radar.semana.n} · {fmt(radar.semana.v)}</> : null
          return <div key={e}>{cartao(e, m?.rotulo ?? '', !m || m.contagem === 0 ? 'nada' : brl(m.total),
            !m || m.contagem === 0 ? null : <>{m.contagem} {m.contagem === 1 ? 'conta' : 'contas'}{extra} · <span className="font-extrabold" style={{ color: CARTOES_DO_HERO[e].ver }}>ver →</span></>,
            ativo, () => onEscolherEscopo(ativo ? undefined : e), `cartao-escopo-${e}`)}</div>
        })}
        <div>{cartao('PAGA', pagas.label.toUpperCase(), brl(pagas.total),
          <>{pagas.contagem} {pagas.contagem === 1 ? 'conta' : 'contas'} · {pagas.conciliadas} conciliadas · <span className="font-extrabold" style={{ color: pagas.semVinculo ? PELE_CONTAS.amb : PELE_CONTAS.ver }} data-sem-vinculo>{pagas.semVinculo} sem vínculo</span></>,
          pagas.ativo, pagas.onEscolher, 'cartao-pagas')}</div>
      </div>
      {/* ⛔ o invariante dos cartões do tempo (herdado): se a Σ não fecha, a tela GRITA */}
      {!fecha && (
        <div className="relative mb-2 text-[10.5px] font-semibold tabular-nums" style={{ color: PELE_CONTAS.ros }} data-soma-nao-fecha>
          ⛔ a Σ dos estados ({brl(somaDosEstados)}) não fecha com o total em aberto ({brl(totalEmAberto)}) — me avise
        </div>
      )}
      {radar && (
        <div className="relative overflow-x-auto rounded-[18px] px-3 pb-[9px] pt-[11px] md:px-[18px] md:pb-[11px] md:pt-[13px]" style={{ background: RADAR.fundo }} data-radar>
          <div className="mb-[10px] flex items-baseline gap-2 text-[11px] font-extrabold tracking-[.1em]" style={{ color: PELE_CONTAS.ink3 }}>
            O RADAR DA SEMANA
            <span className="ml-auto hidden text-[12px] font-bold tracking-normal tabular-nums md:inline" style={{ color: PELE_CONTAS.ink2 }}>
              {radar.dias[1]?.rotulo.slice(0, 3).toLowerCase()}→{radar.dias[6]?.rotulo.slice(0, 3).toLowerCase()} = {radar.semana.n} contas · {brl(radar.semana.v)} · além da semana: {radar.alem.n} · {fmt(radar.alem.v)}
            </span>
          </div>
          <div className="grid w-max grid-cols-[repeat(7,52px)] items-end gap-[7px] md:w-auto md:grid-cols-7 md:gap-[10px]">
            {radar.dias.map((d) => (
              <div key={d.dia} className="text-center" data-dia-radar={d.dia} data-hoje={d.hoje || undefined}>
                <div className="mb-[7px] flex h-[60px] items-end justify-center md:h-[86px]">
                  <div className="relative w-[34px] rounded-[9px_9px_4px_4px] md:w-[46px]" style={{ height: `${Math.max(4, Math.round((d.v / maxDia) * 66))}px`, background: d.hoje ? RADAR.hoje : RADAR.barra, boxShadow: d.hoje ? RADAR.hojeSombra : RADAR.barraSombra }}>
                    <span className="absolute left-1/2 top-[-17px] -translate-x-1/2 whitespace-nowrap text-[9.5px] font-extrabold tabular-nums md:top-[-19px] md:text-[11px]" style={{ color: PELE_CONTAS.ink2 }}>{d.v ? mil(d.v) : '—'}</span>
                  </div>
                </div>
                <div className="text-[11.5px] font-bold" style={{ color: d.hoje ? PELE_CONTAS.amb : PELE_CONTAS.ink2 }}>
                  {d.rotulo}{d.hoje && <span className="ml-1 inline-block rounded-full px-[6px] py-px align-[1px] text-[9px] font-extrabold tracking-[.08em] text-white" style={{ background: PELE_CONTAS.amb }}>HOJE</span>}
                </div>
                <div className="text-[10.5px] tabular-nums" style={{ color: PELE_CONTAS.ink3 }}>{d.n} {d.n === 1 ? 'conta' : 'contas'}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
