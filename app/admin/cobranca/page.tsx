// ⭐⭐ SALA 5 — A CENTRAL DE COBRANÇA (Sprint Admin v2, 08/12/2026; lei docs/admin-referencia-v5.html v2, R138).
// Os 7 órgãos, todos do banco real (decisão do dono: nada de amostra em prod). A régua e o rastro de cobrança ficam embaixo.
import { prisma } from '@/lib/db'
import { exigirOwnerNaPagina } from '@/lib/admin/guarda'
import { lerCentral } from '@/lib/cobranca/central'
import { lerReguaVigente } from '@/lib/cobranca/regua-do-dono'
import { LEMBRETES } from '@/lib/cobranca/regua'
import { Cockpit, diaHora, s, Info } from '../_salas/ui'
import { CentralDeCobranca } from './central'

export const dynamic = 'force-dynamic'

export default async function CobrancaPage({ searchParams }: { searchParams: Promise<{ empresa?: string }> }) {
  const dono = await exigirOwnerNaPagina()
  if (!dono) return <p style={{ padding: 40 }}>403 — só o OWNER do painel vê as salas. (Esta tentativa ficou no rastro.)</p>
  const sp = await searchParams
  const empresa = typeof sp.empresa === 'string' && sp.empresa ? sp.empresa : null
  const agora = new Date()
  const [central, regua] = await Promise.all([lerCentral(prisma, agora), lerReguaVigente(prisma, agora)])
  const retry = regua.diasRetry.map((d) => `D+${d}`).join(' · ')
  const lembretes = LEMBRETES.map((d) => (d === 0 ? 'D0' : d < 0 ? `D−${-d}` : `D+${d}`)).join(' · ')
  const marcos = central.linhas
    .flatMap((f) => f.fita.map((e) => ({ ...e, empresa: f.empresa })))
    .sort((a, b) => b.em.getTime() - a.em.getTime())
    .slice(0, 12)
  return (
    <Cockpit ativa="Cobrança" dono={dono.name}>
      <div className={s.secl}>Sala 5 — A central de cobrança</div>
      <div className={s.card}>
        <CentralDeCobranca central={JSON.parse(JSON.stringify(central))} empresaInicial={empresa} />
      </div>
      <div className={s.duo}>
        <div className={s.card}>
          <div className={s.kl}>A RÉGUA DA FATURA <Info regua="A fatura nasce UMA vez por empresa+ciclo, no dia do cliente: AGENDADA → EMITIDA → cobra o cartão guardado → PAGA. Recusa passageira: retry na MESMA fatura e, sem pagar, suspensão suave (só-leitura, dado intocado). Recusa definitiva: sem retry, pede cartão novo na hora. Estorno (webhook): a fatura reabre e a régua volta a correr. Sem cartão: lembretes no sininho. Abaixo de R$ 5: cortesia automática carimbada." /></div>
          <div className={s.trilho}>
            <span className={`${s.est} ${s.eA}`}>retry {retry}</span>
            <span className={`${s.est} ${s.eR}`}>suspensão D+{regua.diaSuspensao}</span>
            <span className={`${s.est} ${s.eI}`}>lembrete {lembretes}</span>
            <span className={`${s.est} ${s.eG}`}>&lt; R$ 5 → cortesia</span>
          </div>
          <div className={`${s.rnote} ${s.num}`}><a className={s.lnk} href="/admin/catalogo#regua">editar no Catálogo →</a></div>
        </div>
        <div className={s.card}>
          <div className={s.kl}>RASTRO DA COBRANÇA</div>
          {marcos.length === 0 && <div className={s.rnote}>nenhum marco ainda</div>}
          {marcos.map((m, i) => (
            <div key={i} className={`${s.rl} ${s.num}`}>
              <span className={s.rd}>{diaHora(m.em)}</span><b>{m.tipo}{m.marco && !m.marco.includes(':') ? ` ${m.marco}` : ''}</b> · {m.empresa} · {m.origem}
            </div>
          ))}
        </div>
      </div>
    </Cockpit>
  )
}
