// ⭐⭐ SALA 8 — CUPONS (Sprint Admin v3, 08/12/2026; lei docs/admin-referencia-v4.html v3, R141).
// A sala nova dos cupons: tudo da tela velha (/admin/cupons, viva até o mini de quinta) + duração · plano ·
// editar · expirado calculado · confirmação inline. O EFEITO de cada resgate aparece no detalhe.
import { prisma } from '@/lib/db'
import { exigirOwnerNaPagina } from '@/lib/admin/guarda'
import { lerSalaDeCupons } from '@/lib/coupons/sala'
import { Cockpit, s } from '../_salas/ui'
import { SalaCupons } from './sala-cupons'

export const dynamic = 'force-dynamic'

export default async function SalaDeCuponsPage({ searchParams }: { searchParams: Promise<{ cupom?: string }> }) {
  const dono = await exigirOwnerNaPagina()
  if (!dono) return <p style={{ padding: 40 }}>403 — só o OWNER do painel vê as salas. (Esta tentativa ficou no rastro.)</p>
  const sala = await lerSalaDeCupons(prisma)
  const { cupom } = await searchParams
  const aberto = cupom ? sala.cupons.find((c) => c.code === cupom.toUpperCase())?.id ?? null : null
  return (
    <Cockpit ativa="Cupons" dono={dono.name}>
      <div className={s.secl}>Sala 8 — Cupons</div>
      <div className={s.card} id="s8">
        <SalaCupons sala={sala} inicial={{ aberto }} />
      </div>
    </Cockpit>
  )
}
