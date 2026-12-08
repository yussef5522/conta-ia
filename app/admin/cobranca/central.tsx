'use client'
// ⭐⭐ R138 — a central (cliente): o placar FILTRA a lista, a busca afina, a linha abre a FITA com os controles.
// Todo controle passa por rota do admin (OWNER + carimbo + rastro). Zero confirm(): painel inline com motivo.
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import s from '../_salas/salas.module.css'
import { brl, dia, diaHora, NOME_DO_PLANO, Info } from '../_salas/ui'
import { postar } from '../_salas/post'
import type { Central, Chip, LinhaDaCentral } from '@/lib/cobranca/central'

const TOM: Record<string, string> = { ver: s.bPg, amb: s.bRt, ros: s.bSu, ind: s.bAb, gry: s.bCt, rox: s.bRx }
const FORMA: Record<string, string> = { PIX: 'Pix', BOLETO: 'boleto', CREDIT_CARD: 'cartão' }
const k = (v: number) => (v >= 1000 ? v.toLocaleString('pt-BR', { maximumFractionDigits: 0 }) : v.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }))
const ROTULO: Record<string, string> = {
  EMITIDA: 'emitida', REEMITIDA: 'reemitida (depois do estorno)', FALHOU: 'tentativa recusada', RETRY_TENTADO: 'retry recusado',
  RETRY_AGENDADO: 'retry agendado', LEMBRETE: 'lembrete no sininho', VENCEU: 'venceu', SUSPENSA: 'empresa suspensa (só-leitura)',
  PAGA: 'paga', REATIVADA: 'empresa reativada', CORTESIA: 'cortesia', PAGO_REPETIDO: 'aviso repetido do pagamento (nada mudou)',
  ESTORNADA: 'ESTORNADA — fatura reaberta', RECUSA_DEFINITIVA: 'recusa DEFINITIVA — sem retry', CARTAO_INVALIDO: 'cartão guardado inválido → lembrete',
  AVISO: 'aviso ao cliente', RETRY_PAUSADO: '‖ retry pausado', RETRY_RETOMADO: '▶ retry retomado', COBRAR_AGORA: 'cobrar agora', PIX_GERADO: 'cliente gerou o Pix',
}

export function CentralDeCobranca({ central, empresaInicial }: { central: Central; empresaInicial: string | null }) {
  const router = useRouter()
  const [chip, setChip] = useState<Chip | null>(null)
  const [busca, setBusca] = useState('')
  const [aberta, setAberta] = useState<string | null>(null)
  const [painel, setPainel] = useState<{ id: string; tipo: 'PAGAR' | 'PAUSAR' } | null>(null)
  const [motivo, setMotivo] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [msg, setMsg] = useState<{ id: string; ok: boolean; t: string } | null>(null)
  const p = central.placar

  const linhas = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return central.linhas.filter((l) =>
      (!empresaInicial || l.companyId === empresaInicial) && (!chip || l.chips.includes(chip)) &&
      (!q || l.empresa.toLowerCase().includes(q) || l.estado.texto.toLowerCase().includes(q) || brl(l.valor).includes(q) || String(l.valor).includes(q.replace(',', '.'))))
  }, [central.linhas, chip, busca, empresaInicial])

  async function agir(l: LinhaDaCentral, acao: 'PAUSAR' | 'RETOMAR' | 'COBRAR_AGORA' | 'LEMBRAR' | 'PAGAR') {
    setOcupado(true); setMsg(null)
    const r = acao === 'PAGAR'
      ? await postar<{ reativou?: boolean }>(`/api/admin/salas/faturas/${l.id}/pagar`, { motivo })
      : await postar<{ desfecho?: string }>(`/api/admin/salas/faturas/${l.id}/controle`, { acao, motivo: motivo.trim() || null })
    setOcupado(false)
    if (!r.ok) { setMsg({ id: l.id, ok: false, t: r.erro }); return }
    setPainel(null); setMotivo('')
    const d = (r.dados as { desfecho?: string; reativou?: boolean })
    setMsg({ id: l.id, ok: true, t: `✓ ${acao.toLowerCase().replace('_', ' ')}${d.desfecho ? ` · ${d.desfecho.toLowerCase()}` : ''}${d.reativou ? ' · empresa reativada' : ''}` })
    router.refresh()
  }

  const pc = (c: Chip, rotulo: string, v: string, sub: string, tom: string) => (
    <button type="button" className={`${s.pc} ${tom} ${chip === c ? s.on : ''}`} onClick={() => setChip(chip === c ? null : c)} data-chip={c}>
      <div className={s.l}>{rotulo}</div><div className={s.v}>{v}</div><div className={s.s}>{sub}</div>
    </button>
  )
  const maxBar = Math.max(1, ...central.recebidoPorMes.map((m) => m.valor))
  const maxMot = Math.max(1, ...central.porQueFalha.map((m) => m.n))

  return (
    <>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
        <div className={s.kl}>O PLACAR <Info regua="Cada número filtra a lista. Na lista, o maior dinheiro em risco vem primeiro." /></div>
      </div>
      <div className={`${s.placar} ${s.num}`} data-testid="placar">
        {pc('receber', `A RECEBER · ${central.mes.toUpperCase()}`, brl(p.receber.valor), `${p.receber.n} fatura(s)`, s.pcInd)}
        {pc('pagas', 'PAGAS', String(p.pagas.n), brl(p.pagas.valor), s.pcVer)}
        {pc('retry', 'EM RETRY', String(p.retry.n), `${brl(p.retry.valor)} em risco`, s.pcAmb)}
        {pc('suspensas', 'SUSPENSAS', String(p.suspensas.n), brl(p.suspensas.valor), s.pcRos)}
        {pc('recuperadas', 'RECUPERADAS', String(p.recuperadas.n), 'pagaram após falhar', s.pcInd)}
        <div className={s.pc} style={{ cursor: 'default' }} data-testid="taxa">
          <div className={s.l}>RECUPERAÇÃO <Info regua="recuperadas ÷ (recuperadas + em retry + suspensas) do mês" /></div>
          <div className={s.v}>{p.taxa.pct === null ? '—' : `${p.taxa.pct}%`}</div>
          <div className={s.s}>{p.taxa.recuperadas} de {p.taxa.falhas} falha(s) do mês</div>
        </div>
      </div>

      <div className={s.c2}>
        <div className={`${s.box} ${s.num}`}>
          <div className={s.bl}>RECEBIDO POR MÊS</div>
          <div className={s.bars} data-testid="barras">
            {central.recebidoPorMes.map((m) => (
              <div key={m.mes} className={`${s.b} ${m.mes.endsWith('·') ? s.atual : ''}`} style={{ height: `${Math.max(3, (m.valor / maxBar) * 100)}%` }}>
                <i>{k(m.valor)}</i><u>{m.mes}</u>
              </div>
            ))}
          </div>
        </div>
        <div className={`${s.box} ${s.num}`}>
          <div className={s.bl}>POR QUE FALHA · {central.mes.toUpperCase()} — e em qual tentativa o dinheiro volta</div>
          <div className={s.mot}>
            {central.porQueFalha.length === 0 && <div className={s.s}>nenhuma recusa no mês</div>}
            {central.porQueFalha.map((m) => (
              <div key={m.chave} className={s.m}>
                <span className={s.ml}>{m.rotulo}{m.tipo === 'DEFINITIVA' ? ' — definitiva' : ''}</span>
                <span className={s.tr}><i className={m.tipo === 'DEFINITIVA' ? s.df : undefined} style={{ width: `${(m.n / maxMot) * 100}%` }} /></span><b>{m.n}</b>
              </div>
            ))}
          </div>
          <div className={s.tent}>{central.sucessoPorTentativa.map((t) => <span key={t.tentativa}>{t.tentativa}ª retry<b>{t.n}</b></span>)}</div>
          {central.foraDoMapa.length > 0 && <div className={s.rnote}>fora do mapa: {central.foraDoMapa.join(' · ')}</div>}
        </div>
        <div className={`${s.box} ${s.num} ${s.prox}`}>
          <div className={s.bl}>PRÓXIMOS 7 DIAS</div>
          {central.proximos7.dias.length === 0 && <div className={s.pl2}>ninguém vence nos próximos 7 dias</div>}
          {central.proximos7.dias.map((d, i) => (
            <div key={i} className={s.pl2}><span className={s.d}>{d.rotulo}</span>{d.empresa}{d.prevista && <span className={s.chip}>~ prevista</span>}<b>{brl(d.valor)}</b></div>
          ))}
          <div className={s.pl2}><span className={s.d}>total</span>{central.proximos7.n} fatura(s)<b>{brl(central.proximos7.total)}</b></div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' }}>
        <div className={s.kl}>AS FATURAS{chip ? ` · filtro: ${chip}` : ''}{empresaInicial ? ' · uma empresa' : ''} <Info regua="Clicar na linha abre a fita da fatura, tentativa a tentativa." /></div>
        {(chip || empresaInicial) && <Link className={s.lnk} href="/admin/cobranca" onClick={() => setChip(null)}>limpar</Link>}
        <input className={s.buscaFat} style={{ marginLeft: 'auto' }} placeholder={`/ buscar nas ${central.linhas.length}…`} value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="buscar faturas" />
      </div>
      <div className={s.fhead}><span>VENCE</span><span>EMPRESA</span><span>PLANO · CICLO</span><span>MÉTODO</span><span style={{ textAlign: 'right' }}>VALOR</span><span>ESTADO</span><span style={{ textAlign: 'right' }}>AÇÃO</span></div>
      {linhas.length === 0 && <div className={s.rnote}>nenhuma fatura {chip || busca ? 'neste filtro' : 'ainda'}</div>}
      <div data-testid="faturas">
        {linhas.map((l) => (
          <div key={l.id}>
            <div className={`${s.frow} ${s.num}`} onClick={() => setAberta(aberta === l.id ? null : l.id)} data-fatura={l.id}>
              <span className={s.dt}>{dia(l.vencimento).slice(0, 5)}</span>
              <span className={s.em}><b><Link className={s.lnk} href={`/admin/empresas/${l.companyId}`} onClick={(e) => e.stopPropagation()}>{l.empresa}</Link></b></span>
              <span className={s.dt}>{NOME_DO_PLANO[l.planId] ?? l.planId} · {l.ciclo === 'YEARLY' ? 'anual' : l.mesDoCiclo}</span>
              <span className={s.dt}>{FORMA[l.forma] ?? l.forma}{l.cartao ? ` ${l.cartao}` : ''}</span>
              <span className={s.vv}>{l.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
              <span><span className={`${s.badge} ${TOM[l.estado.tom]}`}>{l.estado.texto}</span>{l.estado.detalhe && <div className={s.mt}>{l.estado.detalhe}</div>}</span>
              <span className={s.fact}>{aberta === l.id ? 'fechar fita ↑' : 'fita →'}</span>
            </div>
            {aberta === l.id && (
              <div className={s.fita} data-testid="fita">
                <div className={s.fl2}>A FITA DA FATURA — tentativa a tentativa{l.descontoDescricao ? ` · ${l.descontoDescricao}` : ''}</div>
                {l.fita.map((e, i) => (
                  <div key={i} className={`${s.ft} ${s.num}`}>
                    <span className={s.fd}>{diaHora(e.em)}</span>
                    <span><b>{ROTULO[e.tipo] ?? e.tipo}</b>{e.marco && !e.marco.includes(':') ? ` · ${e.marco}` : ''} · {e.origem.toLowerCase()}</span>
                    {e.motivo && <span>· &quot;{e.motivo.rotulo}&quot; <span className={`${s.selo} ${e.motivo.tipo === 'DEFINITIVA' ? s.seloDef : s.seloPas}`}>{e.motivo.tipo === 'DEFINITIVA' ? 'definitiva' : 'passageira'}</span></span>}
                    {e.tipo === 'RETRY_AGENDADO' && typeof e.detalhe?.em === 'string' && <span>· {String(e.detalhe.em).split('-').reverse().join('/')}</span>}
                  </div>
                ))}
                {l.proxima && !l.retryPausado && <div className={`${s.ft} ${s.num}`}><span className={s.fd}>próxima</span><b>{diaHora(l.proxima)} · régua D+{l.diasRetry.join(' · D+')} · suspende D+{l.diaSuspensao}</b></div>}
                <div className={`${s.ft} ${s.num}`}><span className={s.fd}>o cliente viu</span>banner {l.avisos.banner ? '✓' : '—'} · sininho {l.avisos.sininho ? '✓' : '—'} · tela do suspenso {l.avisos.telaDoSuspenso ? '✓' : '—'}</div>
                {l.pagaPor && <div className={`${s.ft} ${s.num}`}><span className={s.fd}>carimbo</span>{l.pagaOrigem} · {l.pagaPor} · {diaHora(l.pagaEm!)}</div>}
                {l.aberta && (
                  <div className={s.ctr}>
                    {l.forma === 'CREDIT_CARD' && (l.retryPausado
                      ? <button type="button" className={s.cb2} disabled={ocupado} onClick={() => agir(l, 'RETOMAR')}>▶ retomar</button>
                      : <button type="button" className={s.cb2} disabled={ocupado} onClick={() => agir(l, 'PAUSAR')}>‖ pausar retry</button>)}
                    <button type="button" className={s.cb2} disabled={ocupado || !l.podeCobrarAgora} onClick={() => agir(l, 'COBRAR_AGORA')} title={l.podeCobrarAgora ? '' : 'sem cartão válido guardado'}>cobrar agora</button>
                    <button type="button" className={s.cb2} disabled={ocupado} onClick={() => { setPainel({ id: l.id, tipo: 'PAGAR' }); setMsg(null) }}>marcar paga ⌄</button>
                    <button type="button" className={s.cb2} disabled={ocupado} onClick={() => agir(l, 'LEMBRAR')}>lembrar cliente</button>
                  </div>
                )}
                {painel?.id === l.id && (
                  <div className={s.painel}>
                    <label>MOTIVO <Info regua="Pagamento recebido fora do Asaas: o motivo fica no carimbo." /> <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} /></label>
                    <div className={s.linha}>
                      <button type="button" className={s.abt} disabled={ocupado || motivo.trim().length < 5} onClick={() => agir(l, 'PAGAR')}>{ocupado ? 'gravando…' : `confirmar ${brl(l.valor)} paga`}</button>
                      <button type="button" className={s.abt} disabled={ocupado} onClick={() => setPainel(null)}>voltar</button>
                    </div>
                  </div>
                )}
                {msg?.id === l.id && <div className={msg.ok ? s.ok : s.erro}>{msg.t}</div>}
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  )
}
