'use client'
// ⭐ SALA 2 — a lista-mãe (cliente): busca, filtros por estado e as ações por linha. Toda ação abre um
// PAINEL na própria linha (zero confirm()) e grava pela rota das salas, que exige OWNER + motivo + rastro.
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import s from '../_salas/salas.module.css'
import { PilulaDoEstado, NOME_DO_PLANO, brl, dia, relativo } from '../_salas/ui'
import { postar } from '../_salas/post'
import type { EstadoDaEmpresa, LinhaEmpresa, AssinaturaSemDona } from '@/lib/admin/salas'

type Linha = Omit<LinhaEmpresa, 'criadaEm' | 'ultimaAtividade' | 'trialEndsAt'> & { criadaEm: string; ultimaAtividade: string | null; trialEndsAt: string | null }
type SemDona = Omit<AssinaturaSemDona, 'criadaEm'> & { criadaEm: string }

const FILTROS: Array<{ chave: string; rotulo: string; passa: (l: Linha) => boolean }> = [
  { chave: 'todas', rotulo: 'todas', passa: () => true },
  { chave: 'GRANTED', rotulo: 'cortesia', passa: (l) => l.estado === 'GRANTED' },
  { chave: 'TRIAL', rotulo: 'trial', passa: (l) => l.estado === 'TRIAL' },
  { chave: 'TRIAL_VENCIDO', rotulo: 'trial vencido', passa: (l) => l.estado === 'TRIAL_VENCIDO' },
  { chave: 'PAGANTE', rotulo: 'pagante', passa: (l) => l.estado === 'PAGANTE' },
  { chave: 'INADIMPLENTE', rotulo: 'inadimplente', passa: (l) => l.estado === 'INADIMPLENTE' },
  { chave: 'SUSPENSA', rotulo: 'suspensa', passa: (l) => l.estado === 'SUSPENSA' },
  { chave: 'parada', rotulo: 'parada', passa: (l) => l.parada },
  { chave: 'orfa', rotulo: 'órfã', passa: (l) => l.orfa },
  { chave: 'SEM_ASSINATURA', rotulo: 'sem assinatura', passa: (l) => l.estado === 'SEM_ASSINATURA' },
]

export function ListaDeEmpresas({ empresas, semDona, todas, appUrl }: { empresas: Linha[]; semDona: SemDona[]; todas: Array<{ id: string; nome: string; temAssinatura: boolean }>; appUrl: string }) {
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState('todas')
  const visiveis = useMemo(() => {
    const f = FILTROS.find((x) => x.chave === filtro)!
    const t = q.trim().toLowerCase()
    const dig = t.replace(/\D/g, '')
    return empresas.filter((e) => f.passa(e) && (!t || e.nome.toLowerCase().includes(t) || (dig.length >= 3 && e.cnpj.includes(dig))))
  }, [empresas, q, filtro])
  const conta = (k: string) => empresas.filter(FILTROS.find((x) => x.chave === k)!.passa).length

  return (
    <>
      <div className={s.card}>
        <div className={s.filtros}>
          <input className={s.busca} placeholder="buscar por nome ou CNPJ" value={q} onChange={(e) => setQ(e.target.value)} aria-label="buscar empresa" />
          {FILTROS.map((f) => {
            const n = conta(f.chave)
            if (n === 0 && f.chave !== 'todas') return null
            return (
              <button key={f.chave} className={`${s.chip} ${filtro === f.chave ? s.on : ''}`} onClick={() => setFiltro(f.chave)} data-testid={`filtro-${f.chave}`}>
                {f.rotulo} · {n}
              </button>
            )
          })}
        </div>
        <div className={s.ehead}>
          <span>EMPRESA</span><span>ASSINATURA</span><span>PLANO</span><span style={{ textAlign: 'right' }}>USUÁRIOS</span>
          <span style={{ textAlign: 'right' }}>ÚLT. ATIVIDADE</span><span style={{ textAlign: 'right' }}>MRR</span><span style={{ textAlign: 'right' }}>AÇÕES</span>
        </div>
        {visiveis.length === 0 && <p className={s.rnote}>Nenhuma empresa neste filtro.</p>}
        {visiveis.map((e) => <LinhaDaEmpresa key={e.id} e={e} appUrl={appUrl} />)}
      </div>

      {semDona.length > 0 && (
        <>
          <div className={s.secl} id="sem-dona">Assinaturas sem dona · {semDona.length} (R111: a assinatura é DA EMPRESA)</div>
          <div className={s.card}>
            {semDona.map((x) => <LinhaSemDona key={x.id} x={x} todas={todas} />)}
          </div>
        </>
      )}
    </>
  )
}

function LinhaDaEmpresa({ e, appUrl }: { e: Linha; appUrl: string }) {
  const router = useRouter()
  const [aberto, setAberto] = useState<null | 'cobrar' | 'excluir'>(null)
  const [motivo, setMotivo] = useState('')
  const [nome, setNome] = useState('')
  const [senha, setSenha] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [indo, setIndo] = useState(false)

  async function encerrar() {
    setIndo(true)
    const r = await postar(`/api/admin/salas/empresas/${e.id}/assinatura`, { acao: 'ENCERRAR_TRIAL', motivo })
    setIndo(false)
    if (!r.ok) return setMsg({ ok: false, t: r.erro })
    setMsg({ ok: true, t: 'trial encerrado · rastro gravado' })
    router.refresh()
  }
  async function excluir() {
    setIndo(true)
    const r = await postar(`/api/admin/salas/empresas/${e.id}/excluir`, { nomeDigitado: nome, motivo, senhaGerenciador: senha })
    setIndo(false); setSenha('')
    if (!r.ok) return setMsg({ ok: false, t: r.erro })
    router.refresh()
  }
  const detalhe = e.orfa
    ? `criada ${dia(e.criadaEm)} · ${e.usuarios} usuários · ${e.transacoes.toLocaleString('pt-BR')} transações — órfã`
    : `criada ${dia(e.criadaEm)} · ${e.transacoes.toLocaleString('pt-BR')} transações · ${e.logins30d} logins/30d${e.parada ? ` · parada${e.ultimaAtividade ? ` desde ${dia(e.ultimaAtividade)}` : ''}` : ''}`

  return (
    <div className={`${s.erow} ${e.orfa ? s.off : ''}`} data-testid={`empresa-${e.id}`}>
      <span className={s.nm}><b>{e.nome}</b><span className={s.num}>{detalhe}</span></span>
      <span><PilulaDoEstado estado={e.estado as EstadoDaEmpresa} trialEndsAt={e.trialEndsAt} /></span>
      <span style={{ fontWeight: 700 }}>{e.planId ? NOME_DO_PLANO[e.planId] ?? e.planId : '—'}</span>
      <span className={`${s.num2} ${s.num}`}><span className={s.rot}>USUÁRIOS</span>{e.usuarios}</span>
      <span className={`${s.num2} ${s.num}`}><span className={s.rot}>ÚLT. ATIVIDADE</span>{relativo(e.ultimaAtividade)}</span>
      <span className={`${s.mrrv} ${s.num}`} style={{ color: e.mrr ? undefined : 'var(--ink3)' }}><span className={s.rot}>MRR</span>{e.mrr === null ? '—' : brl(e.mrr)}</span>
      <span className={s.ac}>
        {e.estado === 'TRIAL_VENCIDO' && (
          <button className={s.chip} style={{ background: 'var(--ambbg)', color: 'var(--amb)' }} onClick={() => setAberto(aberto === 'cobrar' ? null : 'cobrar')} data-testid="cobrar-ou-encerrar">cobrar ou encerrar ⌄</button>
        )}
        {e.orfa && e.podeExcluir && (
          <button className={`${s.abt} ${s.ros}`} style={{ padding: '5px 11px', fontSize: 11 }} onClick={() => setAberto(aberto === 'excluir' ? null : 'excluir')} data-testid="excluir-orfa">excluir — dupla confirmação</button>
        )}
        {e.orfa && !e.podeExcluir && <span className={s.chip} title="órfã, mas com transações ou assinatura — não sai por aqui">órfã com dados</span>}
        {!e.orfa && <Link className={s.lnk} href={`/admin/empresas/${e.id}`}>ficha →</Link>}
      </span>

      {aberto === 'cobrar' && (
        <div className={s.painel} style={{ gridColumn: '1 / -1' }}>
          <div className={s.rnote} style={{ marginTop: 0 }}>
            <b>Cobrar:</b> mande o link de assinatura pro cliente — nada é cobrado automaticamente neste sprint (a régua da fatura é o sprint 3).
          </div>
          <div className={s.linha}>
            <input readOnly value={`${appUrl}/assinar`} onFocus={(ev) => ev.currentTarget.select()} aria-label="link de assinatura" />
            <button className={s.abt} onClick={() => navigator.clipboard?.writeText(`${appUrl}/assinar`).then(() => setMsg({ ok: true, t: 'link copiado' }), () => setMsg({ ok: false, t: 'copie à mão (o navegador bloqueou)' }))}>copiar link</button>
          </div>
          <label>OU ENCERRAR — motivo (fica no rastro)<input value={motivo} onChange={(ev) => setMotivo(ev.target.value)} placeholder="ex.: cliente desistiu por telefone" /></label>
          <div className={s.linha}>
            <button className={`${s.abt} ${s.ros}`} disabled={indo || motivo.trim().length < 5} onClick={encerrar}>encerrar trial (vira CANCELADA)</button>
            {msg && <span className={msg.ok ? s.ok : s.erro}>{msg.t}</span>}
          </div>
        </div>
      )}
      {aberto === 'excluir' && (
        <div className={s.painel} style={{ gridColumn: '1 / -1' }} data-testid="painel-excluir">
          <div className={s.rnote} style={{ marginTop: 0 }}>Excluir <b>{e.nome}</b> de vez. Só sai empresa com 0 usuários, 0 transações e sem assinatura — o servidor confere de novo.</div>
          <label>1ª CONFIRMAÇÃO — digite o nome da empresa<input value={nome} onChange={(ev) => setNome(ev.target.value)} placeholder={e.nome} /></label>
          <label>MOTIVO<input value={motivo} onChange={(ev) => setMotivo(ev.target.value)} placeholder="ex.: empresa de teste de 08/08" /></label>
          <label>2ª CONFIRMAÇÃO — sua senha do painel<input type="password" value={senha} onChange={(ev) => setSenha(ev.target.value)} autoComplete="current-password" /></label>
          <div className={s.linha}>
            <button className={`${s.abt} ${s.ros}`} disabled={indo || nome.trim().toLowerCase() !== e.nome.trim().toLowerCase() || motivo.trim().length < 5 || !senha} onClick={excluir}>excluir de vez</button>
            <button className={s.abt} onClick={() => setAberto(null)}>cancelar</button>
            {msg && <span className={msg.ok ? s.ok : s.erro}>{msg.t}</span>}
          </div>
        </div>
      )}
    </div>
  )
}

function LinhaSemDona({ x, todas }: { x: SemDona; todas: Array<{ id: string; nome: string; temAssinatura: boolean }> }) {
  const router = useRouter()
  const sugeridas = x.empresasDoTitular.map((e) => e.id)
  const livres = todas.filter((e) => !e.temAssinatura)
  const [alvo, setAlvo] = useState(sugeridas.find((id) => livres.some((l) => l.id === id)) ?? '')
  const [motivo, setMotivo] = useState('')
  const [senha, setSenha] = useState('')
  const [modo, setModo] = useState<null | 'ligar' | 'excluir'>(null)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  async function ir() {
    const corpo = modo === 'ligar' ? { acao: 'LIGAR', companyId: alvo, motivo } : { acao: 'EXCLUIR', motivo, senhaGerenciador: senha }
    const r = await postar(`/api/admin/salas/sem-dona/${x.id}`, corpo)
    setSenha('')
    if (!r.ok) return setMsg({ ok: false, t: r.erro })
    router.refresh()
  }
  return (
    <div className={s.urow} data-testid={`sem-dona-${x.id}`}>
      <b>{x.userNome}</b>
      <span className={s.role}>{x.status} · {NOME_DO_PLANO[x.planId] ?? x.planId}</span>
      <span className={s.ulast}>criada {dia(x.criadaEm)} · titular dono de {x.empresasDoTitular.length ? x.empresasDoTitular.map((e) => e.nome).join(', ') : 'nenhuma empresa'}</span>
      <button className={`${s.ub} ${s.g}`} onClick={() => setModo(modo === 'ligar' ? null : 'ligar')}>ligar a uma empresa</button>
      <button className={s.ub} style={{ color: 'var(--ros)' }} onClick={() => setModo(modo === 'excluir' ? null : 'excluir')}>excluir</button>
      {modo && (
        <div className={s.painel} style={{ width: '100%' }}>
          {modo === 'ligar' && (
            <label>EMPRESA (só as sem assinatura)
              <select value={alvo} onChange={(e) => setAlvo(e.target.value)}>
                <option value="">— escolha —</option>
                {livres.map((e) => <option key={e.id} value={e.id}>{e.nome}{sugeridas.includes(e.id) ? ' · do titular' : ''}</option>)}
              </select>
            </label>
          )}
          <label>MOTIVO<input value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label>
          {modo === 'excluir' && <label>SUA SENHA DO PAINEL<input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" /></label>}
          <div className={s.linha}>
            <button className={`${s.abt} ${modo === 'ligar' ? s.ver : s.ros}`} disabled={motivo.trim().length < 5 || (modo === 'ligar' ? !alvo : !senha)} onClick={ir}>{modo === 'ligar' ? 'ligar' : 'excluir de vez'}</button>
            {msg && <span className={msg.ok ? s.ok : s.erro}>{msg.t}</span>}
          </div>
        </div>
      )}
    </div>
  )
}
