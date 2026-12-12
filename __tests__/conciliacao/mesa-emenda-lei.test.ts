/**
 * ⭐⭐⭐ A LEI DA EMENDA DA MESA v4 (R171–R177, 11–12/12/2026) — o guard ABRE `docs/mesa-emenda-referencia-v4.html`.
 * Prova 1 dos sprints: o título exato e os 22 pinos EXECUTAM verdes; as réguas puras da emenda (sinal do palpite,
 * selo inteiro, porta ao centavo, régua única da soma) rodam; e os órgãos novos estão na tela.
 * (O comportamento de gravação mora nos testes de integração `lib/conciliacao/__tests__/mesa-emenda-*.integration.test.ts`.)
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { semComentarios } from '../regras-ui/_leitura-de-fonte'
import { fraseDoSinal } from '@/lib/conciliacao/sugestao-de-vinculo'
import { seloDoPorque, somaFecha } from '@/lib/conciliacao/regua-da-mesa'
import { quadroDaDiferenca } from '@/lib/conciliacao/quadro-da-diferenca'
import { destinoDaDiferenca } from '@/lib/conciliacao/diferenca-financeira'

const R = (p: string) => join(process.cwd(), p)
/** o Intl põe NBSP depois do "R$" — a comparação é do texto, não do espaço */
const sp = (t: string | undefined) => (t ?? '').replace(/\u00a0/g, ' ')
const LEI = readFileSync(R('docs/mesa-emenda-referencia-v4.html'), 'utf8')
const LINHA = semComentarios(readFileSync(R('components/conciliacao/mesa/linha-da-mesa.tsx'), 'utf8'))
const MESA = semComentarios(readFileSync(R('components/conciliacao/mesa/mesa-de-dois-livros.tsx'), 'utf8'))

describe('a emenda v4 é a lei (PASSO 0-A) — v1 (R171–R173) + R174 + R175 + R176/R177, as anteriores moram no git', () => {
  it('título exato e os 22 pinos executam verdes', () => {
    expect(LEI).toContain('<title>MESA DE CONCILIAÇÃO (juros e categoria) — emenda v4 APROVADA</title>')
    const scripts = [...LEI.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
    const saida: string[] = []
    vm.runInNewContext(scripts[scripts.length - 1][1], { console: { log: (...a: unknown[]) => saida.push(a.join(' ')) } })
    expect(saida.join('\n')).toContain('PINOS OK — 22/22')
  })
})

describe('⭐ R171 ④ — o palpite fala o SINAL, e o selo não come o que importa', () => {
  it('a eletrosul (+0,02) e o desconto real de prod (−11,64), nas palavras da lei', () => {
    expect(sp(fraseDoSinal({ valor: 40.02, tipo: 'DEBIT' }, { valor: 40 }))).toBe('pagou R$ 0,02 A MAIS · juros/multa?')
    expect(sp(fraseDoSinal({ valor: 1164, tipo: 'DEBIT' }, { valor: 1175.64 }))).toBe('pagou R$ 11,64 A MENOS · desconto?')
  })
  it('o corte é por PEDAÇO inteiro: o sinal nunca é cortado, e nada termina em "…venci"', () => {
    const t = 'pagou R$ 0,02 A MAIS · juros/multa? · pago 2 dias depois do vencimento · o nome no extrato é ELETROSUL'
    const s = seloDoPorque(t)
    expect(s.startsWith('pagou R$ 0,02 A MAIS · juros/multa?')).toBe(true)
    expect(s.length).toBeLessThanOrEqual(60)
    expect(t.split(' · ')).toEqual(expect.arrayContaining(s.split(' · ')))
  })
})

describe('⭐ R171 ② / R172 ① — a régua é UMA (0,02) na tela também', () => {
  it('ao centavo o quadro não pergunta, mas o botão DIZ o que nasce — nos dois sinais', () => {
    const base = { caminho: 'palpite' as const, dataDaLinha: '2026-12-11', vencimentoDaConta: '2026-12-11', motivo: null, atrasoOk: false }
    const mais = quadroDaDiferenca({ ...base, valorDaLinha: 40.02, valorDaConta: 40 })
    expect(mais.respondido).toBe(true)
    expect(sp(mais.aoCentavo?.frase)).toBe('✓ é juros/multa · lançar R$ 0,02 e conciliar')
    expect(quadroDaDiferenca({ ...base, valorDaLinha: 39.98, valorDaConta: 40 }).aoCentavo?.destino.casa).toBe('DESCONTOS_OBTIDOS')
    expect(quadroDaDiferenca({ ...base, valorDaLinha: 40, valorDaConta: 40 }).aoCentavo).toBeNull()
  })
  it('OUTRO só responde com a categoria escolhida (vira lançamento)', () => {
    const base = { caminho: 'palpite' as const, valorDaLinha: 104, valorDaConta: 100, dataDaLinha: '2026-12-11', vencimentoDaConta: '2026-12-11', motivo: 'OUTRO' as const, livre: 'frete', atrasoOk: false }
    expect(quadroDaDiferenca(base).respondido).toBe(false)
    expect(quadroDaDiferenca({ ...base, categoriaDoOutro: 'cat1' }).escolhas.diferenca).toMatchObject({ motivo: 'OUTRO', categoriaDoOutro: 'cat1' })
    expect(destinoDaDiferenca('OUTRO', 4)).toMatchObject({ lancamento: 'CATEGORIA_DO_DONO', tipo: 'DEBIT', casa: null })
  })
  it('a soma do N:1 fecha a ±0,02 (era 0,01 — a terceira régua)', () => {
    expect(somaFecha([100, 50], 150.02).fecha).toBe(true)
    expect(somaFecha([100, 50], 150.03).fecha).toBe(false)
  })
})

describe('os órgãos da emenda na tela (o clique é do dono; aqui, que a tela os DESENHA)', () => {
  it.each([
    ['R171 ② a porta ao centavo', LINHA, 'data-porta-ao-centavo'],
    ['R171 ③ a categoria do OUTRO', LINHA, 'data-categoria-do-outro'],
    ['R171 ④ o selo por pedaço inteiro', LINHA, 'seloDoPorque(p.detalhe)'],
    ['R177 ⑤ o selo-reflexo do par (pequeno e mudo, só com par conhecido)', LINHA, 'data-selo-reflexo'],
    ['R176 ⑦ as pills do MOTIVO com a casa automática', LINHA, 'data-pills-do-motivo'],
    ['R173 ④ o sentinela no topo', MESA, 'data-sentinela'],
    ['R173 ④ o ⓘ dos gestos fora da régua', MESA, 'data-sentinela-info'],
  ])('%s', (_, fonte, marca) => expect(fonte).toContain(marca))

  it('⛔ o corte cego de 60 chars morreu', () => expect(LINHA).not.toContain('p.detalhe.slice(0, 60)'))
  it('⛔ R177 ⑤ REVOGA o R173 ①: o chip âmbar "sem categoria · escolher", o "aplicar" da regra e o combobox do cartão esquerdo MORRERAM', () => {
    for (const morto of ['data-categoria-da-linha', 'data-aplicar-regra', 'data-combobox-categoria-da-linha', 'regra do fornecedor sugere:']) expect(LINHA, morto).not.toContain(morto)
  })
})
