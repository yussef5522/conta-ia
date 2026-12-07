/**
 * ⭐⭐ R129/R130 (v12) — os USOS que seguram a lei na mesa (lidos SEM comentário). O comportamento mora em
 * `nao-sao-par.integration` e `pareador-r129` (R129) e `filtro-de-direcao` (R130).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { semComentarios, usosDe, blocoEntre } from './_leitura-de-fonte'

const ler = (f: string) => semComentarios(readFileSync(f, 'utf8'), f)
const MESA = ler('components/conciliacao/mesa/mesa-de-dois-livros.tsx')
const LINHA = ler('components/conciliacao/mesa/linha-da-mesa.tsx')

describe('R129 — a porta "⊘ não são par" mora no rádio do PAR e grava pela porta única', () => {
  const par = blocoEntre(LINHA, 'if (!alt && par) {\n      const outroId', 'if (!alt && desconhecido && !p)')
  it('o rádio do par oferece a recusa, e ela vai pelo /resolver com a outra linha', () => {
    expect(par.length).toBeGreaterThan(200)
    expect(usosDe(par, 'ROTULO_NAO_SAO_PAR')).toBe(1)
    expect(par).toMatch(/corpoDoGesto\(apoio\.empresaId, l\.id, 'NAO_SAO_PAR', \{ parTxId: outroId \}\)/)
  })
  it('a mesa separa NA HORA (a dupla recusada sai dos pares)', () => {
    expect(MESA).toMatch(/\.filter\(\(p\) => !paresRecusados\.has\(/)
    expect(blocoEntre(MESA, 'const executarAgora', 'const executar =')).toMatch(/e\.corpo\.acao === 'NAO_SAO_PAR'/)
  })
})

describe('R130 — o filtro de direção na régua da mesa', () => {
  it('a fila renderizada passa pelo naDirecao e as contagens vêm de contarDirecoes sobre a fila da busca', () => {
    expect(MESA).toMatch(/const fila = useMemo\(\(\) => naDirecao\(filaDaBusca, direcao\)/)
    expect(MESA).toMatch(/contarDirecoes\(filaDaBusca\)/)
    expect(usosDe(MESA, 'CHIPS_DE_DIRECAO')).toBe(1)
  })
  it('⛔ a direção vazia nunca diz "caixa zerada" quando há linha na outra', () => {
    expect(MESA).toMatch(/fila\.length === 0 && filaDaBusca\.length > 0 \?/)
  })
})
