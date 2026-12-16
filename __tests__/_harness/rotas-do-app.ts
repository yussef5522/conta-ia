/**
 * ⭐ (16/12) AS ROTAS DE TELA QUE EXISTEM — lidas do disco (`app/**​/page.tsx`), nunca de uma lista à mão.
 * Grupos `(x)` somem do caminho; `[x]` casa qualquer segmento. Usado pela prova dos links do painel e pelo guard
 * de família "nenhum href interno aponta pra Contas a Pagar por rota que não existe" — a MESMA régua nos dois.
 */
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const RAIZ = process.cwd()

function paginas(dir = 'app', out: string[][] = []): string[][] {
  for (const n of readdirSync(join(RAIZ, dir))) {
    const rel = `${dir}/${n}`
    if (statSync(join(RAIZ, rel)).isDirectory()) { if (n !== 'api') paginas(rel, out) }
    else if (n === 'page.tsx') out.push(dir.split('/').slice(1).filter((s) => !/^\(.*\)$/.test(s)))
  }
  return out
}
const PAGINAS = paginas()

/** o caminho (sem query) cai numa `page.tsx` real? */
export function rotaExiste(caminho: string): boolean {
  const segs = caminho.split('?')[0].split('/').filter(Boolean)
  return PAGINAS.some((p) => p.length === segs.length && p.every((s, i) => /^\[.*\]$/.test(s) || s === segs[i]))
}
