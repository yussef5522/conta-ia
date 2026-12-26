/**
 * ⭐⭐ R230 — A PELE DA FILA v4 É A DA LEI (ARQUIVO DE REFERÊNCIA = LEI · v4 parte 2, 24/12/2026).
 *
 * ① o bloco `RCB4-LEI` do globals.css é EXATAMENTE o que a transformação mecânica tira do <style> de
 *   `docs/recebimentos-referencia-v4.html` (`__tests__/_harness/pele-da-lei-rcb4.ts`) — nenhuma medida à mão;
 * ② UMA paleta: cada token da lei (claro e escuro) é o MESMO valor do `--rcb-*` da família, na raiz;
 * ③ peso ≤ 700 no bloco e no bloco de interação da fila;
 * ④ C3 — os arquivos da FILA (página, componentes v4 e as duas peças de baixo) não pintam com cor fixa do Tailwind
 *   e não desenham texto-de-lei ("R23x"…). Lidos SEM comentário (o arquivo que documenta não pode ser o que absolve).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cssDaLeiRcb4, MARCA_INICIO_RCB4, MARCA_FIM_RCB4 } from '../_harness/pele-da-lei-rcb4'
import { tokensDaLei, tokensEscurosDaLei } from '../_harness/pele-da-lei-cap'
import { semComentarios } from '../regras-ui/_leitura-de-fonte'

const RAIZ = process.cwd()
const LEI = readFileSync(join(RAIZ, 'docs/recebimentos-referencia-v4.html'), 'utf8')
const G = readFileSync(join(RAIZ, 'app/globals.css'), 'utf8')
const bloco = () => {
  const a = G.indexOf(MARCA_INICIO_RCB4), b = G.indexOf(MARCA_FIM_RCB4)
  expect(a, 'o bloco RCB4 sumiu do globals.css').toBeGreaterThan(0)
  return G.slice(a + MARCA_INICIO_RCB4.length, b).trim()
}
const raiz = (sel: ':root' | '.dark') => {
  const i = G.indexOf(`${sel}{--rcb-bg0:`)
  return new Map([...G.slice(i, G.indexOf('}', i)).matchAll(/--rcb-([\w-]+):([^;}]+)/g)].map((m) => [m[1], m[2].trim()]))
}

export const ARQUIVOS_DA_FILA = [
  'app/(dashboard)/empresas/[id]/estoque/recebimentos/page.tsx',
  'components/recebimentos/v4/topo.tsx', 'components/recebimentos/v4/cartoes.tsx', 'components/recebimentos/v4/painel.tsx',
  'components/recebimentos/v4/mesa.tsx', 'components/recebimentos/v4/lote.tsx',
  'components/estoque/lista-notas-sem-vencimento.tsx',
  // ⭐ v4 · parte 4 (R230 ②) — o guard de pele passa a cobrir o recibo (NF-e e entrada manual) e as linhas das duas abas
  'app/(dashboard)/empresas/[id]/estoque/recibos/[conferenceId]/page.tsx', 'app/(dashboard)/empresas/[id]/estoque/entradas/[entradaId]/page.tsx',
  'components/recebimentos/v4/recibo.tsx', 'components/recebimentos/v4/abas.tsx',
]

describe('R230 — a pele da fila v4 é a da lei', () => {
  it('① o bloco do globals.css é EXATAMENTE o que a lei gera (nenhuma medida à mão)', () => {
    expect(bloco()).toBe(cssDaLeiRcb4(LEI).trim())
  })
  it('② UMA paleta: cada token da lei, claro e escuro, é o mesmo valor do --rcb-* da família', () => {
    const claro = raiz(':root'), escuro = raiz('.dark')
    for (const [k, v] of tokensDaLei(LEI)) expect(claro.get(k), `${k} claro`).toBe(v)
    for (const [k, v] of tokensEscurosDaLei(LEI)) expect(escuro.get(k), `${k} escuro`).toBe(v)
  })
  it('③ nenhum peso acima de 700 no bloco da lei nem no bloco de interação da fila', () => {
    const fila = G.slice(G.indexOf(MARCA_INICIO_RCB4), G.indexOf('\n.topo {'))
    const pesos = [...fila.matchAll(/font-weight:\s*(\d+)/g)].map((m) => Number(m[1]))
    expect(pesos.length).toBeGreaterThan(20)
    expect(Math.max(...pesos)).toBeLessThanOrEqual(700)
  })
  it('o bloco escopa TUDO na fila v4, na nota aberta v4 e no recibo v4 (parte 3: a nota; parte 4: o recibo — NF-e e entrada manual)', () => {
    const ESC = '[data-tela="recebimentos"]:is([data-fila="v4"],[data-nota="v4"],[data-recibo="v4"])'
    const regras = bloco().split('\n').filter((l) => l.includes('{') && !l.startsWith('@') && !l.startsWith(':root') && !l.startsWith('.dark') && !l.startsWith('}'))
    // o normalizador de <button> da lei leva o escopo DENTRO do :where (peso zero, R196 ⑤) — as vírgulas dele são do argumento
    const partes = (sel: string) => { const o: string[] = []; let d = 0, i0 = 0; for (let i = 0; i < sel.length; i++) { if (sel[i] === '(') d++; else if (sel[i] === ')') d--; else if (sel[i] === ',' && d === 0) { o.push(sel.slice(i0, i)); i0 = i + 1 } } o.push(sel.slice(i0)); return o }
    const escopada = (sel: string) => sel.startsWith(`:where(${ESC})`) || partes(sel).every((s) => s.includes(ESC))
    const fora = regras.filter((l) => !escopada(l.split('{')[0]) && !/^(from|to|\d+%)/.test(l))
    expect(fora.slice(0, 5)).toEqual([])
  })
})

describe('C3 — os arquivos da fila não voltam às cores fixas nem desenham texto-de-lei', () => {
  it.each(ARQUIVOS_DA_FILA)('%s', (f) => {
    const src = semComentarios(readFileSync(join(RAIZ, f), 'utf8'))
    expect(src.match(/\b(?:bg|text|border|ring|from|to)-(?:slate|white|gray|amber|emerald|sky|rose|violet|blue|green|red)(?:-\d{2,3})?\b/g) ?? []).toEqual([])
    expect(src.match(/['"`>][^'"`<]*\bR2[3-4]\d\b[^'"`<]*['"`<]/g) ?? []).toEqual([])
  })
})
