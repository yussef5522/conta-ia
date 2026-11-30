'use client'

/**
 * ⭐⭐ AS PEÇAS DA LEI v3 que a tela de hoje não tinha (`docs/contas-referencia.html`):
 *   · BannerSemCategoria — "N contas sem categoria · R$ X" → dar nome AQUI na linha (R85)
 *   · DeOutrasTelas — parcelas e faturas como LINHAS de leitura, ação na porta própria (R89)
 *   · PainelRecorrenciaFolha — o mês que se repete: ligar repetição + folha em lote (R91)
 *   · HistoricoDaConta — de onde veio e por onde andou (R94)
 * ⛔ Zero prosa na tela (pente 00h43): rótulo e número; explicação só no ⓘ (title).
 */
import { useCallback, useEffect, useState } from 'react'
import { fetchComTimeout } from '@/lib/http/fetch-com-timeout'
import { PELE_CONTAS, CHIP_DE_ORIGEM, PECAS, BARRA_DA_SELECAO } from '@/lib/contas-pagar/pele-das-contas'
import type { DeOutrasTelas as DadosDeOutrasTelas } from '@/lib/contas-pagar/de-outras-telas'
import type { CandidatoDeRecorrencia } from '@/lib/contas-pagar/recorrencia'
import type { PreviaDaFolha } from '@/lib/contas-pagar/folha'
import type { AtoDaHistoria } from '@/lib/contas-pagar/historia'
import { diaEmBrasilia } from '@/lib/datas/relogio-de-brasilia'

const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const ddmmhh = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export function Chip({ tipo, children }: { tipo: keyof typeof CHIP_DE_ORIGEM; children: React.ReactNode }) {
  const c = CHIP_DE_ORIGEM[tipo]
  return <span className="inline-flex items-center gap-[5px] whitespace-nowrap rounded-full px-[9px] py-[3px] text-[10.5px] font-extrabold tracking-[.04em]" style={{ background: c.fundo, color: c.tinta }} data-chip={tipo}>{children}</span>
}

export function BannerSemCategoria({ n, v, onDarNome }: { n: number; v: number; onDarNome: () => void }) {
  if (n <= 0) return null
  return (
    <div className="mb-[14px] flex items-center gap-3 rounded-[16px] px-4 py-[11px] text-[12.5px] md:text-[14px]" style={{ background: PELE_CONTAS.ambbg, boxShadow: PELE_CONTAS.sh }} data-banner-sem-categoria>
      <span className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-full text-[12px] font-extrabold text-white" style={{ background: PECAS.banner }}>{n}</span>
      <span className="tabular-nums"><b style={{ color: PELE_CONTAS.amb }}>{n} {n === 1 ? 'conta' : 'contas'} sem categoria · R$ {fmt(v)}</b></span>
      <button type="button" onClick={onDarNome} className="ml-auto whitespace-nowrap text-[12.5px] font-extrabold" style={{ color: PELE_CONTAS.amb }} data-dar-nome>dar nome agora →</button>
    </div>
  )
}

export function DeOutrasTelas({ empresaId }: { empresaId: string }) {
  const [d, setD] = useState<DadosDeOutrasTelas | null>(null)
  const [erro, setErro] = useState(false)
  useEffect(() => {
    let vivo = true
    void fetchComTimeout<DadosDeOutrasTelas>(`/api/empresas/${empresaId}/contas-pagar/de-outras-telas`).then((r) => { if (vivo) { if (r.ok && r.data) setD(r.data); else setErro(true) } })
    return () => { vivo = false }
  }, [empresaId])
  if (erro) return <div className="mt-3 text-[12px]" style={{ color: PELE_CONTAS.ros }} data-outras-erro>não consegui ler parcelas e faturas agora</div>
  if (!d || !d.linhas.length) return null
  return (
    <div className="mt-[14px] border-t-2 pt-3" style={{ borderColor: PELE_CONTAS.line }} data-de-outras-telas>
      <div className="mb-2 flex items-baseline gap-[10px] text-[11px] font-extrabold tracking-[.1em]" style={{ color: PELE_CONTAS.ink3 }}>
        TAMBÉM VENCE — DE OUTRAS TELAS
        <span title="linha de leitura — nunca vira conta a pagar (seria o dobro no DRE); a ação abre a tela própria" className="cursor-help">ⓘ</span>
      </div>
      <div className="flex flex-col gap-[6px]">
        {d.linhas.map((l) => (
          <div key={l.id} className="grid grid-cols-[1fr_auto] items-center gap-3 rounded-[12px] px-3 py-[10px] md:grid-cols-[92px_80px_1fr_140px_148px]" style={{ background: PECAS.outrasLinha }} data-linha-outra={l.tipo}>
            <span className="hidden md:inline"><span className="inline-block whitespace-nowrap rounded-full px-[10px] py-1 text-[10.5px] font-extrabold tracking-[.05em]" style={{ background: PELE_CONTAS.indbg, color: PECAS.indTinta }}>{l.tipo === 'parcela' ? 'PARCELA' : 'FATURA'}</span></span>
            <span className="hidden text-[13.5px] font-bold tabular-nums md:inline">{ddmm(l.vence)}</span>
            <span className="min-w-0"><b className="block truncate text-[13.5px]">{l.quem}</b>
              <span className="mt-px flex items-center gap-[6px] text-[11px]" style={{ color: PELE_CONTAS.ink3 }}><Chip tipo={l.tipo === 'parcela' ? 'EMPRESTIMO' : 'FATURA'}>{l.origem}</Chip><span className="md:hidden">{ddmm(l.vence)}</span></span></span>
            <span className="text-right text-[14.5px] font-extrabold tabular-nums" style={{ color: PELE_CONTAS.ink }}>{fmt(l.valor)}</span>
            <a href={l.href} className="col-span-2 whitespace-nowrap text-right text-[12.5px] font-extrabold md:col-span-1" style={{ color: PELE_CONTAS.rox }} data-porta-propria>{l.tipo === 'parcela' ? 'pagar parcela →' : 'ver fatura →'}</a>
          </div>
        ))}
      </div>
      <div className="mt-[9px] text-[12px] tabular-nums" style={{ color: PELE_CONTAS.ink2 }} data-totais-outras>
        <b style={{ color: PELE_CONTAS.ink }}>{d.totais.parcelas.n} parcelas · {fmt(d.totais.parcelas.v)}</b> em 60 dias · <b style={{ color: PELE_CONTAS.ink }}>{d.totais.faturas.n} faturas · {fmt(d.totais.faturas.v)}</b>
      </div>
    </div>
  )
}

interface CategoriaSimples { id: string; name: string; type?: string }

export function PainelRecorrenciaFolha({ empresaId, categorias, onMudou, folhaAberta, onFolhaAberta }: {
  empresaId: string; categorias: CategoriaSimples[]; onMudou: () => void
  folhaAberta: boolean; onFolhaAberta: (v: boolean) => void
}) {
  const [cands, setCands] = useState<CandidatoDeRecorrencia[] | null>(null)
  const [certeiros, setCerteiros] = useState(0)
  const [ligando, setLigando] = useState<string | null>(null)
  const [ligadas, setLigadas] = useState<Set<string>>(new Set())
  const [erro, setErro] = useState<string | null>(null)
  const carregar = useCallback(async () => {
    const r = await fetchComTimeout<{ candidatos: CandidatoDeRecorrencia[]; certeiros: number }>(`/api/empresas/${empresaId}/contas-pagar/recorrencia`)
    if (r.ok && r.data) { setCands(r.data.candidatos); setCerteiros(r.data.certeiros) } else setErro('não consegui ler as repetições')
  }, [empresaId])
  useEffect(() => { void carregar() }, [carregar])

  const ligar = async (c: CandidatoDeRecorrencia) => {
    setLigando(c.supplierId); setErro(null)
    const r = await fetchComTimeout<{ geradas: number }>(`/api/empresas/${empresaId}/contas-pagar/recorrencia`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ supplierId: c.supplierId, valor: c.valor, dia: c.dia, categoryId: c.categoryId, aproximado: c.aproximado }),
    })
    setLigando(null)
    if (!r.ok) { setErro(r.erro ?? 'não ligou'); return }
    setLigadas((s) => new Set(s).add(c.supplierId)); onMudou()
  }

  return (
    <div className="mb-4 rounded-[24px] p-5 md:px-[22px]" style={{ background: PELE_CONTAS.card, boxShadow: PELE_CONTAS.sh }} data-painel-recorrencia id="painel-recorrencia">
      <h2 className="mb-[13px] flex items-center gap-2 text-[12px] font-bold tracking-[.11em]" style={{ color: PELE_CONTAS.ink3 }}>
        <span className="h-[9px] w-[9px] flex-none rounded-full" style={{ background: PELE_CONTAS.rox }} />
        O MÊS QUE SE REPETE{cands ? ` — ${cands.length} DETECTADOS · ${certeiros} CERTEIROS` : ''}
        <span title="ligar gera as 3 próximas contas — editáveis, com rastro; valor ~ quando varia. Nunca liga sozinho." className="cursor-help">ⓘ</span>
      </h2>
      {erro && <div className="mb-2 text-[12px]" style={{ color: PELE_CONTAS.ros }}>{erro}</div>}
      <div className="max-h-[340px] overflow-y-auto">
        {(cands ?? []).map((c) => (
          <div key={c.supplierId} className="grid grid-cols-[1fr_92px_64px_80px] items-center gap-[10px] border-b px-[10px] py-[9px] text-[13px] tabular-nums md:grid-cols-[1fr_110px_86px_92px]" style={{ borderColor: PELE_CONTAS.line }} data-candidato={c.supplierId}>
            <span className="min-w-0"><b className="block truncate text-[13.5px]">{c.fornecedor}</b><span className="text-[11px]" style={{ color: PELE_CONTAS.ink3 }}>{c.meses} meses · dia {String(c.dia).padStart(2, '0')}</span></span>
            <span className="text-right font-bold">{c.aproximado ? `~${Math.round(c.valor).toLocaleString('pt-BR')}` : fmt(c.valor)}</span>
            <span className="text-center text-[12px]" style={{ color: PELE_CONTAS.ink2 }}>dia {String(c.dia).padStart(2, '0')}</span>
            {ligadas.has(c.supplierId)
              ? <span className="rounded-full py-[6px] text-center text-[11.5px] font-extrabold" style={{ background: PELE_CONTAS.verbg, color: PELE_CONTAS.ver }}>ligada ✓</span>
              : <button type="button" disabled={ligando === c.supplierId} onClick={() => void ligar(c)} className="rounded-full py-[6px] text-center text-[11.5px] font-extrabold text-white disabled:opacity-60" style={{ background: PECAS.ligar }} data-ligar>{ligando === c.supplierId ? '…' : 'ligar'}</button>}
          </div>
        ))}
        {cands && cands.length === 0 && <div className="py-2 text-[12.5px]" style={{ color: PELE_CONTAS.ink2 }}>nada se repete por enquanto</div>}
      </div>
      <FolhaEmLote empresaId={empresaId} categorias={categorias} aberta={folhaAberta} onAberta={onFolhaAberta} onLancou={onMudou} />
    </div>
  )
}

function mesAnteriorDe(iso: string) {
  const [a, m] = iso.split('-').map(Number)
  const d = new Date(Date.UTC(a, m - 2, 1))
  return d.toISOString().slice(0, 7)
}

export function FolhaEmLote({ empresaId, categorias, aberta, onAberta, onLancou }: {
  empresaId: string; categorias: CategoriaSimples[]; aberta: boolean; onAberta: (v: boolean) => void; onLancou: () => void
}) {
  const hoje = diaEmBrasilia()
  const catSalario = categorias.find((c) => /sal[aá]rio/i.test(c.name))?.id ?? ''
  const [categoryId, setCategoryId] = useState(catSalario)
  const [venc, setVenc] = useState(hoje)
  const [fonte, setFonte] = useState<'mes-anterior' | 'lista'>('mes-anterior')
  const [texto, setTexto] = useState('')
  const [previa, setPrevia] = useState<PreviaDaFolha | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => { if (!categoryId && catSalario) setCategoryId(catSalario) }, [catSalario, categoryId])

  const post = async <T,>(corpo: Record<string, unknown>) => fetchComTimeout<T>(`/api/empresas/${empresaId}/contas-pagar/folha`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
  const verPrevia = async (f: 'mes-anterior' | 'lista') => {
    setFonte(f); setMsg(null); setOcupado(true)
    const r = await post<PreviaDaFolha>(f === 'lista'
      ? { acao: 'previa', fonte: 'lista', texto, categoryId, vencimento: venc }
      : { acao: 'previa', fonte: 'mes-anterior', mesAnterior: mesAnteriorDe(venc), categoryId, vencimento: venc })
    setOcupado(false)
    if (r.ok && r.data) setPrevia(r.data); else { setPrevia(null); setMsg(r.erro ?? 'não li a folha') }
  }
  const lancar = async () => {
    if (!previa) return
    setOcupado(true)
    const itens = previa.itens.filter((i) => !i.jaLancada).map((i) => ({ nome: i.nome, valor: i.valor }))
    const r = await post<{ criadas: number; total: number }>({ acao: 'lancar', categoryId, vencimento: venc, mes: venc.slice(0, 7), itens })
    setOcupado(false)
    if (r.ok && r.data) { setMsg(`✓ ${r.data.criadas} contas lançadas · R$ ${fmt(r.data.total)}`); setPrevia(null); onLancou() } else setMsg(r.erro ?? 'não lançou')
  }

  return (
    <div className="mt-[14px] rounded-[16px] px-[15px] py-[13px]" style={{ background: PECAS.folhaFundo }} data-folha-em-lote id="folha-em-lote">
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-[13.5px]">FOLHA EM LOTE</b>
        <span title="repete a folha do mês passado ou cola a lista (nome; valor) — cada conta nasce ligada ao funcionário" className="cursor-help">ⓘ</span>
        {!aberta && <button type="button" onClick={() => onAberta(true)} className="ml-auto rounded-full bg-white px-[13px] py-[7px] text-[12px] font-extrabold" style={{ color: PECAS.indTinta, boxShadow: PELE_CONTAS.sh }} data-abrir-folha>lançar folha →</button>}
      </div>
      {aberta && (
        <div className="mt-2 flex flex-col gap-2 text-[12.5px]">
          <div className="flex flex-wrap items-center gap-2">
            <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="h-8 rounded-[10px] border bg-white px-2" aria-label="categoria da folha">
              <option value="">categoria…</option>
              {categorias.filter((c) => !c.type || c.type === 'EXPENSE').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <input type="date" value={venc} onChange={(e) => setVenc(e.target.value)} className="h-8 rounded-[10px] border bg-white px-2" aria-label="vencimento" />
            <button type="button" disabled={!categoryId || ocupado} onClick={() => void verPrevia('mes-anterior')} className="rounded-full bg-white px-[13px] py-[7px] font-extrabold disabled:opacity-50" style={{ color: PECAS.indTinta, boxShadow: PELE_CONTAS.sh }} data-repetir-folha>repetir folha de {mesAnteriorDe(venc).slice(5, 7)}/{mesAnteriorDe(venc).slice(0, 4)} →</button>
            <button type="button" onClick={() => setFonte('lista')} className="rounded-full bg-white px-[13px] py-[7px] font-extrabold" style={{ color: PECAS.indTinta, boxShadow: PELE_CONTAS.sh }} data-colar-lista>colar lista</button>
            <button type="button" onClick={() => { onAberta(false); setPrevia(null) }} className="ml-auto text-[12px]" style={{ color: PELE_CONTAS.ink3 }}>× fechar</button>
          </div>
          {fonte === 'lista' && (
            <div className="flex flex-col gap-2">
              <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={5} placeholder={'nome; valor\nnome; valor'} className="w-full rounded-[10px] border bg-white p-2 font-mono text-[12px]" aria-label="lista da folha" />
              <button type="button" disabled={!categoryId || !texto.trim() || ocupado} onClick={() => void verPrevia('lista')} className="self-start rounded-full bg-white px-[13px] py-[7px] font-extrabold disabled:opacity-50" style={{ color: PECAS.indTinta, boxShadow: PELE_CONTAS.sh }}>ler a lista →</button>
            </div>
          )}
          {previa && (
            <div className="rounded-[12px] bg-white p-2" data-previa-folha>
              <div className="max-h-[220px] overflow-y-auto">
                {previa.itens.map((i) => (
                  <div key={i.nome} className="flex items-center gap-2 border-b py-1 tabular-nums" style={{ borderColor: PELE_CONTAS.line, opacity: i.jaLancada ? 0.5 : 1 }}>
                    <span className="min-w-0 flex-1 truncate">{i.nome}</span>
                    {i.novo && <Chip tipo="FOLHA">novo funcionário</Chip>}
                    {i.jaLancada && <Chip tipo="AVISO">já lançada</Chip>}
                    <b>{fmt(i.valor)}</b>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <b className="tabular-nums">{previa.itens.length - previa.repetidas} contas · R$ {fmt(previa.total)}</b>
                <button type="button" disabled={ocupado || previa.itens.length === previa.repetidas} onClick={() => void lancar()} className="ml-auto rounded-full px-[15px] py-[8px] text-[12.5px] font-extrabold disabled:opacity-50" style={{ background: BARRA_DA_SELECAO.go, color: BARRA_DA_SELECAO.goTinta }} data-lancar-folha>✓ lançar de uma vez</button>
              </div>
            </div>
          )}
          {msg && <div className="text-[12px] font-bold" style={{ color: msg.startsWith('✓') ? PELE_CONTAS.ver : PELE_CONTAS.ros }} data-folha-msg>{msg}</div>}
        </div>
      )}
    </div>
  )
}

export function HistoricoDaConta({ empresaId, contaId, titulo, onFechar }: { empresaId: string; contaId: string; titulo: string; onFechar: () => void }) {
  const [atos, setAtos] = useState<AtoDaHistoria[] | null>(null)
  const [erro, setErro] = useState(false)
  useEffect(() => {
    let vivo = true
    void fetchComTimeout<{ atos: AtoDaHistoria[] }>(`/api/empresas/${empresaId}/contas-pagar/${contaId}/historia`).then((r) => { if (vivo) { if (r.ok && r.data) setAtos(r.data.atos); else setErro(true) } })
    return () => { vivo = false }
  }, [empresaId, contaId])
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-4 md:items-center" onClick={onFechar} data-historico-da-conta>
      <div className="w-full max-w-[460px] rounded-[18px] bg-white p-4" onClick={(e) => e.stopPropagation()} style={{ boxShadow: PELE_CONTAS.sh }}>
        <div className="mb-2 flex items-center gap-2"><b className="truncate text-[14px]">🕓 {titulo}</b><button type="button" onClick={onFechar} className="ml-auto text-[13px]" style={{ color: PELE_CONTAS.ink3 }}>×</button></div>
        {erro && <div className="text-[12px]" style={{ color: PELE_CONTAS.ros }}>não consegui ler o rastro</div>}
        {!atos && !erro && <div className="text-[12px]" style={{ color: PELE_CONTAS.ink3 }}>lendo o rastro…</div>}
        {atos && (
          <div className="text-[12.5px] leading-[1.8]" style={{ color: PELE_CONTAS.ink2 }}>
            {atos.map((a, i) => (
              <div key={i} className="flex items-baseline gap-2"><span className="inline-block h-[7px] w-[7px] flex-none rounded-full" style={{ background: i === 0 ? PELE_CONTAS.ver : PECAS.hdot }} />
                <span className="flex-1">{a.ato}</span><span className="text-[11px] tabular-nums" style={{ color: PELE_CONTAS.ink3 }}>{a.quando ? ddmmhh(a.quando) : ''}{a.quem ? ` · ${a.quem}` : ''}</span></div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
