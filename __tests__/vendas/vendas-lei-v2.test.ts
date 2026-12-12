/**
 * ⭐⭐⭐ A LEI DA TELA DE VENDAS v2 (R166–R170, 12/12/2026) — o guard ABRE `docs/vendas-referencia-v2.html`.
 * Prova 1 do sprint: o título exato e os 15 pinos EXECUTAM verdes; e os órgãos novos da lei estão na tela.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { semComentarios } from '../regras-ui/_leitura-de-fonte'

const R = (p: string) => join(process.cwd(), p)
const LEI = readFileSync(R('docs/vendas-referencia-v2.html'), 'utf8')
const TELA = semComentarios(readFileSync(R('app/(dashboard)/empresas/[id]/vendas/page.tsx'), 'utf8'))

describe('a lei v2 é a lei (PASSO 0-A)', () => {
  it('título exato e os 15 pinos executam verdes', () => {
    expect(LEI).toContain('<title>VENDAS (a venda real) — referência v2 APROVADA</title>')
    const scripts = [...LEI.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
    const saida: string[] = []
    vm.runInNewContext(scripts[scripts.length - 1][1], { console: { log: (...a: unknown[]) => saida.push(a.join(' ')) } })
    expect(saida.join('\n')).toContain('PINOS OK — 15/15')
  })
})

describe('os órgãos da lei v2 na tela (o comportamento mora nos testes de lib; aqui, que a tela os DESENHA)', () => {
  it.each([
    ['R166 ③ o chip da fonte', 'data-testid="chip-da-fonte"'],
    ['R167 a conferência', 'data-testid="bateu-no-banco"'],
    ['R167 ① a casa das taxas', 'data-testid="taxas-do-contrato"'],
    ['R167 ③ o vermelho clicável', 'data-testid="entrou-a-menos"'],
    ['R167 ③ as transações do lote', 'data-testid="transacoes-do-lote"'],
    ['R168 sobrou do período', 'data-testid="sobrou-do-periodo"'],
    ['R168 sobrou do dia', 'data-testid="sobrou-do-dia"'],
  ])('%s', (_, marca) => expect(TELA).toContain(marca))

  it('R167 ① — a tela nunca inventa taxa: sem cadastro escreve "— %" (o 0 % é só do dinheiro)', () => {
    expect(TELA).toContain("'— %'")
    expect(TELA).toContain('sem taxa cadastrada · a conferência abaixo é no bruto')
  })
})
