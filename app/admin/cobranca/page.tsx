// ⭐⭐ SALA 5 — COBRANÇA (Sprint Admin 3, 07/12/2026; lei docs/admin-referencia.html R106 · R109 · R110).
// A régua da fatura (nasce UMA vez por empresa+ciclo) e, por fatura, cada marco registrado.
import { prisma } from '@/lib/db'
import { exigirOwnerNaPagina } from '@/lib/admin/guarda'
import { lerSalaDaCobranca } from '@/lib/cobranca/sala'
import { DIAS_DO_RETRY, LEMBRETES, DIAS_ATE_SUSPENDER } from '@/lib/cobranca/regua'
import { Cockpit, Info, brl, diaHora, s } from '../_salas/ui'
import { FaturasDaSala } from './faturas'

export const dynamic = 'force-dynamic'

export default async function CobrancaPage({ searchParams }: { searchParams: Promise<{ empresa?: string }> }) {
  const dono = await exigirOwnerNaPagina()
  if (!dono) return <p style={{ padding: 40 }}>403 — só o OWNER do painel vê as salas. (Esta tentativa ficou no rastro.)</p>
  const sp = await searchParams
  const empresa = typeof sp.empresa === 'string' && sp.empresa ? sp.empresa : null
  const sala = await lerSalaDaCobranca(prisma, new Date(), { companyId: empresa })
  const n = (k: string) => sala.porStatus[k] ?? 0
  const marcos = sala.faturas
    .flatMap((f) => f.eventos.map((e) => ({ ...e, empresa: f.empresa })))
    .sort((a, b) => b.em.getTime() - a.em.getTime())
    .slice(0, 12)
  const retry = DIAS_DO_RETRY.map((d) => `D+${d}`).join(' · ')
  const lembretes = LEMBRETES.map((d) => (d === 0 ? 'D0' : d < 0 ? `D−${-d}` : `D+${d}`)).join(' · ')
  return (
    <Cockpit ativa="Cobrança" dono={dono.name}>
      <div className={s.secl}>Sala 5 — Cobrança{empresa ? ' · uma empresa' : ''}</div>
      <div className={`${s.kpis} ${s.num}`}>
        <div className={s.kpi} data-testid="kpi-aberto">
          <div className={s.kl}>EM ABERTO <Info regua="Σ das faturas EMITIDA/FALHOU/VENCIDA na lista abaixo (até 200, mais novas primeiro)." /></div>
          <div className={s.kv}>{brl(sala.emAberto.valor)}</div>
          <div className={s.ks}>{sala.emAberto.quantas} fatura(s)</div>
        </div>
        <div className={s.kpi}>
          <div className={s.kl}>PAGAS <Info regua="Faturas PAGA (qualquer origem carimbada) + CORTESIA (meses grátis / 100% de desconto, valor zero)." /></div>
          <div className={s.kv}>{n('PAGA')}</div>
          <div className={s.ks}>{n('CORTESIA')} cortesia(s)</div>
        </div>
        <div className={s.kpi}>
          <div className={s.kl}>FALHOU · VENCIDA <Info regua={`Cartão que falhou (retry ${retry} na MESMA fatura) e Pix/boleto que passou do dia.`} /></div>
          <div className={s.kv}>{n('FALHOU') + n('VENCIDA')}</div>
          <div className={s.ks}>{n('AGENDADA')} agendada(s) esperando o gateway</div>
        </div>
        <div className={s.kpi}>
          <div className={s.kl}>SUSPENSAS PELA RÉGUA <Info regua={`Empresas em só-leitura por fatura vencida há ${DIAS_ATE_SUSPENDER} dias. Voltam sozinhas quando o pagamento cai. Suspensão manual não conta aqui.`} /></div>
          <div className={s.kv}>{sala.suspensasPelaRegua}</div>
        </div>
      </div>

      <div className={s.duo}>
        <div className={s.card}>
          <div className={s.kl}>A RÉGUA DA FATURA — nasce UMA vez, por empresa+ciclo</div>
          <div className={s.trilho}>
            <span className={`${s.est} ${s.eG}`}>AGENDADA</span><span className={s.seta}>→</span>
            <span className={`${s.est} ${s.eI}`}>EMITIDA · idempotente</span><span className={s.seta}>→</span>
            <span className={`${s.est} ${s.eV}`}>PAGA ✓</span>
          </div>
          <div className={s.trilho} style={{ marginTop: 8 }}>
            <span className={`${s.est} ${s.eA}`}>FALHOU</span><span className={s.seta}>→</span>
            <span className={`${s.est} ${s.eA}`}>RETRY MESMA FATURA · {retry}</span><span className={s.seta}>→</span>
            <span className={`${s.est} ${s.eR}`}>D+{DIAS_ATE_SUSPENDER}: SUSPENSÃO SUAVE — só-leitura, dado intocado</span>
          </div>
          <div className={`${s.rnote} ${s.num}`}>
            <b>cartão:</b> cobra no dia · retry {retry}<br />
            <b>Pix / boleto:</b> lembrete {lembretes} no sininho · sem retry<br />
            <b>pagou:</b> reativa sozinho
          </div>
        </div>
        <div className={s.card}>
          <div className={s.kl}>RASTRO DA COBRANÇA — cada marco, na fatura</div>
          {marcos.length === 0 && <div className={s.rnote}>nenhum marco ainda</div>}
          {marcos.map((m, i) => (
            <div key={i} className={`${s.rl} ${s.num}`}>
              <span className={s.rd}>{diaHora(m.em)}</span><b>{m.tipo}{m.marco ? ` ${m.marco}` : ''}</b> · {m.empresa} · {m.origem}
            </div>
          ))}
        </div>
      </div>
      <div className={s.card}>
        <div className={s.kl}>FATURAS {empresa && <a className={s.lnk} href="/admin/cobranca">· todas</a>}</div>
        <FaturasDaSala faturas={JSON.parse(JSON.stringify(sala.faturas))} />
      </div>
    </Cockpit>
  )
}
