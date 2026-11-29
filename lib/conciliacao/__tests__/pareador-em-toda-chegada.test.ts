/**
 * ⭐⭐ R76 + R77 + R86 — os três buracos do raio-X de 29/11 não voltam.
 *
 *  (a) TODA chegada de linha roda o pareador de lei — OFX, PDF (o buraco do 2.500) e manual. O
 *      arquivo é lido SEM comentário: o que conta é o USO, nunca a menção.
 *  (c) o caso PALPITE existe (o ⭐ prontos era eternamente 0) — a régua executa;
 *  (e) a busca da mesa acha em TODAS as abertas — sem teto escondendo conta.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { casoDoPalpite, ehPronto } from '../prontos'
import { buscarAbertas } from '../regua-da-mesa'
import type { PalpiteDaLinha } from '../palpite-da-linha'

const RAIZ = join(__dirname, '..', '..', '..')
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const uso = (p: string) => semComentario(readFileSync(join(RAIZ, p), 'utf8'))

describe('(a) ⭐ R76 — o pareador roda em TODA chegada', () => {
  it.each([
    ['OFX', 'app/api/contas-bancarias/[id]/importar-ofx/route.ts', "parearNaChegada(conta.companyId, chegaram.map((t) => t.id), 'OFX')"],
    ['PDF', 'app/api/contas-bancarias/[id]/importar-pdf-extrato/confirm/route.ts', "parearNaChegada(conta.companyId, idsCriados, 'PDF')"],
    ['manual', 'app/api/transacoes/route.ts', "parearNaChegada(conta.companyId, [transacao.id], 'MANUAL')"],
  ])('%s chama o pareador de lei com as linhas que chegaram', (_n, arq, chamada) => {
    expect(uso(arq)).toContain(chamada)
  })
  it('o PDF passa os ids que ELE criou (não uma lista vazia)', () => {
    expect(uso('app/api/contas-bancarias/[id]/importar-pdf-extrato/confirm/route.ts')).toContain('idsCriados = createdTxs.map((t) => t.id)')
  })
})

const palpite = (x: Partial<PalpiteDaLinha>): PalpiteDaLinha => ({
  acao: 'CASAR_PAGAR', familia: '🧾', titulo: 'BORTOLAZZO', detalhe: '', diferenca: '✓', botao: '',
  alvo: { contaId: 'p1' }, confianca: 'ALTA', diferencaValor: 0, ...x,
})

describe('(c) ⭐ R77 — o caso PALPITE nasce', () => {
  it('palpite ALTA que fecha, na caixa, com a conta categorizada → caso PALPITE (o ⭐ prontos conta)', () => {
    expect(casoDoPalpite(palpite({}), true, 'MP Bebidas')).toEqual({ tipo: 'PALPITE', hospeda: true })
  })
  it('⛔ não é pronto: fora da caixa, confiança média, diferença, conta sem categoria, fatura (pergunta antes)', () => {
    expect(casoDoPalpite(palpite({}), false, 'MP')).toBeNull()
    expect(casoDoPalpite(palpite({ confianca: 'MEDIA' }), true, 'MP')).toBeNull()
    expect(casoDoPalpite(palpite({ diferencaValor: 3.5 }), true, 'MP')).toBeNull()
    expect(casoDoPalpite(palpite({}), true, null)).toBeNull()
    expect(ehPronto(palpite({ acao: 'PGTO_CARTAO', alvo: { cardId: 'k' } }), { categoriaDaConta: null })).toBe(false)
  })
  it('categoria por regra que resolve sozinha é pronto (o alvo traz a categoria)', () => {
    expect(ehPronto(palpite({ acao: 'CATEGORIA', alvo: { categoryId: 'c' } }), { categoriaDaConta: null })).toBe(true)
  })
})

describe('(e) ⭐ R86 — a busca acha em TODAS as abertas', () => {
  const abertas = Array.from({ length: 400 }, (_, i) => ({ descricao: `NF ${i}`, fornecedor: i === 399 ? 'ÚLTIMO FORNECEDOR' : 'X', valor: i + 1, vencimento: '2026-12-01' }))
  it('sem termo: todas (nenhuma página escondendo); com termo: acha a última da lista', () => {
    expect(buscarAbertas(abertas, '')).toHaveLength(400)
    expect(buscarAbertas(abertas, 'último')).toHaveLength(1)
    expect(buscarAbertas(abertas, '400,00')).toHaveLength(1)
  })
  it('⛔ a leitura das abertas no servidor não tem teto (take) escondendo conta', () => {
    const extras = uso('lib/conciliacao/mesa-extras.ts')
    const leitura = extras.slice(extras.indexOf('const abertasDb'), extras.indexOf('const abertas: ContaAberta[]'))
    expect(leitura).toContain("lifecycle: { in: ['PAYABLE', 'RECEIVABLE'] }")
    expect(leitura).not.toMatch(/\btake\s*:/)
  })
})
