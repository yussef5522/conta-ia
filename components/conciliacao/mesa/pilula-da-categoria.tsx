'use client'

/**
 * ⭐⭐⭐ R119 — A PÍLULA DA CATEGORIA na coluna da resposta (lei `docs/conciliacao-referencia.html` v8).
 *
 * `PilulaDaCategoria` — a pílula de UMA conta (roxa com o nome · âmbar "dar nome ⌄").
 * `ChipsDaPilula` — a fileira que ela abre: frequentes DO CREDOR primeiro + "buscar categoria…".
 * `ListaDeContasComPilula` — a lista da busca manual / SOMA FECHA: toda linha com a sua pílula.
 * ⛔ Escolher um chip grava pela porta de sempre (`onEscolher` → `/api/conciliacao/dar-nome` →
 * `darNomeAsContas`, R85) — a pílula é uma CARA da porta, nunca uma segunda gravação.
 */
import { useMemo, type CSSProperties, type ReactNode } from 'react'
import { CategoryCombobox } from '@/components/transacoes/category-combobox'
import { PELE, ACABAMENTO, PILULA } from '@/lib/conciliacao/pele-da-mesa'
import { fmt } from '@/lib/conciliacao/regua-da-mesa'
import { chipsDaPilula, estadoDaPilula, TEXTO_DAR_NOME, TEXTO_BUSCAR_CATEGORIA } from '@/lib/conciliacao/pilula-da-categoria'
import type { CategoriaDoMenu } from '@/lib/conciliacao/categorias-do-gesto'
import type { ContaAberta } from '@/lib/conciliacao/mesa-extras'

type ContaDaPilula = Pick<ContaAberta, 'id' | 'categoria' | 'categoriaId' | 'catsDoCredor'>

export function PilulaDaCategoria({ conta, aberta, onAbrir }: { conta: ContaDaPilula; aberta?: boolean; onAbrir?: () => void }) {
  const tem = estadoDaPilula(conta) === 'TEM'
  const cor = tem ? PILULA.tem : PILULA.falta
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onAbrir?.() }} aria-expanded={!!aberta}
      className="flex-none overflow-hidden text-ellipsis whitespace-nowrap rounded-full font-extrabold"
      style={{
        fontSize: PILULA.px.fonte, padding: `${PILULA.px.padY}px ${PILULA.px.padX}px`, maxWidth: PILULA.px.max,
        background: cor.fundo, color: cor.tinta, border: tem ? 'none' : PILULA.falta.borda,
      }}
      data-pilula={tem ? 'tem' : 'falta'} data-pilula-conta={conta.id}>
      {tem ? conta.categoria : TEXTO_DAR_NOME}
    </button>
  )
}

export function ChipsDaPilula({ conta, validas, frequentesDoTipo, onEscolher, ocupado, erro }: {
  conta: ContaDaPilula; validas: CategoriaDoMenu[]; frequentesDoTipo: string[]
  onEscolher: (categoryId: string) => void; ocupado?: boolean; erro?: string | null
}) {
  const chips = useMemo(() => chipsDaPilula(validas, conta.catsDoCredor ?? [], frequentesDoTipo, conta.categoriaId ?? null),
    [validas, conta.catsDoCredor, frequentesDoTipo, conta.categoriaId])
  const chip = (on: boolean): CSSProperties => ({
    fontSize: PILULA.px.chip, padding: `${PILULA.px.chipY}px ${PILULA.px.chipX}px`,
    ...(on ? { background: PILULA.chipOn.fundo, color: PILULA.chipOn.tinta, border: '1px solid transparent', boxShadow: PILULA.chipOn.sombra }
      : { background: PILULA.chip.fundo, color: PILULA.chip.tinta, border: PILULA.chip.borda }),
  })
  return (
    <div onClick={(e) => e.stopPropagation()} style={{ margin: `${PILULA.px.acima}px 0 ${PILULA.px.abaixo}px ${PILULA.px.recuo}px` }} data-chips-da-pilula={conta.id}>
      <div className="flex flex-wrap" style={{ gap: PILULA.px.gap }}>
        {chips.map(({ cat, rotulo }, i) => (
          <button key={cat.id} type="button" disabled={ocupado} onClick={() => onEscolher(cat.id)} className="rounded-full font-extrabold disabled:opacity-60"
            style={chip(i === 0)} data-chip-categoria={cat.id}>{rotulo}</button>
        ))}
        {/* ⭐ R174 ① (lei `docs/mesa-emenda-referencia-v4.html`) — "buscar categoria…" é o COMBOBOX com busca (o do criar-conta) */}
        <CategoryCombobox value={null} categorias={validas.filter((c) => c.id !== conta.categoriaId)} allowClear={false} disabled={ocupado}
          placeholder={TEXTO_BUSCAR_CATEGORIA} dataTestId="combobox-categoria" className="rounded-full border-solid font-extrabold"
          onChange={(id) => { if (id) onEscolher(id) }} />
      </div>
      {erro && <div className="mt-1 text-[11px]" style={{ color: ACABAMENTO.evRos.cor }} data-erro-pilula>{erro}</div>}
    </div>
  )
}

/** ⭐ a lista da busca manual / SOMA FECHA: caixa · texto (reticências) · PÍLULA · valor; e os chips sob a linha aberta */
export function ListaDeContasComPilula({ contas, marcadas, pilulaAberta, texto, validas, frequentesDoTipo, ocupado, erros, onMarcar, onPilula, onEscolher, chipsNoEspelho }: {
  contas: ContaAberta[]; marcadas: readonly string[]; pilulaAberta: string | null
  texto: (c: ContaAberta) => ReactNode
  validas: CategoriaDoMenu[]; frequentesDoTipo: string[]
  ocupado?: string | null; erros?: Record<string, string>
  onMarcar: (contaId: string) => void; onPilula: (contaId: string) => void; onEscolher: (contaId: string, categoryId: string) => void
  /** ⭐⭐ R133 ② — a conta que já está NA RESPOSTA escolhe a categoria no espelho (à esquerda), nunca espremida aqui */
  chipsNoEspelho?: (contaId: string) => boolean
}) {
  return (
    <>
      {contas.map((a) => {
        const on = marcadas.includes(a.id)
        return (
          <div key={a.id}>
            <div role="button" tabIndex={0} onClick={() => onMarcar(a.id)} onKeyDown={(e) => { if (e.key === ' ') { e.preventDefault(); onMarcar(a.id) } }}
              className="flex w-full cursor-pointer items-center gap-[10px] px-[2px] py-[6px] text-left text-[12.5px]" data-aberta={a.id} data-marcada={on || undefined}>
              <span className="flex h-[17px] w-[17px] flex-none items-center justify-center rounded-[5px] border-2 text-[11px] font-black" style={on ? { background: PELE.ok, borderColor: PELE.ok, color: ACABAMENTO.branco } : { borderColor: ACABAMENTO.cbBorda }}>{on ? '✓' : ''}</span>
              <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">{texto(a)}</span>
              <PilulaDaCategoria conta={a} aberta={pilulaAberta === a.id} onAbrir={() => onPilula(a.id)} />
              <b className="flex-none tabular-nums">{fmt(a.valor)}</b>
            </div>
            {pilulaAberta === a.id && !chipsNoEspelho?.(a.id) && (
              <ChipsDaPilula conta={a} validas={validas} frequentesDoTipo={frequentesDoTipo} ocupado={ocupado === a.id} erro={erros?.[a.id] ?? null}
                onEscolher={(cat) => onEscolher(a.id, cat)} />
            )}
          </div>
        )
      })}
    </>
  )
}
