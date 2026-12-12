/**
 * ⭐ R88 — as sub-portas da mesa = tela antiga, campo a campo (lei P16).
 * A régua de referência aqui é a CÓPIA do que `components/conciliacao/caixa-de-entrada.tsx` monta
 * (contrato :292-299, aporte :1478-1483); a mesa usa `sub-portas.ts`. Mudou um lado → vermelho.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { opcoesDeContrato, opcoesDeAporte, PAINEIS_DA_TELA_ANTIGA } from '../sub-portas'

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dia = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const loans = [
  { id: 'k1', lender: 'Sicredi', contractNumber: 'C41022227-1', proximaParcelaNumero: 16, proximaParcelaDate: '2026-12-15T00:00:00.000Z', proximaParcelaValor: 4147.07 },
  { id: 'k2', lender: 'Banrisul', contractNumber: null, proximaParcelaNumero: 3, proximaParcelaDate: null, proximaParcelaValor: null },
  { id: 'k3', lender: 'Quitado', contractNumber: 'X', proximaParcelaNumero: null },
]
const invs = [
  { id: 'i1', nome: 'Consórcio Banco Caixa', valorParcela: 669.31, totalAportado: 8031.72, aportes: 12 },
  { id: 'i2', nome: 'Título Sicredi', valorParcela: 300, totalAportado: 0, aportes: 0 },
]

describe('⭐ R88 — sub-portas da mesa', () => {
  it('contrato: o MESMO menu da tela antiga (nome, parcela, vencimento, valor) e o MESMO alvo', () => {
    const velho = loans.filter((l) => l.proximaParcelaNumero != null).map((l) => ({
      id: l.id, parcela: l.proximaParcelaNumero!, nome: `${l.lender}${l.contractNumber ? ` · ${l.contractNumber}` : ''}`,
      detalhe: `parcela ${l.proximaParcelaNumero}${l.proximaParcelaDate ? ` · vence ${dia(l.proximaParcelaDate.slice(0, 10))}` : ''}${l.proximaParcelaValor != null ? ` · ${brl(l.proximaParcelaValor)}` : ''}`,
    }))
    // ⭐ os campos da tela antiga são IDÊNTICOS; a v7 só ACRESCENTA credor/falta (a porta nomeada da R116)
    expect(opcoesDeContrato(loans).map(({ id, parcela, nome, detalhe }) => ({ id, parcela, nome, detalhe }))).toEqual(velho)
    expect(opcoesDeContrato(loans)[0].detalhe).toBe(`parcela 16 · vence 15/12 · ${brl(4147.07)}`)
  })
  it('aporte: destino · parcela · ACUMULADO (o que distingue dois contratos)', () => {
    const o = opcoesDeAporte(invs)
    expect(o[0].detalhe).toBe(`${brl(669.31)}/mês · já aportado ${brl(8031.72)} em 12`)
    expect(o[1].detalhe).toBe(`${brl(300)}/mês · primeiro aporte`)
  })
  it('os painéis da lei', () => {
    expect(PAINEIS_DA_TELA_ANTIGA.distribuicao).toEqual(['sócio', 'retirou ou já gastou', 'confirmar'])
  })
  // ⭐ v4 R101 (30/11 22h01) — o painel do sócio mudou de ENDEREÇO (topo → a própria linha, `SocioNaMesa`), nunca de porta:
  // mesmo contexto, mesmo `buildPontePayload` → `/api/pontes` (prova: `socio-na-mesa.integration.test.ts`, campo a campo)
  it('USO (sem comentário): a mesa abre o painel do sócio NA LINHA na consequência PONTE_PJ_PF e monta as opções pela régua única', () => {
    const sem = (p: string) => readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    const mesa = sem('components/conciliacao/mesa/mesa-de-dois-livros.tsx')
    expect(mesa).toContain("if (r.consequencia?.tipo === 'PONTE_PJ_PF') {\n          const i = filaRef.current.findIndex((x) => x.id === l.id)\n          setPonte({ linha: l, titulo: r.consequencia.titulo, ondeReabrir: r.consequencia.ondeReabrir, tipo: r.consequencia.tipoDeRetirada ?? null,")
    expect(mesa).toContain('<SocioNaMesa empresaId={empresaId} linhaId={ponte.linha.id} tipoInicial={ponte.tipo}')
    const socio = sem('components/conciliacao/mesa/socio-na-mesa.tsx')
    expect(socio).toContain("body: JSON.stringify(corpoDaRetirada(empresaId, linhaId, e))")
    expect(sem('lib/conciliacao/socio-na-mesa.ts')).toContain('return buildPontePayload({')
    expect(mesa).toMatch(/contratos: opcoesDeContrato\(/)
    expect(mesa).toMatch(/investimentos: opcoesDeAporte\(/)
    const linha = sem('components/conciliacao/mesa/linha-da-mesa.tsx')
    expect(linha).toMatch(/quadroDaDiferenca\(\{ caminho: 'busca-manual'/)
    // ⭐ v8 R119 — o quadro segue decidindo a conta única, agora dentro da trava ÚNICA da busca (que também exige o nome)
    expect(linha).toContain('if (!buscaPodeGravar({ marcadas, valorDe: (id) => apoio.abertas.find((a) => a.id === id)?.valor ?? 0, valorDaLinha: valor, quadro: qm, nomeDe })) return null')
    // ⭐ R172 ① (11/12, `docs/mesa-emenda-referencia-v1.html`) — o quadro vale pro N:1 também (mede a SOMA), e o rótulo conta as contas
    expect(linha).toMatch(/if \(qm\) return g\(acao, \{ contaIds: marcadas \}, `casada com \$\{marcadas\.length\} conta[^`]*`, \{ diferenca: qm\.escolhas\.diferenca/)
    expect(sem('lib/conciliacao/pilula-da-categoria.ts')).toContain('const fecha = e.quadro ? e.quadro.respondido : somaFecha(e.marcadas.map(e.valorDe), e.valorDaLinha).fecha')
  })
})
