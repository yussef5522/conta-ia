/**
 * ⭐⭐⭐ R132 ③ (v12) — acento e caixa não cegam mais o casamento (P48 da lei): a regra fixa D18
 * ("OP. CREDITO C/GARANTIA" → Receita de Vendas) volta a enxergar a Conta Única — o texto CURADO
 * ("OP.Crédito C/garantia") casa; o texto com � ("OP.Cr�dito") é que era cego.
 */
import { describe, it, expect } from 'vitest'
import { buildRuleIndex, predictCategory } from '@/lib/ai-categorizer/predict'
import { canonizarHistorico } from '@/lib/bank-profiles/historico-canonico'
import { buscarAbertas, textoDeBusca } from '../regua-da-mesa'
import { chaveDaDescricao } from '@/lib/fluxo-caixa/fila'
import { familiaDaLinha } from '../familia'

const D18 = [
  { companyId: 'cacula', vezesAplicada: 0, id: 'rule_0a57', tipoMatch: 'CONTAINS', padrao: 'OP CREDITO C/GARANTIA', categoryId: 'receita-de-vendas', confianca: 1, isActive: true, dreGroupDaCategoria: 'RECEITA_BRUTA' },
  { companyId: 'cacula', vezesAplicada: 0, id: 'rule_2429', tipoMatch: 'CONTAINS', padrao: 'OP. CREDITO C/GARANTIA', categoryId: 'receita-de-vendas', confianca: 1, isActive: true, dreGroupDaCategoria: 'RECEITA_BRUTA' },
]

describe('⭐⭐⭐ R132 ③ — o casamento normaliza acento e caixa', () => {
  const index = buildRuleIndex('cacula', D18 as never)
  it('a grafia curada casa com a grafia da regra fixa D18 (o caso real de 03–04/12)', () => {
    expect(canonizarHistorico('OP.Crédito C/garantia')).toBe(canonizarHistorico('OP. CREDITO C/GARANTIA'))
    expect(predictCategory({ description: 'OP.Crédito C/garantia', type: 'CREDIT' }, index)?.categoryId).toBe('receita-de-vendas')
  })
  it('⛔ o texto com � é o que cegava a regra (por isso a cura do passado é obrigatória)', () => {
    expect(predictCategory({ description: 'OP.Cr�dito C/garantia', type: 'CREDIT' }, index)).toBeNull()
  })
  it('a chave da regra por conta e a família também ignoram acento e caixa', () => {
    expect(chaveDaDescricao('Pacote de Serviços')).toBe(chaveDaDescricao('PACOTE DE SERVICOS'))
    expect(familiaDaLinha({ descricao: 'Pix Recebido', pagador: 'José' }, 'ENTRADA')).toEqual({ prefixo: 'PIX RECEBIDO', pagador: 'JOSE' })
  })
  it('a busca da mesa e das contas: "credito" acha "Crédito", "SERVICOS" acha "Serviços"', () => {
    expect(textoDeBusca('OP.Crédito C/garantia').includes(textoDeBusca('credito'))).toBe(true)
    const contas = [{ descricao: 'Pacote de Serviços', fornecedor: 'Banrisul', valor: 120, vencimento: null }]
    expect(buscarAbertas(contas, 'SERVICOS')).toHaveLength(1)
    expect(buscarAbertas(contas, 'serviços')).toHaveLength(1)
  })
})
