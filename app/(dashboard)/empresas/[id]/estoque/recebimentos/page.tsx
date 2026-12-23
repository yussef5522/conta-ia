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
// ⛔⛔ R190 (v3.1, pente do dono 14/12 14:16): entre os KPIs e a lista NÃO EXISTE NADA — nem faixa, nem cartão, nem
//    pergunta, em nenhuma aba. O par é LINHA (R191); o erro de um gesto aparece no rodapé da lista, nunca no meio.
//    Os números dos cartões vêm de `numerosDosCartoes` (R194: o número do cartão é o da aba que ele abre).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Download, Info, PackagePlus, Search, CalendarDays, Archive } from 'lucide-react'
import { ESPERA_DA_BUSCA_MS, gravarNaUrl, useListaQueNaoEncolhe } from '@/lib/ui/busca-que-nao-pula'
import { casaBusca, casaDigitos } from '@/lib/busca-texto'
import { mesCorrente } from '@/lib/periodo/mes-corrente'
import { baixarCsv, hojeArquivo } from '@/lib/format/csv-cliente'
import { contadores, filtrarPorAba, ordenarFila, estadoDaLinha, type Aba, type Ordem } from '@/lib/stock/recebimentos/fila-da-tela'
import { numerosDosCartoes } from '@/lib/stock/recebimentos/numeros-dos-cartoes'
import { CardFilaBoletos } from '@/components/estoque/card-fila-boletos'
import { ListaNotasSemVencimento } from '@/components/estoque/lista-notas-sem-vencimento'
import { AjustarParcelasDaNota } from '@/components/estoque/ajustar-parcelas-da-nota'
import { KpisDaFila } from '@/components/recebimentos/kpis'
import { FerramentasDaFila, CabecalhoDaFila, LinhaDaFila, LinhaArquivada, LinhaRecebida, RodapeDaFila, VazioDaAba, type GestosDaLinha } from '@/components/recebimentos/fila-v3'
import { DialogoRecusar, DialogoBuscarChave } from '@/components/recebimentos/dialogos'
import { ddmmaaaa, ddmmaaaaBR, type DadosDaFila, type NotaDaFila } from '@/components/recebimentos/tipos'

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
  // ⭐ R189 — só o TECLADO (J/K) rola até a linha em foco; o foco que volta pra 0 numa busca/troca de aba nunca puxa a
  // tela (defensivo, 14/12: a linha 0 pode estar fora da dobra quando a lista é longa e o dono rolou)
  const focoPeloTeclado = useRef(false)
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
  // ⭐ R194 — os cartões: a MESMA régua das abas (função com dono), só número medido
  const kpis = useMemo(() => {
    const n = numerosDosCartoes({ fila: dados?.fila ?? [], arquivadas: dados?.arquivadas ?? [], recebidas: dados?.recebidas ?? [] })
    return {
      ...n,
      recebidas: { ...n.recebidas, guardadas: dados?.historicasCount ?? 0, mesRotulo: MESES[Number(mes.slice(5, 7)) - 1].slice(0, 3).toUpperCase() },
      ritmo: dados?.ritmo ?? { medianaDias: null, p95Dias: null },
      sefaz: dados?.saudeSefaz ?? { ultimaConsulta: null, ultimoDownloadBom: null, bloqueadaAte: null, consultas24h: 0, consumoIndevido24h: 0, lacunas24h: 0, manifestacoes: { agendadas: 0, rejeitadas: 0, noTeto: 0 }, cienciasComErro24h: 0, rejeitadasComMotivo: [] },
    }
  }, [dados, mes])

  // ⭐ R186 ② — teclado: J/K anda, ↵ abre (nunca enquanto digita)
  useEffect(() => { setFoco(0) }, [aba, buscaAplicada])
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement
      if (alvo.closest('input,textarea,select,[contenteditable],[role="dialog"]')) return
      if (aba === 'arquivadas' || aba === 'recebidas') return
      if (e.key === 'j' || e.key === 'J') { e.preventDefault(); focoPeloTeclado.current = true; setFoco((f) => Math.min(visiveis.length - 1, f + 1)) }
      else if (e.key === 'k' || e.key === 'K') { e.preventDefault(); focoPeloTeclado.current = true; setFoco((f) => Math.max(0, f - 1)) }
      else if (e.key === 'Enter') {
        const n = visiveis[foco]
        // ⭐ R191 ② — ↵ abre QUALQUER linha (a devolução e o par também), como o clique
        if (n) { e.preventDefault(); window.location.assign(`/empresas/${id}/estoque/recebimentos/${n.id}`) }
      } else if (e.key === '/') { e.preventDefault(); buscaRef.current?.focus({ preventScroll: true }) }
    }
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [visiveis, foco, aba, id])
  useEffect(() => {
    if (!focoPeloTeclado.current) return
    focoPeloTeclado.current = false
    document.querySelector(`[data-linha="${visiveis[foco]?.id}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [foco, visiveis])

  const adiar = async (n: NotaDaFila, v: boolean) => {
    setErro(null)
    const r = await fetch(`/api/empresas/${id}/estoque/recebimentos/${n.id}/adiar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ adiar: v }) })
    if (!r.ok) setErro((await r.json().catch(() => null))?.erro ?? 'Não consegui mudar.')
    recarregar()
  }
  const gestoDoArquivo = async (nfeId: string, corpo: Record<string, unknown>, falhou: string) => {
    setErro(null)
    const r = await fetch(`/api/empresas/${id}/estoque/recebimentos/${nfeId}/arquivo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
    const j = await r.json().catch(() => null)
    if (!r.ok) setErro(j?.erro ?? falhou)
    await recarregar()
  }
  // ⭐ R191 ② — o clique É a confirmação humana: no PROVÁVEL o botão manda a confirmação que o servidor exige
  const arquivarPar = (dev: NotaDaFila) => gestoDoArquivo(dev.id, { acao: 'ARQUIVAR_PAR', parNfeId: dev.natureza.par!.outraId, confirmoQueEPar: dev.natureza.par!.prova === 'PROVAVEL' }, 'Não consegui arquivar o par.')
  const desarquivar = async (nfeId: string) => {
    setErro(null)
    const r = await fetch(`/api/empresas/${id}/estoque/recebimentos/${nfeId}/arquivo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'DESARQUIVAR' }) })
    const j = await r.json().catch(() => null)
    if (!r.ok) setErro(j?.erro ?? 'Não consegui desarquivar.')
    else if (j?.continuamNaSefaz?.length) setErro('voltou pra fila · manifestação segue na SEFAZ')
    recarregar()
  }
  const gestos = (n: NotaDaFila): GestosDaLinha => ({
    onAjustar: () => setAjustando(n.id), onAdiar: (v) => adiar(n, v), onRecusar: () => setRecusando(n),
    onNaoEPar: (x, outraId, nao) => gestoDoArquivo(x.id, { acao: nao ? 'NAO_E_PAR' : 'DESFAZER_NAO_E_PAR', parNfeId: outraId }, 'Não consegui gravar.'),
    onArquivarDevolucao: (x) => gestoDoArquivo(x.id, { acao: 'ARQUIVAR_DEVOLUCAO_DE_COMPRA' }, 'Não consegui arquivar.'),
  })
  const exportarCsv = () => {
    const linhas = aba === 'recebidas'
      ? recebidas.map((r) => [r.emitNome ?? '', r.nNF ?? '', ddmmaaaaBR(r.confirmadoEm), r.vNF, r.tipo === 'MANUAL' ? 'entrada manual' : 'recebida'])
      : aba === 'arquivadas'
        ? arquivadas.map((a) => [a.emitNome ?? '', '', ddmmaaaaBR(a.dataEmissao), a.vNF, `arquivada · ${a.motivo}`])
        : visiveis.map((n) => [n.emitNome ?? '', n.emitCnpj ?? '', ddmmaaaaBR(n.dataEmissao), n.vNF, estadoDaLinha(n)])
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

          <section className="card fila" data-testid="fila">
            <FerramentasDaFila aba={aba} onAba={setAba} cont={cont} ordem={ordem} onOrdem={proxOrdem} busca={busca} onBusca={setBusca} buscaRef={buscaRef} />
            <CabecalhoDaFila aba={aba} ordem={ordem} onOrdenar={ordenarPor} />
            <div ref={listaRef} style={{ minHeight: piso }} data-testid="lista-da-fila">
              {aba === 'arquivadas' && arquivadas.map((a) => <LinhaArquivada key={a.nfeId} a={a} onDesarquivar={() => desarquivar(a.nfeId)} />)}
              {aba === 'recebidas' && recebidas.map((r) => <LinhaRecebida key={r.nfeId} r={r} empresaId={id} />)}
              {aba !== 'arquivadas' && aba !== 'recebidas' && blocosDaLista(visiveis).map((bloco) => {
                const linha = (n: NotaDaFila) => {
                  const i = visiveis.indexOf(n)
                  return <LinhaDaFila key={n.id} n={n} empresaId={id} foco={i === foco} aberta={false} onFoco={() => setFoco(i)} gestos={gestos(n)} />
                }
                if (bloco.length === 1) return linha(bloco[0])
                // ⭐ R191 ② — o par anda junto e tem 1 botão: "arquivar o par" (provado OU provável — o clique é a confirmação)
                const dev = bloco.find((n) => n.natureza.par?.ladoDevolucao === 'ESTA') ?? bloco[1]
                return (
                  <div className="par" key={`par-${dev.id}`} data-par-na-lista={dev.id}>
                    {bloco.map(linha)}
                    {dev.natureza.gesto === 'ARQUIVAR_PAR' && (
                      <button type="button" className="elo btn amb sm" data-arquivar-par={dev.id} onClick={() => arquivarPar(dev)}><Archive size={13} />arquivar o par</button>
                    )}
                  </div>
                )
              })}
              {total === 0 && <VazioDaAba aba={aba} />}
            </div>
            {erro && <div className="ffoot" role="alert"><span className="pill p-ros" style={{ whiteSpace: 'normal' }}>{erro}</span></div>}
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
