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
import { MEIOS, ROTULO_DO_MEIO, TOM_DO_MEIO, ehMeio, type Meio } from '@/lib/contas-pagar/meio'

const COR: Record<string, { bg: string; ink: string }> = {
  bol: { bg: 'var(--pm-bol-bg)', ink: 'var(--pm-bol)' },
  pix: { bg: 'var(--pm-pix-bg)', ink: 'var(--pm-pix)' },
  din: { bg: 'var(--pm-din-bg)', ink: 'var(--pm-din)' },
  car: { bg: 'var(--pm-car-bg)', ink: 'var(--pm-car)' },
  sem: { bg: 'var(--pm-sem-bg)', ink: 'var(--pm-sem)' },
}
const pm = 'whitespace-nowrap rounded-full px-[9px] py-[3px] text-[9.5px] font-extrabold'
const corDo = (m: Meio | null) => COR[TOM_DO_MEIO[m ?? 'sem']]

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
// ⭐ (16/12, v2) a faixa COMO VAMOS PAGAR mudou de casa: é a zona 3 do painel (`components/contas-pagar/v2/Painel.tsx`).
