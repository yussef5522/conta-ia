'use client'

/**
 * ⭐⭐ AS PEÇAS DA LEI v3 que a tela de hoje não tinha (`docs/contas-referencia.html`):
 *   · (o banner "dar nome" e o painel da recorrência subiram pra `MesaViva.tsx` na v1.3 — R155/R157)
 *   · (DeOutrasTelas MORREU na v1.4 — 10/12: faturas e parcelas moram no FLUXO DE CAIXA; aqui fica a ponte)
 *   · FolhaEmLote — o formulário da folha (o cartão com número mora em `MesaViva.tsx`)
 *   · HistoricoDaConta — de onde veio e por onde andou (R94)
 * ⛔ Zero prosa na tela (pente 00h43): rótulo e número; explicação só no ⓘ (title).
 */
import { useCallback, useEffect, useState } from 'react'
import { fetchComTimeout } from '@/lib/http/fetch-com-timeout'
import { PELE_CONTAS, CHIP_DE_ORIGEM, PECAS, BARRA_DA_SELECAO } from '@/lib/contas-pagar/pele-das-contas'
import type { PreviaDaFolha } from '@/lib/contas-pagar/folha'
import type { AtoDaHistoria } from '@/lib/contas-pagar/historia'
import { diaEmBrasilia } from '@/lib/datas/relogio-de-brasilia'
import type { Meio } from '@/lib/contas-pagar/meio'
import { EscolhaDoMeio } from './MeioDaConta'
import { CategoryCombobox } from '@/components/transacoes/category-combobox'

const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const ddmmhh = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export function Chip({ tipo, children }: { tipo: keyof typeof CHIP_DE_ORIGEM; children: React.ReactNode }) {
  const c = CHIP_DE_ORIGEM[tipo]
  return <span className="inline-flex items-center gap-[5px] whitespace-nowrap rounded-full px-[9px] py-[3px] text-[10.5px] font-extrabold tracking-[.04em]" style={{ background: c.fundo, color: c.tinta }} data-chip={tipo}>{children}</span>
}

interface CategoriaSimples { id: string; name: string; type?: string | null; dreGroup?: string | null; color?: string | null }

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
  // ⭐ R159① — UMA pergunta pro lote inteiro: como vamos pagar a folha (null = sem meio; nunca default)
  const [meio, setMeio] = useState<Meio | null>(null)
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
    const r = await post<{ criadas: number; total: number }>({ acao: 'lancar', categoryId, vencimento: venc, mes: venc.slice(0, 7), itens, meio })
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
            {/* ⭐ R176 ① / R177 — a folha (lote que CRIA conta) escolhe a categoria no ESCOLHEDOR; ⛔ <select> nativo */}
            <div className="min-w-[220px]"><CategoryCombobox value={categoryId || null} categorias={categorias.filter((c) => !c.type || c.type === 'EXPENSE')} allowClear={false}
              gatilho="busca" placeholder="categoria…" ariaLabel="categoria da folha" dataTestId="folha-categoria" onChange={(id) => setCategoryId(id ?? '')} /></div>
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
              <div className="mt-2 flex flex-wrap items-center gap-2" data-meio-da-folha>
                <span className="text-[10px] font-extrabold tracking-[.06em]" style={{ color: PELE_CONTAS.ink3 }}>COMO VAMOS PAGAR O LOTE</span>
                <EscolhaDoMeio valor={meio} onEscolher={setMeio} testid="meio-da-folha" />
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
