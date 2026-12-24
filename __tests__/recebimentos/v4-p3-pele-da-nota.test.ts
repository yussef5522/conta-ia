/**
 * ⭐⭐ R230 ① ② ④ (v4 · parte 3, 24/12/2026) — A NOTA ABERTA VESTE A PELE DA LEI, UM DOM SÓ.
 *
 * ① os arquivos da nota aberta não pintam com cor fixa do Tailwind, não têm emoji (ícone de traço) e não desenham
 *   texto-de-lei ("R23x"…). Lidos SEM comentário (o arquivo que documenta não pode ser o que absolve);
 * ② UM DOM SÓ: nenhuma composição por largura (`hidden sm:block` · `sm:hidden` · `sm:table`) e nenhuma janela por cima
 *   (`fixed inset-0`) na nota — "Que produto é este?" e "ajustar parcelas" abrem NA TELA;
 * ③ a pele escopada (`[data-nota="v4"]`) mora num invólucro em volta da `.nota.n4` (as regras da lei são de descendente).
 * Cada regra tem o seu 2º lado: o texto torto é detectado pela MESMA função.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { semComentarios } from '../regras-ui/_leitura-de-fonte'

export const ARQUIVOS_DA_NOTA = [
  'app/(dashboard)/empresas/[id]/estoque/recebimentos/[nfeId]/page.tsx',
  'components/estoque/conferencia-view.tsx',
  'components/recebimentos/cabeca-da-nota.tsx', 'components/recebimentos/barra-de-fechamento.tsx',
  'components/recebimentos/porta-do-pagamento.tsx', 'components/recebimentos/embalagem-da-linha.tsx',
  'components/recebimentos/v4/que-produto-na-linha.tsx',
]
const ler = (f: string) => semComentarios(readFileSync(join(process.cwd(), f), 'utf8'))
export const corFixa = (src: string) => src.match(/\b(?:bg|text|border|ring|from|to)-(?:slate|white|gray|amber|emerald|sky|rose|violet|blue|green|red)(?:-\d{2,3})?\b/g) ?? []
export const emoji = (src: string) => src.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu) ?? []
export const duasComposicoes = (src: string) => src.match(/\b(?:hidden sm:(?:block|table|flex|grid)|sm:hidden)\b|fixed inset-0/g) ?? []
const textoDeLei = (src: string) => src.match(/['"`>][^'"`<]*\bR2[3-4]\d\b[^'"`<]*['"`<]/g) ?? []

describe('R230 — os arquivos da nota aberta', () => {
  it.each(ARQUIVOS_DA_NOTA)('%s: sem cor fixa, sem emoji, sem texto-de-lei, um DOM só', (f) => {
    const src = ler(f)
    expect(corFixa(src)).toEqual([])
    expect(emoji(src)).toEqual([])
    expect(textoDeLei(src)).toEqual([])
    expect(duasComposicoes(src)).toEqual([])
  })
  it('2º lado: as mesmas funções acusam o texto torto', () => {
    expect(corFixa('<p className="text-slate-500 bg-sky-50">')).toEqual(['text-slate-500', 'bg-sky-50'])
    expect(emoji('<button>🏭 equipamento</button><span>✨ x</span>')).toHaveLength(2)
    expect(duasComposicoes('<div className="hidden sm:block"/><div className="space-y-3 sm:hidden"/><div className="fixed inset-0"/>')).toHaveLength(3)
  })
  it('③ o escopo da pele envolve a seção (descendente), na nota e no recibo curto', () => {
    const src = ler('components/estoque/conferencia-view.tsx')
    const envolve = [...src.matchAll(/<div data-tela="recebimentos" data-nota="v4"[^>]*>\s*<section className="card nota n4"/g)]
    expect(envolve.length).toBe(2)
    expect(src).not.toMatch(/<section[^>]*data-nota=/)
  })
})
