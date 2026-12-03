/**
 * ⭐⭐⭐ R125 — O DETECTOR DO CDB FALA NA MESA (v11, 03/12/2026, lei TELA 1G `#w1g`).
 *
 * A linha de sweep (texto DECLARADO em `lib/cdb/detect.ts`) chega com a etiqueta CDB ⇄ BOLSO e o
 * palpite CERTO — resgate → "Resgate de Aplicação (entrada)", aplicação → "Aplicação Financeira
 * (saída)": as categorias de TRANSFERÊNCIA que já existem e saem do DRE e do fluxo POR CATEGORIA,
 * sem precisar de par. ⛔ O palpite do CDB TOMA O LUGAR de qualquer outro (regra, casamento por
 * valor): o sweep nunca é venda, e a regra nunca o vê (como a trava de ouro da própria empresa).
 *
 * ⭐ ALTA + categoria que encerra a linha sozinha (TRANSFERENCIA) = pronto: entra no L num GRUPO
 * PRÓPRIO da prévia ("⚙ CDB AUTOMÁTICO · bolso <banco>"), o dono carimba linha a linha.
 */
import type { CandidatoBruto } from './palpite-da-linha'
import { ETIQUETA_DO_CDB, grupoDoCdb } from '@/lib/cdb/detect'

export function palpiteDoCdb(
  natureza: 'APLICACAO' | 'RESGATE',
  categoria: { id: string; name: string },
  banco: string,
  bolsoSaldo: number | null,
): CandidatoBruto {
  return {
    acao: 'CATEGORIA',
    familia: ETIQUETA_DO_CDB,
    titulo: categoria.name,
    detalhe: natureza === 'RESGATE' ? `bolso CDB ${banco} → conta corrente` : `conta corrente → bolso CDB ${banco}`,
    diferenca: 0,
    confianca: 'ALTA',
    alvo: {
      categoryId: categoria.id,
      // ⚠️ só servem à tela (etiqueta, sub, grupo da prévia) — o `corpoDoGesto` não os manda
      cdb: natureza, bolso: banco, bolsoSaldo,
      regraId: grupoDoCdb(banco), regraRotulo: `CDB AUTOMÁTICO · bolso ${banco}`,
    },
  }
}
