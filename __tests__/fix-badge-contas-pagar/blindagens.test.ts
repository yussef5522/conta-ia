// Sprint Fix-Badge-Contas-Pagar (05/07/2026) — blindagens estáticas.
//
// ⭐ REESCRITO EM 18/12/2026 (conserto do Financeiro B1). O selo deixou de ter régua própria: ele é o número do
// CARTÃO da tela (VENCIDAS em Contas a Pagar, ATRASADAS em Contas a Receber), pelas MESMAS funções que as telas
// chamam. As asserções da régua velha (`dueDate < now`, "vencendo em 3 dias", `lifecycle: 'PAYABLE'` à mão)
// morreram com ela — e a prova de COMPORTAMENTO mora em `__tests__/sidebar/selo-e-cartao.test.ts` (rotas
// executadas, relógio forjado às 23h30 de Brasília, contas a receber semeadas que NÃO podem entrar no selo de
// Contas a Pagar — a lição de 05/07 continua de pé, agora executada).
//
// Ficam aqui só as ligações que seguem verdadeiras:
//   (a) a rota devolve contasAPagar e contasAReceber (o menu "Contas a Receber" tem selo próprio desde 05/07)
//   (b) o hook tipa os dois
//   (c) a sidebar põe o selo nos DOIS itens

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

const root = (p: string) => join(__dirname, '..', '..', p)
/** ⚠️ sem comentário: o arquivo que documenta o defeito não pode ser o que o absolve */
const read = (p: string) => readFileSync(root(p), 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('a) a rota do selo devolve os dois números, pelas funções das telas', () => {
  const code = read('app/api/dashboard/badges/route.ts')
  it('contasAPagar = cartão VENCIDAS · contasAReceber = cartão ATRASADAS', () => {
    expect(code).toMatch(/contasAPagar:\s*\{\s*vencidas\s*\}/)
    expect(code).toMatch(/contasAReceber:\s*\{\s*vencidas:\s*arAtrasadas\s*\}/)
    expect(code).toMatch(/whereDoCartaoEmAberto\(empresaId,\s*'VENCIDA',\s*now\)/)
    expect(code).toMatch(/whereDoCartaoAtrasadas\(empresaId,\s*now\)/)
  })
  it('preserva conciliacao (pendentes + caixa)', () => {
    expect(code).toMatch(/conciliacao:\s*\{[\s\S]{0,300}pendentes:\s*conciliacaoPendente[\s\S]{0,300}caixa:\s*linhasEsperandoDecisao/)
  })
})

describe('b) o hook tipa os dois selos', () => {
  const code = read('lib/hooks/use-sidebar-badges.ts')
  it('contasAPagar e contasAReceber? só com `vencidas`', () => {
    expect(code).toMatch(/contasAPagar:\s*\{\s*vencidas:\s*number\s*\}/)
    expect(code).toMatch(/contasAReceber\?\s*:\s*\{\s*vencidas:\s*number\s*\}/)
  })
})

describe('c) a sidebar põe o selo nos dois itens', () => {
  const code = read('components/sidebar/global-sidebar.tsx')
  it('SidebarItem "Contas a Receber" ganha badge + badgeTone', () => {
    const item = code.match(/label="Contas a Receber"[\s\S]{0,400}\/>/)
    expect(item).toBeTruthy()
    expect(item![0]).toMatch(/badge=\{arBadge\s*>\s*0/)
    expect(item![0]).toMatch(/badgeTone=\{arTone\}/)
  })
  it('SidebarItem "Contas a Pagar" com apBadge/apTone', () => {
    const item = code.match(/label="Contas a Pagar"[\s\S]{0,400}\/>/)
    expect(item).toBeTruthy()
    expect(item![0]).toMatch(/badge=\{apBadge\s*>\s*0/)
    expect(item![0]).toMatch(/badgeTone=\{apTone\}/)
  })
})
