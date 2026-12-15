/**
 * ⭐ O AVISO DA CONFERÊNCIA DE NOTA DIZ A VERDADE (27/11/2026) — achado da auditoria de 26/11.
 * A nota real dizia "o CONFIRMAR liga em breve. Nada é gravado ainda" e o Confirmar GRAVA.
 */
import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { AvisoDoModo } from '@/components/estoque/aviso-do-modo'
import { CabecaDaNota } from '@/components/recebimentos/cabeca-da-nota'

describe('o aviso do modo da conferência de nota', () => {
  it('⭐⭐ nota real: SEM faixa (R193) — o selo "nota real" do header diz que o Confirmar GRAVA, no ⓘ; nunca "em breve" nem "nada é gravado"', () => {
    expect(renderToStaticMarkup(<AvisoDoModo modoTeste={false} />)).toBe('')
    const html = renderToStaticMarkup(
      <CabecaDaNota nome="X" cnpj="" uf="" emitida={null} nItens={1} valor={1} notaReal fornecedorNovo={false} cfops={[]} prazo={null}
        mapeados={1} pagamentoOk filaHref="#" anterior={null} proxima={null} posicao={null} />,
    )
    expect(html).toContain('nota real')
    expect(html).toContain('title="Confirmar grava a entrada no estoque."')
    expect(html.toLowerCase()).not.toContain('em breve')
    expect(html.toLowerCase()).not.toContain('nada é gravado')
  })
  it('⭐ modo teste (prévia do XML): aí sim, nada é gravado', () => {
    expect(renderToStaticMarkup(<AvisoDoModo modoTeste />)).toContain('Modo teste — nada é gravado')
  })
})
