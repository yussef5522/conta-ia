/**
 * ⭐⭐ R188 — A PELE É A DA LEI, POR VALOR (ARQUIVO DE REFERÊNCIA = LEI). O guard ABRE `docs/recebimentos-referencia-v3.html`,
 * lê os tokens do claro (`:root`) e do escuro (`[data-theme=dark]`) e confere CADA UM, pelo valor, no bloco gerado em
 * `app/globals.css` (`[data-tela="recebimentos"]` e `.dark [data-tela="recebimentos"]`). E confere que a tela nova não
 * pinta com cor fixa de Tailwind (as 44 de antes) nem desenha texto-de-lei ("R178"…) — lidos SEM comentário.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { semComentarios } from '../regras-ui/_leitura-de-fonte'

const RAIZ = process.cwd()
const lei = readFileSync(join(RAIZ, 'docs/recebimentos-referencia-v3.html'), 'utf8')
const app = readFileSync(join(RAIZ, 'app/globals.css'), 'utf8')
const tokens = (bloco: string) => Object.fromEntries([...bloco.matchAll(/(--[\w-]+):([^;]+)/g)].map((m) => [m[1], m[2].trim()]))
const bloco = (css: string, seletor: string) => { const i = css.indexOf(seletor + '{'); expect(i, `bloco ${seletor} não achado`).toBeGreaterThanOrEqual(0); return css.slice(i + seletor.length + 1, css.indexOf('}', i)) }

describe('R188 — os tokens da tela são os da lei, por VALOR, nos DOIS temas', () => {
  // ⚠️ os tokens vivem na RAIZ (`:root`/`.dark`), com o prefixo `--rcb-` — guard dois-temas-na-raiz: token escopado
  // em [data-tela] empata com o `.dark` e a tela ficaria clara no escuro
  const daRaiz = (sel: ':root' | '.dark') => {
    const i = app.indexOf(`${sel}{--rcb-bg0:`)
    expect(i, `bloco ${sel} dos tokens --rcb- não achado`).toBeGreaterThanOrEqual(0)
    return tokens(app.slice(i + sel.length + 1, app.indexOf('}', i)))
  }
  it('claro: cada token de :root da lei existe com o MESMO valor em :root{--rcb-…}', () => {
    const daLei = tokens(bloco(lei, ':root'))
    const doApp = daRaiz(':root')
    expect(Object.keys(daLei).length).toBeGreaterThan(40)
    for (const [k, v] of Object.entries(daLei)) expect(doApp[`--rcb-${k.slice(2)}`], `${k} no claro`).toBe(v)
  })
  it('escuro: cada token de [data-theme=dark] da lei existe com o MESMO valor em .dark{--rcb-…}', () => {
    const daLei = tokens(bloco(lei, '[data-theme=dark]'))
    const doApp = daRaiz('.dark')
    expect(Object.keys(daLei).length).toBeGreaterThan(40)
    for (const [k, v] of Object.entries(daLei)) expect(doApp[`--rcb-${k.slice(2)}`], `${k} no escuro`).toBe(v)
  })
  it('nenhum peso acima de 700 no CSS da tela (o 800/900 morre)', () => {
    const i = app.indexOf('RECEBIMENTOS v3 (R178–R188')
    const fim = app.indexOf(':is(b,strong){font-weight:700}', i)
    expect(fim).toBeGreaterThan(i)
    const css = app.slice(i, fim + 40)
    const pesos = [...css.matchAll(/font-weight:\s*(\d+)/g)].map((m) => Number(m[1]))
    expect(pesos.length).toBeGreaterThan(10)
    expect(Math.max(...pesos)).toBeLessThanOrEqual(700)
  })
})

describe('a tela nova não volta às cores fixas nem desenha texto-de-lei', () => {
  const ARQUIVOS = [
    'app/(dashboard)/empresas/[id]/estoque/recebimentos/page.tsx',
    'app/(dashboard)/empresas/[id]/estoque/recebimentos/[nfeId]/page.tsx',
    // v4 · parte 2: os cartões da fila moram em `components/recebimentos/v4/cartoes.tsx` (o guard da v4 cobre a fila nova)
    'components/recebimentos/v4/cartoes.tsx', 'components/recebimentos/fila-v3.tsx',
    'components/recebimentos/dialogos.tsx', 'components/recebimentos/cabeca-da-nota.tsx', 'components/recebimentos/embalagem-da-linha.tsx',
    'components/recebimentos/porta-do-pagamento.tsx', 'components/recebimentos/barra-de-fechamento.tsx', 'components/recebimentos/recibo-v3.tsx',
  ]
  it.each(ARQUIVOS)('%s: nenhuma classe de cor fixa do Tailwind (slate/white/gray/amber/emerald/sky/rose/violet) e nenhum "R17x/R18x" no desenho', (f) => {
    const src = semComentarios(readFileSync(join(RAIZ, f), 'utf8'))
    expect(src.match(/\b(?:bg|text|border|ring|from|to)-(?:slate|white|gray|amber|emerald|sky|rose|violet|blue|green|red)(?:-\d{2,3})?\b/g) ?? []).toEqual([])
    expect(src.match(/['"`>][^'"`<]*\bR1[78]\d\b[^'"`<]*['"`<]/g) ?? []).toEqual([])
  })
})
