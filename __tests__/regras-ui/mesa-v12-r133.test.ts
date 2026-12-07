/**
 * ⭐⭐⭐ R133 (v12) — o espelho da resposta: os USOS e os TOKENS POR VALOR da lei (o guard ABRE a lei).
 * O comportamento (soma, ordem, ✕) mora em `lib/conciliacao/__tests__/espelho-da-resposta.test.ts`.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { semComentarios, usosDe, blocoEntre } from './_leitura-de-fonte'
import { ESPELHO } from '@/lib/conciliacao/pele-da-mesa'

const LEI = readFileSync('docs/conciliacao-referencia-v12.html', 'utf8')
const css = (sel: string) => (LEI.match(new RegExp(`\\n${sel.replace('.', '\\.')}\\{([^}]*)\\}`)) ?? [])[1] ?? ''
const LINHA = semComentarios(readFileSync('components/conciliacao/mesa/linha-da-mesa.tsx', 'utf8'))
const LISTA = semComentarios(readFileSync('components/conciliacao/mesa/pilula-da-categoria.tsx', 'utf8'))
const ESP = semComentarios(readFileSync('components/conciliacao/mesa/espelho-da-resposta.tsx', 'utf8'))

describe('R133 — os tokens do espelho são os da LEI (por valor)', () => {
  it('.esp / .esph / .espx / .espsoma', () => {
    expect(css('.esp')).toContain(`border:${ESPELHO.caixa.borda}`)
    expect(css('.esp')).toContain(`background:${ESPELHO.caixa.fundo}`)
    expect(css('.esp')).toContain(`border-radius:${ESPELHO.caixa.raio}px`)
    expect(css('.esph')).toContain(`color:${ESPELHO.titulo.tinta}`)
    expect(css('.espx')).toContain(`border:${ESPELHO.tirar.borda}`)
    expect(css('.espx')).toContain(`color:${ESPELHO.tirar.tinta}`)
    expect(css('.espsoma')).toContain(`border-top:${ESPELHO.soma.borda}`)
    expect(LEI).toContain(`.espsoma .falta2{color:${ESPELHO.soma.falta}}`)
  })
})

describe('R133 — o espelho mora no card do BANCO e os chips da conta marcada abrem À ESQUERDA', () => {
  it('a linha passa o espelho como filho do LadoDoBanco', () => {
    const banco = blocoEntre(LINHA, '<LadoDoBanco l={l} palco={palco}>', '</LadoDoBanco>')
    expect(usosDe(banco, 'EspelhoDaResposta')).toBe(1)
    expect(LINHA).toMatch(/const espelho = alt === 'CASAR' && !emCasamento \? espelhoDaResposta\(marcadas, apoio\.abertas, valor\)/)
  })
  it('o espelho tem pílula, ✕ e os chips (ChipsDaPilula) dentro dele', () => {
    for (const s of ['PilulaDaCategoria', 'ChipsDaPilula', 'onTirar']) expect(usosDe(ESP, s), s).toBeGreaterThanOrEqual(1)
  })
  it('⛔ a lista da direita não abre os chips da conta que já está no espelho — e não perde a pílula (R95/R119)', () => {
    expect(LISTA).toMatch(/pilulaAberta === a\.id && !chipsNoEspelho\?\.\(a\.id\)/)
    expect(LISTA).toMatch(/<PilulaDaCategoria conta=\{a\}/)
    expect(LINHA).toMatch(/chipsNoEspelho=\{\(id\) => !!espelho && marcadas\.includes\(id\)\}/)
  })
})
