'use client'

/**
 * ⭐⭐⭐ R114 + R115 — AS CONCILIADAS: A MESMA MESA, VIRADA PRA TRÁS (01/12/2026, lei v6 · TELA 1B).
 *
 * Lê do SERVIDOR (`/api/conciliacao/conciliadas`) — sobrevive ao reload e tem endereço próprio
 * (`?vista=conciliadas`). Rolagem contínua em lotes de 100 (R97); o grupo chega montado.
 * Cada linha mostra o par inteiro num golpe; o clique abre o par completo inline (R101), onde dá pra
 * TROCAR A CATEGORIA pela porta de hoje (`PUT /api/transacoes/[id]`, R85) sem desfazer o par.
 * O desfazer confirma NA LINHA (gramática R102), com o efeito daquela linha em números, e grava pela
 * MESMA porta do "U" da mesa (`/api/conciliacao/desfazer-na-mesa`, R87).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PELE, ACABAMENTO, VIDA, GRAMATICA, CONCILIADAS as C } from '@/lib/conciliacao/pele-da-mesa'
import { fmt, opcoesDaCategoria } from '@/lib/conciliacao/regua-da-mesa'
import { secoesDaMesa, type CategoriaDoMenu } from '@/lib/conciliacao/categorias-do-gesto'
import { alvosDaTrocaDeCategoria, ultimos30Dias, type ConciliadaDTO, type ContagensDasConciliadas, type FiltroDasConciliadas } from '@/lib/conciliacao/conciliadas'
import { ChipDoBanco, EtiquetaDeModo, LadoDoBanco } from './linha-da-mesa'

interface Resposta {
  periodo: { de: string; ate: string }
  noPeriodo: number
  desdeOComeco: number
  itens: ConciliadaDTO[]
  proximo: string | null
  contagens: ContagensDasConciliadas
  bancos: { id: string; nome: string }[]
}

const diaBR = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—')
const quando = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '') : '')
const quem = (nome: string | null) => (nome ?? '').trim().split(/\s+/)[0]?.toLowerCase() ?? ''
const nf = (n: string) => Number(n).toLocaleString('pt-BR')

/** ⭐ v7 R118 — os 7 tipos (a soma deles É o "todas") + o recorte "com diferença" (lei TELA 1B) */
const CHIPS: { f: FiltroDasConciliadas; rotulo: string }[] = [
  { f: 'todas', rotulo: 'todas' }, { f: 'casamento', rotulo: 'casamento' }, { f: 'avulsa', rotulo: 'avulsa' },
  { f: 'parcela', rotulo: 'parcela' }, { f: 'fatura', rotulo: 'fatura' }, { f: 'aporte', rotulo: 'aporte' },
  { f: 'transferencia', rotulo: 'transferência' }, { f: 'categoria', rotulo: 'só categoria' }, { f: 'comDiferenca', rotulo: 'com diferença' },
]
/** a etiqueta do tipo na linha (lei `.ctp` · `.tt-*`) */
const ETIQUETA_DO_TIPO: Partial<Record<ConciliadaDTO['tipo'], keyof typeof C.tipo>> = {
  parcela: 'PARCELA', fatura: 'FATURA', aporte: 'APORTE', transferencia: 'TRANSF', categoria: 'CATEGORIA',
}
/** a pergunta do desfazer, por tipo (gramática R102: na linha, com o efeito daquela linha) */
const PERGUNTA_DO_DESFAZER: Record<ConciliadaDTO['tipo'], string> = {
  par: 'desfazer este casamento?', grupo: 'desfazer este casamento?', avulsa: 'trazer de volta?',
  parcela: 'desfazer o pagamento da parcela?', fatura: 'desfazer o pagamento da fatura?', aporte: 'desfazer o aporte?',
  transferencia: 'desfazer o par?', categoria: 'desfazer a categoria?',
}
const PONTE = (t: ConciliadaDTO['tipo']) => t === 'parcela' || t === 'fatura' || t === 'aporte' || t === 'transferencia'

export function VistaDasConciliadas({ empresaId, categorias, frequentes, onVoltar, onMudouAMesa }: {
  empresaId: string
  categorias: CategoriaDoMenu[]
  frequentes: { EXPENSE: string[]; INCOME: string[] }
  onVoltar: () => void
  onMudouAMesa: () => void
}) {
  const [r, setR] = useState<Resposta | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [periodo, setPeriodo] = useState<{ de: string; ate: string } | null>(null)
  const [editaPeriodo, setEditaPeriodo] = useState(false)
  const [banco, setBanco] = useState('')
  const [busca, setBusca] = useState('')
  const [buscaFeita, setBuscaFeita] = useState('')
  const [filtro, setFiltro] = useState<FiltroDasConciliadas>('todas')
  const [aberta, setAberta] = useState<string | null>(null)
  const [confirmando, setConfirmando] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [erros, setErros] = useState<Record<string, string>>({})
  const [trocando, setTrocando] = useState<string | null>(null)
  const [carregandoMais, setCarregandoMais] = useState(false)
  const fim = useRef<HTMLDivElement | null>(null)
  const avisarAMesa = useRef(onMudouAMesa)
  avisarAMesa.current = onMudouAMesa
  const buscaRef = useRef<HTMLInputElement | null>(null)

  const url = useCallback((cursor: string | null) => {
    const q = new URLSearchParams({ empresaId, filtro })
    if (periodo) { q.set('de', periodo.de); q.set('ate', periodo.ate) }
    if (banco) q.set('banco', banco)
    if (buscaFeita.trim()) q.set('busca', buscaFeita.trim())
    if (cursor) q.set('cursor', cursor)
    return `/api/conciliacao/conciliadas?${q}`
  }, [empresaId, filtro, periodo, banco, buscaFeita])

  const carregar = useCallback(async () => {
    try {
      const res = await fetch(url(null))
      const j = await res.json()
      if (!res.ok) throw new Error(j.erro ?? 'Não consegui ler as conciliadas.')
      setR(j); setErro(null)
      if (!periodo) setPeriodo(j.periodo)
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não consegui ler as conciliadas.') }
  }, [url, periodo])
  useEffect(() => { void carregar() }, [carregar])
  useEffect(() => { const t = setTimeout(() => setBuscaFeita(busca), 250); return () => clearTimeout(t) }, [busca])

  // ⭐ R97 — rolagem contínua: o rodapé visível pede o próximo lote de 100
  const maisUm = useCallback(async (cursor: string) => {
    setCarregandoMais(true)
    try {
      const res = await fetch(url(cursor))
      const j: Resposta = await res.json()
      if (res.ok) setR((x) => (x ? { ...x, itens: [...x.itens, ...j.itens.filter((i) => !x.itens.some((y) => y.linhaId === i.linhaId))], proximo: j.proximo } : j))
    } finally { setCarregandoMais(false) }
  }, [url])
  const proximo = r?.proximo ?? null
  useEffect(() => {
    const el = fim.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const o = new IntersectionObserver((es) => { if (proximo && !carregandoMais && es.some((e) => e.isIntersecting)) void maisUm(proximo) }, { rootMargin: '400px' })
    o.observe(el)
    return () => o.disconnect()
  }, [maisUm, proximo, carregandoMais])

  // ⭐ R78 — Esc volta pra mesa (fecha antes a confirmação, e tira o foco da busca)
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const alvo = ev.target as HTMLElement | null
      const digitando = !!alvo && (alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA' || alvo.tagName === 'SELECT')
      if (ev.key === 'Escape') {
        ev.preventDefault()
        if (digitando) alvo!.blur()
        else if (confirmando) setConfirmando(null)
        else onVoltar()
      } else if (ev.key === '/' && !digitando) { ev.preventDefault(); buscaRef.current?.focus() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [confirmando, onVoltar])

  const desfazer = useCallback(async (c: ConciliadaDTO) => {
    setOcupado(c.linhaId)
    try {
      // ⭐ v7 R118 — cada tipo pela SUA porta: transferência pelo unpair (o mesmo do "U" da mesa), o resto pela mesa
      const res = c.desfazer.modo === 'unpair' && c.transferGroupId
        ? await fetch(`/api/transferencias/${c.transferGroupId}/unpair`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ naoEPar: true }) })
        : await fetch('/api/conciliacao/desfazer-na-mesa', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ empresaId, txId: c.linhaId, categoriaAnterior: null, esperado: c.desfazer.esperado }),
        })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.erro ?? 'Não consegui desfazer — nada foi alterado.')
      setConfirmando(null); setAberta(null)
      setR((x) => (x ? { ...x, itens: x.itens.filter((i) => i.linhaId !== c.linhaId) } : x))
      void carregar()
      avisarAMesa.current()
    } catch (e) {
      setErros((x) => ({ ...x, [c.linhaId]: e instanceof Error ? e.message : 'Não consegui desfazer.' }))
    } finally { setOcupado(null) }
  }, [empresaId, carregar])

  const trocarCategoria = useCallback(async (c: ConciliadaDTO, contaId: string | null, nova: string) => {
    setOcupado(c.linhaId)
    try {
      for (const id of alvosDaTrocaDeCategoria(c, contaId, nova)) {
        const res = await fetch(`/api/transacoes/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ categoryId: nova }) })
        if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.erro ?? 'A categoria não gravou.') }
      }
      setTrocando(null)
      await carregar()
    } catch (e) {
      setErros((x) => ({ ...x, [c.linhaId]: e instanceof Error ? e.message : 'A categoria não gravou.' }))
    } finally { setOcupado(null) }
  }, [carregar])

  if (erro && !r) return <div className="py-6 text-[13px]" style={{ color: PELE.tinta2 }}>{erro} <button type="button" onClick={() => void carregar()} className="ml-2 underline">tentar de novo</button></div>

  const per = periodo ?? r?.periodo
  const padrao = ultimos30Dias()
  const ehPadrao = !!per && per.de === padrao.de && per.ate === padrao.ate
  const topo = (
    <div className="mb-2 flex flex-wrap items-center gap-4" data-topo-conciliadas>
      <h2 className="text-[24px] font-bold tracking-[-.02em]" style={{ color: ACABAMENTO.branco }}>Conciliadas</h2>
      {r && <span className="whitespace-nowrap tabular-nums" style={{ fontSize: C.px.count, color: PELE.tinta2 }} data-contagem-conciliadas>
        <b style={{ color: ACABAMENTO.branco, fontSize: C.px.countB }}>{r.noPeriodo.toLocaleString('pt-BR')}</b> {ehPadrao ? 'nos últimos 30 dias' : per ? `de ${diaBR(per.de)} a ${diaBR(per.ate)}` : ''} · {r.desdeOComeco.toLocaleString('pt-BR')} desde o começo</span>}
      <input ref={buscaRef} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="/ buscar — extrato, conta, valor, nº da nota…" data-busca-conciliadas
        className="min-w-[210px] max-w-[400px] flex-1 rounded-[12px] border px-[14px] py-[9px] text-[13px]" style={{ background: ACABAMENTO.vidro, borderColor: PELE.linha, color: PELE.tinta }} />
      {per && (editaPeriodo ? (
        <span className="flex items-center gap-1" data-periodo-edita>
          <input type="date" value={per.de} onChange={(e) => e.target.value && setPeriodo({ ...per, de: e.target.value })} className="rounded-[10px] border px-2 py-[6px]" style={{ fontSize: C.px.per, background: C.per.fundo, borderColor: PELE.linha, color: PELE.tinta }} />
          →<input type="date" value={per.ate} onChange={(e) => e.target.value && setPeriodo({ ...per, ate: e.target.value })} className="rounded-[10px] border px-2 py-[6px]" style={{ fontSize: C.px.per, background: C.per.fundo, borderColor: PELE.linha, color: PELE.tinta }} />
          <button type="button" onClick={() => setEditaPeriodo(false)} className="px-1 font-extrabold" style={{ color: PELE.tinta2 }}>✓</button>
        </span>
      ) : (
        <button type="button" onClick={() => setEditaPeriodo(true)} className="whitespace-nowrap rounded-[12px] border px-[13px] py-[9px] font-bold tabular-nums" style={{ fontSize: C.px.per, background: C.per.fundo, borderColor: PELE.linha, color: PELE.tinta2 }} data-periodo>
          {ehPadrao ? 'últimos 30 dias' : `${diaBR(per.de)} → ${diaBR(per.ate)}`} ⌄</button>
      ))}
      <select value={banco} onChange={(e) => setBanco(e.target.value)} className="whitespace-nowrap rounded-[12px] border px-[13px] py-[9px] font-bold" style={{ fontSize: C.px.per, background: C.per.fundo, borderColor: PELE.linha, color: PELE.tinta2 }} data-banco-conciliadas>
        <option value="">todos os bancos ⌄</option>
        {(r?.bancos ?? []).map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
      </select>
      <button type="button" onClick={onVoltar} className="rounded-[12px] border px-[15px] py-[10px] font-extrabold" style={{ fontSize: C.px.volta, background: C.volta.fundo, borderColor: PELE.linha, color: PELE.tinta2 }} data-volta-mesa>← mesa</button>
    </div>
  )

  return (
    <div data-vista-conciliadas>
      {topo}
      <div className="mx-[2px] mb-[14px] mt-[6px] flex flex-wrap gap-2" data-chips-conciliadas>
        {CHIPS.map((ch) => {
          const n = r ? r.contagens[ch.f] : null
          const on = filtro === ch.f
          return (
            <button key={ch.f} type="button" onClick={() => setFiltro(ch.f)} aria-pressed={on} data-chip-conciliadas={ch.f}
              className="rounded-full border px-[13px] py-[6px] font-extrabold" style={{ fontSize: C.px.chip, ...(on ? { background: C.chip.on, color: ACABAMENTO.branco, borderColor: 'transparent', boxShadow: C.chip.onSombra } : { background: C.chip.fundo, borderColor: PELE.linha, color: PELE.tinta2 }) }}>
              {ch.rotulo}{n != null ? ` · ${n.toLocaleString('pt-BR')}` : ''}</button>
          )
        })}
      </div>
      <div data-linhas-conciliadas>
        {r?.itens.map((c) => (
          <LinhaConciliada key={c.linhaId} c={c} aberta={aberta === c.linhaId} confirmando={confirmando === c.linhaId} ocupado={ocupado === c.linhaId} erro={erros[c.linhaId] ?? null}
            trocando={trocando} categorias={categorias} frequentes={frequentes}
            onAbrir={() => setAberta(aberta === c.linhaId ? null : c.linhaId)}
            onPedirDesfazer={() => setConfirmando(c.linhaId)} onCancelar={() => setConfirmando(null)} onDesfazer={() => void desfazer(c)}
            onTrocar={(k) => setTrocando(trocando === k ? null : k)} onEscolher={(contaId, cat) => void trocarCategoria(c, contaId, cat)} />
        ))}
        {r && r.itens.length === 0 && <div className="py-8 text-center text-[14px] font-bold" style={{ color: PELE.tinta2 }} data-vazio>{buscaFeita ? `nada conciliado bate com «${buscaFeita}»` : 'nada conciliado neste período'}</div>}
        {!r && <div className="py-6 text-[13px]" style={{ color: PELE.tinta2 }}>carregando as conciliadas…</div>}
      </div>
      <div ref={fim} className="px-0 pb-[2px] pt-2 text-center font-bold tabular-nums" style={{ fontSize: C.px.rodape, color: PELE.tinta3 }} data-rodape-conciliadas>
        {r?.proximo ? (carregandoMais ? 'carregando +100…' : '↓ rolar carrega +100') : r && r.itens.length ? `${r.itens.length.toLocaleString('pt-BR')} de ${r.contagens.todas.toLocaleString('pt-BR')}` : ''}
      </div>
    </div>
  )
}

export function LinhaConciliada({ c, aberta, confirmando, ocupado, erro, trocando, categorias, frequentes, onAbrir, onPedirDesfazer, onCancelar, onDesfazer, onTrocar, onEscolher }: {
  c: ConciliadaDTO; aberta: boolean; confirmando: boolean; ocupado: boolean; erro: string | null
  trocando: string | null; categorias: CategoriaDoMenu[]; frequentes: { EXPENSE: string[]; INCOME: string[] }
  onAbrir: () => void; onPedirDesfazer: () => void; onCancelar: () => void; onDesfazer: () => void
  onTrocar: (chave: string) => void; onEscolher: (contaId: string | null, categoria: string) => void
}) {
  const saida = c.valor < 0
  const conta = c.contas[0]
  const comoVence = (iso: string | null) => (!iso ? null : iso < c.data.slice(0, 10) ? `venceu ${diaBR(iso)}` : `vence ${diaBR(iso)}`)
  const subDaConta = (k: typeof conta) => [comoVence(k.vencimento), k.nota ? `NF ${nf(k.nota)} ✓` : null].filter(Boolean).join(' · ')
  const tipoChip = c.tipo === 'grupo'
    ? <span className="ml-2 flex-none rounded-full px-[10px] py-[3px] text-[10.5px] font-extrabold" style={{ background: ACABAMENTO.evRox.bg, color: ACABAMENTO.evRox.cor }} data-chip-tipo="grupo">GRUPO · {c.contas.length} NOTAS</span>
    : c.tipo === 'avulsa' ? <span className="ml-2 flex-none rounded-full px-[10px] py-[3px] text-[10.5px] font-extrabold" style={{ background: ACABAMENTO.evAmb.bg, color: ACABAMENTO.evAmb.cor }} data-chip-tipo="avulsa">AVULSA</span>
      : ETIQUETA_DO_TIPO[c.tipo] ? <span className="ml-2 flex-none whitespace-nowrap rounded-full px-2 py-[3px] font-black tracking-[.4px]" style={{ fontSize: C.px.tipo, background: C.tipo[ETIQUETA_DO_TIPO[c.tipo]!].fundo, color: C.tipo[ETIQUETA_DO_TIPO[c.tipo]!].tinta }} data-chip-tipo={c.tipo}>{ETIQUETA_DO_TIPO[c.tipo]}</span> : null
  const dir = c.alvo
    ? <div className="min-w-0 truncate font-bold" style={{ color: PELE.tinta }} data-alvo>{c.alvo}</div>
    : c.tipo === 'avulsa'
    ? <div className="min-w-0 truncate font-bold" style={{ color: PELE.tinta }}>arquivada como despesa avulsa{c.avulsa?.motivo && <span className="font-semibold" style={{ fontSize: C.px.sub, color: PELE.tinta3 }}> · motivo: {c.avulsa.motivo}</span>}</div>
    : c.tipo === 'grupo'
      ? <div className="min-w-0 truncate font-bold" style={{ color: PELE.tinta }}>soma de {c.contas.length} notas{!c.diferenca && <span className="font-semibold" style={{ fontSize: C.px.sub, color: PELE.tinta3 }}> · soma fecha ✓</span>}</div>
      : <div className="min-w-0 truncate font-bold" style={{ color: PELE.tinta }}>{conta.descricao}{subDaConta(conta) && <span className="font-semibold" style={{ fontSize: C.px.sub, color: PELE.tinta3 }}> · {subDaConta(conta)}</span>}</div>
  const dif = c.tipo === 'avulsa' || c.tipo === 'categoria' ? null : PONTE(c.tipo)
    ? <span className="whitespace-nowrap rounded-full px-[9px] py-[3px] font-extrabold" style={{ fontSize: C.px.dif, background: C.difZero.fundo, color: C.difZero.tinta }} data-dif="zero">ao centavo ✓</span>
    : c.diferenca
    ? <span className="whitespace-nowrap rounded-full px-[9px] py-[3px] font-extrabold tabular-nums" style={{ fontSize: C.px.dif, background: C.dif.fundo, color: C.dif.tinta }} data-dif>{c.diferenca.valor > 0 ? '+' : '−'}{fmt(Math.abs(c.diferenca.valor))} {c.diferenca.motivo ?? 'diferença'}</span>
    : <span className="whitespace-nowrap rounded-full px-[9px] py-[3px] font-extrabold" style={{ fontSize: C.px.dif, background: C.difZero.fundo, color: C.difZero.tinta }} data-dif="zero">ao centavo ✓</span>
  const botaoDesfazer = (txt: string, grande?: boolean) => (
    <button type="button" onClick={(e) => { e.stopPropagation(); onPedirDesfazer() }} disabled={ocupado}
      className={`whitespace-nowrap rounded-[9px] text-center font-extrabold hover:bg-[var(--hv)] ${grande ? 'px-[14px] py-[7px]' : 'px-2 py-[5px]'}`}
      style={{ fontSize: C.px.desfazer, color: C.desfazer.tinta, border: C.desfazer.borda, ['--hv' as string]: C.desfazer.hover }} data-desfazer-conciliada>{txt}</button>
  )

  return (
    <>
      <div role="button" tabIndex={0} onClick={onAbrir} onKeyDown={(e) => { if (e.key === 'Enter') onAbrir() }} aria-expanded={aberta}
        className="mb-2 grid cursor-pointer grid-cols-[1fr_100px] items-center gap-[10px] rounded-[13px] border px-[14px] py-[10px] hover:border-[var(--bo)] hover:bg-[var(--fo)] min-[1100px]:grid-cols-[88px_1.05fr_104px_26px_1.2fr_224px_108px_118px] [&>*]:min-w-0"
        style={{ fontSize: C.px.linha, background: aberta ? C.linha.fundoOn : C.linha.fundo, borderColor: aberta ? C.linha.bordaOn : PELE.linha, ['--bo' as string]: C.linha.bordaOn, ['--fo' as string]: C.linha.fundoOn }}
        data-conciliada={c.linhaId} data-tipo={c.tipo}>
        <div className="flex flex-col items-start gap-1 font-bold" style={{ fontSize: C.px.data, color: PELE.tinta2 }}><span>{diaBR(c.data)}</span><ChipDoBanco conta={c.banco.nome} /></div>
        <div className="flex min-w-0 items-center font-extrabold" style={{ color: PELE.tinta }}><span className="min-w-0 truncate">{c.descricao}</span>{tipoChip}</div>
        <div className="whitespace-nowrap text-right font-extrabold tabular-nums" style={{ color: saida ? C.valor : ACABAMENTO.faixaTinta }}>{saida ? '−' : '+'} {fmt(Math.abs(c.valor))}</div>
        <div className="text-center text-[14px] font-black" style={{ color: C.seta }}>⇄</div>
        {dir}
        <div className="flex min-w-0 flex-nowrap gap-[6px] overflow-hidden">
          {c.categoria && c.tipo !== 'categoria' && <span className="truncate whitespace-nowrap rounded-full px-[9px] py-[3px] font-extrabold" style={{ fontSize: C.px.cat, background: C.cat.fundo, color: C.cat.tinta }} data-categoria>{c.categoria.nome}</span>}
          {dif}
        </div>
        <div className="whitespace-nowrap" style={{ fontSize: C.px.quem, color: PELE.tinta3 }} data-quem>{[quem(c.quem), quando(c.quando)].filter(Boolean).join(' · ')}</div>
        {botaoDesfazer(c.tipo === 'avulsa' ? '↩ trazer de volta' : c.tipo === 'transferencia' ? 'desfazer (par)' : 'desfazer')}
      </div>

      {confirmando && (
        <div className="mx-[2px] -mt-[2px] mb-[10px] flex flex-wrap items-center gap-3 rounded-[11px] px-[14px] py-[9px] font-extrabold" style={{ fontSize: C.px.confirma, background: C.confirma.fundo, border: C.confirma.borda, color: C.confirma.tinta }} data-confirma-desfazer={c.linhaId}>
          <span>{PERGUNTA_DO_DESFAZER[c.tipo]}</span>
          <span className="tabular-nums opacity-85" data-efeito>{c.efeitoDoDesfazer}</span>
          <button type="button" onClick={onDesfazer} disabled={ocupado} className="ml-auto rounded-[9px] px-[14px] py-[6px]" style={{ background: C.confirma.sim, color: ACABAMENTO.branco }} data-sim>{ocupado ? '…' : c.tipo === 'avulsa' ? 'trazer' : 'desfazer'}</button>
          <button type="button" onClick={onCancelar} className="rounded-[9px] border px-[14px] py-[6px]" style={{ borderColor: PELE.linha, color: PELE.tinta2 }} data-nao>não</button>
        </div>
      )}

      {aberta && (
        <div className="-mt-[2px] mb-3 grid grid-cols-1 gap-[14px] min-[1100px]:grid-cols-[1fr_92px_1fr]" data-par-aberto={c.linhaId}>
          <LadoDoBanco l={{ conta: c.banco.nome, data: c.data, sentido: saida ? 'SAIDA' : 'ENTRADA', descricao: c.descricao, valor: c.valor }} />
          <div className="flex flex-row items-center justify-center gap-[7px] min-[1100px]:flex-col">
            <span className="flex h-16 w-16 items-center justify-center rounded-full text-[24px] font-black min-[1100px]:h-[66px] min-[1100px]:w-[66px]" style={{ background: ACABAMENTO.okGo, color: ACABAMENTO.okGoTinta, boxShadow: ACABAMENTO.okGoSombra }}>✓</span>
            <span className="font-extrabold tracking-[.04em]" style={{ fontSize: VIDA.px.legenda, color: VIDA.mk }}>{c.tipo === 'avulsa' ? 'arquivada' : PONTE(c.tipo) || c.tipo === 'categoria' ? 'resolvida' : 'casada'}</span>
          </div>
          <div className="min-w-0 rounded-[16px] border px-4 py-[13px]" style={{ background: VIDA.papelFundo, borderColor: PELE.papelb, boxShadow: VIDA.cartaoSombra, color: PELE.ink }} data-lado="sistema">
            <div><EtiquetaDeModo modo="FEITA" /></div>
            {c.alvo ? (
              <>
                <div className="flex items-baseline gap-2"><div className="min-w-0 break-words font-extrabold" style={{ fontSize: VIDA.px.alvo }} data-alvo-aberto>{c.alvo}</div><div className="ml-auto whitespace-nowrap font-extrabold tabular-nums" style={{ fontSize: VIDA.px.dinheiro }}>R$ {fmt(Math.abs(c.valor))}</div></div>
                <div style={{ fontSize: VIDA.px.sub, color: PELE.ink2 }} data-efeito-aberto>se desfizer: {c.efeitoDoDesfazer}</div>
              </>
            ) : c.tipo === 'avulsa' ? (
              <>
                <div className="flex items-baseline gap-2"><div className="min-w-0 font-extrabold" style={{ fontSize: VIDA.px.alvo }}>despesa avulsa</div><div className="ml-auto whitespace-nowrap font-extrabold tabular-nums" style={{ fontSize: VIDA.px.dinheiro }}>R$ {fmt(Math.abs(c.valor))}</div></div>
                {c.avulsa?.motivo && <div style={{ fontSize: VIDA.px.sub, color: PELE.ink2 }}>motivo: {c.avulsa.motivo}</div>}
              </>
            ) : c.contas.map((k) => (
              <div key={k.id} className="mt-[3px]" data-conta-casada={k.id}>
                <div className="flex items-baseline gap-2"><div className="min-w-0 break-words font-extrabold" style={{ fontSize: c.tipo === 'grupo' ? VIDA.px.sub : VIDA.px.alvo }}>{k.descricao}</div><div className="ml-auto whitespace-nowrap font-extrabold tabular-nums" style={{ fontSize: c.tipo === 'grupo' ? VIDA.px.sub : VIDA.px.dinheiro }}>R$ {fmt(k.valor)}</div></div>
                {subDaConta(k) && <div style={{ fontSize: VIDA.px.sub, color: PELE.ink2 }}>{subDaConta(k)}</div>}
                {c.tipo === 'grupo' && <SeletorDaTroca chave={`${c.linhaId}:${k.id}`} atual={k.categoria?.nome ?? null} sentido={saida ? 'SAIDA' : 'ENTRADA'} aberto={trocando === `${c.linhaId}:${k.id}`} categorias={categorias} frequentes={frequentes} onAbrir={onTrocar} onEscolher={(cat) => onEscolher(k.id, cat)} ocupado={ocupado} />}
              </div>
            ))}
            {c.diferenca && c.diferenca.filho && (
              <div className="mt-2 flex flex-wrap gap-[6px]"><span className="rounded-full px-[10px] py-[3px] text-[10.5px] font-extrabold tabular-nums" style={{ background: ACABAMENTO.evAmb.bg, color: ACABAMENTO.evAmb.cor }} data-filho>+{fmt(Math.abs(c.diferenca.valor))} → {c.diferenca.destino ?? 'despesa financeira'} · lançamento filho ✓</span></div>
            )}
            {(c.quem || c.quando) && <div className="mt-[7px]" style={{ fontSize: VIDA.px.sub, color: PELE.ink2 }} data-rastro-conciliada>{c.tipo === 'avulsa' ? 'arquivada' : PONTE(c.tipo) || c.tipo === 'categoria' ? 'resolvida' : 'casada'} por <b>{quem(c.quem) || '—'}</b> · {quando(c.quando)} · rastro ✓</div>}
            <div className="mt-[9px] flex flex-wrap items-center gap-2">
              {botaoDesfazer(c.tipo === 'avulsa' ? '↩ trazer de volta' : 'desfazer — volta pra mesa', true)}
              {c.tipo !== 'grupo' && !PONTE(c.tipo) && <SeletorDaTroca chave={`${c.linhaId}:${conta?.id ?? 'linha'}`} atual={c.categoria?.nome ?? null} sentido={saida ? 'SAIDA' : 'ENTRADA'} aberto={trocando === `${c.linhaId}:${conta?.id ?? 'linha'}`} categorias={categorias} frequentes={frequentes} onAbrir={onTrocar} onEscolher={(cat) => onEscolher(conta?.id ?? null, cat)} ocupado={ocupado} />}
            </div>
            {erro && <div className="mt-2 text-[12px] font-semibold" style={{ color: PELE.ros2 }} data-erro-conciliada>{erro}</div>}
          </div>
        </div>
      )}
      {!aberta && erro && <div className="-mt-1 mb-2 px-[14px] text-[12px] font-semibold" style={{ color: PELE.ros2 }} data-erro-conciliada>{erro}</div>}
    </>
  )
}

/**
 * ⭐ R85 na vista — o seletor da categoria: as MAIS USADAS do tipo primeiro + busca completa
 * (`opcoesDaCategoria` + `secoesDaMesa`, as mesmas réguas da mesa). Grava pelo PUT de hoje.
 */
function SeletorDaTroca({ chave, atual, sentido, aberto, categorias, frequentes, onAbrir, onEscolher, ocupado }: {
  chave: string; atual: string | null; sentido: 'SAIDA' | 'ENTRADA'; aberto: boolean; categorias: CategoriaDoMenu[]; frequentes: { EXPENSE: string[]; INCOME: string[] }
  onAbrir: (chave: string) => void; onEscolher: (categoria: string) => void; ocupado: boolean
}) {
  const [q, setQ] = useState('')
  // ⭐ v11 R126 — a troca na vista lê o MESMO menu da mesa (transferências e aplicações incluídas)
  const validas = useMemo(() => secoesDaMesa(categorias, sentido).flatMap((s) => s.itens), [categorias, sentido])
  const freq = opcoesDaCategoria(validas, frequentes[sentido === 'SAIDA' ? 'EXPENSE' : 'INCOME'])
  return (
    <span className="inline-flex flex-col" data-troca-categoria={chave}>
      <button type="button" onClick={(e) => { e.stopPropagation(); onAbrir(chave) }} disabled={ocupado} aria-expanded={aberto}
        className="rounded-[9px] border bg-white px-[11px] py-[6px] text-left font-bold" style={{ fontSize: C.px.chip, borderColor: GRAMATICA.sel.borda, color: PELE.ink }} data-abrir-troca>
        categoria · {atual ?? '—'} ⌄</button>
      {aberto && (
        <span className="mt-2 block" onClick={(e) => e.stopPropagation()} data-seletor-categoria>
          <span className="flex flex-wrap gap-[5px]">
            {freq.frequentes.map((cat, i) => (
              <button key={cat.id} type="button" onClick={() => onEscolher(cat.id)} className="rounded-full px-[9px] py-[3px] text-[10.5px] font-extrabold" data-chip-categoria={cat.id}
                style={{ background: i === 0 ? ACABAMENTO.ev.bg : ACABAMENTO.evAmb.bg, color: i === 0 ? ACABAMENTO.ev.cor : ACABAMENTO.evAmb.cor }}>{cat.name}{i === 0 ? ' · frequente' : ''}</button>
            ))}
          </span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="buscar categoria…" data-busca-categoria
            className="mt-2 h-8 w-full rounded-[10px] border px-3 text-[12.5px]" style={{ background: PELE.banco, borderColor: PELE.papelb, color: PELE.ink }} />
          {q.trim() && (
            <span className="mt-1 flex max-h-[150px] flex-wrap gap-[5px] overflow-y-auto">
              {validas.filter((cat) => cat.name.toLowerCase().includes(q.toLowerCase())).map((cat) => (
                <button key={cat.id} type="button" onClick={() => onEscolher(cat.id)} className="rounded-full px-[9px] py-[3px] text-[10.5px] font-bold" style={{ background: PELE.banco, color: PELE.ink2, boxShadow: PELE.shc }}>{cat.name}</button>
              ))}
            </span>
          )}
        </span>
      )}
    </span>
  )
}
