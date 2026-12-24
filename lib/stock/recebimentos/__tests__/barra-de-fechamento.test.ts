// R185 (lei docs/recebimentos-referencia-v3.html) — a barra de fechamento: o que FALTA trava o botão (nunca verde
// mentindo — A7). As cenas da lei: OESA 1/1 nada falta; PLAST 0/2 → mapear 2 itens · vencimento · categoria.
import { describe, it, expect } from 'vitest'
import { faltasDaNota } from '@/components/recebimentos/barra-de-fechamento'

const base = { semItem: 0, perguntasDeEmbalagem: 0, geraConta: true, categoriaOk: true, semDuplicataNoXml: true, porta: 'SEM_DATA' as const, parcelasComData: false, parcelasFecham: false }

describe('R185 — o que falta', () => {
  it('OESA (1/1 mapeado, sem data, categoria escolhida): nada falta → botão verde', () => {
    expect(faltasDaNota(base)).toEqual([])
  })
  it('PLAST (0/2, informar o vencimento sem data, sem categoria): mapear 2 itens · vencimento · categoria', () => {
    expect(faltasDaNota({ ...base, semItem: 2, porta: 'VENCIMENTO', categoriaOk: false }).map((f) => f.texto)).toEqual(['mapear 2 itens', 'vencimento', 'categoria'])
  })
  // ⚠️ v4 parte 1 (B4, 23/12): a divergência sem motivo saiu daqui — a rota do confirmar não exige motivo, então ela
  // só INFORMA (`avisosDaNota`, teste em v4-p1-motivo-acende.test.ts) e não trava mais o botão.
  it('parcelas com data que não fecham com a nota = falta "parcelas = nota"; a embalagem sem resposta também trava', () => {
    expect(faltasDaNota({ ...base, porta: 'VENCIMENTO', parcelasComData: true, parcelasFecham: false }).map((f) => f.chave)).toEqual(['parcelas'])
    expect(faltasDaNota({ ...base, perguntasDeEmbalagem: 1 }).map((f) => f.texto)).toEqual(['embalagem'])
  })
  it('cortesia não gera conta: não pede categoria', () => {
    expect(faltasDaNota({ ...base, porta: 'CORTESIA', geraConta: false, categoriaOk: false })).toEqual([])
  })
  it('nota sem resposta de pagamento (sem boleto no XML) pede a escolha', () => {
    expect(faltasDaNota({ ...base, porta: null }).map((f) => f.chave)).toEqual(['pagamento'])
  })
})
