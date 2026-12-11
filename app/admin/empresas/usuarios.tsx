'use client'
// ⭐⭐ R162 + R163 — SALA 2 · USUÁRIOS: TODOS OS LOGINS + O MACHADO LGPD (Sprint Admin v4, 11/12/2026;
// lei docs/admin-referencia-v4.html #s2u). Busca e paginação são do SERVIDOR (?uq= &up=, 50 por página).
// SOCORRO (reset · trocar e-mail · encerrar sessões) = OPERADOR e OWNER, pela MESMA rota do socorro da Sala 3.
// EXCLUIR = só OWNER: ① o espelho (contagens vivas) → ② a chave (re-auth + e-mail digitado + motivo) → ③ o machado.
import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import s from '../_salas/salas.module.css'
import { Info } from '../_salas/ui'
import { postar } from '../_salas/post'
import { mesAnoDoCadastro, type PaginaDeUsuarios, type LinhaDeUsuario } from '@/lib/admin/usuarios'
import type { Espelho } from '@/lib/admin/exclusao-lgpd/porta'

const traco = (n: number) => (n === 0 ? '—' : n.toLocaleString('pt-BR'))

function hrefDaPagina(busca: string, p: number) {
  const q = new URLSearchParams()
  if (busca) q.set('uq', busca)
  if (p > 1) q.set('up', String(p))
  const t = q.toString()
  return `/admin/empresas${t ? `?${t}` : ''}#s2u`
}

export function SecaoDeUsuarios({ dados, ehOwner }: { dados: PaginaDeUsuarios; ehOwner: boolean }) {
  const { pills, linhas, busca, pagina, paginas, encontrados } = dados
  return (
    <div id="s2u" data-testid="secao-usuarios">
      <div className={s.secl}>Sala 2 · Usuários — todos os logins</div>
      <div className={`${s.card} ${s.num}`}>
        <div className={s.filtros}>
          <span className={`${s.pill} ${s.pInd}`} data-testid="pill-total">{pills.total} usuários</span>
          <span className={`${s.pill} ${s.pAmb}`} data-testid="pill-sem-empresa">{pills.semEmpresa} sem empresa ⚠</span>
          <span className={`${s.pill} ${s.pGry}`} data-testid="pill-assinatura-sem-empresa">{pills.comAssinaturaSemEmpresa} c/ assinatura sem empresa</span>
          <span className={`${s.pill} ${s.pVer}`} data-testid="pill-com-empresa">{pills.comEmpresa} com empresa</span>
          <span style={{ flex: 1 }} />
          <form method="get" action="/admin/empresas#s2u" style={{ display: 'flex', gap: 6 }}>
            <input className={s.busca} name="uq" defaultValue={busca} placeholder="⌕ nome ou e-mail" aria-label="buscar usuário por nome ou e-mail" maxLength={200} />
            <button className={s.chip} type="submit">buscar</button>
            {busca && <Link className={s.chip} href="/admin/empresas#s2u">limpar</Link>}
          </form>
        </div>
        <div className={s.uhead}>
          <span>USUÁRIO</span><span style={{ textAlign: 'right' }}>EMPRESAS</span><span style={{ textAlign: 'right' }}>CUPONS</span>
          <span style={{ textAlign: 'right' }}>OFX</span><span style={{ textAlign: 'right' }}>AGEND.</span><span>CADASTRADO</span><span>STATUS</span>
          <span style={{ textAlign: 'right' }}>SOCORRO</span>
        </div>
        {linhas.length === 0 && <p className={s.rnote}>Nenhum usuário encontrado{busca ? ` para “${busca}”` : ''}.</p>}
        {linhas.map((u) => <LinhaDeLogin key={u.id} u={u} ehOwner={ehOwner} />)}
        <div className={s.upag} data-testid="paginacao-usuarios">
          <span>{encontrados} encontrado(s) · página {pagina} de {paginas} · 50 por página</span>
          {pagina > 1 && <Link className={s.lnk} href={hrefDaPagina(busca, pagina - 1)}>← anterior</Link>}
          {pagina < paginas && <Link className={s.lnk} href={hrefDaPagina(busca, pagina + 1)}>próxima →</Link>}
        </div>
      </div>
    </div>
  )
}

type Ferramenta = null | 'reset' | 'email' | 'sessoes' | 'excluir'

function LinhaDeLogin({ u, ehOwner }: { u: LinhaDeUsuario; ehOwner: boolean }) {
  const router = useRouter()
  const [f, setF] = useState<Ferramenta>(null)
  const [motivo, setMotivo] = useState('')
  const [senha, setSenha] = useState('')
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [temporaria, setTemporaria] = useState<string | null>(null)
  const [indo, setIndo] = useState(false)
  const semEmpresaComAssinatura = u.empresas === 0 && u.temAssinatura

  function abrir(x: Ferramenta) {
    setF(f === x ? null : x); setMsg(null); setMotivo(''); setSenha(''); setEmail(''); setTemporaria(null)
  }
  async function socorro() {
    setIndo(true)
    const corpo = f === 'reset'
      ? { acao: 'RESET', identidadeConferida: motivo, senhaGerenciador: senha }
      : f === 'email'
        ? { acao: 'TROCAR_EMAIL', emailNovo: email, motivo, senhaGerenciador: senha }
        : { acao: 'ENCERRAR_SESSOES', motivo }
    const r = await postar<{ senhaTemporaria?: string; avisoAoAntigo?: string }>(`/api/admin/salas/usuarios/${u.id}/socorro`, corpo)
    setIndo(false); setSenha('')
    if (!r.ok) return setMsg({ ok: false, t: r.erro })
    if (f === 'reset' && r.dados.senhaTemporaria) {
      setTemporaria(r.dados.senhaTemporaria)
      setMsg({ ok: true, t: 'senha antiga morreu · sessões encerradas · rastro ✓' })
    } else if (f === 'email') {
      setMsg({ ok: true, t: `e-mail trocado · aviso ao antigo: ${r.dados.avisoAoAntigo} · rastro ✓` }); setF(null)
    } else {
      setMsg({ ok: true, t: 'sessões encerradas — o usuário precisa entrar de novo · rastro ✓' }); setF(null)
    }
    router.refresh()
  }

  return (
    <div className={s.ulin} data-testid={`login-${u.id}`}>
      <span className={s.nm}><b>{u.nome}</b><span className={s.num}>{u.email}</span></span>
      <span className={`${s.num2} ${s.num}`} style={semEmpresaComAssinatura ? { color: 'var(--amb)' } : undefined}><span className={s.rot}>EMPRESAS</span>{u.empresas}{u.empresas === 0 ? ' ⚠' : ''}</span>
      <span className={`${s.num2} ${s.num}`}><span className={s.rot}>CUPONS</span>{traco(u.cupons)}</span>
      <span className={`${s.num2} ${s.num}`}><span className={s.rot}>OFX</span>{traco(u.ofx)}</span>
      <span className={`${s.num2} ${s.num}`}><span className={s.rot}>AGEND.</span>{traco(u.agendamentos)}</span>
      <span className={`${s.num2} ${s.num}`} style={{ textAlign: 'left' }}><span className={s.rot}>CADASTRADO</span>{mesAnoDoCadastro(u.cadastradoEm)}</span>
      <span>
        {semEmpresaComAssinatura
          ? <span className={`${s.pill} ${s.pAmb}`}>sem empresa · tem assinatura</span>
          : u.trocaDeSenhaPendente
            ? <span className={`${s.pill} ${s.pAmb}`}>troca de senha pendente</span>
            : <span className={`${s.pill} ${s.pVer}`}>Ativo</span>}
      </span>
      <span className={s.ac}>
        <button className={s.ub} onClick={() => abrir('reset')}>reset senha</button>
        <button className={s.ub} onClick={() => abrir('email')}>trocar e-mail</button>
        <button className={s.ub} onClick={() => abrir('sessoes')}>encerrar sessões</button>
        {ehOwner && <button className={`${s.abt} ${s.ros}`} style={{ padding: '5px 11px', fontSize: 11 }} onClick={() => abrir('excluir')} data-testid="excluir-usuario">excluir</button>}
      </span>

      {f && f !== 'excluir' && (
        <div className={s.painel} style={{ gridColumn: '1 / -1' }}>
          {f === 'reset' && <div className={s.kl}>SENHA DE USO ÚNICO <Info regua="Mostrada uma vez aqui. A senha atual e as sessões abertas morrem; no 1º login ele é obrigado a trocar. A senha nunca vai pro rastro." /></div>}
          {f === 'email' && <label>E-MAIL NOVO (atual: {u.email})<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" /></label>}
          <label>{f === 'reset' ? 'COMO VOCÊ CONFERIU QUE É A PESSOA' : 'MOTIVO'}<input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={f === 'reset' ? 'ex.: ligou do celular cadastrado e confirmou o CPF' : ''} /></label>
          {(f === 'reset' || f === 'email') && <label>SUA SENHA DO PAINEL<input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" /></label>}
          {temporaria ? (
            <div>
              <div className={s.kl}>SENHA TEMPORÁRIA — copie agora, ela não aparece de novo</div>
              <div className={s.segredo} data-testid="senha-temporaria">{temporaria}</div>
            </div>
          ) : (
            <div className={s.linha}>
              <button className={`${s.abt} ${f === 'sessoes' ? s.ros : s.ver}`} disabled={indo || motivo.trim().length < 5 || ((f === 'reset' || f === 'email') && !senha) || (f === 'email' && !email)} onClick={socorro}>
                {f === 'reset' ? 'gerar senha de uso único' : f === 'email' ? 'trocar e-mail' : 'encerrar todas as sessões'}
              </button>
              <button className={s.abt} onClick={() => setF(null)}>cancelar</button>
            </div>
          )}
        </div>
      )}
      {f === 'excluir' && ehOwner && <RitualDoMachado u={u} fechar={() => setF(null)} />}
      {msg && <div className={msg.ok ? s.ok : s.erro} style={{ gridColumn: '1 / -1' }}>{msg.t}</div>}
    </div>
  )
}

/** ① espelho → ② chave → ③ machado. O espelho é lido NA HORA (contagens vivas), nunca da lista. */
function RitualDoMachado({ u, fechar }: { u: LinhaDeUsuario; fechar: () => void }) {
  const router = useRouter()
  const [espelho, setEspelho] = useState<Espelho | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [emailDigitado, setEmailDigitado] = useState('')
  const [motivo, setMotivo] = useState('')
  const [senha, setSenha] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [indo, setIndo] = useState(false)
  const url = `/api/admin/salas/usuarios/${u.id}/exclusao`

  async function verEspelho() {
    setCarregando(true); setMsg(null)
    try {
      const r = await fetch(url, { cache: 'no-store' })
      const j = (await r.json().catch(() => ({}))) as { espelho?: Espelho; erro?: string }
      if (!r.ok || !j.espelho) setMsg({ ok: false, t: j.erro ?? `falha ${r.status}` })
      else setEspelho(j.espelho)
    } catch {
      setMsg({ ok: false, t: 'sem conexão com o painel' })
    }
    setCarregando(false)
  }
  async function machado() {
    setIndo(true)
    const r = await postar<{ contagens?: Record<string, number> }>(url, { emailDigitado, motivo, senhaGerenciador: senha })
    setIndo(false); setSenha('')
    if (!r.ok) return setMsg({ ok: false, t: r.erro })
    setMsg({ ok: true, t: 'excluído · Asaas limpo · rastro de intenção e conclusão gravados ✓' })
    router.refresh()
  }
  const m = espelho?.morre
  const fi = espelho?.fica
  const confere = emailDigitado.trim().toLowerCase() === u.email.trim().toLowerCase()

  return (
    <div className={s.painel} style={{ gridColumn: '1 / -1' }} data-testid="ritual-excluir">
      <div className={s.kl} style={{ color: 'var(--ros)' }}>
        EXCLUIR USUÁRIO — O RITUAL (R163) <Info regua="Mapa único: cada tabela do banco tem destino declarado (morre · apaga · anonimiza · retém). Tabela nova sem destino quebra a suíte." />
      </div>
      {!espelho && (
        <div className={s.linha}>
          <button className={s.abt} onClick={verEspelho} disabled={carregando} data-testid="ver-espelho">{carregando ? 'contando…' : '① ver o espelho — o que morre e o que fica'}</button>
          <button className={s.abt} onClick={fechar}>cancelar</button>
        </div>
      )}
      {espelho && m && fi && (
        <>
          <div className={s.espelho} data-testid="espelho">
            <div>
              <div className={s.kl}>① MORRE</div>
              <ul className={s.num}>
                <li>empresas onde é o único vínculo: <b>{m.empresas.length}</b>{m.empresas.length ? ` (${m.empresas.map((e) => e.name).join(', ')})` : ''}</li>
                <li>transações: <b>{m.transacoes.toLocaleString('pt-BR')}</b> · contas: <b>{m.contasBancarias}</b> · anexos: <b>{m.anexos}</b> — e toda a árvore dessas empresas</li>
                <li>perfil PF que ficaria órfão: <b>{m.perfisPF}</b>{m.perfisPF ? ` (${m.transacoesPF.toLocaleString('pt-BR')} transações PF)` : ''}</li>
                <li>assinatura: <b>{m.assinatura ? `${m.assinatura.status} · ${m.assinatura.planId}${m.assinatura.noAsaas ? ' — o Asaas cancela e apaga o customer PRIMEIRO' : ''}` : 'nenhuma'}</b></li>
                <li>sessões e convites: <b>{m.sessoesEConvites}</b></li>
              </ul>
            </div>
            <div>
              <div className={s.kl}>FICA</div>
              <ul className={s.num}>
                <li>empresas compartilhadas (só o vínculo dele sai): <b>{fi.empresasCompartilhadas.length}</b></li>
                <li>faturas da plataforma (fiscal): <b>{fi.faturasDaPlataforma}</b></li>
                <li>rastro do ato + gerenciador_audit_log (já são <b>{fi.rastroDoUsuario}</b> linhas sobre ele)</li>
                <li>webhooks do Asaas ANONIMIZADOS: <b>{fi.webhooksAnonimizados}</b> · rastro de empresa anonimizado: <b>{fi.auditLogAnonimizado}</b> · resgates de cupom anonimizados: <b>{fi.resgatesDeCupomAnonimizados}</b></li>
              </ul>
            </div>
          </div>
          <div className={s.kl} style={{ marginTop: 10 }}>② A CHAVE — só OWNER · re-auth · digitar o e-mail · motivo</div>
          <label>DIGITE O E-MAIL DO USUÁRIO<input value={emailDigitado} onChange={(e) => setEmailDigitado(e.target.value)} placeholder={u.email} autoComplete="off" /></label>
          <label>MOTIVO<input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="ex.: pedido do titular por e-mail em 11/12" /></label>
          <label>SUA SENHA DO PAINEL<input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" /></label>
          <div className={s.linha}>
            <button className={`${s.abt} ${s.ros}`} disabled={indo || !confere || motivo.trim().length < 5 || !senha} onClick={machado} data-testid="machado">③ excluir permanentemente</button>
            <button className={s.abt} onClick={fechar}>cancelar</button>
          </div>
        </>
      )}
      {msg && <div className={msg.ok ? s.ok : s.erro}>{msg.t}</div>}
    </div>
  )
}
