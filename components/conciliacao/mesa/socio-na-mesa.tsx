'use client'

/**
 * ⭐⭐ R101 — O PAINEL DO SÓCIO ABRE ONDE O DEDO ESTÁ (lei conciliação v4, linha RGE SUL).
 * Pele da mesa, compacto: placar do lucro numa linha · aviso das não classificadas · TIPO em
 * pílulas com o selo AFETA/NÃO AFETA DRE · sócio · perfil PF · conta PF · "já gastei" · confirmar.
 * ⛔ A porta é a de sempre: o corpo sai de `corpoDaRetirada` (= `buildPontePayload`) → `/api/pontes`.
 */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { fetchComTimeout } from '@/lib/http/fetch-com-timeout'
import { PELE, GRAMATICA, ACABAMENTO } from '@/lib/conciliacao/pele-da-mesa'
import { fmt } from '@/lib/conciliacao/regua-da-mesa'
import { KIND_INFO, TIPOS_DA_RETIRADA } from '@/lib/withdrawals/tipos-da-retirada'
import { estadoInicial, podeConfirmarRetirada, corpoDaRetirada, placarDoLucro, type ContextoDaRetirada, type EstadoDaRetirada } from '@/lib/conciliacao/socio-na-mesa'
import type { WithdrawalKind } from '@/lib/withdrawals/tipos-da-retirada'
import { CategoryCombobox } from '@/components/transacoes/category-combobox'
import { createCategoryForPF } from '@/lib/transacoes/on-create-category'

const G = GRAMATICA
const sel = { background: G.opt.fundo, border: `1px solid ${G.sel.borda}`, color: PELE.ink, fontSize: G.px.sel }

export function SocioNaMesa({ empresaId, linhaId, contexto, tipoInicial, onConfirmado, onPular }: {
  empresaId: string
  linhaId: string
  /** pro teste: o contexto já lido (sem isso, o painel lê a rota de sempre) */
  contexto?: ContextoDaRetirada | null
  tipoInicial?: WithdrawalKind | null
  onConfirmado: (rotulo: string) => void
  onPular: () => void
}) {
  const [ctx, setCtx] = useState<ContextoDaRetirada | null>(contexto ?? null)
  const [carregando, setCarregando] = useState(contexto === undefined)
  const [e, setE] = useState<EstadoDaRetirada>(() => estadoInicial(contexto ?? null, tipoInicial))
  const [gravando, setGravando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    if (contexto !== undefined) return
    void (async () => {
      const r = await fetchComTimeout<ContextoDaRetirada>(`/api/empresas/${empresaId}/withdrawal-context`)
      if (r.ok && r.data) { setCtx(r.data); setE(estadoInicial(r.data, tipoInicial)) }
      setCarregando(false)
    })()
  }, [contexto, empresaId, tipoInicial])

  const muda = (x: Partial<EstadoDaRetirada>) => setE((v) => ({ ...v, ...x }))
  const perfil = ctx?.profiles.find((p) => p.id === e.profileId) ?? null

  async function confirmar() {
    if (!podeConfirmarRetirada(e) || !e.kind) return
    setGravando(true); setErro(null)
    const r = await fetchComTimeout<{ erro?: string }>('/api/pontes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpoDaRetirada(empresaId, linhaId, e)), timeoutMs: 30_000 })
    setGravando(false)
    if (!r.ok) { setErro((r.corpo as { erro?: string } | null)?.erro ?? r.erro ?? 'A retirada não gravou — nada foi alterado.'); return }
    const socio = ctx?.socios.find((s) => s.id === e.socioId)?.nome ?? 'sócio'
    onConfirmado(`retirada ${KIND_INFO[e.kind].label} · ${socio} · ${e.spendChecked ? 'entrada + despesa no PF' : 'entrada no PF'}`)
  }

  if (carregando) return <div className="py-2 text-[12px]" style={{ color: PELE.ink2 }}>carregando sócios e perfis PF…</div>
  if (!ctx || ctx.socios.length === 0) return <div className="mt-2 rounded-[9px] px-[10px] py-[6px] font-bold" style={{ background: G.pend.fundo, color: G.pend.tinta, fontSize: G.px.pend }} data-socio-sem-socio>Sem sócio cadastrado — cadastre em Cadastros → Sócios antes de marcar a retirada.</div>

  const placar = ctx.lucroContext ? placarDoLucro(ctx.lucroContext) : null
  return (
    <div className="mt-[9px] rounded-[12px] border px-[13px] py-[10px]" style={{ background: G.opt.fundo, borderColor: PELE.papelb }} data-socio-na-mesa>
      {placar && (
        <>
          <div className="flex flex-wrap gap-4 font-bold tabular-nums" style={{ fontSize: G.px.placar, color: G.placar.tinta }} data-placar-lucro>
            {placar.itens.map((i) => (
              <span key={i.rotulo}>{i.rotulo}<b className="block" style={{ fontSize: G.px.placarValor, color: i.disponivel ? G.placar.disponivel : G.placar.valor }}>R$ {fmt(i.valor)}</b></span>
            ))}
            <span className="ml-auto self-end text-[10.5px]" style={{ color: PELE.ink3 }}>desde {placar.desde}</span>
          </div>
          {placar.pendentes && (
            <div className="mt-[7px] flex items-center gap-2 rounded-[9px] px-[10px] py-[6px] font-bold tabular-nums" style={{ background: G.pend.fundo, color: G.pend.tinta, fontSize: G.px.pend }} data-pendentes>
              {placar.pendentes.count} retirada{placar.pendentes.count > 1 ? 's' : ''} não classificada{placar.pendentes.count > 1 ? 's' : ''} · R$ {fmt(placar.pendentes.valor)}
              <Link href={`/empresas/${empresaId}/retiradas`} className="ml-auto font-extrabold">resolver →</Link>
            </div>
          )}
        </>
      )}
      <div className="mt-2 flex flex-wrap gap-[5px]" data-tipos>
        {TIPOS_DA_RETIRADA.map((k) => {
          const on = e.kind === k
          const i = KIND_INFO[k]
          return (
            <button key={k} type="button" title={i.fiscal} onClick={() => muda({ kind: k })} data-tipo={k} aria-pressed={on}
              className="rounded-full px-[11px] py-[5px] font-extrabold" style={{ fontSize: G.px.tpill, ...(on ? { background: G.tpill.onFundo, color: ACABAMENTO.branco, boxShadow: G.tpill.onSombra } : { background: G.tpill.fundo, color: G.tpill.tinta }) }}>
              {i.curto}{on ? ' ✓' : ''} · {i.affectsDre ? 'AFETA DRE' : 'NÃO AFETA DRE'}
            </button>
          )
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <select value={e.socioId} onChange={(x) => muda({ socioId: x.target.value })} className="rounded-[9px] px-[10px] py-[6px] font-bold" style={sel} data-sel-socio aria-label="sócio">
          <option value="">sócio · escolher</option>
          {ctx.socios.map((s) => <option key={s.id} value={s.id}>sócio · {s.nome}</option>)}
        </select>
        {ctx.profiles.length > 0 ? (
          <>
            <select value={e.profileId} onChange={(x) => muda({ profileId: x.target.value, accountId: '' })} className="rounded-[9px] px-[10px] py-[6px] font-bold" style={sel} data-sel-perfil aria-label="perfil PF">
              <option value="">perfil PF · escolher</option>
              {ctx.profiles.map((p) => <option key={p.id} value={p.id}>perfil PF · {p.name}</option>)}
            </select>
            {perfil && perfil.accounts.length > 0 && (
              <select value={e.accountId} onChange={(x) => muda({ accountId: x.target.value })} className="rounded-[9px] px-[10px] py-[6px] font-bold" style={sel} data-sel-conta aria-label="conta PF">
                <option value="">conta PF · escolher</option>
                {perfil.accounts.map((a) => <option key={a.id} value={a.id}>conta PF · {a.bankName ?? a.name}</option>)}
              </select>
            )}
            <label className="flex items-center gap-2 rounded-[9px] px-[10px] py-[6px] font-bold" style={sel}>
              <input type="checkbox" checked={e.spendChecked} onChange={(x) => muda({ spendChecked: x.target.checked })} data-ja-gastei /> já gastei esse dinheiro
            </label>
          </>
        ) : <span className="font-bold" style={{ fontSize: G.px.pend, color: G.pend.tinta }}>sem perfil PF — cadastre um perfil pra rastrear a retirada</span>}
      </div>
      {perfil && perfil.accounts.length === 0 && (
        <div className="mt-[7px] flex items-center gap-2 rounded-[9px] px-[10px] py-[6px] font-bold" style={{ background: G.pend.fundo, color: G.pend.tinta, fontSize: G.px.pend }}>
          o perfil {perfil.name} não tem conta bancária<Link href={`/perfis/${perfil.id}/contas/nova`} target="_blank" className="ml-auto font-extrabold">cadastrar conta →</Link>
        </div>
      )}
      {perfil && e.spendChecked && (
        <div className="mt-2" data-gasto-pf>
          <CategoryCombobox
            value={e.spendCategoryId || null}
            categorias={perfil.expenseCategories.map((c) => ({ id: c.id, name: c.name, color: c.color ?? null, type: 'EXPENSE', dreGroup: null }))}
            onChange={(v) => muda({ spendCategoryId: v ?? '' })}
            onCreate={async (name) => {
              const cat = await createCategoryForPF(perfil.id, name, 'EXPENSE')
              if (cat) setCtx((prev) => prev ? { ...prev, profiles: prev.profiles.map((p) => p.id === perfil.id ? { ...p, expenseCategories: [...p.expenseCategories, { id: cat.id, name: cat.name, color: cat.color ?? null }] } : p) } : prev)
              return cat
            }}
            placeholder="categoria do gasto (PF)…" className="h-9 w-full justify-between text-sm" ariaLabel="Categoria do gasto PF (fluxo B)"
          />
        </div>
      )}
      <div className="mt-[9px] flex flex-wrap items-center gap-3">
        <button type="button" disabled={!podeConfirmarRetirada(e) || gravando} onClick={() => void confirmar()} data-confirmar-retirada
          className="inline-flex rounded-[10px] px-4 py-[9px] font-extrabold disabled:opacity-50" style={{ fontSize: G.px.confirmar, background: G.confirmar.fundo, color: G.confirmar.tinta, boxShadow: G.confirmar.sombra }}>
          {gravando ? 'gravando…' : '✓ confirmar retirada'}
        </button>
        <button type="button" onClick={onPular} className="font-extrabold" style={{ fontSize: G.px.voltar, color: G.voltar }} data-ponte-pular>pular — fica em Retiradas</button>
        {erro && <span className="text-[12px] font-semibold" style={{ color: PELE.ros2 }}>{erro}</span>}
      </div>
    </div>
  )
}
