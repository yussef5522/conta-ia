'use client'
/**
 * ⭐⭐⭐ R122 — A PRÉVIA DO L (lei v9, TELA 1E `#w1e`). O lote se revisa ANTES de gravar: grupos por
 * regra, ✓ por linha, "▸ mais N", total e botão recalculando vivos, o fora do padrão DESMARCADO no
 * topo do grupo. ⛔ Esc / "não" fecham SEM gravar nada. ⛔ Este componente não grava: entrega os ids
 * marcados pra mesa, que manda pro lote de sempre em fatias de 200 (`confirmarEmFatias`).
 */
import { useEffect, useMemo, useState } from 'react'
import { PREVIA } from '@/lib/conciliacao/pele-da-mesa'
import {
  LINHAS_VISIVEIS, teclaDaPrevia, marcadasIniciais, cabecalhoDaPrevia, somaDoGrupo, totalDaPrevia, idsMarcados, somaPorSentido, categoriaCurta, type GrupoDaPrevia,
} from '@/lib/conciliacao/previa-do-lote'
import { Selo } from './linha-da-mesa'
import { formatBRL } from '@/lib/format/money'

const brl = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

export function PreviaDoLote({ grupos, onConfirmar, onFechar, ocupado }: {
  grupos: GrupoDaPrevia[]
  onConfirmar: (ids: string[]) => void
  onFechar: () => void
  ocupado: boolean
}) {
  const [marcadas, setMarcadas] = useState<Set<string>>(() => marcadasIniciais(grupos))
  const [abertos, setAbertos] = useState<ReadonlySet<string>>(new Set())
  const total = useMemo(() => totalDaPrevia(grupos, marcadas), [grupos, marcadas])

  // ⛔ Esc fecha SEM gravar (e não deixa a tecla vazar pra mesa)
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (teclaDaPrevia(e.key) === 'FECHAR') { e.preventDefault(); e.stopPropagation(); onFechar() } }
    window.addEventListener('keydown', k, true)
    return () => window.removeEventListener('keydown', k, true)
  }, [onFechar])

  const alternar = (id: string) => setMarcadas((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n })

  return (
    <div role="dialog" aria-label="revisar o lote" data-previa-do-lote className="mb-4"
      style={{ background: PREVIA.caixa.fundo, borderRadius: PREVIA.caixa.raio, padding: `${PREVIA.caixa.padY}px ${PREVIA.caixa.padX}px`, boxShadow: PREVIA.caixa.sombra }}>
      <div className="flex flex-wrap items-baseline gap-3 px-1 pb-3" style={{ borderBottom: PREVIA.cabeca.borda }}>
        <b style={{ fontSize: PREVIA.cabeca.px, letterSpacing: '.8px', color: PREVIA.cabeca.tinta }}>REVISAR O LOTE</b>
        <span className="tabular-nums font-extrabold" style={{ fontSize: PREVIA.cabeca.pxNum, color: PREVIA.cabeca.tinta2 }} data-previa-contagem>
          {cabecalhoDaPrevia(grupos)}</span>
      </div>

      {grupos.map((g) => {
        const aberto = abertos.has(g.chave)
        const visiveis = aberto ? g.linhas : g.linhas.slice(0, Math.max(LINHAS_VISIVEIS, g.foraDoPadrao.size))
        const resto = g.linhas.length - visiveis.length
        return (
          <div key={g.chave} data-previa-grupo={g.chave} className="mt-3"
            style={{ border: PREVIA.grupo.borda, borderRadius: PREVIA.grupo.raio, padding: `${PREVIA.grupo.padY}px ${PREVIA.grupo.padX}px`, background: PREVIA.grupo.fundo }}>
            <div className="flex flex-wrap items-center gap-2 pb-2" style={{ borderBottom: PREVIA.grupo.divisor }}>
              <Selo t={`⚙ ${g.rotulo}`} tom="rox" />
              <span className="max-w-[170px] truncate rounded-full px-[9px] py-[3px] text-[9.5px] font-extrabold"
                style={{ background: g.propriaEmpresa ? PREVIA.categoria.fundoTransf : PREVIA.categoria.fundo, color: PREVIA.categoria.tinta }}>{g.categoria}</span>
              {g.selo && <Selo t={g.selo} />}
              <span className="ml-auto tabular-nums font-extrabold" style={{ fontSize: PREVIA.grupo.pxN, color: PREVIA.cabeca.tinta2 }}>{g.linhas.length} linha{g.linhas.length === 1 ? '' : 's'}</span>
              {/* ⭐ v11 R125 — o bolso: entrada e saída SEPARADAS (o que entra e o que sai nunca viram uma soma só) */}
              {g.cdb ? (() => { const x = somaPorSentido(g.linhas, marcadas); return (
                <span className="tabular-nums font-black" style={{ fontSize: PREVIA.grupo.pxSoma, color: PREVIA.cabeca.tinta }} data-previa-soma data-previa-soma-cdb>+{brl(x.entra)} · −{brl(x.sai)}</span>) })()
                : <span className="tabular-nums font-black" style={{ fontSize: PREVIA.grupo.pxSoma, color: PREVIA.cabeca.tinta }} data-previa-soma>{formatBRL(somaDoGrupo(g, marcadas))}</span>}
            </div>
            {visiveis.map((l, i) => {
              const fora = g.foraDoPadrao.has(l.id)
              const on = marcadas.has(l.id)
              return (
                <button type="button" key={l.id} onClick={() => alternar(l.id)} data-previa-linha={l.id} data-marcada={on} data-fora={fora || undefined}
                  className="flex w-full items-center gap-[10px] text-left"
                  style={{
                    padding: `${PREVIA.linha.padY}px ${PREVIA.linha.padX}px`, fontSize: PREVIA.linha.px,
                    borderBottom: i === visiveis.length - 1 || fora ? undefined : PREVIA.linha.divisor,
                    ...(fora ? { background: PREVIA.fora.fundo, border: PREVIA.fora.borda, borderRadius: PREVIA.fora.raio, margin: '6px 0' } : {}),
                  }}>
                  <span aria-hidden className="relative flex flex-none items-center justify-center text-[11px] font-black text-white"
                    style={{ width: PREVIA.cb.lado, height: PREVIA.cb.lado, border: on ? `2px solid ${PREVIA.cb.on}` : PREVIA.cb.borda, borderRadius: PREVIA.cb.raio, background: on ? PREVIA.cb.on : PREVIA.cb.fundo }}>{on ? '✓' : ''}</span>
                  <span className="min-w-0 flex-1 truncate font-bold" style={{ color: PREVIA.cabeca.tinta }}>{ddmm(l.data)} · {l.descricao}</span>
                  {g.cdb && <span className="max-w-[170px] flex-none truncate rounded-full px-[9px] py-[3px] text-[9.5px] font-extrabold" style={{ background: PREVIA.categoria.fundo, color: PREVIA.categoria.tinta }} data-previa-pilula>{categoriaCurta(l.palpite.titulo)}</span>}
                  {fora && <Selo t={`${g.motivoDoFora.get(l.id) === 'VALOR' ? 'valor fora do padrão' : 'fora do padrão'} — ${on ? 'marcada por ti' : 'desmarcada'}`} tom="amb" />}
                  <b className="tabular-nums font-extrabold" style={{ color: fora ? PREVIA.fora.tinta : PREVIA.cabeca.tinta }}>{brl(Math.abs(l.valor))}</b>
                </button>
              )
            })}
            {resto > 0 && (
              <button type="button" onClick={() => setAbertos((a) => new Set([...a, g.chave]))} data-previa-mais
                className="px-1 pb-[2px] pt-[7px] font-extrabold" style={{ fontSize: PREVIA.mais.px, color: PREVIA.mais.tinta }}>▸ mais {resto}</button>
            )}
          </div>
        )
      })}

      <div className="mt-[14px] flex flex-wrap items-center gap-[14px] pt-3" style={{ borderTop: PREVIA.rodape.borda }}>
        <span className="tabular-nums font-bold" style={{ fontSize: PREVIA.rodape.px, color: PREVIA.cabeca.tinta2 }} data-previa-total>
          <b style={{ fontSize: PREVIA.rodape.pxB, color: PREVIA.cabeca.tinta }}>{total.n} marcada{total.n === 1 ? '' : 's'}</b> · {grupos.some((g) => g.cdb)
            ? (() => { const x = somaPorSentido(grupos.flatMap((g) => g.linhas), marcadas); return <>entra {brl(x.entra)} · sai {brl(x.sai)}</> })()
            : formatBRL(total.soma)}</span>
        <button type="button" disabled={ocupado || total.n === 0} onClick={() => onConfirmar(idsMarcados(grupos, marcadas))} data-previa-confirmar
          className="ml-auto font-black disabled:opacity-50"
          style={{ background: PREVIA.ok.fundo, color: PREVIA.ok.tinta, borderRadius: PREVIA.ok.raio, padding: `${PREVIA.ok.padY}px ${PREVIA.ok.padX}px`, fontSize: PREVIA.ok.px, boxShadow: PREVIA.ok.sombra }}>
          {ocupado ? 'confirmando…' : `✓ confirmar ${total.n}`}</button>
        <button type="button" onClick={onFechar} data-previa-nao className="text-[11.5px] font-extrabold" style={{ color: PREVIA.faixa.agoraNao }}>não</button>
      </div>
    </div>
  )
}
