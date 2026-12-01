'use client'

// ⭐⭐ R103 — A CONFERÊNCIA do contrato lido do PDF. Lei: docs/emprestimos-referencia.html, TELA 4
// ("ENTRADA POR CONTRATO (PDF) · A CONFERÊNCIA"). Cabeçalho com chip do banco + nº + LIDO DO PDF ✓,
// grade de dados, aviso âmbar em língua de gente com ⓘ, cronograma com soma PROVADA, faixa roxa
// da renovação, e os dois botões. O cronograma mostrado é o que será gravado (verbatim).

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { AvisoDoContrato } from '@/lib/loans/avisos-do-contrato'
import { NOME_DO_INDEXADOR } from '@/lib/loans/avisos-do-contrato'
import { provasDoContrato, type ParcelaDoContrato } from '@/lib/loans/cronograma-do-contrato'

const n2 = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const pct = (v: number) => (v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })
const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`

// as cores moram nos tokens --emp-pdf-* (globals.css, claro e escuro) — a tela não crava hex
const CHIP: Record<string, string> = { banrisul: 'ban', sicredi: 'sic', caixa: 'cax' }
const chipDoBanco = (b: string) =>
  `var(--emp-pdf-chip-${Object.entries(CHIP).find(([k]) => b.toLowerCase().includes(k))?.[1] ?? 'outro'})`

export interface DadosDaConferencia {
  lender: string
  contractNumber: string
  especie: string | null
  renovacao: boolean
  amortizationSystem: 'PRICE' | 'SAC'
  rateType: 'PRE' | 'POS'
  indexer: string
  liberado: number | null
  iof: number | null
  tarifas: number | null
  financiado: number | null
  taxaPreMensal: number | null
  cetMensal: number | null
  valorLiquidacao: number | null
  descontoQuitacao: number | null
  dataLiberacao: string | null
  contaNome: string | null
  parcelas: ParcelaDoContrato[]
  /** a entrada do extrato em que a liberação liga — `undefined` = consultando; `null` = não achou */
  entrada?: { amount: number; date: string; conciliada: boolean } | null
}

export function ConferenciaDoContrato({
  d,
  avisos,
  salvando,
  corrigindo,
  onSalvar,
  onCorrigir,
}: {
  d: DadosDaConferencia
  avisos: AvisoDoContrato[]
  salvando: boolean
  corrigindo: boolean
  onSalvar: () => void
  onCorrigir: () => void
}) {
  const [info, setInfo] = useState(false)
  const n = d.parcelas.length
  const provas = provasDoContrato({
    parcelas: d.parcelas,
    liberado: d.liberado,
    iof: d.iof,
    tarifas: d.tarifas,
    financiado: d.financiado,
    descontoQuitacao: d.descontoQuitacao,
    valorLiquidacao: d.valorLiquidacao,
  })
  const bloqueado = avisos.some((a) => a.bloqueia) || salvando
  const diaFixo =
    n > 0 && d.parcelas.every((p) => p.dueDate.slice(8, 10) === d.parcelas[0].dueDate.slice(8, 10))
      ? ` · dia ${Number(d.parcelas[0].dueDate.slice(8, 10))}`
      : ''
  const tipo = d.rateType === 'POS' ? 'pós' : 'pré'
  const titulo = [
    d.especie,
    `${d.amortizationSystem} ${tipo}${d.rateType === 'POS' && d.indexer ? ` · ${NOME_DO_INDEXADOR[d.indexer] ?? d.indexer}` : ''}`,
  ]
    .filter(Boolean)
    .join(' · ') + (d.renovacao ? ' — renovação' : '')
  const taxa =
    d.taxaPreMensal != null
      ? `${pct(d.taxaPreMensal)}% a.m.${d.rateType === 'POS' && d.indexer ? ` + ${NOME_DO_INDEXADOR[d.indexer] ?? d.indexer}` : ''}${d.cetMensal != null ? ` · CET ${pct(d.cetMensal)}%` : ''}`
      : '—'
  const celulas: Array<[string, string]> = [
    ['LIBERADO', d.liberado != null ? n2(d.liberado) : '—'],
    ['IOF FINANCIADO', d.iof != null ? n2(d.iof) : '—'],
    ['FINANCIADO', d.financiado != null ? n2(d.financiado) : provas.financiadoCalculado != null ? n2(provas.financiadoCalculado) : '—'],
    ['PARCELAS', `${n}${diaFixo}`],
    ['DE → ATÉ', n > 0 ? `${dataCurta(d.parcelas[0].dueDate)} → ${dataCurta(d.parcelas[n - 1].dueDate)}` : '—'],
    ['TAXA', taxa],
  ]

  return (
    <div data-testid="conferencia-do-contrato" className="rounded-[20px] border border-[var(--emp-line)] bg-[var(--emp-card)] text-[var(--emp-ink)] p-4 sm:p-5 shadow-sm max-w-[1020px]">
      <div className="flex items-center gap-2.5 flex-wrap mb-3.5">
        <span
          className="h-5 rounded-md px-2 inline-flex items-center text-[9.5px] font-extrabold text-white tracking-[.05em] uppercase"
          style={{ background: chipDoBanco(d.lender), boxShadow: '0 3px 10px rgba(46,107,224,.45)' }}
        >
          {d.lender}
        </span>
        <b className="text-base tracking-[-.01em]">{titulo}</b>
        {d.contractNumber && <span className="text-xs text-[var(--emp-ink3)] tabular-nums">{d.contractNumber}</span>}
        <span className="ml-auto text-[10.5px] font-extrabold rounded-full px-2.5 py-1 text-[var(--emp-ver)]" style={{ background: 'var(--emp-pdf-lido)' }}>
          LIDO DO PDF ✓
        </span>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5 mb-3 tabular-nums">
        {celulas.map(([rot, val]) => (
          <div key={rot} className="bg-[var(--emp-suave)] rounded-[13px] px-3 py-2.5">
            <div className="text-[9.5px] font-extrabold tracking-[.08em] text-[var(--emp-ink3)]">{rot}</div>
            <b className={rot === 'DE → ATÉ' || rot === 'TAXA' ? 'text-[14.5px]' : 'text-[15.5px]'}>{val}</b>
          </div>
        ))}
      </div>

      {avisos.map((a, i) => (
        <div key={i} className="mb-3">
          <div
            data-testid="aviso-do-contrato"
            className="flex gap-2.5 items-center rounded-xl px-3 py-2 text-[12.5px] font-bold"
            style={{ background: 'var(--emp-pdf-aviso)', color: 'var(--emp-pdf-aviso-ink)' }}
          >
            <span>{a.texto}</span>
            {a.info === 'pos' && (
              <button type="button" onClick={() => setInfo((v) => !v)} className="ml-auto shrink-0 font-extrabold" aria-label="o que é pós-fixado">
                ⓘ
              </button>
            )}
          </div>
          {a.info === 'pos' && info && (
            <div className="mt-1.5 rounded-xl border border-[var(--emp-line)] bg-[var(--emp-card)] px-3 py-2 text-xs text-[var(--emp-ink2)] space-y-1">
              <p>
                O banco corrige o saldo pelo indexador do período, então a parcela exata só se conhece no débito. O
                cronograma guarda a estimativa do contrato; quando o extrato chegar, a mesa casa o pagamento e declara a
                diferença como juros do contrato — nada se perde, nada se inventa.
              </p>
              {d.iof != null && d.iof > 0 && (
                <p>O IOF financiado ({n2(d.iof)}) é custo do contrato, diluído no custo do dinheiro — não vira despesa do mês.</p>
              )}
            </div>
          )}
        </div>
      ))}

      <div className="border border-[var(--emp-line)] rounded-[14px] overflow-hidden">
        <div className="grid grid-cols-[56px_1fr_120px] sm:grid-cols-[70px_1fr_160px] gap-2.5 px-3.5 py-2 text-[10px] font-extrabold tracking-[.09em] text-[var(--emp-ink3)] border-b border-[var(--emp-line)]">
          <span>Nº</span>
          <span>VENCIMENTO</span>
          <span className="text-right">PARCELA (R$)</span>
        </div>
        <div className="text-[13px] tabular-nums max-h-[264px] overflow-y-auto" data-testid="cronograma-do-contrato">
          {d.parcelas.map((p, i) => (
            <div
              key={p.number}
              className={`grid grid-cols-[56px_1fr_120px] sm:grid-cols-[70px_1fr_160px] gap-2.5 px-3.5 py-[7px] ${i < n - 1 ? 'border-b border-[var(--emp-pdf-neutro)]' : ''}`}
            >
              <span>{String(p.number).padStart(3, '0')}</span>
              <span>{dataBR(p.dueDate)}</span>
              <b className="text-right">{n2(p.payment)}</b>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 px-3.5 py-2 border-t border-[var(--emp-line)] text-[12.5px] font-extrabold tabular-nums">
          <span data-testid="soma-provada">
            soma das {n}: <b>{n2(provas.somaParcelas)}</b> ✓
          </span>
          {provas.financiadoFecha !== null && (
            <span className={provas.financiadoFecha ? '' : 'text-[var(--emp-pdf-falha)]'}>
              financiado = liberado + IOF {provas.financiadoFecha ? '✓' : '✗'}
            </span>
          )}
          {d.valorLiquidacao != null && (
            <span className="sm:ml-auto text-[var(--emp-ink3)] font-bold">
              liquidar hoje: {n2(d.valorLiquidacao)} — desconto de antecipação, não é parcela
            </span>
          )}
        </div>
      </div>

      {d.liberado != null && d.entrada !== undefined && (
        <div
          data-testid="faixa-da-liberacao"
          className="flex gap-2.5 items-center mt-3 rounded-xl px-3 py-2 text-[12.5px] font-bold tabular-nums"
          style={{ background: 'var(--emp-pdf-renov)', color: 'var(--emp-pdf-renov-ink)' }}
        >
          {d.entrada
            ? `⇄ liga na entrada ${d.entrada.conciliada ? 'já conciliada' : 'do extrato'}: ${n2(d.entrada.amount)} · ${dataBR(d.entrada.date.slice(0, 10)).slice(0, 5)}${d.renovacao ? ' (par da renovação) · contrato antigo do limite? a quitação vinculada é OFERECIDA — nunca sozinha' : ''}`
            : `⇄ nenhuma entrada de ${n2(d.liberado)} no extrato perto da liberação — liga depois pelo detalhe do contrato (nunca cria lançamento)`}
        </div>
      )}

      <div className="flex flex-wrap gap-2.5 mt-3.5">
        <button
          type="button"
          onClick={onSalvar}
          disabled={bloqueado}
          className="inline-flex items-center gap-2 text-[13px] font-extrabold rounded-[11px] px-[18px] py-2.5 text-[var(--emp-pdf-salvar-ink)] disabled:opacity-50 disabled:cursor-not-allowed"
          style={{ background: 'var(--emp-pdf-salvar)', boxShadow: '0 5px 16px rgba(16,185,129,.4)' }}
        >
          {salvando && <Loader2 className="h-4 w-4 animate-spin" />}✓ conferir e salvar o cronograma do contrato
        </button>
        <button
          type="button"
          onClick={onCorrigir}
          className="inline-flex text-[13px] font-bold rounded-[11px] px-4 py-2.5 bg-[var(--emp-pdf-neutro)] text-[var(--emp-ink2)]"
        >
          corrigir campo {corrigindo ? '⌃' : '⌄'}
        </button>
      </div>
    </div>
  )
}
