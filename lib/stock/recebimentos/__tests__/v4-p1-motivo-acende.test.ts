// RECEBIMENTOS v4 · parte 1 (23/12/2026) — B4 · R245 ⑤: "Motivo de N divergências" ACENDE na barra.
// A rota do confirmar NÃO exige motivo (corpo-do-confirmar.ts: `motivo` opcional) → só informa: o botão não trava.
import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { BarraDeFechamento, avisosDaNota } from '@/components/recebimentos/barra-de-fechamento'
import { itemDoConfirmarSchema } from '@/lib/stock/recebimentos/corpo-do-confirmar'

const grava = { estoque: [{ qtd: 2, unidade: 'KG' }], conta: null, sefaz: true, equipamentos: 0 }
const barra = (avisos: ReturnType<typeof avisosDaNota>) => renderToStaticMarkup(createElement(BarraDeFechamento, {
  mapeados: 2, nItens: 2, faltas: [], avisos, grava, provaCentavo: null, onConfirmar: () => {}, onRecusar: () => {}, ocupado: false, proxima: null, podeConfirmar: true,
}))

describe('B4 — a divergência sem motivo acende e não trava', () => {
  it('2 divergências sem motivo: a barra diz "motivo de 2 divergências" e o botão segue VERDE (Confirmar recebimento)', () => {
    expect(avisosDaNota({ divergenciaSemMotivo: 2 }).map((a) => a.texto)).toEqual(['motivo de 2 divergências'])
    const h = barra(avisosDaNota({ divergenciaSemMotivo: 2 }))
    expect(h).toContain('data-aviso="motivo"')
    expect(h).toContain('motivo de 2 divergências')
    expect(h).toMatch(/class="btn go xl"[^>]*data-testid="confirmar-recebimento"/)
  })
  it('1 → singular; 0 → nada acende (lado são)', () => {
    expect(avisosDaNota({ divergenciaSemMotivo: 1 })[0]!.texto).toBe('motivo de 1 divergência')
    expect(avisosDaNota({ divergenciaSemMotivo: 0 })).toEqual([])
    expect(barra([])).not.toContain('data-aviso')
  })
  it('a régua do porquê: a rota aceita item com divergência SEM motivo — por isso não é falta (se exigir, este fica vermelho)', () => {
    const r = itemDoConfirmarSchema.safeParse({ nfeItemId: 'i1', xProd: 'X', qtdNota: 10, vUnCom: 1, qtdRecebida: 8 })
    expect(r.success).toBe(true)
  })
})
