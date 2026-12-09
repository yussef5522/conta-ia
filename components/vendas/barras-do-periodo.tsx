'use client'

/**
 * ⭐⭐⭐ AS BARRAS DO PERÍODO — emenda v1.1 da lei (`docs/vendas-referencia-v1.html`, "PENTE DA TELA
 * REAL, 08/12 21:24"). Componente PURO (props in → markup out): a prova de pixel renderiza ESTE
 * componente num Chromium de verdade e mede as alturas (`__tests__/vendas/barras-pixel.test.ts`).
 *
 *  ④ ALTURA É PROPORÇÃO SAGRADA — `alturaDaBarra`: linear, base ZERO, sem piso. O defeito medido em
 *     prod (Caçula nov): a barra somava o BLOCO inteiro no 1º dia (06/11 = 10.314,16 + 27.736,64)
 *     enquanto o balão dizia só o dia — um "dia de 10 mil" mais alto que o de 16 mil.
 *  ⑤ o bloco vem RATEADO pela lib (`noGrafico`): a barra desenha o que o balão diz.
 *  ③ balão SÓ COM O VALOR, e nunca corta: `ladoDoBalao` vira pra baixo nas barras altas e encosta
 *     na borda nos primeiros/últimos dias.
 *  ② barra VIVA: classe por significado (comum · fds · recorde · hoje), só tokens `--vnd-*` vivos.
 */
import { useRef } from 'react'

export interface BarraDoDia {
  dia: string
  diaDaSemana: number
  noGrafico: number | null
  estimado: boolean
  rateioDoBloco: number | null
  recorde: boolean
  hoje: boolean
  pedeImport: boolean
}

/** ④ linear, base zero: altura% = valor / máximo × 100 (nada de piso que achata a proporção) */
export function alturaDaBarra(valor: number | null, maximo: number): number {
  if (valor == null || valor <= 0 || maximo <= 0) return 0
  return (valor / maximo) * 100
}

/** ③ o balão nunca corta: barra alta → balão pra BAIXO (dentro do gráfico); borda → encosta no lado */
export function ladoDoBalao(indice: number, total: number, alturaPct: number): { vertical: 'cima' | 'baixo'; horizontal: 'centro' | 'esquerda' | 'direita' } {
  return {
    vertical: alturaPct > 62 ? 'baixo' : 'cima',
    // v1.4: com o nome do dia o balão alarga — em TERÇOS (medido: no celular o 27 cortava 13px à direita)
    horizontal: indice < total / 3 ? 'esquerda' : indice >= (total * 2) / 3 ? 'direita' : 'centro',
  }
}

const DIA_POR_EXTENSO = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

/**
 * ③ + v1.4 — o NOME DO DIA por extenso + o valor ("sábado · R$ 10.314,16 ~"), sem data numérica (o
 * número do dia está no eixo). ⛔ LEI DO FATO (v1.3): o `~` só existe na parte de BLOCO rateada —
 * o dia do extrato é dinheiro conciliado, fato.
 */
export function textoDoBalao(b: Pick<BarraDoDia, 'diaDaSemana' | 'noGrafico' | 'rateioDoBloco'>, cent: (n: number) => string): string | null {
  if (b.noGrafico == null) return null
  return `${DIA_POR_EXTENSO[b.diaDaSemana]} · R$ ${cent(b.noGrafico)}${b.rateioDoBloco != null ? ' ~' : ''}`
}

export function BarrasDoPeriodo({ dias, s, hov, aberto, onHover, onAbrir, cent, k }: {
  dias: BarraDoDia[]
  s: Record<string, string>
  hov: string | null
  aberto: string | null
  onHover: (dia: string | null) => void
  onAbrir: (dia: string) => void
  cent: (n: number) => string
  k: (n: number | null) => string
}) {
  const segurar = useRef<ReturnType<typeof setTimeout> | null>(null)
  const segurou = useRef(false)
  const max = dias.reduce((a, x) => Math.max(a, x.noGrafico ?? 0), 0)
  return (
    <div className={s.mbars} onMouseLeave={() => onHover(null)} data-testid="barras">
      {dias.map((x, i) => {
        const h = alturaDaBarra(x.noGrafico, max)
        const fds = x.diaDaSemana === 0 || x.diaDaSemana === 6
        const pele = x.hoje ? s.hojeb : x.recorde ? s.best : x.noGrafico == null ? s.vazio : fds ? s.fds : s.comum
        const balao = textoDoBalao(x, cent)
        const lado = ladoDoBalao(i, dias.length, h)
        return (
          <button
            key={x.dia}
            type="button"
            className={[s.mb, pele, hov === x.dia ? s.hov : '', aberto === x.dia ? s.aberto : ''].join(' ')}
            style={{ height: `${h}%` }}
            data-dia={x.dia}
            data-valor={x.noGrafico ?? ''}
            aria-label={`${x.dia} ${balao ?? 'sem dado'}`}
            onMouseEnter={() => onHover(x.dia)}
            onTouchStart={() => { segurou.current = false; segurar.current = setTimeout(() => { segurou.current = true; onHover(x.dia) }, 380) }}
            onTouchEnd={() => { if (segurar.current) clearTimeout(segurar.current) }}
            onClick={() => { if (segurou.current) { segurou.current = false; return } onAbrir(x.dia) }}
          >
            {hov === x.dia && balao && (
              <span className={[s.tip, lado.vertical === 'baixo' ? s.tipBaixo : '', lado.horizontal === 'esquerda' ? s.tipEsq : lado.horizontal === 'direita' ? s.tipDir : ''].join(' ')} data-testid="balao">{balao}</span>
            )}
            {x.recorde && hov !== x.dia && <i>{k(x.noGrafico)} ★</i>}
            {x.pedeImport && <span className={s.alerta} title="importar ⚠">⚠</span>}
            <u>{Number(x.dia.slice(8, 10))}</u>
          </button>
        )
      })}
    </div>
  )
}
