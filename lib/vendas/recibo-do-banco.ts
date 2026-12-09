/**
 * ⭐⭐⭐ O RECIBO DO "CAIU NO BANCO" — emendas v1.2 + v1.3 da lei (`docs/vendas-referencia-v1.html`).
 *
 * A ponte em equação (texto → cascata → blocos) foi reprovada 3× e MORREU da tela. A resposta mora no
 * ⓘ do cartão "CAIU NO BANCO", como um RECIBO: rótulo à esquerda, valor à direita, total com ✓.
 *
 * ⛔⛔ A LEI DO FATO (v1.3 ②): só o que JÁ ACONTECEU e está conciliado.
 *   - mês CORRENTE: a linha "vendas que caíram no mês seguinte" NÃO EXISTE (nem zero, nem estimativa);
 *     o total vira "caiu no banco até hoje · DD/MM";
 *   - linha de valor zero não existe (o recibo encolhe);
 *   - a conta FECHA ao centavo POR CONSTRUÇÃO: as parcelas são os degraus da ponte (`tela-de-vendas.ts`),
 *     e o que não for venda de antes/depois vira "taxas e ajustes" (com PDV escrito) ou "outros ajustes".
 */
import type { DegrauDaPonte } from './tela-de-vendas'

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const nomeDoMes = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1]
const vizinho = (mes: string, passo: -1 | 1) => {
  const d = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 + passo, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const cent = (n: number) => Math.round(n * 100)

export interface LinhaDoRecibo { qual: 'venda' | 'balcao' | 'taxas' | 'deAntes' | 'praDepois' | 'outros'; rotulo: string; nota: string | null; sinal: '' | '+' | '−'; valor: number }
export interface Recibo { linhas: LinhaDoRecibo[]; total: { rotulo: string; valor: number }; fecha: boolean }

export function montarRecibo(i: {
  ponte: DegrauDaPonte[]
  vendido: number | null
  caiu: number
  recorte: { de: string; ate: string; mes: string | null }
  hoje: string
  /** o recorte tem venda ESCRITA pelo PDV (origem PDV)? então o vendido é bruto e a taxa aparece */
  comPdvEscrito: boolean
}): Recibo | null {
  if (i.vendido == null) return null
  const v = (q: DegrauDaPonte['qual']) => i.ponte.find((p) => p.qual === q)?.valor ?? 0
  const corrente = i.hoje >= i.recorte.de && i.hoje <= i.recorte.ate
  const mes = i.recorte.mes
  const deMes = mes ? ` de ${nomeDoMes(mes)}` : ' do período'
  const deAntes = v('deAntes')
  // ⛔ LEI DO FATO: no recorte corrente o "pra depois" é futuro — não existe
  const praDepois = corrente ? 0 : -v('praDepois') // a ponte guarda negativo
  const outros = Math.round((i.caiu - i.vendido - deAntes + praDepois) * 100) / 100

  const linhas: LinhaDoRecibo[] = []
  if (i.comPdvEscrito) {
    linhas.push({ qual: 'balcao', rotulo: `o balcão registrou${mes ? ` em ${nomeDoMes(mes)}` : ' no período'}`, nota: null, sinal: '', valor: i.vendido })
  } else {
    linhas.push({ qual: 'venda', rotulo: `vendas${deMes} (líquido de taxas)`, nota: null, sinal: '', valor: i.vendido })
  }
  if (cent(deAntes) !== 0) {
    linhas.push({ qual: 'deAntes', rotulo: mes ? `vendas de ${nomeDoMes(vizinho(mes, -1))} que caíram em ${nomeDoMes(mes)}` : 'vendas de antes que caíram no período', nota: 'o cartão paga com atraso', sinal: deAntes >= 0 ? '+' : '−', valor: Math.abs(deAntes) })
  }
  if (cent(praDepois) !== 0) {
    linhas.push({ qual: 'praDepois', rotulo: mes ? `vendas de ${nomeDoMes(mes)} que caíram em ${nomeDoMes(vizinho(mes, 1))}` : 'vendas do período que caíram depois', nota: null, sinal: '−', valor: Math.abs(praDepois) })
  }
  if (cent(outros) !== 0) {
    linhas.push({ qual: i.comPdvEscrito ? 'taxas' : 'outros', rotulo: i.comPdvEscrito ? 'taxas e ajustes' : 'outros ajustes', nota: null, sinal: outros >= 0 ? '+' : '−', valor: Math.abs(outros) })
  }
  const total = { rotulo: corrente ? `caiu no banco até hoje · ${ddmm(i.hoje)}` : `caiu no banco${mes ? ` em ${nomeDoMes(mes)}` : ' no período'}`, valor: i.caiu }
  const soma = linhas.reduce((a, l) => a + (l.sinal === '−' ? -cent(l.valor) : cent(l.valor)), 0)
  return { linhas, total, fecha: soma === cent(i.caiu) }
}
