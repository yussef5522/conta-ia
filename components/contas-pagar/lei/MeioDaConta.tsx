'use client'

/**
 * ⭐⭐⭐ R159 — O MEIO DA CONTA na tela (lei `docs/cap-referencia-v1-7.html`, emenda v1.5).
 *
 *   · `ChipDoMeio` — o chip colorido (`.pm.*` da lei: boleto índigo · pix teal · dinheiro verde · cartão violeta ·
 *     sem meio âmbar ⚠). Paga no caixa = "dinheiro ✓" (FATO, derivado na leitura — não abre dropdown).
 *   · `MeioNaLinha` — a coluna PAGAMENTO da mesa: sem meio → "meio ⌄" âmbar (define inline); com meio → o chip,
 *     editável; fato → "dinheiro ✓".
 *   · `EscolhaDoMeio` — a pergunta nas portas de ENTRADA (avulsa, folha, revisão do import): 4 chips + vazio,
 *     sugestão marcada como SUGESTÃO, regra marcada como REGRA. Nunca inventa.
 *   · `FaixaComoVamosPagar` — COMO VAMOS PAGAR · AS N ABERTAS: sem meio + os 4 (zero é número, R152) + o fato.
 * ⛔ Cor só por token `--pm-*`/`--cap-*`; zero prosa (rótulo · número · porta).
 */
import type { ReactNode } from 'react'
import { Info } from '@/components/emprestimos/visual'
import { MEIOS, ROTULO_DO_MEIO, TOM_DO_MEIO, ehMeio, type Meio, type ComoVamosPagar, type FiltroDeMeio } from '@/lib/contas-pagar/meio'
import { Conta, fmt } from './MesaViva'

const COR: Record<string, { bg: string; ink: string }> = {
  bol: { bg: 'var(--pm-bol-bg)', ink: 'var(--pm-bol)' },
  pix: { bg: 'var(--pm-pix-bg)', ink: 'var(--pm-pix)' },
  din: { bg: 'var(--pm-din-bg)', ink: 'var(--pm-din)' },
  car: { bg: 'var(--pm-car-bg)', ink: 'var(--pm-car)' },
  sem: { bg: 'var(--pm-sem-bg)', ink: 'var(--pm-sem)' },
}
const pm = 'whitespace-nowrap rounded-full px-[9px] py-[3px] text-[9.5px] font-extrabold'
const corDo = (m: Meio | null) => COR[TOM_DO_MEIO[m ?? 'sem']]
const contas = (n: number) => `${n} ${n === 1 ? 'conta' : 'contas'}`
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

export function ChipDoMeio({ meio, fato, children }: { meio: Meio | null; fato?: boolean; children?: ReactNode }) {
  const c = corDo(meio)
  return (
    <span className={pm} style={{ background: c.bg, color: c.ink }} data-meio={meio ?? 'sem'} data-meio-fato={fato || undefined}>
      {children ?? (meio ? `${ROTULO_DO_MEIO[meio]}${fato ? ' ✓' : ''}` : 'sem meio ⚠')}
    </span>
  )
}

/** a coluna PAGAMENTO: o select nativo vestido de chip (acessível, teclado, e o servidor desenha o estado) */
export function MeioNaLinha({ meio, fato, onEscolher, testid }: { meio: Meio | null; fato: boolean; onEscolher: (m: Meio) => void; testid?: string }) {
  if (fato) return <ChipDoMeio meio="dinheiro" fato />
  const c = corDo(meio)
  return (
    <select aria-label="como vamos pagar" value={meio ?? ''} data-testid={testid} data-meio-na-linha={meio ?? 'sem'}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => { if (ehMeio(e.target.value)) onEscolher(e.target.value) }}
      className={`${pm} cap-act cursor-pointer appearance-none border-0 outline-none`} style={{ background: c.bg, color: c.ink }}>
      {!meio && <option value="">meio ⌄</option>}
      {MEIOS.map((m) => <option key={m} value={m}>{ROTULO_DO_MEIO[m]}{meio === m ? ' ⌄' : ''}</option>)}
    </select>
  )
}

/**
 * a pergunta da ENTRADA. `regra` = o meio que a regra do fornecedor vai pôr (nasce com rastro); `sugestao` = história
 * do fornecedor (marcada como sugestão). O valor é SEMPRE o do dono (o pai pré-posiciona a sugestão, o dono confirma).
 */
export function EscolhaDoMeio({ valor, onEscolher, sugestao, regra, testid = 'escolha-do-meio' }: {
  valor: Meio | null
  onEscolher: (m: Meio | null) => void
  sugestao?: { meio: Meio; vezes: number } | null
  regra?: Meio | null
  testid?: string
}) {
  return (
    <div className="flex flex-wrap items-center gap-[6px]" role="radiogroup" aria-label="como vamos pagar" data-testid={testid}>
      {MEIOS.map((m) => {
        const c = corDo(m)
        const on = valor === m
        return (
          <button key={m} type="button" role="radio" aria-checked={on} onClick={() => onEscolher(on ? null : m)} data-escolha={m}
            className={`${pm} cap-act`} style={{ background: on ? c.ink : c.bg, color: on ? 'var(--cap-card)' : c.ink, outline: on ? `2px solid ${c.ink}` : undefined }}>
            {ROTULO_DO_MEIO[m]}
          </button>
        )
      })}
      <button type="button" role="radio" aria-checked={valor === null} onClick={() => onEscolher(null)} data-escolha="vazio"
        className={`${pm} cap-act`} style={{ background: 'var(--pm-sem-bg)', color: 'var(--pm-sem)', outline: valor === null ? '2px solid var(--pm-sem)' : undefined }}>
        {regra && valor === null ? `pela regra · ${ROTULO_DO_MEIO[regra]}` : 'sem meio'}
      </button>
      {sugestao && valor === sugestao.meio && (
        <span className="text-[10px] font-bold" style={{ color: 'var(--cap-ink3)' }} data-sugestao-de-meio={sugestao.meio}>sugestão · visto {sugestao.vezes}×</span>
      )}
    </div>
  )
}

/** ⭐ R159③ — a faixa COMO VAMOS PAGAR · AS N ABERTAS (logo depois do QUANDO VENCE) */
export function FaixaComoVamosPagar({ dados, ativo, onDefinir, onMeio }: {
  dados: ComoVamosPagar
  ativo: FiltroDeMeio | null
  /** "definir →" — abre o VARRER nas sem meio */
  onDefinir: () => void
  /** clique numa caixa = filtro da mesa por meio */
  onMeio: (m: FiltroDeMeio) => void
}) {
  const sem = dados.caixas.find((c) => c.id === 'sem')!
  const mes = MES[Number(dados.pagasNoCaixa.mes.slice(5, 7)) - 1] ?? ''
  return (
    <section className="cap-vivo rounded-[18px] px-[18px] py-4" style={{ background: 'var(--cap-card)', boxShadow: 'var(--cap-sh)' }} id="como-vamos-pagar" data-como-vamos-pagar>
      <div className="flex flex-wrap items-center gap-[10px]">
        <span className="text-[10px] font-extrabold tracking-[.08em]" style={{ color: 'var(--cap-ink3)' }}>COMO VAMOS PAGAR · AS {dados.total.n} ABERTAS</span>
        <Info titulo="Como vamos pagar"><p>O meio de cada conta em aberto: boleto, pix, dinheiro ou cartão. Clique numa caixa para filtrar a mesa.</p><p>Conta paga no caixa é dinheiro: isso vem do pagamento, não precisa definir.</p></Info>
        <span className="flex-1" />
        <span className="inline-flex items-center gap-[5px] rounded-full px-[10px] py-[3px] text-[10.5px] font-extrabold tabular-nums" style={{ background: 'var(--pm-fato-bg)', color: 'var(--pm-fato)' }} data-pagas-no-caixa>
          <i className="inline-block h-2 w-2 rounded-[2px]" style={{ background: 'var(--pm-fato-ponto)' }} />
          pagas no caixa {mes} = dinheiro ✓ · {dados.pagasNoCaixa.n} · <Conta v={dados.pagasNoCaixa.v} como="fmt" i={6} />
        </span>
      </div>
      <div className="mt-[11px] grid grid-cols-2 gap-[10px] md:grid-cols-[1.5fr_1fr_1fr_1fr_1fr]">
        <button type="button" onClick={onDefinir} className="cap-vivo col-span-2 rounded-[13px] px-[13px] py-[10px] text-left md:col-span-1"
          style={{ background: sem.n ? 'var(--pm-sem-box)' : 'var(--cap-card)', border: `1px solid ${sem.n ? 'var(--pm-sem-box-borda)' : 'var(--pm-box-borda)'}`, outline: ativo === 'sem' ? '2px solid var(--cap-ind)' : undefined }}
          data-caixa-do-meio="sem" data-testid="meio-definir">
          <ChipDoMeio meio={null}>{sem.n ? 'sem meio ⚠' : 'sem meio ✓'}</ChipDoMeio>
          <div className="mt-[2px] text-[17px] font-extrabold tabular-nums" style={{ color: sem.n ? 'var(--pm-sem)' : 'var(--cap-ink)' }}>{sem.n ? <Conta v={sem.v} como="fmt" i={7} /> : 'R$ 0,00'}</div>
          <div className="text-[10.5px] font-bold" style={{ color: 'var(--cap-ink3)' }}>{contas(sem.n)}{sem.n ? <> · <span className="font-extrabold">definir →</span></> : null}</div>
        </button>
        {dados.caixas.filter((c) => c.id !== 'sem').map((c, i) => (
          <button key={c.id} type="button" onClick={() => onMeio(c.id)} className="cap-vivo rounded-[13px] px-[13px] py-[10px] text-left"
            style={{ background: 'var(--cap-card)', border: '1px solid var(--pm-box-borda)', outline: ativo === c.id ? '2px solid var(--cap-ind)' : undefined }}
            data-caixa-do-meio={c.id} aria-pressed={ativo === c.id}>
            <ChipDoMeio meio={c.id as Meio}>{ROTULO_DO_MEIO[c.id as Meio]}</ChipDoMeio>
            <div className="mt-[2px] text-[17px] font-extrabold tabular-nums" style={{ color: 'var(--cap-ink)' }}><Conta v={c.v} i={8 + i} /></div>
            <div className="text-[10.5px] font-bold" style={{ color: 'var(--cap-ink3)' }}>{contas(c.n)}</div>
          </button>
        ))}
      </div>
      {/* a Σ fecha por construção (montarComoVamosPagar); a trava fala só se não fechar */}
      {Math.abs(dados.caixas.reduce((s, c) => s + c.v, 0) - dados.total.v) >= 0.02 && (
        <div className="mt-2 text-[10.5px] font-semibold" style={{ color: 'var(--cap-ros)' }} data-meio-nao-fecha>⛔ a Σ dos meios não fecha com {fmt(dados.total.v)} — me avise</div>
      )}
    </section>
  )
}
