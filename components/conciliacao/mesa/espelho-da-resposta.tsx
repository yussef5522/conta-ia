'use client'
/**
 * ⭐⭐⭐ R133 (v12) — O ESPELHO DA RESPOSTA no card do banco (o lado esquerdo trabalha). Desenho: `row-cristian`
 * da lei `docs/conciliacao-referencia-v12.html` (.esp/.esph/.espl/.espx/.espsoma). A régua é
 * `lib/conciliacao/espelho-da-resposta.ts`; aqui só se desenha.
 */
import { ESPELHO, PELE } from '@/lib/conciliacao/pele-da-mesa'
import { fmt } from '@/lib/conciliacao/regua-da-mesa'
import type { Espelho } from '@/lib/conciliacao/espelho-da-resposta'
import type { CategoriaDoMenu } from '@/lib/conciliacao/categorias-do-gesto'
import type { ContaAberta } from '@/lib/conciliacao/mesa-extras'
import { PilulaDaCategoria, ChipsDaPilula } from './pilula-da-categoria'

export function EspelhoDaResposta({ e, contas, pilulaAberta, validas, frequentesDoTipo, ocupado, erros, onPilula, onTirar, onEscolher }: {
  e: Espelho
  /** as contas marcadas, inteiras (a pílula precisa do id da categoria e dos frequentes do credor) */
  contas: readonly ContaAberta[]
  pilulaAberta: string | null
  validas: CategoriaDoMenu[]; frequentesDoTipo: string[]
  ocupado?: string | null; erros?: Record<string, string>
  onPilula: (contaId: string) => void
  onTirar: (contaId: string) => void
  onEscolher: (contaId: string, categoryId: string) => void
}) {
  return (
    <div onClick={(x) => x.stopPropagation()} data-espelho-da-resposta
      style={{ marginTop: ESPELHO.caixa.mt, border: ESPELHO.caixa.borda, borderRadius: ESPELHO.caixa.raio, padding: `${ESPELHO.caixa.padY}px ${ESPELHO.caixa.padX}px`, background: ESPELHO.caixa.fundo }}>
      <div className="mb-[5px]" style={{ fontSize: ESPELHO.titulo.px, fontWeight: ESPELHO.titulo.peso, letterSpacing: ESPELHO.titulo.tracking, color: ESPELHO.titulo.tinta }} data-espelho-titulo>{e.titulo}</div>
      {e.linhas.map((l) => {
        const c = contas.find((x) => x.id === l.id)
        return (
          <div key={l.id}>
            <div className="flex items-center" style={{ gap: ESPELHO.linha.gap, fontSize: ESPELHO.linha.px, padding: `${ESPELHO.linha.padY}px 0` }} data-espelho-linha={l.id}>
              <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap font-bold">{l.nome}</span>
              {c && <PilulaDaCategoria conta={c} aberta={pilulaAberta === l.id} onAbrir={() => onPilula(l.id)} />}
              <b className="flex-none tabular-nums">{fmt(l.valor)}</b>
              <button type="button" onClick={() => onTirar(l.id)} aria-label="tirar da resposta" data-espelho-tirar={l.id}
                className="inline-flex flex-none items-center justify-center font-black"
                style={{ width: ESPELHO.tirar.lado, height: ESPELHO.tirar.lado, borderRadius: ESPELHO.tirar.raio, border: ESPELHO.tirar.borda, color: ESPELHO.tirar.tinta, fontSize: ESPELHO.tirar.px }}>✕</button>
            </div>
            {/* ⭐⭐ R133 ② — ESCOLHER categoria acontece À ESQUERDA, no espaço grande (os frequentes do credor primeiro) */}
            {c && pilulaAberta === l.id && (
              <ChipsDaPilula conta={c} validas={validas} frequentesDoTipo={frequentesDoTipo} ocupado={ocupado === l.id} erro={erros?.[l.id] ?? null}
                onEscolher={(cat) => onEscolher(l.id, cat)} />
            )}
          </div>
        )
      })}
      <div className="flex items-baseline tabular-nums" style={{ gap: 10, borderTop: ESPELHO.soma.borda, marginTop: ESPELHO.soma.mt, paddingTop: ESPELHO.soma.pt, fontSize: ESPELHO.soma.px, fontWeight: 800 }} data-espelho-soma>
        {e.fecha ? <span style={{ color: PELE.ok }}>soma fecha ✓</span> : <span style={{ color: ESPELHO.soma.falta }}>falta {fmt(e.falta)}</span>}
        <b className="ml-auto">{e.deQuanto}</b>
      </div>
    </div>
  )
}
