'use client'
// ⭐⭐⭐ RECEBIMENTOS v3 — A PORTA DA MERCADORIA (lei docs/recebimentos-referencia-v3.html · R178–R188).
//
// A página só ORQUESTRA: busca de dados, abas, busca, ordem, teclado. As decisões moram em funções com dono:
//   a natureza da nota e o par  → lib/stock/recebimentos/natureza.ts (R178/R187)
//   a ordem e os contadores     → lib/stock/recebimentos/fila-da-tela.ts (R186 ③)
//   o prazo SEFAZ               → lib/stock/recebimentos/prazo-sefaz.ts (R183)
//   a busca que não pula        → lib/ui/busca-que-nao-pula.ts (R189)
// ⛔ Tudo que existia segue (R95): conferir, recebidas + recibo, ajustar parcelas, pra depois, recusar, buscar pela
//    chave, exportar CSV, entrada manual, boletos da fila, notas sem vencimento.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Download, Info, PackagePlus, Search, CalendarDays, Archive, Link2 } from 'lucide-react'
import { ANCORAS } from '@/components/perguntas/ancoras'
import { ESPERA_DA_BUSCA_MS, gravarNaUrl, useListaQueNaoEncolhe } from '@/lib/ui/busca-que-nao-pula'
import { casaBusca, casaDigitos } from '@/lib/busca-texto'
import { mesCorrente } from '@/lib/periodo/mes-corrente'
import { baixarCsv, hojeArquivo } from '@/lib/format/csv-cliente'
import { contadores, filtrarPorAba, ordenarFila, estadoDaLinha, type Aba, type Ordem } from '@/lib/stock/recebimentos/fila-da-tela'
import { CardFilaBoletos } from '@/components/estoque/card-fila-boletos'
import { ListaNotasSemVencimento } from '@/components/estoque/lista-notas-sem-vencimento'
import { AjustarParcelasDaNota } from '@/components/estoque/ajustar-parcelas-da-nota'
import { KpisDaFila } from '@/components/recebimentos/kpis'
import { FerramentasDaFila, CabecalhoDaFila, LinhaDaFila, LinhaArquivada, LinhaRecebida, RodapeDaFila, VazioDaAba } from '@/components/recebimentos/fila-v3'
import { PerguntasDaFila, paresDaFila, type ParDaFila } from '@/components/recebimentos/perguntas-da-fila'
import { DialogoRecusar, DialogoBuscarChave } from '@/components/recebimentos/dialogos'
import { ddmmaaaa, type DadosDaFila, type EntradaManual, type NotaDaFila } from '@/components/recebimentos/tipos'

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const ABAS_VALIDAS: Aba[] = ['fila', 'prontas', 'novo', 'nao', 'depois', 'arquivadas', 'recebidas']
const ORDENS: Ordem[] = ['declarada', 'valor', 'espera', 'fornecedor', 'emissao', 'itens']
const somaMes = (m: string, d: number) => { const [a, b] = m.split('-').map(Number); const x = new Date(Date.UTC(a, b - 1 + d, 1)); return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, '0')}` }

/** os blocos da lista: a nota sozinha, ou o PAR (as duas notas coladas pela ordem declarada) */
function blocosDaLista(ls: NotaDaFila[]): NotaDaFila[][] {
  const out: NotaDaFila[][] = []
  for (let i = 0; i < ls.length; i++) {
    const n = ls[i], prox = ls[i + 1]
    if (n.natureza.par && prox && n.natureza.par.outraId === prox.id) { out.push([n, prox]); i++ }
    else out.push([n])
  }
  return out
}

export default function RecebimentosPage() {
  const params = useParams<{ id: string }>()
  const sp = useSearchParams()
  const id = params?.id ?? ''

  const [dados, setDados] = useState<DadosDaFila | null | undefined>(undefined)
  const [manuais, setManuais] = useState<EntradaManual[]>([])
  const [mes, setMes] = useState(() => sp.get('mes') ?? mesCorrente())
  const [aba, setAba] = useState<Aba>(() => (ABAS_VALIDAS.includes(sp.get('aba') as Aba) ? (sp.get('aba') as Aba) : 'fila'))
  const [ordem, setOrdem] = useState<Ordem>('declarada')
  const [dir, setDir] = useState<'asc' | 'desc'>('asc')
  const [busca, setBusca] = useState(() => sp.get('q') ?? '')
  const [buscaAplicada, setBuscaAplicada] = useState(() => (sp.get('q') ?? '').trim())
  const [foco, setFoco] = useState(0)
  const [recusando, setRecusando] = useState<NotaDaFila | null>(null)
  const [ajustando, setAjustando] = useState<string | null>(null)
  const [buscarChave, setBuscarChave] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const buscaRef = useRef<HTMLInputElement>(null) as React.RefObject<HTMLInputElement>
  const listaRef = useRef<HTMLDivElement>(null)
  const piso = useListaQueNaoEncolhe(listaRef, id)

  const recarregar = useCallback(async () => {
    if (!id) { setDados(null); return } // ⛔ sem empresa não há o que buscar: diz, nunca fica "carregando…"
    try {
      const r = await fetch(`/api/empresas/${id}/estoque/recebimentos?mes=${mes}`)
      const j = await r.json()
      setDados(j.recebimentos ?? null)
    } catch { setDados(null) }
  }, [id, mes])
  useEffect(() => { recarregar() }, [recarregar])
  useEffect(() => {
    if (!id) return
    fetch(`/api/empresas/${id}/estoque/entrada-manual`).then((x) => x.json()).then((j) => setManuais(j.entradas ?? [])).catch(() => setManuais([]))
  }, [id])

  // ⭐ R189 — a lista filtra 250 ms depois da última tecla; a URL guarda busca/aba/mês SEM navegar
  useEffect(() => { const t = setTimeout(() => setBuscaAplicada(busca.trim()), ESPERA_DA_BUSCA_MS); return () => clearTimeout(t) }, [busca])
  useEffect(() => {
    const u = new URLSearchParams(window.location.search)
    if (buscaAplicada) u.set('q', buscaAplicada); else u.delete('q')
    if (aba !== 'fila') u.set('aba', aba); else u.delete('aba')
    if (mes !== mesCorrente()) u.set('mes', mes); else u.delete('mes')
    gravarNaUrl(u)
  }, [buscaAplicada, aba, mes])

  const fila = useMemo(() => dados?.fila ?? [], [dados])
  const porId = useMemo(() => new Map(fila.map((n) => [n.id, n])), [fila])
  const casa = useCallback((nome: string | null, cnpj: string | null, chave?: string | null) => {
    const q = buscaAplicada
    return !q || casaBusca(nome ?? '', q) || casaDigitos(cnpj, q) || (!!chave && casaDigitos(chave, q))
  }, [buscaAplicada])
  const filaBuscada = useMemo(() => fila.filter((n) => casa(n.emitNome, n.emitCnpj, n.chave)), [fila, casa])
  const arquivadas = useMemo(() => (dados?.arquivadas ?? []).filter((a) => casa(a.emitNome, null, a.chave)), [dados, casa])
  const recebidas = useMemo(() => (dados?.recebidas ?? []).filter((r) => casa(r.emitNome, null, r.chave) || (!!r.nNF && r.nNF.includes(buscaAplicada))), [dados, casa, buscaAplicada])
  const cont = useMemo(() => ({ ...contadores(filaBuscada), arquivadas: arquivadas.length, recebidas: recebidas.length }), [filaBuscada, arquivadas, recebidas])
  const visiveis = useMemo(() => ordenarFila(filtrarPorAba(filaBuscada, aba), ordem, dir), [filaBuscada, aba, ordem, dir])
  const pares = useMemo(() => paresDaFila(fila), [fila])

  // os KPIs: só número medido
  const kpis = useMemo(() => {
    const todos = dados?.fila ?? []
    const compras = todos.filter((n) => n.natureza.trilho === 'COMPRA')
    const nao = todos.filter((n) => n.natureza.trilho === 'NAO_E_COMPRA')
    const arq = dados?.arquivadas ?? []
    const recs = dados?.recebidas ?? []
    const manuaisDoMes = manuais.filter((m) => (m.data ?? '').slice(0, 7) === mes)
    const s = (xs: Array<{ vNF?: number | null; valorTotal?: number }>) => xs.reduce((t, x) => t + (x.vNF ?? x.valorTotal ?? 0), 0)
    return {
      compras: { valor: s(compras), notas: compras.length },
      naoCompra: { valor: s(nao), devolucoes: nao.filter((n) => n.natureza.selos.some((x) => x.tipo === 'TPNF_ENTRADA' || x.tipo === 'CFOP_DEVOLUCAO')).length, pares: pares.length },
      recebidas: { valor: s(recs) + s(manuaisDoMes), entradas: recs.length + manuaisDoMes.length, guardadas: dados?.historicasCount ?? 0, mesRotulo: MESES[Number(mes.slice(5, 7)) - 1].slice(0, 3).toUpperCase() },
      arquivadas: { valor: s(arq), notas: arq.length, naoEMinha: arq.filter((a) => a.motivo === 'NAO_E_MINHA').length, recusadas: arq.filter((a) => a.motivo === 'RECUSADA_NA_ENTREGA' || a.motivo === 'NAO_CHEGOU').length, outras: arq.filter((a) => a.motivo === 'PAR_DEVOLUCAO').length },
      ritmo: dados?.ritmo ?? { medianaDias: null, p95Dias: null },
      sefaz: dados?.saudeSefaz ?? { ultimaConsulta: null, bloqueadaAte: null, consultas24h: 0, consumoIndevido24h: 0, lacunas24h: 0, manifestacoes: { agendadas: 0, rejeitadas: 0, noTeto: 0 }, cienciasComErro24h: 0 },
    }
  }, [dados, manuais, mes, pares])

  // ⭐ R186 ② — teclado: J/K anda, ↵ abre (nunca enquanto digita)
  useEffect(() => { setFoco(0) }, [aba, buscaAplicada])
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement
      if (alvo.closest('input,textarea,select,[contenteditable],[role="dialog"]')) return
      if (aba === 'arquivadas' || aba === 'recebidas') return
      if (e.key === 'j' || e.key === 'J') { e.preventDefault(); setFoco((f) => Math.min(visiveis.length - 1, f + 1)) }
      else if (e.key === 'k' || e.key === 'K') { e.preventDefault(); setFoco((f) => Math.max(0, f - 1)) }
      else if (e.key === 'Enter') {
        const n = visiveis[foco]
        if (n && estadoDaLinha(n) !== 'NAO_E_COMPRA') { e.preventDefault(); window.location.assign(`/empresas/${id}/estoque/recebimentos/${n.id}`) }
      } else if (e.key === '/') { e.preventDefault(); buscaRef.current?.focus({ preventScroll: true }) }
    }
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [visiveis, foco, aba, id])
  useEffect(() => { document.querySelector(`[data-linha="${visiveis[foco]?.id}"]`)?.scrollIntoView({ block: 'nearest' }) }, [foco, visiveis])

  const adiar = async (n: NotaDaFila, v: boolean) => {
    setErro(null)
    const r = await fetch(`/api/empresas/${id}/estoque/recebimentos/${n.id}/adiar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ adiar: v }) })
    if (!r.ok) setErro((await r.json().catch(() => null))?.erro ?? 'Não consegui mudar.')
    recarregar()
  }
  const arquivarPar = async (p: ParDaFila, confirmo: boolean): Promise<string | null> => {
    const r = await fetch(`/api/empresas/${id}/estoque/recebimentos/${p.dev.id}/arquivo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'ARQUIVAR_PAR', parNfeId: p.vendaId, confirmoQueEPar: confirmo }) })
    const j = await r.json().catch(() => null)
    await recarregar()
    return r.ok ? null : j?.erro ?? 'Não consegui arquivar o par.'
  }
  const desarquivar = async (nfeId: string) => {
    setErro(null)
    const r = await fetch(`/api/empresas/${id}/estoque/recebimentos/${nfeId}/arquivo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'DESARQUIVAR' }) })
    const j = await r.json().catch(() => null)
    if (!r.ok) setErro(j?.erro ?? 'Não consegui desarquivar.')
    else if (j?.continuamNaSefaz?.length) setErro('A nota voltou pra fila. A manifestação que já foi enviada continua registrada na SEFAZ — receber a nota registra a confirmação, que passa a valer (limite oficial: 2 por tipo, 90 dias).')
    recarregar()
  }
  const exportarCsv = () => {
    const linhas = aba === 'recebidas'
      ? recebidas.map((r) => [r.emitNome ?? '', r.nNF ?? '', ddmmaaaa(r.confirmadoEm), r.vNF, 'recebida'])
      : aba === 'arquivadas'
        ? arquivadas.map((a) => [a.emitNome ?? '', '', ddmmaaaa(a.dataEmissao), a.vNF, `arquivada · ${a.motivo}`])
        : visiveis.map((n) => [n.emitNome ?? '', n.emitCnpj ?? '', ddmmaaaa(n.dataEmissao), n.vNF, estadoDaLinha(n)])
    baixarCsv(`recebimentos-${aba}-${hojeArquivo()}`, ['Fornecedor', 'CNPJ/NF', 'Data', 'Valor', 'Estado'], linhas)
  }
  const proxOrdem = () => { const i = ORDENS.indexOf(ordem); setOrdem(ORDENS[(i + 1) % ORDENS.length]); setDir(ORDENS[(i + 1) % ORDENS.length] === 'valor' || ORDENS[(i + 1) % ORDENS.length] === 'espera' ? 'desc' : 'asc') }
  const ordenarPor = (o: Ordem) => { if (o === ordem) setDir((d) => (d === 'asc' ? 'desc' : 'asc')); else { setOrdem(o); setDir(o === 'valor' || o === 'espera' ? 'desc' : 'asc') } }

  const total = aba === 'arquivadas' ? arquivadas.length : aba === 'recebidas' ? recebidas.length : visiveis.length
  return (
    <div data-tela="recebimentos" className="vivo">
      <header className="top">
        <h1 className="ttl">RECEBIMENTOS</h1>
        <span className="mes num">
          <button type="button" aria-label="mês anterior" onClick={() => setMes((m) => somaMes(m, -1))} style={{ display: 'inline-flex', color: 'var(--rcb-ink3)' }}><ChevronLeft size={14} /></button>
          <CalendarDays size={13} />{MESES[Number(mes.slice(5, 7)) - 1]}{mes.slice(0, 4) !== mesCorrente().slice(0, 4) ? ` ${mes.slice(0, 4)}` : ''}
          <button type="button" aria-label="próximo mês" onClick={() => setMes((m) => somaMes(m, 1))} style={{ display: 'inline-flex', color: 'var(--rcb-ink3)' }}><ChevronRight size={14} /></button>
        </span>
        <span className="inf" title={`Notas emitidas contra o CNPJ, direto da SEFAZ (desde ${ddmmaaaa(dados?.dataCorte)}). O mês recorta só as recebidas; a fila mostra tudo que está esperando.`}><Info size={11} /></span>
        <span className="sp" />
        <button type="button" className="btn ghost" onClick={exportarCsv} disabled={total === 0}><Download size={14} />CSV</button>
        <button type="button" className="btn ghost" onClick={() => setBuscarChave(true)}><Search size={14} />buscar pela chave</button>
        <Link href={`/empresas/${id}/estoque/entrada-manual`} className="btn pri"><PackagePlus size={14} />entrada manual</Link>
      </header>

      {dados === undefined && <div className="ffoot" style={{ marginTop: 16 }}>carregando…</div>}
      {dados === null && <div className="pill p-ros" role="alert" style={{ marginTop: 16 }}>Não consegui carregar os recebimentos.</div>}
      {dados && (
        <>
          <KpisDaFila n={kpis} onAba={(a) => setAba(a)} />
          <div style={{ marginTop: 16 }}><PerguntasDaFila pares={pares} empresaId={id} onArquivarPar={arquivarPar} /></div>
          {erro && <div className="dica" role="alert" style={{ marginTop: 12 }}>{erro}</div>}

          <section className="card fila" data-testid="fila">
            <FerramentasDaFila aba={aba} onAba={setAba} cont={cont} ordem={ordem} onOrdem={proxOrdem} busca={busca} onBusca={setBusca} buscaRef={buscaRef} />
            <CabecalhoDaFila ordem={ordem} onOrdenar={ordenarPor} />
            <div ref={listaRef} style={{ minHeight: piso }} data-testid="lista-da-fila">
              {aba === 'arquivadas' && arquivadas.map((a) => <LinhaArquivada key={a.nfeId} a={a} onDesarquivar={() => desarquivar(a.nfeId)} />)}
              {aba === 'recebidas' && recebidas.map((r) => <LinhaRecebida key={r.nfeId} r={r} empresaId={id} />)}
              {aba !== 'arquivadas' && aba !== 'recebidas' && blocosDaLista(visiveis).map((bloco) => {
                const linha = (n: NotaDaFila) => {
                  const i = visiveis.indexOf(n)
                  return (
                    <LinhaDaFila
                      key={n.id} n={n} porId={porId} empresaId={id} foco={i === foco} aberta={false}
                      onFoco={() => setFoco(i)} onAjustar={() => setAjustando(n.id)} onAdiar={(v) => adiar(n, v)} onRecusar={() => setRecusando(n)}
                    />
                  )
                }
                if (bloco.length === 1) return linha(bloco[0])
                // ⭐ R187 — o par venda × devolução anda junto, numa caixa só, com o elo
                const dev = bloco.find((n) => n.natureza.par?.ladoDevolucao === 'ESTA') ?? bloco[1]
                const par = pares.find((p) => p.dev.id === dev.id)
                return (
                  <div className="par" key={`par-${dev.id}`} data-par-na-lista={dev.id}>
                    {bloco.map(linha)}
                    {par && !par.recebida && (par.prova === 'PROVADO'
                      ? <button type="button" className="elo btn amb sm" onClick={async () => setErro(await arquivarPar(par, false))}><Archive size={13} />arquivar o par</button>
                      : <a className="elo btn amb sm" href={`#${ANCORAS.PAR_DA_NOTA}`}><Link2 size={13} />é par?</a>)}
                  </div>
                )
              })}
              {total === 0 && <VazioDaAba aba={aba} />}
            </div>
            <RodapeDaFila mostrando={total} total={aba === 'arquivadas' || aba === 'recebidas' ? total : fila.length} />
          </section>

          <div style={{ marginTop: 16, display: 'grid', gap: 12 }}>
            <CardFilaBoletos empresaId={id} />
            <ListaNotasSemVencimento empresaId={id} />
          </div>
        </>
      )}

      {recusando && <DialogoRecusar empresaId={id} nfeId={recusando.id} fornecedor={recusando.emitNome ?? ''} valor={recusando.vNF} onFechar={() => setRecusando(null)} onRecusou={recarregar} />}
      {buscarChave && <DialogoBuscarChave empresaId={id} onAchou={() => { setBuscarChave(false); recarregar() }} onFechar={() => setBuscarChave(false)} />}
      {ajustando && <AjustarParcelasDaNota empresaId={id} nfeId={ajustando} onFechar={() => setAjustando(null)} onSalvo={() => { setAjustando(null); recarregar() }} />}
    </div>
  )
}
