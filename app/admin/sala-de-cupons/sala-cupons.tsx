'use client'
// ⭐⭐ SALA 8 — CUPONS (R141). Lista · busca · filtros com contagem · criar INLINE com prévia viva · editar ·
// pausar/reativar/desativar com confirmação INLINE · detalhe com resgates e o EFEITO. Dentro do card: rótulo
// curto, dado e ⓘ — a explicação mora no ⓘ.
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import s from '../_salas/salas.module.css'
import { Info } from '../_salas/ui'
import { postar } from '../_salas/post'
import type { SalaDeCupons, CupomNaSala } from '@/lib/coupons/sala'

type Tipo = 'PERCENTAGE' | 'FIXED_AMOUNT' | 'FREE_MONTHS'
type Duracao = 'PRIMEIRO_CICLO' | 'MESES' | 'PRA_SEMPRE'

const STATUS: Array<[string, string]> = [
  ['TODOS', 'todos'], ['ACTIVE', 'ativos'], ['PAUSED', 'pausados'], ['EXPIRED', 'expirados'], ['EXHAUSTED', 'esgotados'], ['DEACTIVATED', 'desativados'],
]
const TIPOS: Array<[string, string]> = [['TODOS', 'todos os tipos'], ['PERCENTAGE', '%'], ['FIXED_AMOUNT', 'R$ fixo'], ['FREE_MONTHS', 'meses grátis']]
const ROTULO_STATUS: Record<string, string> = { ACTIVE: 'ATIVO', PAUSED: 'PAUSADO', EXPIRED: 'EXPIRADO', EXHAUSTED: 'ESGOTADO', DEACTIVATED: 'DESATIVADO' }
const COR_STATUS: Record<string, string> = { ACTIVE: s.bPg, PAUSED: s.bPs, EXPIRED: s.bEx, EXHAUSTED: s.bEx, DEACTIVATED: s.bDs }

const dia = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit' }) : 'sem prazo')
/** "AAAA-MM-DD" do input → o fim daquele dia no Brasil (válido ATÉ o dia inteiro) */
const fimDoDia = (d: string) => (d ? `${d}T23:59:59-03:00` : null)
const paraInput = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }) : '')

interface Form {
  code: string; description: string; type: Tipo; value: string; freeMonths: string
  duracao: Duracao; duracaoMeses: string; planoCodigo: string; validUntil: string; maxUses: string; maxUsesPerUser: string
}
const VAZIO: Form = { code: '', description: '', type: 'PERCENTAGE', value: '', freeMonths: '', duracao: 'PRA_SEMPRE', duracaoMeses: '3', planoCodigo: '', validUntil: '', maxUses: '', maxUsesPerUser: '1' }

/** a prévia viva: "BEMVINDO20 → 20% por 3 meses · só plano Controle · até 31/01/27" */
export function previaDoCupom(f: Form, nomeDoPlano: (c: string) => string): string {
  const n = Number(f.value || 0)
  let oque: string
  if (f.type === 'FREE_MONTHS') {
    const m = Number(f.freeMonths || 0)
    oque = m === 1 ? '1 mês grátis' : `${m} meses grátis`
  } else {
    const v = f.type === 'PERCENTAGE' ? `${n}%` : `R$ ${n.toFixed(2).replace('.', ',')}/mês`
    const m = Number(f.duracaoMeses || 0)
    oque = f.duracao === 'PRIMEIRO_CICLO' ? `${v} no 1º ciclo` : f.duracao === 'MESES' ? `${v} por ${m === 1 ? '1 mês' : `${m} meses`}` : `${v} pra sempre`
  }
  const plano = f.planoCodigo ? `só plano ${nomeDoPlano(f.planoCodigo)}` : 'todos os planos'
  const ate = f.validUntil ? `até ${dia(fimDoDia(f.validUntil))}` : 'sem prazo'
  return `${f.code || 'CÓDIGO'} → ${oque} · ${plano} · ${ate}`
}

/** o estado de abertura da sala — a página abre com `?cupom=<CÓDIGO>` já expandido (e o checklist R95 renderiza cada estado) */
export interface EstadoInicial { criando?: boolean; aberto?: string | null; editando?: string | null; confirmando?: string | null; fStatus?: string }

export function SalaCupons({ sala, inicial = {} }: { sala: SalaDeCupons; inicial?: EstadoInicial }) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [fStatus, setFStatus] = useState(inicial.fStatus ?? 'TODOS')
  const [fTipo, setFTipo] = useState('TODOS')
  const [criando, setCriando] = useState(inicial.criando ?? false)
  const [form, setForm] = useState<Form>(VAZIO)
  const [aberto, setAberto] = useState<string | null>(inicial.aberto ?? null)
  const [editando, setEditando] = useState<string | null>(inicial.editando ?? null)
  const [edicao, setEdicao] = useState(() => {
    const c = sala.cupons.find((x) => x.id === inicial.editando)
    return { description: c?.description ?? '', validUntil: paraInput(c?.validUntil ?? null), maxUses: c?.maxUses == null ? '' : String(c.maxUses), maxUsesPerUser: String(c?.maxUsesPerUser ?? 1) }
  })
  const [confirmando, setConfirmando] = useState<string | null>(inicial.confirmando ?? null)
  const [ocupado, setOcupado] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)

  const nomeDoPlano = (c: string) => sala.planos.find((p) => p.codigo === c)?.nome ?? c
  const lista = useMemo(() => {
    const busca = q.trim().toUpperCase()
    return sala.cupons.filter((c) => (!busca || c.code.includes(busca)) && (fStatus === 'TODOS' || c.status === fStatus) && (fTipo === 'TODOS' || c.type === fTipo))
  }, [sala.cupons, q, fStatus, fTipo])

  const muda = <K extends keyof Form>(k: K, v: Form[K]) => { setForm((f) => ({ ...f, [k]: v })); setMsg(null) }

  async function agir(url: string, corpo: unknown, ok: string, depois?: () => void) {
    setOcupado(true); setMsg(null)
    const r = await postar(url, corpo)
    setOcupado(false)
    if (!r.ok) { setMsg({ ok: false, t: r.erro }); return }
    setMsg({ ok: true, t: ok })
    depois?.()
    router.refresh()
  }

  function criar() {
    const meses = form.type === 'FREE_MONTHS'
    void agir('/api/admin/salas/cupons', {
      code: form.code.trim().toUpperCase(), description: form.description.trim() || null, type: form.type,
      value: meses ? 0 : Number(form.value || 0), freeMonths: meses ? Number(form.freeMonths || 0) : null,
      duracao: meses ? 'PRA_SEMPRE' : form.duracao, duracaoMeses: !meses && form.duracao === 'MESES' ? Number(form.duracaoMeses || 0) : null,
      planoCodigo: form.planoCodigo || null, validUntil: fimDoDia(form.validUntil),
      maxUses: form.maxUses ? Number(form.maxUses) : null, maxUsesPerUser: Number(form.maxUsesPerUser || 1),
    }, `✓ ${form.code.trim().toUpperCase()} criado`, () => { setForm(VAZIO); setCriando(false) })
  }

  function abrirEdicao(c: CupomNaSala) {
    setEditando(c.id); setAberto(c.id); setConfirmando(null); setMsg(null)
    setEdicao({ description: c.description ?? '', validUntil: paraInput(c.validUntil), maxUses: c.maxUses === null ? '' : String(c.maxUses), maxUsesPerUser: String(c.maxUsesPerUser) })
  }

  function salvarEdicao(c: CupomNaSala) {
    void agir(`/api/admin/salas/cupons/${c.id}/editar`, {
      description: edicao.description.trim() || null, validUntil: fimDoDia(edicao.validUntil),
      maxUses: edicao.maxUses ? Number(edicao.maxUses) : null, maxUsesPerUser: Number(edicao.maxUsesPerUser || 1),
    }, `✓ ${c.code} editado`, () => setEditando(null))
  }

  const gesto = (c: CupomNaSala, g: 'PAUSAR' | 'REATIVAR' | 'DESATIVAR', ok: string) =>
    void agir(`/api/admin/salas/cupons/${c.id}/status`, { gesto: g }, ok, () => setConfirmando(null))

  return (
    <div data-testid="sala-cupons">
      <div className={s.cupbar}>
        <input className={s.busca} type="search" aria-label="buscar código" placeholder="/ buscar código…" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className={s.tchips} aria-label="filtro de status">
          {STATUS.map(([k, r]) => (
            <button key={k} type="button" className={`${s.tchip} ${fStatus === k ? s.on : ''} ${s.num}`} onClick={() => setFStatus(k)}>{r} · {sala.porStatus[k] ?? 0}</button>
          ))}
        </span>
        <span className={s.tchips} aria-label="filtro de tipo">
          {TIPOS.map(([k, r]) => (
            <button key={k} type="button" className={`${s.tchip} ${fTipo === k ? s.on : ''} ${s.num}`} onClick={() => setFTipo(k)}>{r} · {sala.porTipo[k] ?? 0}</button>
          ))}
        </span>
        <span className={s.vao} />
        <button type="button" className={`${s.tchip} ${s.on}`} onClick={() => { setCriando((x) => !x); setMsg(null) }} aria-expanded={criando}>+ novo cupom {criando ? '▴' : '▾'}</button>
      </div>

      {criando && (
        <div className={s.cupcriar} data-testid="cupom-criar">
          <div className={`${s.cupgrid} ${s.num}`}>
            <div className={s.fld}>
              <label htmlFor="c-code">CÓDIGO <Info regua="4 a 20 letras maiúsculas ou números. Imutável depois de criar (o resgate guarda o código no snapshot)." /></label>
              <input id="c-code" className={s.inp} maxLength={20} value={form.code} onChange={(e) => muda('code', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} placeholder="BEMVINDO20" />
            </div>
            <div className={s.fld} style={{ flex: '1 1 200px' }}>
              <label htmlFor="c-desc">DESCRIÇÃO</label>
              <input id="c-desc" className={s.inp} maxLength={500} value={form.description} onChange={(e) => muda('description', e.target.value)} />
            </div>
            <div className={s.fld}>
              <span className={s.lbl}>TIPO</span>
              <div className={s.tchips}>
                {([['PERCENTAGE', '%'], ['FIXED_AMOUNT', 'R$ fixo'], ['FREE_MONTHS', 'meses grátis']] as Array<[Tipo, string]>).map(([k, r]) => (
                  <button key={k} type="button" className={`${s.tchip} ${form.type === k ? s.on : ''}`} onClick={() => muda('type', k)}>{r}</button>
                ))}
              </div>
            </div>
            {form.type === 'FREE_MONTHS' ? (
              <div className={s.fld}>
                <label htmlFor="c-meses">MESES</label>
                <input id="c-meses" className={s.inp} type="number" min={1} max={120} value={form.freeMonths} onChange={(e) => muda('freeMonths', e.target.value)} style={{ width: 80 }} />
              </div>
            ) : (
              <>
                <div className={s.fld}>
                  <label htmlFor="c-valor">VALOR {form.type === 'PERCENTAGE' ? '(%)' : '(R$/mês)'}</label>
                  <input id="c-valor" className={s.inp} type="number" step="0.01" min={0} max={form.type === 'PERCENTAGE' ? 100 : undefined} value={form.value} onChange={(e) => muda('value', e.target.value)} style={{ width: 96 }} />
                </div>
                <div className={s.fld}>
                  <span className={s.lbl}>DURAÇÃO DO DESCONTO <Info regua="Conta do 1º ciclo PAGO (o trial não conta). 1º ciclo: só a 1ª fatura. N meses: as faturas que começam nos N meses. Pra sempre: enquanto a assinatura existir." /></span>
                  <div className={s.tchips}>
                    {([['PRIMEIRO_CICLO', '1º ciclo'], ['MESES', 'N meses'], ['PRA_SEMPRE', 'pra sempre']] as Array<[Duracao, string]>).map(([k, r]) => (
                      <button key={k} type="button" className={`${s.tchip} ${form.duracao === k ? s.on : ''}`} onClick={() => muda('duracao', k)}>{r}</button>
                    ))}
                    {form.duracao === 'MESES' && (
                      <input aria-label="meses de desconto" className={s.inp} type="number" min={1} max={36} value={form.duracaoMeses} onChange={(e) => muda('duracaoMeses', e.target.value)} style={{ width: 64 }} />
                    )}
                  </div>
                </div>
              </>
            )}
            <div className={s.fld}>
              <label htmlFor="c-plano">PLANO <Info regua="Com plano escolhido, o desconto só vale se a assinatura estiver nele (no checkout e em cada fatura)." /></label>
              <select id="c-plano" className={s.inp} value={form.planoCodigo} onChange={(e) => muda('planoCodigo', e.target.value)}>
                <option value="">todos</option>
                {sala.planos.map((p) => <option key={p.codigo} value={p.codigo}>{p.nome}</option>)}
              </select>
            </div>
            <div className={s.fld}>
              <label htmlFor="c-ate">VÁLIDO ATÉ <Info regua="Vazio = sem prazo. Vale até o fim do dia (horário do Brasil)." /></label>
              <input id="c-ate" className={s.inp} type="date" value={form.validUntil} onChange={(e) => muda('validUntil', e.target.value)} />
            </div>
            <div className={s.fld}>
              <label htmlFor="c-lim">LIMITE</label>
              <input id="c-lim" className={s.inp} type="number" min={1} placeholder="∞" value={form.maxUses} onChange={(e) => muda('maxUses', e.target.value)} style={{ width: 72 }} />
            </div>
            <div className={s.fld}>
              <label htmlFor="c-pu">POR USUÁRIO</label>
              <input id="c-pu" className={s.inp} type="number" min={1} value={form.maxUsesPerUser} onChange={(e) => muda('maxUsesPerUser', e.target.value)} style={{ width: 64 }} />
            </div>
          </div>
          <div className={s.cuprev}>
            <span className={`${s.cupchip} ${s.num}`} data-testid="cupom-previa">{previaDoCupom(form, nomeDoPlano)}</span>
            <span className={s.vao} />
            <button type="button" className={`${s.tchip} ${s.criar}`} disabled={ocupado || form.code.length < 4} onClick={criar}>{ocupado ? 'criando…' : 'criar cupom'}</button>
            <button type="button" className={s.tchip} onClick={() => { setCriando(false); setForm(VAZIO) }}>cancelar</button>
          </div>
        </div>
      )}

      {msg && <p className={msg.ok ? s.ok : s.erro} role="status" style={{ margin: '0 0 10px' }}>{msg.t}</p>}

      <div className={s.chead}><span>CÓDIGO</span><span>DESCRIÇÃO</span><span>TIPO · VALOR</span><span>DURAÇÃO</span><span>PLANO</span><span>USO</span><span>VALIDADE</span><span>STATUS</span><span style={{ textAlign: 'right' }}>AÇÃO</span></div>
      {lista.length === 0 && <p className={s.rnote} data-testid="cupons-vazio">nenhum cupom neste filtro</p>}
      {lista.map((c) => (
        <div key={c.id} data-testid={`cupom-${c.code}`}>
          <div className={`${s.crow} ${s.num}`} onClick={() => { setAberto(aberto === c.id ? null : c.id); setConfirmando(null) }}>
            <span className={s.cod}>{c.code}</span>
            <span className={s.dsc}>{c.description ?? '—'}</span>
            <span>{c.valor}</span>
            <span>{c.rotuloDuracao}</span>
            <span>{c.plano}</span>
            <span>{c.uso}</span>
            <span>{dia(c.validUntil)}</span>
            <span><span className={`${s.badge} ${COR_STATUS[c.status] ?? ''}`} data-testid="cupom-status">{ROTULO_STATUS[c.status] ?? c.status}</span></span>
            <span className={s.fact} onClick={(e) => e.stopPropagation()}>
              {c.status !== 'DEACTIVATED' && <button type="button" onClick={() => abrirEdicao(c)}>editar ⌄</button>}
              {c.status === 'ACTIVE' && <> · <button type="button" disabled={ocupado} onClick={() => gesto(c, 'PAUSAR', `✓ ${c.code} pausado`)}>pausar</button></>}
              {c.statusGravado === 'PAUSED' && c.status === 'PAUSED' && <> · <button type="button" disabled={ocupado} onClick={() => gesto(c, 'REATIVAR', `✓ ${c.code} reativado`)}>reativar</button></>}
              {' · '}<button type="button" onClick={() => setAberto(aberto === c.id ? null : c.id)}>{aberto === c.id ? 'fechar ↑' : 'detalhe →'}</button>
            </span>
          </div>
          {aberto === c.id && (
            <div className={`${s.fita} ${s.num}`} data-testid="cupom-detalhe">
              <div className={s.fl2}>RESGATES · {c.resgates.length}</div>
              {c.resgates.length === 0 && <div className={s.ft}><span className={s.fd}>—</span>nenhum</div>}
              {c.resgates.map((r, i) => (
                <div key={i}>
                  <div className={s.ft}><span className={s.fd}>{r.quando}</span><b>{r.email}</b> · {r.snapshot} · IP {r.ip}</div>
                  {c.efeitos[i] && (
                    <>
                      <div className={s.ft}><span className={s.fd}>assinatura</span><b>{c.efeitos[i].assinatura}</b>{c.efeitos[i].origemOk ? ` · origem CUPOM:${c.code} ✓` : ''}</div>
                      <div className={s.ft}><span className={s.fd}>fatura</span>{c.efeitos[i].fatura ? <><b>{c.efeitos[i].fatura}</b> · na Central</> : '—'}</div>
                    </>
                  )}
                </div>
              ))}
              {editando === c.id && (
                <div className={s.cupgrid} style={{ marginTop: 10 }} data-testid="cupom-editar">
                  <div className={s.fld} style={{ flex: '1 1 200px' }}>
                    <label htmlFor={`e-d-${c.id}`}>DESCRIÇÃO</label>
                    <input id={`e-d-${c.id}`} className={s.inp} maxLength={500} value={edicao.description} onChange={(e) => setEdicao((x) => ({ ...x, description: e.target.value }))} />
                  </div>
                  <div className={s.fld}>
                    <label htmlFor={`e-v-${c.id}`}>VÁLIDO ATÉ</label>
                    <input id={`e-v-${c.id}`} className={s.inp} type="date" value={edicao.validUntil} onChange={(e) => setEdicao((x) => ({ ...x, validUntil: e.target.value }))} />
                  </div>
                  <div className={s.fld}>
                    <label htmlFor={`e-l-${c.id}`}>LIMITE</label>
                    <input id={`e-l-${c.id}`} className={s.inp} type="number" min={1} placeholder="∞" value={edicao.maxUses} onChange={(e) => setEdicao((x) => ({ ...x, maxUses: e.target.value }))} style={{ width: 72 }} />
                  </div>
                  <div className={s.fld}>
                    <label htmlFor={`e-p-${c.id}`}>POR USUÁRIO</label>
                    <input id={`e-p-${c.id}`} className={s.inp} type="number" min={1} value={edicao.maxUsesPerUser} onChange={(e) => setEdicao((x) => ({ ...x, maxUsesPerUser: e.target.value }))} style={{ width: 64 }} />
                  </div>
                  <button type="button" className={`${s.tchip} ${s.criar}`} disabled={ocupado} onClick={() => salvarEdicao(c)}>{ocupado ? 'gravando…' : 'salvar'}</button>
                  <button type="button" className={s.tchip} onClick={() => setEditando(null)}>voltar</button>
                </div>
              )}
              {c.status !== 'DEACTIVATED' && (
                <div className={s.ctr}>
                  {editando !== c.id && <button type="button" className={s.cb2} onClick={() => abrirEdicao(c)}>editar ⌄</button>}
                  {c.status === 'ACTIVE' && <button type="button" className={s.cb2} disabled={ocupado} onClick={() => gesto(c, 'PAUSAR', `✓ ${c.code} pausado`)}>pausar</button>}
                  {c.statusGravado === 'PAUSED' && c.status === 'PAUSED' && <button type="button" className={s.cb2} disabled={ocupado} onClick={() => gesto(c, 'REATIVAR', `✓ ${c.code} reativado`)}>reativar</button>}
                  {confirmando === c.id ? (
                    <span className={s.confirmIn} data-testid="confirmar-desativar">
                      desativar? resgates ficam
                      <button type="button" className={s.cb2} disabled={ocupado} onClick={() => gesto(c, 'DESATIVAR', `✓ ${c.code} desativado — resgates preservados`)}>sim, desativar</button>
                      <button type="button" className={s.cb2} onClick={() => setConfirmando(null)}>voltar</button>
                    </span>
                  ) : (
                    <button type="button" className={s.cb2} onClick={() => setConfirmando(c.id)}>desativar</button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
