/**
 * ⭐⭐ DÍVIDA DA FAXINA FASE 1 (07/12/2026) — os 2 guards da tela antiga que morreram sem par conferido,
 * REAPONTADOS pra mesa nova (Sprint Admin 3, Passo 0-B).
 *
 *  1. "o botão espera AS DUAS respostas" (diferença + atraso) — morava em `regua-da-data.test.ts` lendo o
 *     botão da `caixa-de-entrada.tsx` (morta). Na mesa a trava é o `quadro.respondido` (R88) consumido pelo
 *     OK do palpite (`quadroRespondido`) e pela busca manual (`buscaPodeGravar`). Família R128 (o OK nunca mente).
 *  2. "o lote pede categoria antes do clique" — na mesa é a R119: OK da busca/SOMA FECHA só com a soma
 *     fechada E todas as marcadas nomeadas (`buscaPodeGravar` → `reguaDoLote`).
 *
 * ⛔ REGRA 3: a decisão é EXECUTADA. A leitura do arquivo só prova a LIGAÇÃO (o OK consome a decisão),
 * e é feita SEM comentário (o arquivo que documenta o defeito não pode ser o que o absolve).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { quadroDaDiferenca } from '../quadro-da-diferenca'
import { buscaPodeGravar } from '../pilula-da-categoria'

const sem = (p: string) => readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')

// o caso COMBINADO: pagou 10,00 a mais E 10 dias depois do vencimento → as DUAS perguntas no mesmo quadro
const COMBINADO = { valorDaLinha: 110, valorDaConta: 100, dataDaLinha: '2026-11-30', vencimentoDaConta: '2026-11-20' }
const q = (motivo: 'JUROS' | null, atrasoOk: boolean) =>
  quadroDaDiferenca({ caminho: 'busca-manual', ...COMBINADO, motivo, livre: '', atrasoOk })

describe('⭐⭐ 1 · o OK espera AS DUAS respostas (diferença + atraso)', () => {
  it('o caso combinado abre as DUAS perguntas', () => {
    const x = q(null, false)
    expect(x.perguntaDiferenca).toBe(true)
    expect(x.perguntaAtraso).toBe(true)
  })

  it('⛔ nenhuma respondida · só a diferença · só o atraso → NÃO respondido', () => {
    expect(q(null, false).respondido).toBe(false)
    expect(q('JUROS', false).respondido, 'respondeu a diferença e o OK acendeu sem o atraso').toBe(false)
    expect(q(null, true).respondido, 'respondeu o atraso e o OK acendeu sem a diferença').toBe(false)
  })

  it('⭐ as duas → respondido, e o corpo leva AS DUAS juntas', () => {
    const x = q('JUROS', true)
    expect(x.respondido).toBe(true)
    expect(x.escolhas.diferenca).toEqual({ valor: 10, motivo: 'JUROS' })
    expect(x.escolhas.distanciaAceita).toBe(10)
  })

  it('⛔ a busca manual com UMA conta usa o MESMO quadro: meia resposta não grava', () => {
    const base = { marcadas: ['c1'], valorDe: () => 100, valorDaLinha: 110, nomeDe: () => 'Fornecedor' }
    expect(buscaPodeGravar({ ...base, quadro: q('JUROS', false) })).toBe(false)
    expect(buscaPodeGravar({ ...base, quadro: q(null, true) })).toBe(false)
    expect(buscaPodeGravar({ ...base, quadro: q('JUROS', true) })).toBe(true)
  })

  it('⛔⛔ LIGAÇÃO: o OK do palpite da mesa consome `qp.respondido` (uso, não menção)', () => {
    const linha = sem('components/conciliacao/mesa/linha-da-mesa.tsx')
    expect(linha).toContain("const quadroRespondido = !qp || qp.respondido || (qp.vd.degrau === 'RECUSA' && !qp.perguntaAtraso)")
    expect(linha).toContain('if (!podeDisparar(p.acao, temCategoria) || !quadroRespondido) return null')
    expect(linha).toContain('<button type="button" disabled={!execucaoFinal || ocupado} data-ok-botao')
  })
})

describe('⭐⭐ 2 · o lote (busca/SOMA FECHA) pede categoria ANTES do clique — R119', () => {
  const valores: Record<string, number> = { a: 60, b: 40 }
  const base = { marcadas: ['a', 'b'], valorDe: (id: string) => valores[id], valorDaLinha: 100, quadro: null }

  it('⛔ soma fecha mas UMA marcada sem nome → OK apagado', () => {
    expect(buscaPodeGravar({ ...base, nomeDe: (id) => (id === 'a' ? 'Aluguel' : null) })).toBe(false)
  })
  it('⛔ todas com nome mas a soma NÃO fecha → OK apagado', () => {
    expect(buscaPodeGravar({ ...base, valorDaLinha: 100.5, nomeDe: () => 'Aluguel' })).toBe(false)
  })
  it('⭐ soma fecha E todas nomeadas → OK acende', () => {
    expect(buscaPodeGravar({ ...base, nomeDe: () => 'Aluguel' })).toBe(true)
  })
  it('⛔⛔ LIGAÇÃO: o OK da busca da mesa passa pela trava única', () => {
    expect(sem('components/conciliacao/mesa/linha-da-mesa.tsx'))
      .toContain('if (!buscaPodeGravar({ marcadas, valorDe: (id) => apoio.abertas.find((a) => a.id === id)?.valor ?? 0, valorDaLinha: valor, quadro: qm, nomeDe })) return null')
  })
})
