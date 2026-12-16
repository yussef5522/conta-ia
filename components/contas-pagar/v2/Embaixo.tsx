'use client'

/**
 * ⭐ R197 ① — EMBAIXO da mesa (lei `docs/cap-referencia-v2.html`, 16/12/2026): por fornecedor | o mês que se repete
 * (com a folha em lote) → a ponte do fluxo de caixa.
 *
 * ⛔ Os números são os de sempre: por fornecedor (`por-fornecedor.ts`, pago + a pagar = total — R154 ②, "fgts" sem
 * dono pede fornecedor) e a recorrência (R155: detectada com PROVA, nunca liga sozinha — os mesmos POSTs de hoje).
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { fetchComTimeout } from '@/lib/http/fetch-com-timeout'
import type { LinhaDoFornecedor } from '@/lib/contas-pagar/por-fornecedor'
import { Conta } from '@/components/contas-pagar/lei/MesaViva'
import { Inf } from './Topo'
import { IcChevB, IcFechar, IcRepetir, IcSeta } from './icones'

const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const MESES = ['JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO']
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

export function PorFornecedor({ linhas, mes, onBuscar }: { linhas: LinhaDoFornecedor[]; mes: string; onBuscar: (l: LinhaDoFornecedor) => void }) {
  const max = Math.max(0, ...linhas.map((l) => l.total))
  return (
    <div className="card bx" data-inv="B6" data-por-fornecedor>
      <div className="zh"><span className="kl">POR FORNECEDOR · {MESES[Number(mes.slice(5, 7)) - 1]}</span>
        <Inf titulo="por fornecedor">Os 8 maiores do mês: o que já foi pago e o que falta pagar. Clique pra ver as contas dele na mesa.</Inf>
        <span className="sp" /><span className="leg"><i style={{ background: 'var(--rcb-verfill)' }} />pago</span><span className="leg"><i style={{ background: 'var(--rcb-indfill)' }} />a pagar</span></div>
      <div className="tb">
        {linhas.map((l, i) => (
          <div key={l.chave} className="fr2 num" role="button" tabIndex={0} onClick={() => onBuscar(l)} onKeyDown={(e) => { if (e.key === 'Enter') onBuscar(l) }}
            data-forn data-fornecedor={l.chave} title={`${l.nome} · pago ${fmt(l.pago)} · a pagar ${fmt(l.aPagar)}`}>
            <span className="nm">{l.nome}{l.semDono && <> <span className="lk" data-inv="B6b">dar fornecedor</span></>}</span>
            <span className="duplo" style={{ width: `${max > 0 ? ((l.total / max) * 100).toFixed(1) : 0}%` }}>
              <i style={{ width: `${l.total > 0 ? ((l.pago / l.total) * 100).toFixed(1) : 0}%`, background: 'var(--rcb-verfill)' }} />
              <i style={{ width: `${l.total > 0 ? ((l.aPagar / l.total) * 100).toFixed(1) : 0}%`, background: 'var(--rcb-indfill)' }} />
            </span>
            <span className="tot"><Conta v={l.total} como="fmt" i={30 + i} /></span>
          </div>
        ))}
        {linhas.length === 0 && <div className="fr2 num"><span className="nm muted">0 fornecedores</span><span /><span className="tot">0,00</span></div>}
      </div>
    </div>
  )
}

export interface CandidatoComProva { supplierId: string; fornecedor: string; valor: number; aproximado: boolean; dia: number; categoryId: string | null; vezes: number; meses: number; datas: string[]; certeiro: boolean }
export interface Ligada { id: string; fornecedor: string; valor: number; dia: number | null; geradas: number }
export interface DadosDaRecorrencia { candidatos: CandidatoComProva[]; certeiros: number; ligadas: Ligada[]; folha: Array<{ mes: string; folhas: number; contas: number }> }
const PRIMEIRAS = 4

export function OMesQueSeRepete({ empresaId, mes, escreve, onMudou, folha, onAbrirFolha }: { empresaId: string; /** R203 ④ — a folha diz o mês do topo */ mes: string; escreve: boolean; onMudou: () => void; folha: ReactNode; onAbrirFolha: () => void }) {
  const [d, setD] = useState<DadosDaRecorrencia | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [todas, setTodas] = useState(false)
  const carregar = useCallback(async () => {
    const r = await fetchComTimeout<DadosDaRecorrencia>(`/api/empresas/${empresaId}/contas-pagar/recorrencia`)
    if (r.ok && r.data) setD(r.data); else setErro('não consegui ler as repetições')
  }, [empresaId])
  useEffect(() => { void carregar() }, [carregar])
  const post = async (corpo: Record<string, unknown>, chave: string) => {
    setOcupado(chave); setErro(null)
    const r = await fetchComTimeout<unknown>(`/api/empresas/${empresaId}/contas-pagar/recorrencia`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
    setOcupado(null)
    if (!r.ok) { setErro(r.erro ?? 'não gravou'); return }
    await carregar(); onMudou()
  }
  const cand = d?.candidatos ?? []
  const ligadas = d?.ligadas ?? []
  const visiveis = todas ? cand : cand.slice(0, Math.max(0, PRIMEIRAS - ligadas.length))
  const f0 = d?.folha?.find((f) => f.mes === mes) ?? (d ? { mes, folhas: 0, contas: 0 } : undefined)
  return (
    <div className="card bx" id="painel-recorrencia" data-inv="B7" data-painel-recorrencia>
      <div className="zh"><span className="kl">O MÊS QUE SE REPETE</span>
        <Inf titulo="o mês que se repete">Ligar gera as 3 próximas contas — editáveis, com rastro; valor ~ quando varia. Nunca liga sozinho. Desligar para de gerar; as que já nasceram ficam.</Inf>
        <span className="sp" /><span className="leg num" data-contagem-recorrencia>{cand.length} detectadas · {d?.certeiros ?? 0} certeiras · {ligadas.length} ligadas</span></div>
      {erro && <div className="zf w-ros">{erro}</div>}
      <div className="tb">
        {ligadas.map((l) => (
          <div key={l.id} className="rr num" data-ligada={l.id}>
            <span className="nm">{l.fornecedor}</span><small>{fmt(l.valor)} · ligada · dia {l.dia ?? '—'} · {l.geradas} geradas</small>
            {escreve ? <button type="button" className="sel inl" disabled={ocupado === l.id} onClick={() => void post({ acao: 'desligar', scheduleId: l.id }, l.id)} data-testid="desligar"><IcFechar s={11} />desligar</button> : <span />}
          </div>
        ))}
        {visiveis.map((c) => (
          <div key={c.supplierId} className="rr num" data-rec data-candidato={c.supplierId}>
            <span className="nm">{c.fornecedor}</span><small data-prova title={`visto ${c.vezes}× · ${c.datas.join(' · ')}`}>{c.aproximado ? '~ ' : ''}{fmt(c.valor)} · {c.meses} meses · dia {c.dia}</small>
            {escreve ? <button type="button" className="sel inl" disabled={ocupado === c.supplierId} onClick={() => void post({ supplierId: c.supplierId, valor: c.valor, dia: c.dia, categoryId: c.categoryId, aproximado: c.aproximado }, c.supplierId)} data-ligar data-inv="B7a"><IcRepetir s={12} />ligar<IcChevB s={11} w={2.3} /></button> : <span />}
          </div>
        ))}
      </div>
      <div className="zf num">
        {!todas && cand.length > visiveis.length && <button type="button" className="lk" onClick={() => setTodas(true)}>ver as {cand.length}</button>}
        <span className="sp" />
        <span data-inv="B7b" data-folha-card>folha em lote · <span data-folha-mes={f0?.mes}>{f0 ? `${MES[Number(f0.mes.slice(5, 7)) - 1]} ${f0.folhas} ${f0.folhas === 1 ? 'folha' : 'folhas'}` : '—'}</span> · <button type="button" className="lk" onClick={onAbrirFolha} data-abrir-folha>abrir</button></span>
      </div>
      {folha}
    </div>
  )
}

export function PonteDoFluxo({ empresaId }: { empresaId: string }) {
  return (
    <div className="pe num" data-inv="B8" data-rodape-mantidos>
      <a className="lk" href={`/empresas/${empresaId}/fluxo-caixa`} data-testid="ponte-fluxo-de-caixa">tudo que vence (faturas + empréstimos) no fluxo de caixa<IcSeta /></a>
    </div>
  )
}
