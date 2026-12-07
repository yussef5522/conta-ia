/**
 * ⭐⭐⭐ R128 (v12) — O OK NUNCA MENTE: os USOS que seguram a lei (lidos SEM comentário — o arquivo que
 * documenta o defeito não pode ser o que o absolve). O comportamento mora nos testes de execução:
 * `ok-nunca-mente.integration`, `ok-que-resolve`, `fila-de-gestos`.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { semComentarios, usosDe, blocoEntre, corpoDaFuncao } from './_leitura-de-fonte'

const ler = (f: string) => semComentarios(readFileSync(f, 'utf8'), f)
const MESA = ler('components/conciliacao/mesa/mesa-de-dois-livros.tsx')
const LINHA = ler('components/conciliacao/mesa/linha-da-mesa.tsx')
const RESOLVER = ler('lib/conciliacao/resolver-linha.ts')

describe('R128 ② — saiuDaCaixa nunca é declarado por um ramo do gesto', () => {
  it('o corpo de executarGesto não escreve saiuDaCaixa (só a estação relida escreve)', () => {
    const corpo = corpoDaFuncao(RESOLVER, 'executarGesto')
    expect(corpo.length).toBeGreaterThan(1000)
    expect(usosDe(corpo, 'saiuDaCaixa')).toBe(0)
    expect(usosDe(RESOLVER, 'estacaoRelida')).toBeGreaterThanOrEqual(1)
  })
})

describe('R128 ③④ — a mesa enfileira, tira a linha na hora e recarrega em fundo', () => {
  const gesto = blocoEntre(MESA, 'const executarAgora', 'const executar =')
  it('o gesto usa a fila serial (nunca um "ocupado" único)', () => {
    expect(usosDe(MESA, 'criarFilaSerial')).toBeGreaterThanOrEqual(1)
    expect(usosDe(MESA, 'enfileirar')).toBeGreaterThanOrEqual(1)
    expect(usosDe(MESA, 'setOcupado')).toBe(0)
  })
  it('o gesto não espera a recarga pesada na frente do dedo, e só tira a linha se a estação disse que saiu', () => {
    expect(gesto.length).toBeGreaterThan(500)
    expect(gesto).not.toMatch(/await\s+carregar\s*\(/)
    expect(usosDe(gesto, 'recarregarEmFundo')).toBeGreaterThanOrEqual(1)
    expect(gesto).toMatch(/if\s*\(\s*r\.saiuDaCaixa\s*\)\s*sairDaTela\(/)
  })
  it('a fila renderizada esconde as saídas otimistas', () => {
    expect(MESA).toMatch(/\.filter\(\(l\) => !saidas\.has\(l\.id\)\)/)
  })
})

describe('R128 ① — o palpite de categoria que não resolve oferece o gesto que resolve', () => {
  it('a linha consulta a régua e grava AVULSA_CONFIRMADA por ela', () => {
    expect(usosDe(LINHA, 'okQueResolve')).toBeGreaterThanOrEqual(1)
    const ramo = blocoEntre(LINHA, 'if (p && r128) {', 'if (p) {')
    expect(ramo).toContain("'AVULSA_CONFIRMADA'")
    expect(ramo).not.toContain("'CATEGORIA'")
  })
})
