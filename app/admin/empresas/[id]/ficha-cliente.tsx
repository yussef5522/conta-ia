'use client'
// ⭐ SALA 3 — a ficha (cliente). Cada ação abre um PAINEL de confirmação na própria ficha (zero confirm()),
// pede motivo, e grava pela rota das salas (OWNER + rastro na mesma transação). Depois: router.refresh().
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import s from '../../_salas/salas.module.css'
import { PilulaDoEstado, NOME_DO_PLANO, brl, dia, diaHora, relativo, Info } from '../../_salas/ui'
import { postar } from '../../_salas/post'
import { RitualDoMachado } from '../usuarios'
import type { Ficha } from '@/lib/admin/ficha'
import { CATEGORIAS_DA_FITA, contarPorCategoria, type CategoriaDaFita } from '@/lib/admin/fita'
import { formatarContagem } from '@/lib/format/duracao'
import type { EstadoDaEmpresa } from '@/lib/admin/salas'

// chega serializado (datas viram string ISO); todo uso de data passa por new Date()/dia() — aceitam os dois
type F = Ficha
type Painel = null | 'plano' | 'desconto' | 'meses' | 'granted' | 'suspender' | 'reativar'

function useMMSS(ate: number | null) {
  const [agora, setAgora] = useState(() => Date.now())
  useEffect(() => {
    if (!ate) return
    const t = setInterval(() => setAgora(Date.now()), 1000)
    return () => clearInterval(t)
  }, [ate])
  if (!ate) return null
  return formatarContagem((ate - agora) / 1000)
}

export function FichaDaEmpresa({ ficha }: { ficha: F }) {
  const donos = ficha.usuarios.filter((u) => u.dono)
  const equipe = ficha.usuarios.filter((u) => !u.dono)
  const router = useRouter()
  const l = ficha.linha
  const a = ficha.assinatura
  const [painel, setPainel] = useState<Painel>(null)
  const [motivo, setMotivo] = useState('')
  const [plano, setPlano] = useState('')
  const [dTipo, setDTipo] = useState<'PERCENT' | 'FIXO'>('PERCENT')
  const [dValor, setDValor] = useState('')
  const [dMeses, setDMeses] = useState('3')
  const [meses, setMeses] = useState('1')
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [indo, setIndo] = useState(false)

  function abrir(p: Painel) {
    setPainel(painel === p ? null : p); setMsg(null); setMotivo('')
  }
  async function enviar(url: string, corpo: unknown, ok: string) {
    setIndo(true)
    const r = await postar(url, corpo)
    setIndo(false)
    if (!r.ok) return setMsg({ ok: false, t: r.erro })
    setMsg({ ok: true, t: ok }); setPainel(null); router.refresh()
  }
  const base = `/api/admin/salas/empresas/${l.id}`
  const motivoOk = motivo.trim().length >= 5
  const granted = a?.status === 'GRANTED'

  let valorNaCara = 'sem contrato pago'
  if (granted) valorNaCara = 'R$ 0/mês'
  else if (a?.precoContratado != null) valorNaCara = `${brl(a.cicloContratado === 'YEARLY' ? a.precoContratado / 12 : a.precoContratado)}/mês`

  return (
    <div className={s.fgrid}>
      <div className={`${s.card} ${s.fc}`} style={{ marginBottom: 0 }}>
        <h3>{l.nome} <PilulaDoEstado estado={l.estado as EstadoDaEmpresa} trialEndsAt={l.trialEndsAt} /></h3>
        <div className={`${s.fsub} ${s.num}`}>
          CNPJ {l.cnpj} · {ficha.regime.replace(/_/g, ' ').toLowerCase()} · criada {dia(l.criadaEm)} · <span data-testid="fsub-equipe">{donos.length > 1 ? `${donos.length} donos` : donos.length ? 'dono' : 'sem dono'} + equipe · {equipe.length}</span> · {l.transacoes.toLocaleString('pt-BR')} transações
          {ficha.razaoSocial !== l.nome && <> · razão social: {ficha.razaoSocial}</>}
        </div>

        {ficha.suspensa && (
          <div className={s.faixa} data-testid="faixa-suspensa">
            <b>SUSPENSA desde {diaHora(ficha.suspensa.em)}</b> — a empresa está em SÓ-LEITURA (nada se apaga). Motivo: “{ficha.suspensa.motivo}”.
          </div>
        )}

        {a ? (
          <div className={s.assin} data-testid="assinatura">
            <div className={s.al}>
              <span className={s.plano}>{NOME_DO_PLANO[a.planId] ?? a.planId}</span>
              <span className={`${s.pill} ${granted ? s.pVer : s.pInd}`}>{granted ? 'GRANTED · grátis pra sempre' : a.status}</span>
              <span className={`${s.av} ${s.num}`}>{valorNaCara}</span>
            </div>
            <div className={s.asub}>
              {ficha.cortesia && <>cortesia dada por {ficha.cortesia.quem} · {dia(ficha.cortesia.em)}{ficha.cortesia.motivo && <> · motivo: “{ficha.cortesia.motivo}”</>} · rastro ✓</>}
              {!granted && a.precoContratado != null && <>contratado em {a.precoContratadoEm ? dia(a.precoContratadoEm) : '—'} · {a.cicloContratado === 'YEARLY' ? 'anual' : 'mensal'} <Info regua="Preço contratado: mudança de catálogo não o alcança (grandfathering)." /></>}
              {!granted && a.precoContratado == null && a.trialEndsAt && <>trial até {dia(a.trialEndsAt)}</>}
              {!a.companyIdDireto && <> · ⚠ sem companyId <Info regua="Assinatura achada pelo dono; ganha a empresa na próxima ação." /></>}
            </div>
            {(a.descontoTipo || a.mesesGratisAte) && (
              <div className={s.asub} data-testid="beneficios">
                {a.descontoTipo && <>desconto {a.descontoTipo === 'PERCENT' ? `${a.descontoValor}%` : `${brl(a.descontoValor ?? 0)}/mês`} {a.descontoAncorar ? (a.descontoAncorar === 'PRIMEIRO_CICLO' ? '· 1º ciclo pago' : `· ${a.descontoAncorar.slice(6)} meses do 1º pago`) : a.descontoAte ? `até ${dia(a.descontoAte)}` : 'pra sempre'}</>}
                {a.mesesGratisAte && <>{a.descontoTipo ? ' · ' : ''}grátis até {dia(a.mesesGratisAte)}</>}
                {a.descontoOrigem && <> · <b data-testid="origem-do-beneficio">{a.descontoOrigem}</b>{a.descontoPlano ? ` · só ${NOME_DO_PLANO[a.descontoPlano] ?? a.descontoPlano}` : ''}</>}
                {' '}<Info regua="Benefício guardado na assinatura: a régua aplica na próxima fatura emitida." />
              </div>
            )}
            <div className={s.acoes}>
              <button className={s.abt} onClick={() => abrir('plano')}>trocar plano ⌄</button>
              <button className={`${s.abt} ${s.amb}`} onClick={() => abrir('desconto')} disabled={granted}>dar desconto ⌄</button>
              <button className={`${s.abt} ${s.amb}`} onClick={() => abrir('meses')} disabled={granted}>meses grátis ⌄</button>
              <button className={`${s.abt} ${s.ver}`} onClick={() => abrir('granted')} disabled={granted} data-testid="btn-granted">{granted ? '✓ grátis pra sempre' : 'grátis pra sempre'}</button>
              {ficha.suspensa
                ? <button className={`${s.abt} ${s.ver}`} onClick={() => abrir('reativar')} data-testid="btn-reativar">reativar</button>
                : <button className={`${s.abt} ${s.ros}`} onClick={() => abrir('suspender')} data-testid="btn-suspender">suspender — vira só-leitura</button>}
            </div>
          </div>
        ) : (
          <div className={s.assin}>
            <div className={s.al}><span className={s.plano}>sem assinatura</span></div>
            <div className={s.acoes}>
              {ficha.suspensa
                ? <button className={`${s.abt} ${s.ver}`} onClick={() => abrir('reativar')}>reativar</button>
                : <button className={`${s.abt} ${s.ros}`} onClick={() => abrir('suspender')}>suspender — vira só-leitura</button>}
            </div>
          </div>
        )}

        {painel && (
          <div className={s.painel} data-testid={`painel-${painel}`}>
            {painel === 'plano' && (
              <label>PLANO NOVO
                <select value={plano} onChange={(e) => setPlano(e.target.value)}>
                  <option value="">— escolha —</option>
                  {ficha.planos.filter((p) => p.codigo !== a?.planId).map((p) => <option key={p.codigo} value={p.codigo}>{p.nome} · {brl(p.precoMensal)}/mês</option>)}
                </select>
              </label>
            )}
            {painel === 'desconto' && (
              <div className={s.linha}>
                <label style={{ flex: '1 1 120px' }}>TIPO
                  <select value={dTipo} onChange={(e) => setDTipo(e.target.value as 'PERCENT' | 'FIXO')}><option value="PERCENT">%</option><option value="FIXO">R$ por mês</option></select>
                </label>
                <label style={{ flex: '1 1 100px' }}>VALOR<input inputMode="decimal" value={dValor} onChange={(e) => setDValor(e.target.value)} /></label>
                <label style={{ flex: '1 1 140px' }}>POR QUANTO TEMPO
                  <select value={dMeses} onChange={(e) => setDMeses(e.target.value)}>
                    {[1, 2, 3, 6, 12].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'mês' : 'meses'}</option>)}
                    <option value="sempre">pra sempre</option>
                  </select>
                </label>
              </div>
            )}
            {painel === 'meses' && (
              <label>QUANTOS MESES GRÁTIS
                <select value={meses} onChange={(e) => setMeses(e.target.value)}>{[1, 2, 3, 6, 12].map((n) => <option key={n} value={n}>{n}</option>)}</select>
              </label>
            )}
            {painel === 'granted' && <div className={s.kl}>GRANTED — GRÁTIS PRA SEMPRE <Info regua="Se estava bloqueada, o acesso volta na hora, sem o cliente re-logar." /></div>}
            {painel === 'suspender' && <div className={s.kl}>SUSPENDER — SÓ-LEITURA <Info regua="O cliente vê tudo, não grava nada e vê o aviso na tela. Nada se apaga; reativar devolve." /></div>}
            <label>MOTIVO<input value={motivo} onChange={(e) => setMotivo(e.target.value)} data-testid="motivo" /></label>
            <div className={s.linha}>
              <button
                className={`${s.abt} ${painel === 'suspender' ? s.ros : s.ver}`}
                disabled={indo || !motivoOk || (painel === 'plano' && !plano) || (painel === 'desconto' && !(Number(dValor.replace(',', '.')) > 0))}
                data-testid="confirmar"
                onClick={() => {
                  if (painel === 'plano') return enviar(`${base}/assinatura`, { acao: 'TROCAR_PLANO', plano, motivo }, 'plano trocado · rastro ✓')
                  if (painel === 'desconto') return enviar(`${base}/assinatura`, { acao: 'DESCONTO', tipo: dTipo, valor: Number(dValor.replace(',', '.')), meses: dMeses === 'sempre' ? null : Number(dMeses), motivo }, 'desconto registrado · rastro ✓')
                  if (painel === 'meses') return enviar(`${base}/assinatura`, { acao: 'MESES_GRATIS', meses: Number(meses), motivo }, 'meses grátis dados · rastro ✓')
                  if (painel === 'granted') return enviar(`${base}/assinatura`, { acao: 'GRANTED', motivo }, 'GRANTED · rastro ✓')
                  if (painel === 'suspender') return enviar(`${base}/suspensao`, { acao: 'SUSPENDER', motivo }, 'suspensa · rastro ✓')
                  return enviar(`${base}/suspensao`, { acao: 'REATIVAR', motivo }, 'reativada · rastro ✓')
                }}
              >confirmar</button>
              <button className={s.abt} onClick={() => setPainel(null)}>cancelar</button>
            </div>
          </div>
        )}
        {msg && <div className={msg.ok ? s.ok : s.erro} style={{ marginTop: 8 }} data-testid="msg-ficha">{msg.t}</div>}

        {/* R164⑧ — a FICHA é a casa da equipe: DONO separado em cima, EQUIPE · N embaixo (lei v5) */}
        <div className={s.kl} style={{ margin: '14px 0 4px' }} data-testid="bloco-dono">{donos.length > 1 ? `DONOS · ${donos.length}` : 'DONO'}</div>
        {donos.length === 0 && <p className={s.rnote}>Sem dono (OWNER/ADMIN) — empresa órfã.</p>}
        {donos.map((u) => <LinhaDoUsuario key={u.id} u={u} companyId={l.id} />)}
        <div className={s.kl} style={{ margin: '14px 0 4px' }} data-testid="bloco-equipe">
          EQUIPE · {equipe.length} <Info regua="Quem trabalha DENTRO desta empresa (convidado ou conta de aparelho) — nunca aparece na lista de topo da Sala 2. Remover da equipe tira só o vínculo; excluir é o machado." />
        </div>
        {equipe.length === 0 && <p className={s.rnote}>Ninguém na equipe.</p>}
        {equipe.map((u) => <LinhaDoUsuario key={u.id} u={u} companyId={l.id} />)}
      </div>

      <div className={`${s.card} ${s.fc}`} style={{ marginBottom: 0 }}>
        <h3>Linha do tempo da conta <Info regua="A fita viva (R165): assinatura, cobrança, socorro, admin, acesso e conta numa fita só, lida do rastro e dos webhooks — agrupada por mês, com quem fez." /></h3>
        <FitaViva fita={ficha.timeline} />
        <div className={s.rnote}>
          <b>faturas:</b> <Link className={s.lnk} href={`/admin/cobranca?empresa=${ficha.linha.id}`}>ver na Cobrança →</Link>
        </div>
        <div className={s.rnote}><Link className={s.lnk} href="/admin/empresas">← voltar pra lista</Link></div>
      </div>
    </div>
  )
}

/** a cor de cada categoria — tokens da pele (salas.module.css), por VALOR da lei v5 */
const COR_DA_CATEGORIA: Record<CategoriaDaFita, { c: string; cb: string }> = {
  assinatura: { c: 'var(--ver)', cb: 'var(--verbg)' },
  cobranca: { c: 'var(--cob)', cb: 'var(--cobbg)' },
  socorro: { c: 'var(--ros)', cb: 'var(--rosbg)' },
  admin: { c: 'var(--ind)', cb: 'var(--indbg)' },
  acesso: { c: 'var(--ink2)', cb: 'var(--gry2)' },
  conta: { c: 'var(--azu)', cb: 'var(--azubg)' },
}

const mesDaFita = (d: Date) => {
  const x = new Date(d)
  const mes = x.toLocaleDateString('pt-BR', { month: 'short', timeZone: 'America/Sao_Paulo' }).replace('.', '').toUpperCase()
  return `${mes}/${x.toLocaleDateString('pt-BR', { year: '2-digit', timeZone: 'America/Sao_Paulo' })}`
}
const diaHoraCurto = (d: Date) =>
  new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).replace(',', '')

/** ⭐ R165 — a fita viva: chips-filtro com a contagem REAL, agrupada por mês, nó + trilho na cor, ator sempre. */
export function FitaViva({ fita }: { fita: Ficha['timeline'] }) {
  const [filtro, setFiltro] = useState<CategoriaDaFita | null>(null)
  // R158: a cascata roda UMA vez, no load — filtrar depois não re-anima nada
  const [entrando, setEntrando] = useState(true)
  useEffect(() => {
    const t = setTimeout(() => setEntrando(false), 60 * 14 + 400)
    return () => clearTimeout(t)
  }, [])
  const n = contarPorCategoria(fita)
  const vis = filtro ? fita.filter((e) => e.tipo === filtro) : fita
  const porMes: { mes: string; evs: typeof vis }[] = []
  for (const e of vis) {
    const m = mesDaFita(e.em)
    const ult = porMes[porMes.length - 1]
    if (ult && ult.mes === m) ult.evs.push(e)
    else porMes.push({ mes: m, evs: [e] })
  }
  let i = 0
  return (
    <div data-testid="timeline">
      <div className={s.fchips} role="group" aria-label="filtrar a fita por categoria">
        <button className={`${s.fchip} ${s.tudo}`} aria-pressed={filtro === null} onClick={() => setFiltro(null)} data-testid="chip-tudo">tudo · {n.tudo}</button>
        {CATEGORIAS_DA_FITA.map((c) => (
          <button
            key={c.id}
            className={s.fchip}
            style={{ ['--c' as string]: COR_DA_CATEGORIA[c.id].c, ['--cb' as string]: COR_DA_CATEGORIA[c.id].cb }}
            aria-pressed={filtro === c.id}
            onClick={() => setFiltro(filtro === c.id ? null : c.id)}
            data-testid={`chip-${c.id}`}
          >
            {c.rotulo} · {n[c.id]}
          </button>
        ))}
      </div>
      <div className={s.num}>
        {vis.length === 0 && <p className={s.rnote}>Nada nesta categoria.</p>}
        {porMes.map((g) => (
          <div key={g.mes}>
            <div className={s.fmes}>{g.mes}</div>
            {g.evs.map((ev) => {
              const k = i++
              const cor = COR_DA_CATEGORIA[ev.tipo]
              return (
                <div
                  key={k}
                  className={`${s.fev} ${entrando ? s.entra : ''}`}
                  style={{ ['--c' as string]: cor.c, ['--cb' as string]: cor.cb, ['--i' as string]: Math.min(k, 14) }}
                  data-categoria={ev.tipo}
                >
                  <span className={s.fno} />
                  <span className={s.fqd}>{diaHoraCurto(ev.em)}</span>
                  <span>
                    <b className={s.fti}>{ev.titulo.toUpperCase()}</b>{ev.detalhe && <> · {ev.detalhe}</>}
                    <br />
                    <span className={s.fat}>por {ev.quem}{ev.rastro ? ' · rastro ✓' : ''}</span>
                  </span>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

type Ferramenta = null | 'entrar' | 'reset' | 'email' | 'sessoes' | 'remover' | 'excluir'

function LinhaDoUsuario({ u, companyId }: { u: Ficha['usuarios'][number]; companyId: string }) {
  const router = useRouter()
  const [f, setF] = useState<Ferramenta>(null)
  const [motivo, setMotivo] = useState('')
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [temporaria, setTemporaria] = useState<string | null>(null)
  const [aberta, setAberta] = useState<number | null>(u.entrarComoAberto ? new Date(u.entrarComoAberto.expiraEm).getTime() : null)
  const [indo, setIndo] = useState(false)
  const mmss = useMMSS(aberta)
  const url = `/api/admin/salas/usuarios/${u.id}/socorro`

  function abrir(x: Ferramenta) {
    setF(f === x ? null : x); setMsg(null); setMotivo(''); setTemporaria(null)
  }
  async function ir() {
    setIndo(true)
    let corpo: Record<string, unknown>
    if (f === 'entrar') corpo = { acao: 'ENTRAR_COMO', companyId, motivo }
    else if (f === 'reset') corpo = { acao: 'RESET', identidadeConferida: motivo }
    else if (f === 'email') corpo = { acao: 'TROCAR_EMAIL', emailNovo: email, motivo }
    else if (f === 'remover') corpo = { userId: u.id, motivo }
    else corpo = { acao: 'ENCERRAR_SESSOES', motivo }
    const r = await postar<{ link?: string; expiraEm?: string; senhaTemporaria?: string; avisoAoAntigo?: string }>(f === 'remover' ? `/api/admin/salas/empresas/${companyId}/equipe` : url, corpo)
    setIndo(false)
    if (!r.ok) return setMsg({ ok: false, t: r.erro })
    if (f === 'entrar' && r.dados.link) {
      setAberta(new Date(r.dados.expiraEm!).getTime())
      window.open(r.dados.link, '_blank', 'noopener')
      setMsg({ ok: true, t: 'sessão aberta numa aba nova · rastro ✓' })
      setF(null)
    } else if (f === 'reset' && r.dados.senhaTemporaria) {
      setTemporaria(r.dados.senhaTemporaria)
      setMsg({ ok: true, t: 'senha antiga morreu · sessões encerradas · rastro ✓' })
    } else if (f === 'email') {
      setMsg({ ok: true, t: `email trocado · aviso ao antigo: ${r.dados.avisoAoAntigo} · rastro ✓` }); setF(null)
    } else if (f === 'remover') {
      setMsg({ ok: true, t: 'removido da equipe — a conta continua · rastro ✓' }); setF(null)
    } else {
      setMsg({ ok: true, t: 'sessões encerradas — o usuário precisa entrar de novo · rastro ✓' }); setF(null)
    }
    router.refresh()
  }

  return (
    <div className={s.urow} data-testid={`usuario-${u.id}`}>
      <b>{u.nome}</b>
      <span className={s.role}>{u.papel}{u.ehAparelho ? ' · aparelho' : ''}</span>
      {u.trocaDeSenhaPendente && <span className={s.role} style={{ background: 'var(--ambbg)', color: 'var(--amb)' }}>troca de senha pendente</span>}
      <span className={s.ulast}>último login: {relativo(u.ultimoLogin)}</span>
      <button className={`${s.ub} ${s.g}`} onClick={() => abrir('entrar')} data-testid="entrar-como">entrar como →</button>
      <button className={s.ub} onClick={() => abrir('reset')}>reset senha</button>
      <button className={s.ub} onClick={() => abrir('email')}>trocar email</button>
      <button className={s.ub} onClick={() => abrir('sessoes')}>encerrar sessões</button>
      {!u.dono && <button className={s.ub} style={{ color: 'var(--amb)', borderColor: 'var(--ambbg)' }} onClick={() => abrir('remover')} data-testid="remover-da-equipe">remover da equipe</button>}
      <button className={s.ub} style={{ color: 'var(--ros)', borderColor: 'var(--rosbg)' }} onClick={() => abrir('excluir')} data-testid="excluir-usuario">excluir</button>

      {aberta && mmss && mmss !== '00:00' && (
        <div className={s.cracha} style={{ width: '100%' }} data-testid="cracha-admin">
          👁 SESSÃO “ENTRAR COMO” {u.nome} ABERTA · tudo fica gravado<span style={{ marginLeft: 'auto' }} className={s.num}>expira em {mmss}</span>
        </div>
      )}

      {f === 'excluir' && <div style={{ width: '100%' }}><RitualDoMachado u={u} fechar={() => setF(null)} /></div>}
      {f && f !== 'excluir' && (
        <div className={s.painel} style={{ width: '100%' }}>
          {f === 'remover' && <div className={s.kl}>REMOVER {u.nome} DA EQUIPE <Info regua="Tira SÓ o vínculo com esta empresa (as duas tabelas) e fecha o 'entrar como' aberto nela. A conta da pessoa continua viva — pra apagar a conta é o EXCLUIR (o machado)." /></div>}
          {f === 'entrar' && <div className={s.kl}>ENTRAR COMO {u.nome} · 30 MIN <Info regua="Aba nova com a faixa roxa no topo. O poder é o dele, não o seu: não troca senha/perfil, não paga, não resgata cupom. O link vale 2 min e uma vez." /></div>}
          {f === 'reset' && <div className={s.kl}>SENHA DE USO ÚNICO <Info regua="Mostrada uma vez aqui. A senha atual e as sessões abertas morrem; no 1º login ele é obrigado a trocar. A senha nunca vai pro rastro." /></div>}
          {f === 'email' && <label>EMAIL NOVO (atual: {u.email})<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" /></label>}
          <label>{f === 'reset' ? 'COMO VOCÊ CONFERIU QUE É A PESSOA' : 'MOTIVO'}<input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={f === 'reset' ? 'ex.: ligou do celular cadastrado e confirmou o CPF' : ''} /></label>
          {temporaria && (
            <div>
              <div className={s.kl}>SENHA TEMPORÁRIA — copie agora, ela não aparece de novo</div>
              <div className={s.segredo} data-testid="senha-temporaria">{temporaria}</div>
            </div>
          )}
          {!temporaria && (
            <div className={s.linha}>
              <button className={`${s.abt} ${f === 'sessoes' ? s.ros : s.ver}`} disabled={indo || motivo.trim().length < 5 || (f === 'email' && !email)} onClick={ir}>
                {f === 'remover' ? 'remover da equipe' : f === 'entrar' ? 'entrar como (30 min)' : f === 'reset' ? 'gerar senha de uso único' : f === 'email' ? 'trocar email' : 'encerrar todas as sessões'}
              </button>
              <button className={s.abt} onClick={() => setF(null)}>cancelar</button>
            </div>
          )}
        </div>
      )}
      {msg && <div className={msg.ok ? s.ok : s.erro} style={{ width: '100%' }}>{msg.t}</div>}
    </div>
  )
}
