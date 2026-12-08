// ⭐⭐ SALA 5 — A CENTRAL DE COBRANÇA (Sprint Admin v2, 08/12/2026; lei docs/admin-referencia.html v2, R138).
// Os 7 órgãos, todos do banco real (decisão do dono: nada de amostra em prod). A régua e o rastro de cobrança ficam embaixo.
import { prisma } from '@/lib/db'
import { exigirOwnerNaPagina } from '@/lib/admin/guarda'
import { lerCentral } from '@/lib/cobranca/central'
import { lerReguaVigente } from '@/lib/cobranca/regua-do-dono'
import { LEMBRETES } from '@/lib/cobranca/regua'
import { Cockpit, diaHora, s } from '../_salas/ui'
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
          <div className={s.kl}>A RÉGUA DA FATURA — nasce UMA vez, por empresa+ciclo, no DIA do cliente</div>
          <div className={s.trilho}>
            <span className={`${s.est} ${s.eG}`}>AGENDADA</span><span className={s.seta}>→</span>
            <span className={`${s.est} ${s.eI}`}>EMITIDA · idempotente</span><span className={s.seta}>→</span>
            <span className={`${s.est} ${s.eI}`}>COBRA O CARTÃO GUARDADO</span><span className={s.seta}>→</span>
            <span className={`${s.est} ${s.eV}`}>PAGA ✓</span>
          </div>
          <div className={s.trilho} style={{ marginTop: 8 }}>
            <span className={`${s.est} ${s.eA}`}>FALHOU · passageira</span><span className={s.seta}>→</span>
            <span className={`${s.est} ${s.eA}`}>RETRY MESMA FATURA · {retry}</span><span className={s.seta}>→</span>
            <span className={`${s.est} ${s.eR}`}>D+{regua.diaSuspensao}: SUSPENSÃO SUAVE — só-leitura, dado intocado</span>
          </div>
          <div className={s.trilho} style={{ marginTop: 8 }}>
            <span className={`${s.est} ${s.eR}`}>FALHOU · DEFINITIVA</span><span className={s.seta}>→</span>
            <span className={`${s.est} ${s.eR}`}>SEM RETRY — pedir cartão novo NA HORA</span>
          </div>
          <div className={s.trilho} style={{ marginTop: 8 }}>
            <span className={`${s.est} ${s.eV}`}>PAGA</span><span className={s.seta}>→</span>
            <span className={`${s.est} ${s.eR}`}>ESTORNADA (webhook)</span><span className={s.seta}>→</span>
            <span className={`${s.est} ${s.eA}`}>fatura REABRE · régua volta a correr</span>
          </div>
          <div className={`${s.rnote} ${s.num}`}>
            <b>sem cartão:</b> lembrete {lembretes} no sininho<br />
            <b>régua:</b> {retry} · suspensão D+{regua.diaSuspensao} — <a className={s.lnk} href="/admin/catalogo#regua">editar no Catálogo</a><br />
            <b>abaixo de R$ 5:</b> cortesia automática carimbada
          </div>
        </div>
        <div className={s.card}>
          <div className={s.kl}>RASTRO DA COBRANÇA — cada marco, na fatura</div>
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
