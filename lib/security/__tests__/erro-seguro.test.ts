import { describe, it, test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { mascararSegredos, mensagemSegura } from '../erro-seguro'

// Todos os "segredos" abaixo são FALSOS (domínio .invalid, valores fictícios).
const CASOS: Array<[string, string, string[]]> = [
  ['URI postgres com senha', 'falhou em postgresql://u_falso:S3NHA_FALSA@h.invalid:5432/db?schema=x fim', ['S3NHA_FALSA', 'u_falso', 'h.invalid']],
  ['URI postgres:// curta', 'conn postgres://u:p_FALSA@h.invalid/db', ['p_FALSA', 'h.invalid']],
  ['URI sem senha (endereço também morre)', 'url postgresql://h-falso.invalid:5432/db', ['h-falso.invalid']],
  ['credencial em URI qualquer', 'GET https://u_falso:S3NHA_FALSA@api.invalid/x', ['S3NHA_FALSA', 'u_falso']],
  ['DATABASE_URL=', 'DATABASE_URL="postgresql://a:b_FALSA@c.invalid/d"', ['b_FALSA', 'c.invalid']],
  ['password= no estilo libpq', 'host=h.invalid user=u password=S3NHA_FALSA dbname=x', ['S3NHA_FALSA']],
  ['PGPASSWORD=', 'Command failed: PGPASSWORD=S3NHA_FALSA pg_dump -Fc', ['S3NHA_FALSA']],
  ['Bearer', 'Authorization: Bearer abcDEF123_FALSO.xyz', ['abcDEF123_FALSO']],
  ['chave sk-', 'x-api-key sk-ant-api03-FALSAFALSAFALSA00', ['sk-ant-api03-FALSAFALSAFALSA00']],
  ['chave Asaas', 'key $aact_FALSA123abc', ['$aact_FALSA123abc']],
  ['JWT', 'cookie eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.FALSAassinatura', ['eyJhbGciOiJIUzI1NiJ9']],
  ['Prisma P1001 host', "Can't reach database server at `db.invalid:5432`", ['db.invalid']],
]

describe('mascararSegredos — cada forma de segredo vira ***', () => {
  for (const [nome, texto, vazamentos] of CASOS) {
    it(nome, () => {
      const s = mascararSegredos(texto)
      expect(s).toContain('***')
      for (const v of vazamentos) expect(s).not.toContain(v)
    })
  }

  it('texto inofensivo passa intacto (o mascarador não come o diagnóstico)', () => {
    const t = 'Unique constraint failed on the fields: (`companyId`,`data`) · tx=cmq17yapb00gnrndlh33sctbo · R$ 2.041,00'
    expect(mascararSegredos(t)).toBe(t)
  })
})

describe('mensagemSegura — o texto de qualquer erro, mascarado, nunca lança', () => {
  it('Error com code (Prisma) → Nome[código]: mensagem, mascarada', () => {
    const e = Object.assign(new Error('falhou postgresql://u:S3NHA_FALSA@h.invalid/db'), { code: 'P1001' })
    e.name = 'PrismaClientInitializationError'
    const s = mensagemSegura(e)
    expect(s.startsWith('PrismaClientInitializationError[P1001]: ')).toBe(true)
    expect(s).not.toContain('S3NHA_FALSA')
  })
  it('string, objeto com message, null e undefined', () => {
    expect(mensagemSegura('password=S3NHA_FALSA')).not.toContain('S3NHA_FALSA')
    expect(mensagemSegura({ message: 'postgres://a:S3NHA_FALSA@h.invalid/d' })).not.toContain('S3NHA_FALSA')
    expect(mensagemSegura(null)).toBe('null')
    expect(mensagemSegura(undefined)).toBe('undefined')
  })
  it('getter que explode não derruba quem loga', () => {
    const e = new Error('x')
    Object.defineProperty(e, 'message', { get() { throw new Error('boom') } })
    expect(mensagemSegura(e)).toBe('[erro sem mensagem segura]')
  })
})

// ⭐ Sprint Admin v2 (08/12/2026, R134) — número de cartão e token do cartão nunca chegam a log.
describe('R134 · cartão e token do cartão', () => {
  test('o Asaas ecoa o token na descrição do erro (medido) → mascarado', () => {
    expect(mascararSegredos('CreditCardToken 5a1f-tok-real não encontrado.')).toBe('CreditCardToken *** não encontrado.')
  })
  test('número de cartão (Luhn válido), junto ou separado → mascarado', () => {
    expect(mascararSegredos('cartão 4539 6560 4839 2220 inválido')).toBe('cartão [cartão ***] inválido')
    expect(mascararSegredos('4539656048392220')).toBe('[cartão ***]')
    expect(mascararSegredos('5162-3062-1937-8829')).toBe('[cartão ***]')
  })
  test('⛔ o que NÃO é cartão segue legível (CNPJ, timestamp, valor)', () => {
    expect(mascararSegredos('CNPJ 29756732000198 · ts 1765180800000 · R$ 199,00')).toBe('CNPJ 29756732000198 · ts 1765180800000 · R$ 199,00')
  })
})

describe('R134 · a troca de cartão não loga nada (uso, não menção)', () => {
  const semComentario = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  test.each(['app/api/assinatura/cartao/route.ts', 'lib/cobranca/cliente-acoes.ts', 'app/(dashboard)/assinatura/cartao/portas.tsx'])('%s sem console.* nem storage', (p) => {
    const t = semComentario(readFileSync(p, 'utf8'))
    expect(t).not.toMatch(/console\.\w+\(/)
    expect(t).not.toMatch(/localStorage|sessionStorage/)
  })
  test('o cliente do Asaas loga a descrição do erro PELO mascarador', () => {
    const t = semComentario(readFileSync('lib/asaas/client.ts', 'utf8'))
    expect(t).toContain('asaasErrorDescription: firstErr?.description ? mascararSegredos(firstErr.description) : null')
  })
})
