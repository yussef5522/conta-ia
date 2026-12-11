/**
 * ⭐⭐⭐ ESTABILIZAR (10/12/2026) — O TEARDOWN É ESCOPADO, e isto é GUARD, não lembrete.
 *
 * A suíte roda os arquivos EM PARALELO contra o MESMO banco. Um arquivo que apaga por um critério que não é DELE
 * apaga o dado de quem está rodando ao lado — o vermelho aparece no OUTRO arquivo, só "em dupla", e ninguém o
 * atribui (os 3 da cobrança: semanas de "tremido que não conta"). Regras, lidas do USO (arquivo sem comentário):
 *
 *   ① delete/update em teste NUNCA escopa só por JANELA DE DATA (`validFrom ≥ 2093`, `periodoInicio` de um ano):
 *      a janela não é de ninguém — o cupons-v3 caía na janela de 2093 do admin-v2.
 *   ② nem um `findMany` por janela de data cujo resultado alimenta um delete (o mesmo defeito com um passo a mais).
 *   ③ chave LITERAL num delete (e-mail, nome, CNPJ fixo) tem de ser EXCLUSIVA do arquivo — literal que outro arquivo
 *      também usa é chave compartilhada ('FORNECEDOR X').
 *   ④ arquivo que importa um CRON GLOBAL da cobrança (`ciclo`/`central`) entra na raia: `raiaExclusiva(...)` no topo.
 *   ⑤ `emitir` em teste leva SEMPRE o escopo (4º argumento) — a porta já o tem.
 *   ⑥ `prisma.X.count()` SEM filtro (medida do banco inteiro) só em arquivo que roda na raia — senão conta o que o vizinho
 *      cria/apaga (o `pagar.integration` media `transaction.count()` global: vermelho só na suíte cheia).
 *
 * O escopo certo é o do arquivo: ids que ele criou, prefixo/run-id (`${P}`), CNPJ/e-mail exclusivo dele.
 */
import { describe, it, expect } from 'vitest'
import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const RAIZ = join(__dirname, '..', '..')
const ARQUIVOS = execSync("git ls-files '*.test.ts' '*.test.tsx'", { cwd: RAIZ, encoding: 'utf8' })
  .split('\n').filter(Boolean).filter((f) => existsSync(join(RAIZ, f)))
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([^:'"`])\/\/[^\n'"`]*$/gm, '$1')
const TEXTO: Record<string, string> = Object.fromEntries(ARQUIVOS.map((f) => [f, semComentario(readFileSync(join(RAIZ, f), 'utf8'))]))

/** o argumento entre parênteses balanceados a partir de `(` em `i` */
function argumento(s: string, i: number): string {
  let d = 0
  for (let j = i; j < s.length; j++) {
    if (s[j] === '(') d++
    else if (s[j] === ')') { d--; if (d === 0) return s.slice(i + 1, j) }
  }
  return ''
}
/** `where` feito SÓ de constantes: strings sem interpolação, números, `new Date('…')`, chaves e palavras reservadas */
export function soConstantes(a: string): boolean {
  const resto = a.replace(/`[^`$]*`|'[^']*'|"[^"]*"/g, ' ').replace(/new Date\([^()]*\)/g, ' ')
    .replace(/[A-Za-z_$][\w$]*\s*:/g, ' ').replace(/\b(true|false|null|undefined)\b/g, ' ').replace(/\d[\d_.e]*/g, ' ')
  return !/[A-Za-z_$]/.test(resto)
}
export const porJanelaDeData = (a: string) => /\b(gte|gt|lte|lt)\s*:\s*new Date\(/.test(a)

interface Chamada { arquivo: string; linha: number; metodo: string; arg: string; antes: string }
function chamadas(f: string, metodos: string[]): Chamada[] {
  const s = TEXTO[f]
  const out: Chamada[] = []
  for (const m of s.matchAll(new RegExp(`\\.(${metodos.join('|')})\\(`, 'g'))) {
    const i = m.index! + m[0].length - 1
    out.push({ arquivo: f, linha: s.slice(0, m.index).split('\n').length, metodo: m[1], arg: argumento(s, i), antes: s.slice(Math.max(0, m.index! - 120), m.index) })
  }
  return out
}

describe('⛔⛔ ESTABILIZAR — o teardown é escopado (lido do USO, em todo arquivo de teste)', () => {
  it('a varredura vê a suíte inteira (sanidade: nenhum "0 arquivos" passa verde)', () => {
    expect(ARQUIVOS.length).toBeGreaterThan(1000)
    expect(ARQUIVOS).toContain('__tests__/cobranca/admin-v2.integration.test.ts')
  })

  it('① nenhum delete/update escopado SÓ por janela de data', () => {
    const ruins = ARQUIVOS.flatMap((f) => chamadas(f, ['deleteMany', 'updateMany']))
      .filter((c) => soConstantes(c.arg) && porJanelaDeData(c.arg))
      .map((c) => `${c.arquivo}:${c.linha} ${c.metodo}(${c.arg.replace(/\s+/g, ' ').slice(0, 90)})`)
    expect(ruins, 'delete por JANELA DE DATA apaga o dado de quem roda ao lado — escope pelos ids/prefixo do arquivo').toEqual([])
  })

  it('② nenhum findMany por janela de data alimentando um delete', () => {
    const ruins: string[] = []
    for (const f of ARQUIVOS) {
      const s = TEXTO[f]
      for (const m of s.matchAll(/(?:const|let)\s+(\w+)\s*=\s*(?:\(\s*)?await\s+[\w.]+\.findMany\(/g)) {
        const arg = argumento(s, m.index! + m[0].length - 1)
        if (!soConstantes(arg) || !porJanelaDeData(arg)) continue
        const usaNoDelete = chamadas(f, ['deleteMany', 'updateMany']).some((c) => new RegExp(`\\b${m[1]}\\b`).test(c.arg))
        if (usaNoDelete) ruins.push(`${f}:${s.slice(0, m.index).split('\n').length} ${m[1]} = findMany(janela) → delete`)
      }
    }
    expect(ruins).toEqual([])
  })

  it('③ chave literal de delete é EXCLUSIVA do arquivo (nenhum outro arquivo usa o mesmo literal)', () => {
    const ruins: string[] = []
    for (const f of ARQUIVOS) {
      for (const c of chamadas(f, ['deleteMany'])) {
        if (!soConstantes(c.arg)) continue
        for (const [, a, b] of c.arg.matchAll(/'([^']+)'|"([^"]+)"/g)) {
          const lit = a ?? b
          if (lit.length < 4) continue
          const outros = ARQUIVOS.filter((g) => g !== f && (TEXTO[g].includes(`'${lit}'`) || TEXTO[g].includes(`"${lit}"`)))
          if (outros.length) ruins.push(`${f}:${c.linha} '${lit}' também em ${outros[0]}`)
        }
      }
    }
    expect(ruins).toEqual([])
  })

  it('④ quem importa um cron GLOBAL da cobrança roda na raia exclusiva', () => {
    const cron = ARQUIVOS.filter((f) => /from '@\/lib\/cobranca\/(ciclo|central)'/.test(TEXTO[f]))
    expect(cron.length, 'a varredura achou os arquivos de cron (sanidade)').toBeGreaterThanOrEqual(4)
    const fora = cron.filter((f) => !/^raiaExclusiva\('cron-da-cobranca'\)/m.test(TEXTO[f]))
    expect(fora, 'cron global sem raia = tremido "em dupla" de volta').toEqual([])
  })

  it('⑤ `emitir` em teste leva SEMPRE o escopo (4º argumento)', () => {
    const ruins: string[] = []
    for (const f of ARQUIVOS) {
      const s = TEXTO[f]
      if (!/import[^;]*\bemitir\b[^;]*from '@\/lib\/cobranca\/ciclo'/.test(s)) continue
      for (const m of s.matchAll(/\bemitir\(/g)) {
        const a = argumento(s, m.index! + m[0].length - 1)
        let d = 0, n = a.trim() ? 1 : 0
        for (const ch of a) { if ('([{'.includes(ch)) d++; else if (')]}'.includes(ch)) d--; else if (ch === ',' && d === 0) n++ }
        if (n < 4) ruins.push(`${f}:${s.slice(0, m.index).split('\n').length} emitir(${a.replace(/\s+/g, ' ').slice(0, 60)})`)
      }
    }
    expect(ruins).toEqual([])
  })

  it('⑥ `count()` sem filtro (o banco inteiro) só em arquivo que roda na raia exclusiva', () => {
    const fora = ARQUIVOS.filter((f) => /\bprisma\.\w+\.count\(\s*\)/.test(TEXTO[f]) && !/^raiaExclusiva\('[\w-]+'\)/m.test(TEXTO[f]))
    expect(fora, 'medida global sem raia = número que o vizinho mexe').toEqual([])
  })
})
