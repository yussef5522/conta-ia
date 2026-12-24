/**
 * RECEBIMENTOS v4 — a lei APROVADA (23/12/2026 21:33) entra no repo e os pinos dela passam.
 *
 * O último <script> da lei é o spec: roda em node com o caminho do arquivo e diz "PINOS OK — 37/37".
 * ⭐ 24/12 (parte 3): as EMENDAS DE 24/12 do dono (E1–E4: lote sem categoria · só quantas e quanto · espera só compras ·
 *   visões prontas) entraram no texto da lei com o pino P37 — o sha mudou por isso.
 * O sha256 prende a lei byte a byte (divergência da referência = defeito — ARQUIVO DE REFERÊNCIA = LEI).
 * A v3 (docs/recebimentos-referencia-v3.html) segue valendo no que a v4 não toca — os pinos dela ficam.
 */
import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const RAIZ = join(__dirname, '..', '..')
const CAMINHO = join(RAIZ, 'docs/recebimentos-referencia-v4.html')
const LEI = readFileSync(CAMINHO)
const TXT = LEI.toString('utf8')

/** roda o último <script> da lei (o spec) num node de verdade, contra o html dado */
function rodarSpec(htmlPath: string): string[] {
  const pinos = [...TXT.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).at(-1)!
  const dir = mkdtempSync(join(tmpdir(), 'rcb4-'))
  const js = join(dir, 'spec.js')
  writeFileSync(js, pinos)
  let out = ''
  try {
    out = execFileSync(process.execPath, [js, htmlPath], { encoding: 'utf8', cwd: dir, env: { ...process.env, NODE_OPTIONS: '' } })
  } catch (e) {
    out = String((e as { stdout?: string }).stdout ?? '')
  }
  return out.trim().split('\n')
}

describe('RECEBIMENTOS v4 — a lei é a APROVADA e os pinos passam', () => {
  it('título exato · sha256 da aprovada', () => {
    expect(TXT).toContain('<title>RECEBIMENTOS (a nota conta a história) — referência v4</title>')
    expect(createHash('sha256').update(LEI).digest('hex')).toBe(
      'a8dbeb1f5bef8a290fd5ff95053911e6613dcae3b06197fec5924e7234fc3463',
    )
  })

  it('o spec roda em node com o caminho do arquivo: PINOS OK — 37/37', () => {
    const linhas = rodarSpec(CAMINHO)
    expect(linhas.filter((l) => l.startsWith('✗'))).toEqual([])
    expect(linhas.at(-1)).toBe('PINOS OK — 37/37')
  })

  it('2º lado: lei adulterada (um número da R238 trocado) → o spec NÃO diz OK', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rcb4-torta-'))
    const torta = join(dir, 'torta.html')
    // o retrato da fila depois da R238: 32 · 44.956,08 — trocar o valor quebra os pinos que somam
    expect(TXT).toContain('44.956,08')
    writeFileSync(torta, TXT.split('44.956,08').join('44.956,09'))
    const linhas = rodarSpec(torta)
    expect(linhas.at(-1)).not.toBe('PINOS OK — 37/37')
  })

  it('a v3 segue no repo (A2: o que a v4 não toca continua de pé)', () => {
    expect(existsSync(join(RAIZ, 'docs/recebimentos-referencia-v3.html'))).toBe(true)
  })
})
