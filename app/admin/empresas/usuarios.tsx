'use client'
// ⭐⭐ R162 + R163 + R164 — SALA 2 · CLIENTES DA PLATAFORMA + O MACHADO LGPD (Sprint Admin v4 → v5, 11/12/2026;
// lei docs/admin-referencia-v5.html #s2u). Busca e paginação são do SERVIDOR (?uq= &up=, 50 por página).
// R164: o topo mostra só clientes (dono · assinante sem empresa · cadastro solto); a EQUIPE mora na ficha — a busca
// acha qualquer conta e a linha da equipe diz "equipe · empresa" + "ficha →".
// SOCORRO (reset · trocar e-mail · encerrar sessões) = OPERADOR e OWNER, pela MESMA rota do socorro da Sala 3, SEM re-auth.
// EXCLUIR = só OWNER: ① o espelho (contagens vivas) → ② a chave (re-auth + e-mail digitado + motivo) → ③ o machado.
import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import s from '../_salas/salas.module.css'
import { Info } from '../_salas/ui'
import { postar } from '../_salas/post'
import type { PaginaDeUsuarios, LinhaDeUsuario } from '@/lib/admin/usuarios'
import { mesAnoDoCadastro } from '@/lib/admin/usuarios-puro'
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
      <div className={s.secl}>Sala 2 · Clientes da plataforma (R162 · R164)</div>
      <div className={`${s.card} ${s.num}`}>
        <div className={s.filtros}>
          <span className={`${s.pill} ${s.pInd}`} data-testid="pill-contas">{pills.contas} contas</span>
          <span className={`${s.pill} ${s.pVer}`} data-testid="pill-donos">{pills.donos} donos de empresa</span>
          <span className={`${s.pill} ${s.pAmb}`} data-testid="pill-assinantes">
            {pills.assinantesSemEmpresa} assinantes sem empresa{pills.assinantesExpirados ? ` · ${pills.assinantesExpirados} EXPIRED ⚠` : ''}
          </span>
          <span className={`${s.pill} ${s.pGry}`} data-testid="pill-soltos">{pills.cadastrosSoltos} cadastros soltos</span>
          <span className={`${s.pill} ${s.pInd}`} data-testid="pill-equipe">
            equipe dos clientes · {pills.equipe} → fichas <Info regua="A equipe de dentro de um cliente (gerente, aparelho…) mora na FICHA da empresa — nunca na lista de topo. A busca acha qualquer conta." />
          </span>
          <span style={{ flex: 1 }} />
          <form method="get" action="/admin/empresas#s2u" style={{ display: 'flex', gap: 6 }}>
            <input className={s.busca} name="uq" defaultValue={busca} placeholder="⌕ nome ou e-mail — acha qualquer conta" aria-label="buscar conta por nome ou e-mail" maxLength={200} />
            <button className={s.chip} type="submit">buscar</button>
            {busca && <Link className={s.chip} href="/admin/empresas#s2u">limpar</Link>}
          </form>
          <span className={s.chip}>50/página · servidor</span>
        </div>
        <div className={s.uhead}>
          <span>USUÁRIO</span><span style={{ textAlign: 'right' }}>EMPRESAS</span><span>ASSINATURA</span><span style={{ textAlign: 'right' }}>CUPONS</span>
          <span style={{ textAlign: 'right' }}>OFX</span><span style={{ textAlign: 'right' }}>AGEND.</span><span>CADASTRADO</span>
          <span style={{ textAlign: 'right' }}>SOCORRO</span>
        </div>
        {linhas.length === 0 && <p className={s.rnote}>Nenhuma conta encontrada{busca ? ` para “${busca}”` : ''}.</p>}
        {linhas.map((u) => <LinhaDeLogin key={u.id} u={u} ehOwner={ehOwner} />)}
        <div className={s.upag} data-testid="paginacao-usuarios">
          <span>{encontrados} encontrada(s){busca ? ' · a busca acha qualquer conta' : ' · só clientes da plataforma'} · página {pagina} de {paginas} · 50 por página</span>
          {pagina > 1 && <Link className={s.lnk} href={hrefDaPagina(busca, pagina - 1)}>← anterior</Link>}
          {pagina < paginas && <Link className={s.lnk} href={hrefDaPagina(busca, pagina + 1)}>próxima →</Link>}
        </div>
      </div>
    </div>
  )
}

type Ferramenta = null | 'reset' | 'email' | 'sessoes' | 'excluir'

/** o painel do SOCORRO (reset · trocar e-mail · encerrar sessões) — R164 cura do pente 19:26: SEM re-auth */
export function useSocorro(userId: string) {
  const router = useRouter()
  const [f, setF] = useState<Ferramenta>(null)
  const [motivo, setMotivo] = useState('')
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [temporaria, setTemporaria] = useState<string | null>(null)
  const [indo, setIndo] = useState(false)
  function abrir(x: Ferramenta) {
    setF(f === x ? null : x); setMsg(null); setMotivo(''); setEmail(''); setTemporaria(null)
  }
  async function socorro() {
    setIndo(true)
    const corpo = f === 'reset'
      ? { acao: 'RESET', identidadeConferida: motivo }
      : f === 'email'
        ? { acao: 'TROCAR_EMAIL', emailNovo: email, motivo }
        : { acao: 'ENCERRAR_SESSOES', motivo }
    const r = await postar<{ senhaTemporaria?: string; avisoAoAntigo?: string }>(`/api/admin/salas/usuarios/${userId}/socorro`, corpo)
    setIndo(false)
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
  return { f, setF, abrir, motivo, setMotivo, email, setEmail, msg, setMsg, temporaria, indo, socorro }
}

export function PainelDoSocorro({ k, emailAtual }: { k: ReturnType<typeof useSocorro>; emailAtual: string }) {
  const { f } = k
  if (!f || f === 'excluir') return null
  return (
    <div className={s.painel} style={{ gridColumn: '1 / -1', width: '100%' }}>
      {f === 'reset' && <div className={s.kl}>SENHA DE USO ÚNICO <Info regua="Mostrada uma vez aqui. A senha atual e as sessões abertas morrem; no 1º login ele é obrigado a trocar. A senha nunca vai pro rastro." /></div>}
      {f === 'email' && <label>E-MAIL NOVO (atual: {emailAtual})<input type="email" value={k.email} onChange={(e) => k.setEmail(e.target.value)} autoComplete="off" /></label>}
      <label>{f === 'reset' ? 'COMO VOCÊ CONFERIU QUE É A PESSOA' : 'MOTIVO'}<input value={k.motivo} onChange={(e) => k.setMotivo(e.target.value)} placeholder={f === 'reset' ? 'ex.: ligou do celular cadastrado e confirmou o CPF' : ''} /></label>
      {k.temporaria ? (
        <div>
          <div className={s.kl}>SENHA TEMPORÁRIA — copie agora, ela não aparece de novo</div>
          <div className={s.segredo} data-testid="senha-temporaria">{k.temporaria}</div>
        </div>
      ) : (
        <div className={s.linha}>
          <button className={`${s.abt} ${f === 'sessoes' ? s.ros : s.ver}`} disabled={k.indo || k.motivo.trim().length < 5 || (f === 'email' && !k.email)} onClick={k.socorro} data-testid="confirmar-socorro">
            {f === 'reset' ? 'gerar senha de uso único' : f === 'email' ? 'trocar e-mail' : 'encerrar todas as sessões'}
          </button>
          <button className={s.abt} onClick={() => k.setF(null)}>cancelar</button>
        </div>
      )}
    </div>
  )
}

function LinhaDeLogin({ u, ehOwner }: { u: LinhaDeUsuario; ehOwner: boolean }) {
  const k = useSocorro(u.id)
  const ehEquipe = u.tipo === 'EQUIPE'
  const semEmpresa = u.tipo === 'ASSINANTE' || u.tipo === 'SOLTO'

  return (
    <div className={`${s.ulin} ${ehEquipe ? s.eqp : ''}`} data-testid={`login-${u.id}`} data-tipo={u.tipo}>
      <span className={s.nm}>
        <b>{u.nome}</b><span className={s.num}>{u.email}</span>
        {u.trocaDeSenhaPendente && <span className={`${s.pill} ${s.pAmb}`} style={{ marginTop: 3 }}>troca de senha pendente</span>}
      </span>
      {ehEquipe ? (
        <span data-testid="pill-equipe-da-linha">
          {u.equipeDe.map((e) => <span key={e.companyId} className={`${s.pill} ${s.pInd}`} style={{ fontSize: 10.5 }}>equipe · {e.nome}</span>)}
        </span>
      ) : (
        <span className={`${s.num2} ${s.num}`} style={semEmpresa ? { color: 'var(--amb)' } : undefined}><span className={s.rot}>EMPRESAS</span>{u.empresas}{semEmpresa ? ' ⚠' : ''}</span>
      )}
      <span data-testid="assinatura-da-linha">
        <span className={s.rot}>ASSINATURA</span>
        {ehEquipe || !u.assinatura
          ? <span className={s.num2}>—</span>
          : <span className={`${s.pill} ${u.assinatura.viva ? s.pVer : s.pGry}`}>{u.assinatura.status} · {u.assinatura.plano}</span>}
      </span>
      <span className={`${s.num2} ${s.num}`}><span className={s.rot}>CUPONS</span>{traco(u.cupons)}</span>
      <span className={`${s.num2} ${s.num}`}><span className={s.rot}>OFX</span>{traco(u.ofx)}</span>
      <span className={`${s.num2} ${s.num}`}><span className={s.rot}>AGEND.</span>{traco(u.agendamentos)}</span>
      <span className={`${s.num2} ${s.num}`} style={{ textAlign: 'left' }}><span className={s.rot}>CADASTRADO</span>{mesAnoDoCadastro(u.cadastradoEm)}</span>
      <span className={s.ac}>
        <button className={s.ub} onClick={() => k.abrir('reset')}>reset senha</button>
        <button className={s.ub} onClick={() => k.abrir('email')}>trocar e-mail</button>
        <button className={s.ub} onClick={() => k.abrir('sessoes')}>encerrar sessões</button>
        {ehOwner && <button className={`${s.abt} ${s.ros}`} style={{ padding: '5px 11px', fontSize: 11 }} onClick={() => k.abrir('excluir')} data-testid="excluir-usuario">excluir</button>}
        {ehEquipe && u.equipeDe.map((e) => (
          <Link key={e.companyId} className={s.abt} style={{ padding: '5px 11px', fontSize: 11, color: 'var(--ind)', borderColor: 'var(--ind)' }} href={`/admin/empresas/${e.companyId}`} data-testid="ficha-da-equipe">ficha →</Link>
        ))}
      </span>

      <PainelDoSocorro k={k} emailAtual={u.email} />
      {k.f === 'excluir' && ehOwner && <RitualDoMachado u={u} fechar={() => k.setF(null)} />}
      {k.msg && <div className={k.msg.ok ? s.ok : s.erro} style={{ gridColumn: '1 / -1' }}>{k.msg.t}</div>}
    </div>
  )
}

/** ① espelho → ② chave → ③ machado. O espelho é lido NA HORA (contagens vivas), nunca da lista. */
export function RitualDoMachado({ u, fechar }: { u: { id: string; email: string }; fechar: () => void }) {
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
                <li>empresas onde é o ÚNICO DONO (a equipe não segura a empresa): <b>{m.empresas.length}</b>{m.empresas.length ? ` (${m.empresas.map((e) => e.name).join(', ')})` : ''}</li>
                <li>transações: <b>{m.transacoes.toLocaleString('pt-BR')}</b> · contas: <b>{m.contasBancarias}</b> · anexos: <b>{m.anexos}</b> — e toda a árvore dessas empresas</li>
                <li>perfil PF que ficaria órfão: <b>{m.perfisPF}</b>{m.perfisPF ? ` (${m.transacoesPF.toLocaleString('pt-BR')} transações PF)` : ''}</li>
                <li>assinatura: <b>{m.assinatura ? `${m.assinatura.status} · ${m.assinatura.planId}${m.assinatura.noAsaas ? ' — o Asaas cancela e apaga o customer PRIMEIRO' : ''}` : 'nenhuma'}</b></li>
                <li>sessões e convites: <b>{m.sessoesEConvites}</b></li>
              </ul>
            </div>
            <div>
              <div className={s.kl}>FICA</div>
              <ul className={s.num}>
                <li>empresas que ficam inteiras: <b>{fi.empresasCompartilhadas.length}</b>
                  {fi.empresasCompartilhadas.map((e) => (
                    <div key={e.id} data-testid="empresa-que-fica">{e.name} — {e.comoEquipe ? 'sai da equipe · dados da empresa ficam · autoria anônima' : 'divide a posse — só o vínculo dele sai'}</div>
                  ))}
                </li>
                <li>OFX · agendamentos · pontes · restaurações que ele fez nelas: <b>{fi.autoriaAnonimizada}</b> — ficam, com a autoria anônima</li>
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
