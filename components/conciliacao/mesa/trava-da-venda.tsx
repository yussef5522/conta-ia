'use client'
/**
 * ⭐⭐⭐ R125 ① — A TRAVA DA VENDA EM SWEEP (v11, 03/12/2026, lei TELA 1G `.cconf`).
 *
 * O servidor recusou (422 `VENDA_EM_SWEEP`): o dono escolheu categoria de RECEITA numa linha que o
 * detector do CDB marca como aplicação/resgate automático. A mesa pergunta — "o texto diz CDB — é venda
 * mesmo?" — com VOLTAR como o caminho FÁCIL (verde, focado: o ⏎ volta) e "sim, é venda" como o
 * caminho deliberado. ⛔ A tela só pergunta: quem trava é o resolver (sem a dupla, ele recusa).
 */
import { useEffect, useRef } from 'react'
import { CDB } from '@/lib/conciliacao/pele-da-mesa'
import { TRAVA_DA_VENDA_EM_SWEEP } from '@/lib/cdb/detect'

export function TravaDaVenda({ onVoltar, onVenda, ocupado }: { onVoltar: () => void; onVenda: () => void; ocupado?: boolean }) {
  const voltar = useRef<HTMLButtonElement>(null)
  useEffect(() => { voltar.current?.focus() }, [])
  const t = CDB.trava
  return (
    <div role="alertdialog" aria-label={TRAVA_DA_VENDA_EM_SWEEP} data-trava-venda
      className="flex flex-wrap items-center gap-3 font-extrabold"
      style={{ background: t.fundo, border: t.borda, color: t.tinta, borderRadius: t.raio, padding: `${t.padY}px ${t.padX}px`, fontSize: t.px, margin: '-2px 2px 10px' }}>
      <span>{TRAVA_DA_VENDA_EM_SWEEP}</span>
      <button ref={voltar} type="button" onClick={onVoltar} disabled={ocupado} data-trava-voltar
        className="ml-auto" style={{ background: t.voltar.fundo, color: t.voltar.tinta, borderRadius: t.voltar.raio, padding: '6px 14px' }}>voltar</button>
      <button type="button" onClick={onVenda} disabled={ocupado} data-trava-sim-venda
        style={{ border: t.venda.borda, color: t.venda.tinta, borderRadius: t.venda.raio, padding: '6px 14px' }}>sim, é venda</button>
    </div>
  )
}
