// ⭐⭐ R191 ① — O SELO DA LINHA (lei docs/recebimentos-referencia-v3.html · emenda v3.1, 14/12).
//
// LISTA FECHADA: toda linha da fila leva NO MÁXIMO 1 selo de natureza, em língua de gente — tpNF e CFOP ficam
// dentro da nota. A remessa/brinde (5949/5910) segue como selo da linha de compra. PURO: a tela só desenha.
//
//   venda com par ...... "par provado · devolução de DD/MM" | "par provável · devolução de DD/MM"
//   devolução do par ... "devolução · venda de DD/MM" (provado) | "devolução · mesmo valor" (provável)
//   compra já recebida . "devolução · compra de DD/MM já recebida"
//   sem par ............ "devolução"
import type { Natureza } from './natureza'
import { ehCfopDeDevolucao } from './natureza'

export type SeloDaLinha = { texto: string; tom: 'amb' | 'slt'; par: boolean }

const ddmm = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—')
const BRINDE = new Set(['5910', '6910'])

export function selosDaLinha(nat: Pick<Natureza, 'selos' | 'par'>): SeloDaLinha[] {
  const out: SeloDaLinha[] = []
  const p = nat.par
  const devolucao = nat.selos.some((s) => s.tipo === 'TPNF_ENTRADA' || (s.tipo === 'CFOP_DEVOLUCAO' && ehCfopDeDevolucao(s.cfop)))
  if (p && p.ladoDevolucao === 'OUTRA') {
    out.push({ texto: `${p.prova === 'PROVADO' ? 'par provado' : 'par provável'} · devolução de ${ddmm(p.outraEmissao)}`, tom: 'amb', par: true })
  } else if (p && p.outraStatus === 'CONFIRMADA') {
    out.push({ texto: `devolução · compra de ${ddmm(p.outraEmissao)} já recebida`, tom: 'amb', par: true })
  } else if (p) {
    out.push({ texto: p.prova === 'PROVADO' ? `devolução · venda de ${ddmm(p.outraEmissao)}` : 'devolução · mesmo valor', tom: 'amb', par: true })
  } else if (devolucao) {
    out.push({ texto: 'devolução', tom: 'amb', par: false })
  }
  // a remessa/brinde é selo da linha de COMPRA: linha que já tem o selo da natureza (par/devolução) leva só ele
  const remessa = nat.selos.find((s) => s.tipo === 'REMESSA')
  if (!out.length && remessa && remessa.tipo === 'REMESSA') out.push({ texto: `${BRINDE.has(remessa.cfop) ? 'brinde' : 'remessa'} ${remessa.cfop}`, tom: 'slt', par: false })
  return out
}
