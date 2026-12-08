// ⭐⭐ P-8 · NENHUM PAGO SEM CARIMBO — a varredura das portas (Sprint Admin 3, 07/12/2026).
// O comportamento das portas é EXECUTADO em regua.integration + salas-3 (webhook · retry · cortesia · manual · checkout).
// Aqui a REGRA 5: ninguém FORA delas escreve status de pago numa fatura — o 5º caminho esquecido é a doença da casa.
// Lido SEM comentário (o arquivo que documenta o defeito não pode ser o que o absolve) e pelo USO (a escrita), não menção.
import { describe, expect, test } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

const PORTAS = new Set(['lib/cobranca/fatura.ts', 'lib/cobranca/checkout.ts'])
const semComentario = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')

function arquivos(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === 'node_modules' || n.startsWith('.') || n === '__tests__') continue
    const p = path.join(dir, n)
    if (statSync(p).isDirectory()) arquivos(p, out)
    else if (/\.(ts|tsx)$/.test(n) && !/\.test\.|\.spec\./.test(n)) out.push(path.relative(process.cwd(), p))
  }
  return out
}

/** cada escrita em faturaPlataforma (create/update/updateMany/upsert) cujo corpo põe status de pago ou pagaOrigem */
export function escritasDePago(t: string): string[] {
  const achados: string[] = []
  const re = /faturaPlataforma\s*\.\s*(create|createMany|update|updateMany|upsert)\s*\(/g
  let m: RegExpExecArray | null
  while ((m = re.exec(t))) {
    // o corpo da chamada: casa os parênteses (estrutural, nunca janela de distância)
    let i = m.index + m[0].length, nivel = 1
    while (i < t.length && nivel > 0) { if (t[i] === '(') nivel++; else if (t[i] === ')') nivel--; i++ }
    const corpo = t.slice(m.index, i)
    if (/status:\s*'(PAGA|CORTESIA)'|pagaOrigem\s*:/.test(corpo)) achados.push(corpo.slice(0, 80))
  }
  return achados
}

describe('P-8 · só as portas escrevem PAGA/CORTESIA numa fatura', () => {
  const todos = ['lib', 'app', 'scripts'].flatMap((d) => arquivos(path.join(process.cwd(), d)))

  test('o detector morde (as portas TÊM a escrita — senão ele mede nada)', () => {
    for (const p of PORTAS) expect(escritasDePago(semComentario(readFileSync(p, 'utf8'))).length, p).toBeGreaterThan(0)
  })

  test('nenhum arquivo fora das portas escreve pago', () => {
    const fora = todos.filter((p) => !PORTAS.has(p)).flatMap((p) => escritasDePago(semComentario(readFileSync(p, 'utf8'))).map((c) => `${p}: ${c}`))
    expect(fora).toEqual([])
  })
})
