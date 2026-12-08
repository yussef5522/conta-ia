'use client'
// ⭐ SALA 4 — o catálogo editável (Sprint Admin 3). Tudo inline no cartão do plano; o rodapé mostra o
// IMPACTO antes de salvar (lei R105) e a confirmação mora na própria tela (zero confirm()).
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import s from '../_salas/salas.module.css'
import { brl, dia, Info } from '../_salas/ui'
import { postar } from '../_salas/post'
import { anualDe, type VersaoDoPlano, type PlanoEditavel } from '@/lib/planos/catalogo-puro'

type Hist = Record<string, Array<{ preco: number; desde: string; ativo: boolean }>>

const campos = (v: VersaoDoPlano): PlanoEditavel => ({
  codigo: v.codigo, nome: v.nome, precoMensal: v.precoMensal, limiteEmpresas: v.limiteEmpresas, temIA: v.temIA, ativo: v.ativo,
})
const igual = (a: PlanoEditavel, b: PlanoEditavel) =>
  a.nome === b.nome && a.precoMensal === b.precoMensal && a.limiteEmpresas === b.limiteEmpresas && a.temIA === b.temIA && a.ativo === b.ativo

export function CatalogoEditavel({ planos, impacto, historico, mesesGratisNoAnual }: {
  planos: VersaoDoPlano[]; impacto: Record<string, number>; historico: Hist; mesesGratisNoAnual: number
}) {
  const router = useRouter()
  const [edit, setEdit] = useState<PlanoEditavel[]>(() => planos.map(campos))
  const [meses, setMeses] = useState(mesesGratisNoAnual)
  const [confirmando, setConfirmando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)

  const mudou = useMemo(
    () => edit.filter((e, i) => !igual(e, campos(planos[i])) || meses !== mesesGratisNoAnual),
    [edit, planos, meses, mesesGratisNoAnual],
  )
  const invalido = edit.some((e) => !(e.precoMensal > 0) || e.nome.trim().length < 2 || (e.limiteEmpresas !== null && !(e.limiteEmpresas > 0)))
  const alcance = mudou.reduce((n, e) => n + (impacto[e.codigo] ?? 0), 0)

  const set = (i: number, p: Partial<PlanoEditavel>) => { setMsg(null); setConfirmando(false); setEdit((xs) => xs.map((x, j) => (j === i ? { ...x, ...p } : x))) }

  async function salvar() {
    setOcupado(true)
    const r = await postar<{ versoes: unknown[] }>('/api/admin/salas/catalogo', { planos: mudou, mesesGratisNoAnual: meses, motivo: motivo.trim() || null })
    setOcupado(false)
    if (!r.ok) { setMsg({ ok: false, t: r.erro }); return }
    setConfirmando(false); setMotivo('')
    setMsg({ ok: true, t: `✓ ${r.dados.versoes.length} versão(ões) nova(s), vigente(s) agora` })
    router.refresh()
  }

  return (
    <>
      <div className={`${s.cat} ${s.num}`} data-testid="catalogo">
        {edit.map((e, i) => {
          const v = planos[i]
          const alterado = !igual(e, campos(v)) || meses !== mesesGratisNoAnual
          const h = (historico[e.codigo] ?? []).slice(0, 3)
          return (
            <div key={e.codigo} className={`${s.plan} ${e.codigo === 'inteligencia' ? s.dest : ''} ${e.ativo ? '' : s.fora}`} data-plano={e.codigo}>
              <span className={`${s.vig} ${alterado ? s.mud : ''}`}>{alterado ? 'ALTERADO — NÃO SALVO' : `${v.ativo ? 'VIGENTE' : 'FORA DE VENDA'} DESDE ${dia(v.validFrom).slice(0, 5)}`}</span>
              <div className={s.pn}><input aria-label={`nome do plano ${e.codigo}`} value={e.nome} onChange={(x) => set(i, { nome: x.target.value })} /></div>
              <div className={s.pr}>
                <span style={{ fontSize: 14, color: 'var(--ink3)' }}>R$</span>
                <input aria-label={`preço mensal do ${e.nome}`} inputMode="decimal" value={String(e.precoMensal).replace('.', ',')}
                  onChange={(x) => { const n = Number(x.target.value.replace(/\./g, '').replace(',', '.')); set(i, { precoMensal: Number.isFinite(n) ? Math.round(n * 100) / 100 : 0 }) }} />
                <span className={s.mo}>/mês</span>
              </div>
              <div className={s.anu}>anual <b>{brl(anualDe(e.precoMensal, meses))}</b> — {meses} {meses === 1 ? 'mês grátis' : 'meses grátis'}</div>
              <ul>
                <li>
                  {e.limiteEmpresas === null ? <>empresas <b>ilimitadas</b></> : (
                    <><input type="number" min={1} aria-label={`limite de empresas do ${e.nome}`} value={e.limiteEmpresas}
                      onChange={(x) => set(i, { limiteEmpresas: Math.max(1, Math.floor(Number(x.target.value) || 1)) })} /> empresa(s)</>
                  )}
                  <label style={{ marginLeft: 'auto', fontSize: 11 }}>
                    <input type="checkbox" checked={e.limiteEmpresas === null} onChange={(x) => set(i, { limiteEmpresas: x.target.checked ? null : 1 })} /> ilimitado
                  </label>
                </li>
                <li><label><input type="checkbox" checked={e.temIA} onChange={(x) => set(i, { temIA: x.target.checked })} /> IA: <b>{e.temIA ? 'sim' : '—'}</b></label></li>
                <li><label><input type="checkbox" checked={e.ativo} onChange={(x) => set(i, { ativo: x.target.checked })} /> à venda</label></li>
                <li><b>{impacto[e.codigo] ?? 0}</b> assinatura(s) no plano</li>
              </ul>
              {h.length > 0 && (
                <div className={s.hist}>
                  {h.map((x, k) => <div key={k}>{dia(x.desde)} · {brl(x.preco)}{x.ativo ? '' : ' · fora de venda'}</div>)}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className={s.catfoot}>
        {mudou.length > 0 && (
          <span className={`${s.imp} ${s.num}`} data-testid="impacto">
            ⚠ impacto: {alcance} assinatura(s) em {mudou.map((m) => m.nome).join(' · ')} — mantêm o preço contratado; a mudança vale pra NOVAS
          </span>
        )}
        <span className={`${s.chip} ${s.num}`} style={{ background: '#EEF0F6', color: 'var(--ink2)' }}>
          desconto anual: <input type="number" min={0} max={11} aria-label="meses grátis no anual" value={meses}
            onChange={(x) => { setMsg(null); setConfirmando(false); setMeses(Math.min(11, Math.max(0, Math.floor(Number(x.target.value) || 0)))) }} /> meses ({(meses / 12 * 100).toFixed(1).replace('.', ',')}%)
          <Info regua="anual = mensal × (12 − meses grátis). Um desconto só pra escada inteira." />
        </span>
        {!confirmando ? (
          <button type="button" className={s.salvar} disabled={mudou.length === 0 || invalido || ocupado} onClick={() => setConfirmando(true)}>
            ✓ salvar com vigência — rastro de → para
          </button>
        ) : (
          <div className={s.painel} style={{ marginLeft: 'auto' }}>
            <span>{mudou.length} plano(s) ganham versão nova, vigente agora. {alcance} assinatura(s) seguem no preço contratado.</span>
            <label>motivo (opcional) <input value={motivo} onChange={(x) => setMotivo(x.target.value)} maxLength={300} /></label>
            <div className={s.linha}>
              <button type="button" className={s.salvar} disabled={ocupado} onClick={salvar}>{ocupado ? 'gravando…' : 'confirmar e gravar'}</button>
              <button type="button" className={s.abt} disabled={ocupado} onClick={() => setConfirmando(false)}>voltar</button>
            </div>
          </div>
        )}
        {msg && <span className={msg.ok ? s.ok : s.erro}>{msg.t}</span>}
      </div>
    </>
  )
}
