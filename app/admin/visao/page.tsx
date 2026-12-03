// ⭐⭐ SALA 1 — VISÃO (Sprint Admin 2, 02/12/2026; lei docs/admin-referencia.html, pino P1).
// Os números verdadeiros, calculados do banco a cada abertura (`lerVisao`), cada um com o ⓘ da régua.
// ⚠️ O aviso "⚠ webhook mudo" da lei MORREU por decisão do dono (02/12): o webhook está vivo — no lugar,
// o CONTADOR REAL de eventos recebidos.
import { prisma } from '@/lib/db'
import { exigirOwnerNaPagina } from '@/lib/admin/guarda'
import { lerVisao } from '@/lib/admin/salas'
import { Cockpit, Info, brl, diaHora, s } from '../_salas/ui'
import { SaudeDoAsaas } from '../_salas/saude'
import Link from 'next/link'

export const dynamic = 'force-dynamic'

export default async function VisaoPage() {
  const dono = await exigirOwnerNaPagina()
  if (!dono) return <p style={{ padding: 40 }}>403 — só o OWNER do painel vê as salas. (Tentativa registrada no rastro.)</p>
  const v = await lerVisao(prisma)
  const st = v.webhook.porStatus
  return (
    <Cockpit ativa="Visão" dono={dono.name}>
      <div className={s.secl}>Sala 1 — Visão · ao vivo do banco</div>
      <div className={`${s.kpis} ${s.num}`}>
        <div className={`${s.kpi} ${s.mrr}`} data-testid="kpi-mrr">
          <div className={s.kl}>MRR — RECEITA RECORRENTE <Info regua={v.mrr.regua} /></div>
          <div className={s.kv}>{brl(v.mrr.valor)}</div>
          <div className={s.ks}>
            {v.pagantes.valor} pagante(s) · {v.cortesias.valor} cortesia(s) · {v.trialsVencidos.valor} trial(s) vencido(s)
            {v.pagantesSemPreco.valor > 0 && <span className={s.warn}> · {v.pagantesSemPreco.valor} pagante(s) SEM preço guardado (fora do MRR)</span>}
          </div>
        </div>
        <div className={`${s.kpi} ${s.emp}`} data-testid="kpi-empresas">
          <div className={s.kl}>EMPRESAS <Info regua={v.empresas.regua} /></div>
          <div className={s.kv}>{v.empresas.valor}</div>
          <div className={s.ks}>{v.ativas30d.valor} ativa(s) em 30d · {v.paradas.valor} parada(s) · {v.orfas.valor} órfã(s)</div>
        </div>
        <div className={`${s.kpi} ${s.ina}`} data-testid="kpi-inadimplencia">
          <div className={s.kl}>INADIMPLÊNCIA <Info regua={v.inadimplencia.regua} /></div>
          <div className={s.kv}>{brl(v.inadimplencia.valor)}</div>
          <div className={s.ks}>{v.inadimplentes.valor} assinatura(s) PAST_DUE</div>
        </div>
        <div className={`${s.kpi} ${s.chu}`} data-testid="kpi-churn">
          <div className={s.kl}>CHURN 30D <Info regua={v.churn.regua} /></div>
          <div className={s.kv}>{v.churn.valor === null ? '—' : `${v.churn.valor.toLocaleString('pt-BR')}%`}</div>
          <div className={s.ks}>{v.churn.valor === null ? 'nasce com o 1º pagante' : ''} · cancelamentos em 30d: {v.cancelados30d.valor}</div>
        </div>
      </div>

      <div className={`${s.kpis2} ${s.num}`}>
        {[
          ['PAGANTES', v.pagantes],
          ['CORTESIAS', v.cortesias],
          ['TRIALS VIVOS', v.trialsVivos],
          ['TRIALS VENCIDOS', v.trialsVencidos],
          ['SEM DONA', v.semDona],
        ].map(([rot, n]) => {
          const x = n as typeof v.pagantes
          return (
            <div key={rot as string} className={s.kpi} data-testid={`kpi-${(rot as string).toLowerCase().replace(/ /g, '-')}`}>
              <div className={s.kl}>{rot as string} <Info regua={x.regua} /></div>
              <div className={s.kv}>{x.valor}</div>
              {rot === 'SEM DONA' && x.valor > 0 && <div className={s.ks}><Link className={s.lnk} href="/admin/empresas#sem-dona">ligar ou excluir →</Link></div>}
            </div>
          )
        })}
      </div>

      <div className={s.secl} id="saude">Saúde — cobrança e gateway</div>
      <div className={s.card}>
        <div className={s.kl}>WEBHOOK DO ASAAS — EVENTOS RECEBIDOS <Info regua={v.webhook.regua} /></div>
        <div className={`${s.kv} ${s.num}`} data-testid="webhook-eventos">{v.webhook.valor}</div>
        <div className={s.ks}>
          {Object.keys(st).length === 0 ? 'nenhum evento ainda' : Object.entries(st).map(([k, n]) => `${n} ${k}`).join(' · ')}
          {v.webhook.ultimoEm && <> · último em {diaHora(v.webhook.ultimoEm)}</>}
        </div>
        <div style={{ marginTop: 12 }}><SaudeDoAsaas /></div>
      </div>
    </Cockpit>
  )
}
