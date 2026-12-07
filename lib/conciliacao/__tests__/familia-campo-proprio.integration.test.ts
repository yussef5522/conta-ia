/**
 * ⭐⭐⭐ R131 ④ (v12, 07/12/2026) — a FAMÍLIA com o pagador em CAMPO PRÓPRIO (Banrisul "PIX RECEBIDO").
 * Caso real: 61 linhas feitas uma a uma em 3h43 (03/12) — a família só lia o pagador dentro do texto.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { prisma } from '@/lib/db'
import { familiaDaLinha, familiaDaDescricao, contagemDaFamilia, ETIQUETA_DA_FAMILIA } from '../familia'
import { aprenderAFamilia } from '../regras-na-caixa'
import { palpitesDaCaixa } from '../palpites-da-caixa'
import { lerCaixa } from '../leitura-da-caixa'

describe('⭐ familiaDaLinha — a porta única (texto OU campo próprio)', () => {
  it('Banrisul: operação INTEIRA na descrição + pagador no campo → família "PIX RECEBIDO"', () => {
    expect(familiaDaLinha({ descricao: 'PIX RECEBIDO', pagador: 'JOAO F R F' }, 'ENTRADA')).toEqual({ prefixo: 'PIX RECEBIDO', pagador: 'JOAO F R F' })
    // a grafia suja do OFX velho dá o MESMO pagador
    expect(familiaDaLinha({ descricao: 'PIX RECEBIDO', pagador: 'PIX RECEBIDO - JOAO F R F' }, 'ENTRADA')?.pagador).toBe('JOAO F R F')
  })
  it('⛔ sem o campo, a operação de campo não forma família; e saída "PIX RECEBIDO" não existe', () => {
    expect(familiaDaLinha({ descricao: 'PIX RECEBIDO', pagador: null }, 'ENTRADA')).toBeNull()
    expect(familiaDaLinha({ descricao: 'PIX RECEBIDO', pagador: 'X' }, 'SAIDA')).toBeNull()
    expect(familiaDaLinha({ descricao: 'PIX RECEBIDO DEVOLVIDO', pagador: 'X' }, 'ENTRADA')).toBeNull()
  })
  it('o Sicredi segue pelo texto, igual à v10 (o campo não atrapalha)', () => {
    const d = 'RECEBIMENTO PIX-PIX_CRED 12345678900 ALUNO UM'
    expect(familiaDaLinha({ descricao: d, pagador: 'QUALQUER' }, 'ENTRADA')).toEqual(familiaDaDescricao(d, 'ENTRADA'))
  })
  it('a contagem da oferta enxerga o campo próprio', () => {
    const ls = ['A', 'B', 'B', 'C'].map((p) => ({ conta: 'banrisul', sentido: 'ENTRADA' as const, descricao: 'PIX RECEBIDO', pagador: p }))
    expect(contagemDaFamilia(ls, { conta: 'banrisul', sentido: 'ENTRADA', prefixo: 'PIX RECEBIDO' })).toEqual({ naCaixa: 4, pagadores: 3 })
  })
})

const CNPJ = '50607080013104' // ⚠️ exclusivo deste arquivo
let companyId = '', banrisul = '', catPix = ''
const ids: string[] = []
beforeAll(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { name: 'familia-campo-proprio', cnpj: CNPJ }, select: { id: true } })).id
  banrisul = (await prisma.bankAccount.create({ data: { companyId, name: 'banrisul', bankCode: '041', balance: 0 }, select: { id: true } })).id
  catPix = (await prisma.category.create({ data: { companyId, name: 'Receita Pix', type: 'INCOME', dreGroup: 'RECEITA_BRUTA' }, select: { id: true } })).id
  const pagadores = ['JOAO F R F', 'A D N', 'D B D M', 'A N R', 'A H B D N']
  for (let i = 0; i < pagadores.length; i++) {
    ids.push((await prisma.transaction.create({ data: { bankAccountId: banrisul, type: 'CREDIT', amount: 40 + i * 13.7, description: 'PIX RECEBIDO', counterpartyName: pagadores[i], date: new Date(Date.UTC(2026, 10, 2 + i, 12)), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX' }, select: { id: true } })).id)
  }
})
afterAll(async () => {
  await prisma.aiLearningRule.deleteMany({ where: { companyId } })
  await prisma.transaction.deleteMany({ where: { bankAccountId: banrisul } })
  await prisma.category.deleteMany({ where: { companyId } })
  await prisma.bankAccount.deleteMany({ where: { companyId } })
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('⭐⭐⭐ R131 ④ — um lote real de PIX RECEBIDO ensina pela família (P-7)', () => {
  it('ensinar a família numa linha → as 4 irmãs (4 pagadores DIFERENTES) ganham o palpite MÉDIA da família', async () => {
    const f = await aprenderAFamilia(prisma, companyId, ids[0]!, catPix)
    expect(f, 'a família não nasceu do pagador em campo próprio').not.toBeNull()
    const { rows } = await lerCaixa(companyId, prisma)
    const ps = await palpitesDaCaixa(companyId, rows, prisma)
    const irmas = ids.slice(1).map((id) => ps.get(id))
    for (const p of irmas) {
      expect(p).toMatchObject({ acao: 'RECEBIMENTO_VENDA', familia: ETIQUETA_DA_FAMILIA, confianca: 'MEDIA', alvo: { categoryId: catPix } })
    }
  })
})
