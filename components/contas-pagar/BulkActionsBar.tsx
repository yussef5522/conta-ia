'use client'

/**
 * ⭐⭐ R204 ① — A BARRA DA SELEÇÃO (lei `docs/cap-referencia-v2.html`, 16/12/2026): escura, flutua embaixo, do
 * tamanho do conteúdo. Diz quantas e quanto, a RÉGUA DO CAIXA (saldo hoje → pagando fica) e os 6 gestos de hoje,
 * nenhum a menos: marcar pagas (entra no DRE) · conta de saída · categoria · exportar · excluir · limpar.
 * No celular vira folha de baixo, com "marcar pagas" em largura inteira (o CSS da lei faz isso).
 *
 * ⛔ A barra não faz aritmética de dinheiro: o total, o saldo e o "depois" vêm PRONTOS da régua
 * (`regua-do-caixa-na-selecao.ts`, a mesma porta da mesa ①). Saldo não lido é "a apurar", nunca zero.
 */
import type { ReguaDoCaixaNaSelecao } from '@/lib/contas-pagar/regua-do-caixa-na-selecao'
import { IcBaixar, IcCheck, IcChevB, IcExcluir, IcFechar, IcSeta } from '@/components/contas-pagar/v2/icones'

interface Props {
  selectedCount: number
  regua: ReguaDoCaixaNaSelecao
  aviso?: string | null
  onMarkPaid: () => void
  onDelete: () => void
  onClear: () => void
  leiV3?: { onDeclararConta: () => void; onMudarCategoria: () => void; onExportar: () => void }
  /** ⭐ R203 ⑦ — quem só pode ver não enxerga gesto de escrita (exportar e limpar ficam) */
  escreve?: boolean
}

const fmt = (n: number) => Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
/** o sinal da lei: "− 80.381,95" (o menos tipográfico, separado) */
const comSinal = (n: number) => (n < 0 ? `− ${fmt(n)}` : fmt(n))

export function BulkActionsBar({ selectedCount, regua, aviso, onMarkPaid, onDelete, onClear, leiV3, escreve = true }: Props) {
  return (
    <div className="lote num" role="region" aria-label="Ações em lote" data-testid="bulk-actions-bar" data-inv="E">
      <span className="lt" data-inv="E1"><b>{selectedCount} {selectedCount === 1 ? 'conta' : 'contas'}</b> · <span data-testid="bulk-total">R$ {fmt(regua.total)}</span></span>
      <span className="lr" data-testid="regua-do-caixa" data-inv="E2">
        {regua.saldoHoje === null ? <span>{regua.frase}</span> : (
          <>saldo hoje <b>{comSinal(regua.saldoHoje)}</b><IcSeta s={12} />pagando fica <b className={regua.depois !== null && regua.depois < 0 ? 'ng' : ''} data-testid="regua-depois">{comSinal(regua.depois!)}</b></>
        )}
      </span>
      {aviso && <span className="lr" data-testid="bulk-aviso">{aviso}</span>}
      <span className="sp" />
      {escreve && <button type="button" className="btn go sm" onClick={onMarkPaid} data-testid="bulk-mark-paid" data-inv="E3"><IcCheck s={13} w={2.4} />marcar pagas<i className="x3">entra no DRE</i></button>}
      {escreve && leiV3 && <button type="button" className="btn lb sm" onClick={leiV3.onDeclararConta} data-testid="bulk-declarar-conta" data-inv="E4">conta de saída<IcChevB s={11} w={2.3} /></button>}
      {escreve && leiV3 && <button type="button" className="btn lb sm" onClick={leiV3.onMudarCategoria} data-testid="bulk-mudar-categoria" data-inv="E5">categoria<IcChevB s={11} w={2.3} /></button>}
      {leiV3 && <button type="button" className="btn lb sm" onClick={leiV3.onExportar} data-testid="bulk-exportar" data-inv="E6"><IcBaixar s={13} />exportar</button>}
      {escreve && <button type="button" className="btn lb sm dng" onClick={onDelete} data-testid="bulk-delete" data-inv="E7"><IcExcluir s={13} />excluir</button>}
      <button type="button" className="btn lb sm" onClick={onClear} data-testid="bulk-clear" data-inv="E8"><IcFechar s={12} />limpar</button>
    </div>
  )
}
