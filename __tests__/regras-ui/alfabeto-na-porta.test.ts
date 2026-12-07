/**
 * ⭐⭐⭐ R132 (v12) — a conversão mora na PORTA: nenhuma rota de import lê arquivo com `file.text()`
 * (UTF-8 cego — o defeito "Servi�os"). Lido SEM comentário; o comportamento mora em `lib/import/__tests__/alfabeto.test.ts`.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { semComentarios, usosDe } from './_leitura-de-fonte'

const varrer = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n)
  return statSync(p).isDirectory() ? varrer(p) : /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) ? [p] : []
})

const PORTAS = [
  'app/api/contas-bancarias/[id]/importar-ofx/route.ts',
  'app/api/contas-bancarias/[id]/importar-ofx-multiplos/route.ts',
  'app/api/perfis/[id]/ofx-import/preview/route.ts',
  'app/api/perfis/[id]/extrato-conta/preview/route.ts',
  'app/api/perfis/[id]/extrato-conta/confirm/route.ts',
  'app/(dashboard)/perfis/[id]/importar/page.tsx',
]

describe('R132 — a porta do alfabeto', () => {
  it('⛔ nenhum arquivo de upload é lido com .text() (UTF-8 cego) em app/', () => {
    const culpados = varrer('app').filter((f) => /\b(?:file|arquivo|f)\b(?:\s+as\s+File\))?\s*\.text\(\)|\(file as File\)\.text\(\)/.test(semComentarios(readFileSync(f, 'utf8'), f)))
    expect(culpados).toEqual([])
  })
  it('as 6 portas de extrato passam pelo textoDoArquivo', () => {
    for (const f of PORTAS) expect(usosDe(semComentarios(readFileSync(f, 'utf8'), f), 'textoDoArquivo'), f).toBeGreaterThanOrEqual(1)
  })
  it('o confirm do PF e o irmão CSV travam o � que já chega como texto', () => {
    const confirm = semComentarios(readFileSync('app/api/perfis/[id]/ofx-import/confirm/route.ts', 'utf8'))
    expect(usosDe(confirm, 'exigirTextoSemDefeito')).toBe(1)
    const csv = semComentarios(readFileSync('app/api/empresas/[id]/contas-pagar/import/upload/route.ts', 'utf8'))
    expect(csv).toMatch(/if \(csvDiag\.replacementCharsCount > 0\) \{/)
  })
})
