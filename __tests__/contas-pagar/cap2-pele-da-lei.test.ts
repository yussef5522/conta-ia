/**
 * ⭐⭐ R196 — UMA PELE SÓ (Contas a Pagar v2.1, lei `docs/cap-referencia-v2.1.html`, 16/12/2026; a v2 fica em docs/ como história).
 *
 * ① o CSS da tela é o da LEI: o bloco entre os marcadores do `globals.css` é exatamente o que a transformação
 *   mecânica (`__tests__/_harness/pele-da-lei-cap.ts`) tira do <style> da lei — nenhuma medida à mão;
 * ② UMA paleta: cada token da lei (claro E escuro) é o MESMO valor do `--rcb-*` da família, na raiz —
 *   Recebimentos e Contas a Pagar leem do mesmo lugar, não nasce terceira paleta;
 * ③ peso máximo 700 (o 800 morreu);
 * ④ os estados do arquivo (#selecao · #menu) viram classe de clique com o MESMO valor da lei.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { cssDaLeiCap, tokensDaLei, tokensEscurosDaLei, MARCA_INICIO, MARCA_FIM } from '../_harness/pele-da-lei-cap'

const RAIZ = process.cwd()
const LEI = readFileSync(join(RAIZ, 'docs/cap-referencia-v2.1.html'), 'utf8')
const G = readFileSync(join(RAIZ, 'app/globals.css'), 'utf8')
const bloco = () => {
  const a = G.indexOf(MARCA_INICIO), b = G.indexOf(MARCA_FIM)
  expect(a, 'o bloco da lei sumiu do globals.css').toBeGreaterThan(0)
  return G.slice(a + MARCA_INICIO.length, b).trim()
}
const raiz = (sel: string) => {
  const i = G.indexOf(`\n${sel}{--rcb-`)
  return new Map([...G.slice(i, G.indexOf('}', i)).matchAll(/--rcb-([\w-]+):([^;}]+)/g)].map((m) => [m[1], m[2].trim()]))
}

describe('R196 — a pele de Contas a Pagar v2 é a da lei', () => {
  it('a lei é a aprovada (título exato) e o arquivo é o versionado', () => {
    expect(LEI).toContain('<title>CONTAS A PAGAR (a mesa e o boleto) — referência v2.1 APROVADA</title>')
    expect(createHash('md5').update(LEI).digest('hex')).toBe('89b3823229755a2f2b197e483e29c403')
  })

  it('① o bloco do globals.css é EXATAMENTE o que a lei gera (nenhuma medida à mão)', () => {
    expect(bloco()).toBe(cssDaLeiCap(LEI).trim())
  })

  it('② UMA paleta: cada token da lei, claro e escuro, é o mesmo valor do --rcb-* da família na raiz', () => {
    const claro = raiz(':root'), escuro = raiz('.dark')
    for (const [k, v] of tokensDaLei(LEI)) expect(claro.get(k), `--${k} claro`).toBe(v)
    for (const [k, v] of tokensEscurosDaLei(LEI)) expect(escuro.get(k), `--${k} escuro`).toBe(v)
    // e não nasceu paleta nova pra esta tela
    expect(G).not.toMatch(/--cap2-[\w-]+\s*:/)
  })

  it('③ peso máximo 700 em toda a pele da tela', () => {
    const pesos = [...bloco().matchAll(/font-weight:(\d+)/g)].map((m) => +m[1])
    expect(pesos.length).toBeGreaterThan(50)
    expect(Math.max(...pesos)).toBeLessThanOrEqual(700)
  })

  it('④ os estados do arquivo viram classe de clique com o MESMO valor da lei', () => {
    const lei = LEI.slice(LEI.indexOf('<style>'), LEI.indexOf('</style>'))
    // o lado da tela é a ÚLTIMA regra com o seletor (a de interação vem depois do bloco da lei)
    const valor = (src: string, sel: string) => { const i = src.lastIndexOf(sel + '{'); return i < 0 ? null : src.slice(i + sel.length + 1, src.indexOf('}', i)) }
    const tok = (s: string) => s.replace(/var\(--([\w-]+)\)/g, 'var(--rcb-$1)')
    const E = '[data-tela="contas-a-pagar"]'
    const pares: Array<[string, string]> = [
      ['[data-estado=selecao] .crow.hoje>.ck,[data-estado=selecao] .g-amb>.ck', `${E} .ck.on`],
      ['[data-estado=selecao] .crow.hoje:not(.foco)', `${E} .crow.marcada:not(.foco)`],
      ['[data-estado=menu] .crow.venc:first-of-type .ib[data-inv=D-menu],[data-estado=menu] .crow:has(>.menu) .ib[data-inv=D-menu]', `${E} .crow .ib.on`],
      ['[data-estado=menu] .crow:has(>.menu)', `${E} .crow.com-menu`],
      ['[data-estado=selecao] body', `${E}.com-lote`],
    ]
    for (const [daLei, daTela] of pares) {
      const l = valor(lei, daLei)
      expect(l, `a lei perdeu ${daLei}`).not.toBeNull()
      expect(valor(G, daTela), daTela).toBe(tok(l!))
    }
    expect(valor(G, `${E} .lote`)).toBe('display:flex') // o .so-selecao{display:flex} da lei
  })

  it('⑤ v2.1 — o normalizador da lei tem especificidade ZERO na tela e só alcança as portas da lei (nenhuma regra solta de button/input/*)', () => {
    const regras = bloco().split('\n').filter((l) => /\bbutton\b|\binput\b/.test(l.slice(0, l.indexOf('{'))))
    const norm = regras.filter((l) => l.includes(':where(button)'))
    expect(norm.length, 'o normalizador sumiu').toBe(1)
    // o escopo mora DENTRO do :where — fora dele o atributo daria peso (0,1,0) e ganharia das utilitárias
    expect(norm[0]!.startsWith(':where([data-tela="contas-a-pagar"]) :where(.dia,.tr,.ch,.gh,.mi,')).toBe(true)
    const sel = norm[0]!.slice(0, norm[0]!.indexOf('{'))
    expect(sel.replace(/:where\((?:[^()]|\([^()]*\))*\)/g, '').trim(), 'sobrou seletor com peso fora do :where').toBe('')
    // nenhuma outra regra veste <button>/<input> pela TAG solta (só o campo da busca, pela classe da lei)
    for (const l of regras.filter((x) => x !== norm[0])) expect(l, l.slice(0, 120)).toMatch(/\.find (\.fi,|input)/)
  })

  it('⛔ nada do DDA (R200 ⑧) nem do # do arquivo entrou na pele', () => {
    expect(bloco()).not.toMatch(/\.dda\b|t-dda|data-dda|data-estado|so-selecao|so-menu|so-varrer/)
  })
})
