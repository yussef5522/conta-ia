// ⭐ R136 — O CLIENTE SABE NA HORA (Sprint Admin v2, 08/12/2026; lei SALA 7). O banner é o ESTADO da fatura:
// falhou e não pagou → aparece; pagou → some sozinho (ninguém precisa "apagar" o aviso). Porta a 1 clique.
import Link from 'next/link'
import s from './cliente.module.css'
import type { CobrancaDoCliente } from '@/lib/cobranca/cliente'

export function BannerDaCobranca({ c }: { c: CobrancaDoCliente }) {
  const f = c.fatura
  const falha = f && f.forma === 'CREDIT_CARD' && f.falhou
  const semCartaoValido = f && f.forma === 'CREDIT_CARD' && c.cartao?.invalido
  return (
    <div className={s.raiz}>
      {(falha || semCartaoValido) && (
        <div className={s.bannerF} role="alert" data-testid="banner-falha">
          ⚠ O pagamento de {f!.mes} falhou — {f!.motivo ?? 'cartão recusado'}
          {c.podeAgir && <Link href="/assinatura/cartao">atualizar cartão →</Link>}
        </div>
      )}
      {c.vencido && c.cartao && (
        <div className={s.bannerF} role="alert" data-testid="banner-vencido">
          ⚠ Teu cartão ·••• {c.cartao.ultimos4 ?? '????'} venceu em {c.cartao.validade} — a próxima cobrança não passa nele
          {c.podeAgir && <Link href="/assinatura/cartao">atualizar cartão →</Link>}
        </div>
      )}
      {c.vencendo && c.cartao && (
        <div className={s.bannerV} data-testid="banner-validade">
          Teu cartão ·••• {c.cartao.ultimos4 ?? '????'} vence em {c.cartao.validade} — troca antes da próxima cobrança
          {c.podeAgir && <Link href="/assinatura/cartao">atualizar ⌄</Link>}
        </div>
      )}
    </div>
  )
}
