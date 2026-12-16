/**
 * ⭐ R196 ④ / R204 ② — os ícones de TRAÇO da lei `docs/cap-referencia-v2.html`, copiados path a path (zero emoji).
 * Cada ícone herda a cor do texto (`currentColor`); tamanho e traço são os do arquivo.
 */
import type { ReactNode } from 'react'

function Svg({ s = 14, w = 1.9, children }: { s?: number; w?: number; children: ReactNode }) {
  return (
    <svg className="ic" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}
type P = { s?: number; w?: number }
const p = (d: string, s: number, w: number) => function Icone(o: P) { return <Svg s={o.s ?? s} w={o.w ?? w}><path d={d} /></Svg> }

export const IcChevE = p('M15 6l-6 6 6 6', 12, 2.2)
export const IcChevD = p('M9 6l6 6-6 6', 12, 2.2)
export const IcChevB = p('M6 9l6 6 6-6', 12, 2.2)
export const IcRemovidas = p('M3 5h18v4H3zM5 9v10h14V9M10 13h4', 14, 1.9)
export const IcBaixar = p('M12 4v11M7 11l5 5 5-5M5 20h14', 14, 1.9)
export const IcImprimir = p('M7 9V4h10v5M7 17H4.5v-6a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v6H17M7 14h10v6H7z', 14, 1.9)
export const IcSubir = p('M12 16V5M7 9l5-5 5 5M5 20h14', 14, 1.9)
export const IcMais = p('M12 5v14M5 12h14', 14, 2.3)
export const IcCheck = p('M4.5 12.5l5 5L19.5 7', 15, 1.9)
export const IcBoleto = p('M4 6v12M7.5 6v12M10 6v12M13.5 6v12M16 6v12M20 6v12', 13, 1.9)
export const IcSeta = p('M5 12h14M13 6l6 6-6 6', 12, 2.3)
export const IcRecolher = p('M7 9l5-4 5 4M7 15l5 4 5-4', 14, 2)
export const IcFechar = p('M6 6l12 12M18 6L6 18', 12, 2.3)
export const IcDesfazer = p('M8 7L4 11l4 4M4 11h10a5 5 0 0 1 0 10h-3', 12, 1.9)
export const IcOrdenar = p('M7 5v14M3.5 15.5L7 19l3.5-3.5M14 7h7M14 12h5M14 17h3', 10, 2)
export const IcEditar = p('M4 20h4.2L19.4 8.8a2 2 0 0 0 0-2.8l-1.4-1.4a2 2 0 0 0-2.8 0L4 15.8zM13.5 6.5l4 4', 14, 1.9)
export const IcBanco = p('M3.5 9.5L12 4.5l8.5 5M5.5 10v7M10 10v7M14 10v7M18.5 10v7M3.5 19.5h17', 14, 1.9)
export const IcRepetir = p('M17 3l3.5 3.5L17 10M3.5 11V9.5a3 3 0 0 1 3-3h14M7 21l-3.5-3.5L7 14M20.5 13v1.5a3 3 0 0 1-3 3h-14', 14, 1.9)
export const IcExcluir = p('M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5', 14, 1.9)
export const IcDesmarcar = p('M8 7L4 11l4 4M4 11h11', 14, 1.9)

export function IcAlerta(o: P) { return <Svg s={o.s ?? 15} w={o.w ?? 1.9}><path d="M12 4l9 16H3z" /><path d="M12 10v4.5M12 17.3v.1" /></Svg> }
export function IcRelogio(o: P) { return <Svg s={o.s ?? 15} w={o.w ?? 1.9}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></Svg> }
export function IcHistorico(o: P) { return <Svg s={o.s ?? 14} w={o.w ?? 1.9}><circle cx="12" cy="12" r="8.2" /><path d="M12 7.5V12l3 2" /></Svg> }
export function IcCalendario(o: P) { return <Svg s={o.s ?? 15} w={o.w ?? 1.9}><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></Svg> }
export function IcSemMeio(o: P) { return <Svg s={o.s ?? 13} w={o.w ?? 1.9}><circle cx="12" cy="12" r="8.5" /><path d="M8 12h8" /></Svg> }
export function IcPix(o: P) { return <Svg s={o.s ?? 13} w={o.w ?? 1.9}><path d="M12 3.5l8.5 8.5-8.5 8.5L3.5 12z" /><path d="M8 12h8" /></Svg> }
export function IcDinheiro(o: P) { return <Svg s={o.s ?? 13} w={o.w ?? 1.9}><rect x="3" y="7" width="18" height="10" rx="2" /><circle cx="12" cy="12" r="2.4" /></Svg> }
export function IcCartao(o: P) { return <Svg s={o.s ?? 13} w={o.w ?? 1.9}><rect x="3" y="6" width="18" height="12" rx="2.5" /><path d="M3 10.5h18M7 15h3" /></Svg> }
export function IcBusca(o: P) { return <Svg s={o.s ?? 14} w={o.w ?? 1.9}><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></Svg> }
export function IcFiltros(o: P) { return <Svg s={o.s ?? 14} w={o.w ?? 1.9}><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></Svg> }
export function IcOlho(o: P) { return <Svg s={o.s ?? 14} w={o.w ?? 1.9}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></Svg> }
export function IcEtiqueta(o: P) { return <Svg s={o.s ?? 14} w={o.w ?? 1.9}><path d="M3 12V4h8l10 10-8 8z" /><circle cx="7.6" cy="8.6" r="1.2" /></Svg> }
export function IcDuplicar(o: P) { return <Svg s={o.s ?? 14} w={o.w ?? 1.9}><rect x="8.5" y="8.5" width="11" height="11" rx="2.2" /><path d="M15.5 8.5V6.2A2.2 2.2 0 0 0 13.3 4H6.2A2.2 2.2 0 0 0 4 6.2v7.1a2.2 2.2 0 0 0 2.2 2.2h2.3" /></Svg> }
export function IcPontos(o: P) { return <Svg s={o.s ?? 15} w={o.w ?? 2.4}><circle cx="5" cy="12" r="1.3" /><circle cx="12" cy="12" r="1.3" /><circle cx="19" cy="12" r="1.3" /></Svg> }

/** o meio = ícone + palavra na cor do meio (R196 ②) — a classe `.pm.<tom>` da lei */
export const MEIO_DA_LEI = {
  boleto: { cls: 'bol', Ic: IcBoleto, rotulo: 'boleto' },
  pix: { cls: 'pix', Ic: IcPix, rotulo: 'pix' },
  dinheiro: { cls: 'din', Ic: IcDinheiro, rotulo: 'dinheiro' },
  cartao: { cls: 'car', Ic: IcCartao, rotulo: 'cartão' },
  sem: { cls: 'sem', Ic: IcSemMeio, rotulo: 'sem meio' },
} as const
