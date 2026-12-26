'use client'
// ⭐⭐⭐ RECEBIMENTOS v4 · A FILA E O PAINEL (lei docs/recebimentos-referencia-v4.html · R230–R237 · v4 parte 2, 24/12/2026).
//
// A página só ORQUESTRA: busca de dados, abas, filtros, ordem, seleção, teclado. As decisões moram em funções com dono:
//   os grupos e os números (cartão = aba = grupo) → lib/stock/recebimentos/fila-da-tela.ts (`gruposDaFila`, A6)
//   o painel (espera · boletos · barras)         → lib/stock/recebimentos/painel-da-fila.ts (R234)
//   a barra, o agrupar e a URL                    → lib/stock/recebimentos/filtros-da-mesa.ts (R235 ④ ⑤)
//   a natureza, o par e o selo                    → natureza.ts · selo-da-linha.ts (R187 · R191)
//   a busca que não pula                          → lib/ui/busca-que-nao-pula.ts (R189)
// Os andares (R231): topo (com a pílula da SEFAZ) → NA FILA + 4 cartões → PAINEL → A MESA. O 4º andar ("o preço que
// mexeu" · "quem vende mais barato") é da parte 5: até lá não aparece nem cartão vazio, nem aviso.
// ⛔ Nada some (R95): conferir, recebidas + recibo, ajustar parcelas, pra depois, recusar, não é par, arquivar o par,
//    buscar pela chave, exportar CSV, entrada manual, boletos e notas sem vencimento — cada peça tem casa (checklist).
// ⛔ O LOTE NÃO RECEBE (R237 ③) e ↵ SEMPRE abre a nota (R236 ④).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { Archive } from 'lucide-react'
import { ESPERA_DA_BUSCA_MS, gravarNaUrl, useListaQueNaoEncolhe } from '@/lib/ui/busca-que-nao-pula'
import { casaBusca, casaDigitos } from '@/lib/busca-texto'
import { mesCorrente, mesVizinho } from '@/lib/periodo/mes-corrente'
import { baixarCsv, hojeArquivo } from '@/lib/format/csv-cliente'
import { contadores, estadoDaLinha, filtrarPorAba, gruposDaFila, ordenarFila, type Aba, type Ordem } from '@/lib/stock/recebimentos/fila-da-tela'
import { numerosDosCartoes } from '@/lib/stock/recebimentos/numeros-dos-cartoes'
import { boletosDaFila, faixasDeEspera } from '@/lib/stock/recebimentos/painel-da-fila'
import { FILTROS_VAZIOS, VISOES, agruparMesa, aplicarFiltros, contarFiltros, diaBrDe, gravarNaQuery, lerDaUrl, type FiltrosDaMesa, type Visao } from '@/lib/stock/recebimentos/filtros-da-mesa'
import { CardFilaBoletos } from '@/components/estoque/card-fila-boletos'
import { ListaNotasSemVencimento } from '@/components/estoque/lista-notas-sem-vencimento'
import { AjustarParcelasDaNota } from '@/components/estoque/ajustar-parcelas-da-nota'
import { TopoDaFila } from '@/components/recebimentos/v4/topo'
import { CartoesDaFila } from '@/components/recebimentos/v4/cartoes'
import { PainelDaFila } from '@/components/recebimentos/v4/painel'
import { BarraDaMesa, CabecalhoV4, CabecaDoGrupo, LinhaV4, RodapeV4, VazioV4, type GestosV4 } from '@/components/recebimentos/v4/mesa'
import { BarraDoLote, DialogoRecusarLote, gestoEmLote } from '@/components/recebimentos/v4/lote'
import { CabecaDoGrupoDaAba, CabecalhoDaAbaV4, LinhaArquivadaV4, LinhaRecebidaV4 } from '@/components/recebimentos/v4/abas'
import { diasDasRecebidas, gruposDasArquivadas, gruposFecham } from '@/lib/stock/recebimentos/abas-da-mesa'
import { DialogoRecusar, DialogoBuscarChave } from '@/components/recebimentos/dialogos'
import { ddmmaaaaBR, hhmm, type DadosDaFila, type NotaDaFila } from '@/components/recebimentos/tipos'

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const ORDENS: Ordem[] = ['declarada', 'valor', 'espera', 'fornecedor', 'emissao', 'itens', 'boleto']
const nasceDesc = (o: Ordem) => o === 'valor' || o === 'espera'
const cent = (n: number) => Math.round(n * 100)

/** os blocos de um grupo: a nota sozinha, ou o PAR (as duas notas coladas pela ordem declarada) */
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
  const inicial = useMemo(() => lerDaUrl(sp), []) // eslint-disable-line react-hooks/exhaustive-deps

  // ⛔ REGRA 9 — todos os hooks no topo
  const [dados, setDados] = useState<DadosDaFila | null | undefined>(undefined)
  const [mes, setMes] = useState(() => (/^\d{4}-\d{2}$/.test(sp.get('mes') ?? '') ? sp.get('mes')! : mesCorrente()))
  const [aba, setAba] = useState<Aba>(inicial.aba)
  const [ordem, setOrdem] = useState<Ordem>(inicial.ordem)
  const [dir, setDir] = useState<'asc' | 'desc'>(inicial.dir)
  const [f, setF] = useState<FiltrosDaMesa>(inicial.f)
  const [busca, setBusca] = useState(inicial.q)
  const [buscaAplicada, setBuscaAplicada] = useState(inicial.q)
  const [foco, setFoco] = useState(0)
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [falhas, setFalhas] = useState<Map<string, string>>(new Map())
  const [loteOcupado, setLoteOcupado] = useState(false)
  const [loteResumo, setLoteResumo] = useState<string | null>(null)
  const [recusandoLote, setRecusandoLote] = useState(false)
  const [menuDe, setMenuDe] = useState<string | null>(null)
  const [sefazAberta, setSefazAberta] = useState(false)
  const [filtrosAbertos, setFiltrosAbertos] = useState(false)
  const [recolhidos, setRecolhidos] = useState<Set<string>>(new Set())
  const [recusando, setRecusando] = useState<NotaDaFila | null>(null)
  const [ajustando, setAjustando] = useState<string | null>(null)
  const [buscarChave, setBuscarChave] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const buscaRef = useRef<HTMLInputElement>(null) as React.RefObject<HTMLInputElement>
  const listaRef = useRef<HTMLDivElement>(null)
  const focoPeloTeclado = useRef(false)
  const piso = useListaQueNaoEncolhe(listaRef, id)

  const recarregar = useCallback(async () => {
    if (!id) { setDados(null); return }
    try {
      const r = await fetch(`/api/empresas/${id}/estoque/recebimentos?mes=${mes}`)
      const j = await r.json()
      setDados(j.recebimentos ?? null)
    } catch { setDados(null) }
  }, [id, mes])
  useEffect(() => { recarregar() }, [recarregar])

  // ⭐ R189 — a lista filtra 250 ms depois da última tecla; ⭐ R235 ⑤ — a URL guarda aba, busca, mês, filtros e ordem
  useEffect(() => { const t = setTimeout(() => setBuscaAplicada(busca.trim()), ESPERA_DA_BUSCA_MS); return () => clearTimeout(t) }, [busca])
  useEffect(() => {
    const u = gravarNaQuery(new URLSearchParams(window.location.search), { aba, q: buscaAplicada, ordem, dir, f })
    if (mes !== mesCorrente()) u.set('mes', mes); else u.delete('mes')
    gravarNaUrl(u)
  }, [buscaAplicada, aba, mes, ordem, dir, f])

  const hoje = dados?.hoje ?? ''
  const fila = useMemo(() => dados?.fila ?? [], [dados])
  const casa = useCallback((nome: string | null, cnpj: string | null, chave?: string | null) => {
    const q = buscaAplicada
    return !q || casaBusca(nome ?? '', q) || casaDigitos(cnpj, q) || (!!chave && casaDigitos(chave, q))
  }, [buscaAplicada])
  const filaBuscada = useMemo(() => fila.filter((n) => casa(n.emitNome, n.emitCnpj, n.chave)), [fila, casa])
  const arquivadas = useMemo(() => (dados?.arquivadas ?? []).filter((a) => casa(a.emitNome, null, a.chave)), [dados, casa])
  const recebidas = useMemo(() => (dados?.recebidas ?? [])
    .filter((r) => casa(r.emitNome, null, r.chave) || (!!r.nNF && r.nNF.includes(buscaAplicada)))
    .filter((r) => !f.dia || (r.dia ?? (r.confirmadoEm ? diaBrDe(r.confirmadoEm) : null)) === f.dia), [dados, casa, buscaAplicada, f.dia])
  // ⭐ R246 — os grupos das duas abas: recebidas por DIA (fuso da empresa), arquivadas por MOTIVO (o prazo que vence primeiro antes)
  const diasRec = useMemo(() => diasDasRecebidas(recebidas), [recebidas])
  const gruposArq = useMemo(() => gruposDasArquivadas(arquivadas), [arquivadas])
  const cont = useMemo(() => ({ ...contadores(filaBuscada), arquivadas: arquivadas.length, recebidas: recebidas.length }), [filaBuscada, arquivadas, recebidas])
  const visiveis = useMemo(() => ordenarFila(aplicarFiltros(filtrarPorAba(filaBuscada, aba), f, hoje), ordem, dir), [filaBuscada, aba, f, hoje, ordem, dir])
  const grupos = useMemo(() => agruparMesa(visiveis, f.agrupar), [visiveis, f.agrupar])
  // a ordem do teclado é a do DESENHO: grupo por grupo, pulando o recolhido
  const naTela = useMemo(() => grupos.filter((g) => !recolhidos.has(g.chave)).flatMap((g) => g.linhas), [grupos, recolhidos])
  const fornecedores = useMemo(() => {
    const m = new Map<string, string>()
    for (const n of filtrarPorAba(filaBuscada, aba)) m.set(n.emitCnpj ?? n.emitNome ?? '', n.emitNome ?? '(sem nome)')
    return [...m].map(([chave, nome]) => ({ chave, nome })).sort((a, b) => a.nome.localeCompare(b.nome))
  }, [filaBuscada, aba])

  // ⭐ R233 — os cartões; ⭐ R234 — o painel lê as COMPRAS da fila (o herói): a mesma função dos grupos
  const cartoes = useMemo(() => {
    const n = numerosDosCartoes({ fila, arquivadas: dados?.arquivadas ?? [], recebidas: dados?.recebidas ?? [] })
    return { ...n, recebidas: { ...n.recebidas, guardadas: dados?.historicasCount ?? 0, mesRotulo: MESES[Number(mes.slice(5, 7)) - 1].slice(0, 3).toUpperCase() } }
  }, [fila, dados, mes])
  const compras = useMemo(() => gruposDaFila(fila).compras.linhas, [fila])
  const faixas = useMemo(() => faixasDeEspera(compras), [compras])
  // sem `hoje` (ainda carregando) não há semana pra recortar: o painel só desenha com os dados
  const boletos = useMemo(() => (hoje ? boletosDaFila(compras, hoje) : { baldes: [], total: { n: 0, v: 0 } }), [compras, hoje])

  // ── seleção (R237) ──
  const marcar = (ids: string[], v?: boolean) => setMarcadas((s) => {
    const novo = new Set(s)
    const ligar = v ?? !ids.every((i) => s.has(i))
    for (const i of ids) { if (ligar) novo.add(i); else novo.delete(i) }
    return novo
  })
  useEffect(() => { setMarcadas(new Set()); setFalhas(new Map()); setLoteResumo(null) }, [aba])
  const marcadasNotas = useMemo(() => fila.filter((n) => marcadas.has(n.id)), [fila, marcadas])
  const valorMarcado = marcadasNotas.reduce((t, n) => t + (n.vNF ?? 0), 0)

  // ── teclado: J K anda · ↵ abre · X marca · / busca (R245 ②) ──
  useEffect(() => { setFoco(0) }, [aba, buscaAplicada, f])
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement
      if (alvo.closest('input,textarea,select,[contenteditable],[role="dialog"],[role="menu"]')) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === '/') { e.preventDefault(); buscaRef.current?.focus({ preventScroll: true }); return }
      if (aba === 'arquivadas' || aba === 'recebidas') return
      if (e.key === 'j' || e.key === 'J') { e.preventDefault(); focoPeloTeclado.current = true; setFoco((x) => Math.min(naTela.length - 1, x + 1)) }
      else if (e.key === 'k' || e.key === 'K') { e.preventDefault(); focoPeloTeclado.current = true; setFoco((x) => Math.max(0, x - 1)) }
      else if (e.key === 'x' || e.key === 'X') { const n = naTela[foco]; if (n) { e.preventDefault(); marcar([n.id]) } }
      else if (e.key === 'Enter') {
        // ⭐ R236 ④ — ↵ SEMPRE abre a nota (qualquer linha), nunca recebe
        const n = naTela[foco]
        if (n) { e.preventDefault(); window.location.assign(`/empresas/${id}/estoque/recebimentos/${n.id}`) }
      }
    }
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [naTela, foco, aba, id])
  useEffect(() => {
    if (!focoPeloTeclado.current) return
    focoPeloTeclado.current = false
    document.querySelector(`[data-linha="${naTela[foco]?.id}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [foco, naTela])

  // ── gestos de uma nota (as rotas de sempre) ──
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
  const arquivarPar = (dev: NotaDaFila) => gestoDoArquivo(dev.id, { acao: 'ARQUIVAR_PAR', parNfeId: dev.natureza.par!.outraId, confirmoQueEPar: dev.natureza.par!.prova === 'PROVAVEL' }, 'Não consegui arquivar o par.')
  const desarquivar = async (nfeId: string) => {
    setErro(null)
    const r = await fetch(`/api/empresas/${id}/estoque/recebimentos/${nfeId}/arquivo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'DESARQUIVAR' }) })
    const j = await r.json().catch(() => null)
    if (!r.ok) setErro(j?.erro ?? 'Não consegui desarquivar.')
    else if (j?.continuamNaSefaz?.length) setErro('voltou pra fila · manifestação segue na SEFAZ')
    recarregar()
  }
  const gestos = (n: NotaDaFila): GestosV4 => ({
    onAjustar: () => setAjustando(n.id), onAdiar: (v) => adiar(n, v), onRecusar: () => setRecusando(n),
    onNaoEPar: (x, outraId, nao) => gestoDoArquivo(x.id, { acao: nao ? 'NAO_E_PAR' : 'DESFAZER_NAO_E_PAR', parNfeId: outraId }, 'Não consegui gravar.'),
    onArquivarDevolucao: (x) => gestoDoArquivo(x.id, { acao: 'ARQUIVAR_DEVOLUCAO_DE_COMPRA' }, 'Não consegui arquivar.'),
  })

  // ── gestos do lote (R237): a rota de UMA nota, nota por nota; a que falha fica marcada com o porquê ──
  const fecharLote = async (r: { ok: number; falhas: Map<string, string> }, feito: string) => {
    setFalhas(r.falhas)
    setMarcadas(new Set(r.falhas.keys())) // a que falhou segue marcada, pra o dono ver e decidir
    setLoteResumo(`${r.ok} ${feito}${r.falhas.size ? ` · ${r.falhas.size} não (o motivo está na linha)` : ''}`)
    await recarregar()
  }
  const todasAdiadas = marcadasNotas.length > 0 && marcadasNotas.every((n) => n.adiada)
  const loteAdiar = async () => {
    setLoteOcupado(true)
    try {
      const v = !todasAdiadas
      const r = await gestoEmLote([...marcadas], (nid) => fetch(`/api/empresas/${id}/estoque/recebimentos/${nid}/adiar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ adiar: v }) }), 'Não consegui mudar.')
      await fecharLote(r, v ? 'pra depois' : 'de volta pra fila')
    } finally { setLoteOcupado(false) }
  }
  const loteRecusar = async (motivo: string, obs: string) => {
    setLoteOcupado(true)
    try {
      const r = await gestoEmLote([...marcadas], (nid) => fetch(`/api/empresas/${id}/estoque/recebimentos/${nid}/recusar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'RECUSAR', motivo, observacao: obs || undefined }) }), 'Não consegui recusar.')
      setRecusandoLote(false)
      await fecharLote(r, r.ok === 1 ? 'recusada' : 'recusadas')
    } finally { setLoteOcupado(false) }
  }
  const linhaDoCsv = (n: NotaDaFila) => [n.emitNome ?? '', n.emitCnpj ?? '', ddmmaaaaBR(n.dataEmissao), n.vNF, estadoDaLinha(n)]
  const loteExportar = () => baixarCsv(`recebimentos-lote-${hojeArquivo()}`, ['Fornecedor', 'CNPJ', 'Emissão', 'Valor', 'Estado'], marcadasNotas.map(linhaDoCsv))

  const exportarCsv = () => {
    const linhas = aba === 'recebidas'
      ? recebidas.map((r) => [r.emitNome ?? '', r.nNF ?? '', ddmmaaaaBR(r.confirmadoEm), r.vNF, r.tipo === 'MANUAL' ? 'entrada manual' : 'recebida'])
      : aba === 'arquivadas'
        ? arquivadas.map((a) => [a.emitNome ?? '', '', ddmmaaaaBR(a.dataEmissao), a.vNF, `arquivada · ${a.motivo}`])
        : visiveis.map(linhaDoCsv)
    baixarCsv(`recebimentos-${aba}-${hojeArquivo()}`, ['Fornecedor', 'CNPJ/NF', 'Data', 'Valor', 'Estado'], linhas)
  }
  const proxOrdem = () => { const o = ORDENS[(ORDENS.indexOf(ordem) + 1) % ORDENS.length]; setOrdem(o); setDir(nasceDesc(o) ? 'desc' : 'asc') }
  const ordenarPor = (o: Ordem) => { if (o === ordem) setDir((d) => (d === 'asc' ? 'desc' : 'asc')); else { setOrdem(o); setDir(nasceDesc(o) ? 'desc' : 'asc') } }
  const mudarF = (p: Partial<FiltrosDaMesa>) => setF((x) => ({ ...x, ...p }))
  const aplicarVisao = (v: Visao) => setF((x) => ({ ...FILTROS_VAZIOS, agrupar: x.agrupar, ...VISOES.find((y) => y.id === v)!.aplica }))
  const limparFiltros = () => setF((x) => ({ ...FILTROS_VAZIOS, agrupar: x.agrupar }))
  const alternarGrupo = (k: string) => setRecolhidos((s) => { const x = new Set(s); if (x.has(k)) x.delete(k); else x.add(k); return x })
  const irParaAba = (a: Aba) => { setAba(a); document.getElementById('mesa')?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }

  const naFila = aba !== 'arquivadas' && aba !== 'recebidas'
  const totalDaAba = naFila ? visiveis.length : aba === 'arquivadas' ? arquivadas.length : recebidas.length
  const somaVis = visiveis.reduce((t, n) => t + (n.vNF ?? 0), 0)
  const fecha = cent(grupos.reduce((t, g) => t + g.v, 0)) === cent(somaVis) && grupos.reduce((t, g) => t + g.n, 0) === visiveis.length
  const totalBarra = naFila ? { n: visiveis.length, v: somaVis, fecha }
    // ⭐ R246 ① — o ✓ do total é a PROVA: a soma dos grupos (dias · motivos) fecha com a lista, ao centavo e na contagem
    : aba === 'arquivadas' ? { n: arquivadas.length, v: arquivadas.reduce((t, a) => t + (a.vNF ?? 0), 0), fecha: gruposFecham(gruposArq, arquivadas) }
    : { n: recebidas.length, v: recebidas.reduce((t, r) => t + (r.vNF ?? 0), 0), fecha: gruposFecham(diasRec, recebidas) }
  const chavesDosGrupos = (naFila ? grupos : aba === 'recebidas' ? diasRec : gruposArq).map((g) => g.chave)
  const proxima = dados?.saudeSefaz.bloqueadaAte ? `próxima consulta ${hhmm(dados.saudeSefaz.bloqueadaAte)}` : null

  return (
    <div data-tela="recebimentos" data-fila="v4" className="vivo" data-selecao={marcadas.size > 0 ? '' : undefined} data-menu={menuDe ? '' : undefined}
      data-sefaz={sefazAberta ? '' : undefined} data-filtros={filtrosAbertos ? '' : undefined}>
      {dados && (
        <TopoDaFila mes={mes} anoCorrente={mesCorrente().slice(0, 4)} onMes={(p) => setMes((m) => mesVizinho(m, p))} dataCorte={dados.dataCorte}
          sefaz={dados.saudeSefaz} alarme={dados.alarmeDoRobo} sefazAberta={sefazAberta} onSefaz={setSefazAberta}
          onCsv={exportarCsv} csvDesligado={totalDaAba === 0} onBuscarChave={() => setBuscarChave(true)} empresaId={id} />
      )}
      {dados === undefined && <div className="ffoot" style={{ marginTop: 16 }}>carregando…</div>}
      {dados === null && <div className="pill p-ros" role="alert" style={{ marginTop: 16 }}>Não consegui carregar os recebimentos.</div>}
      {dados && (
        <>
          <CartoesDaFila n={cartoes} onAba={irParaAba} />
          <PainelDaFila dias={dados.porDia} hoje={hoje} faixas={faixas} boletos={boletos} ritmo={dados.ritmo}
            dia={f.dia} espera={f.espera} boleto={f.boleto}
            onDia={(d) => mudarF({ dia: d })} onEspera={(e) => mudarF({ espera: e })} onBoleto={(b) => mudarF({ boleto: b })} />

          <section className={`card mesa rc4${aba === 'recebidas' ? ' m2 m-rec' : aba === 'arquivadas' ? ' m2 m-arq' : ''}`} id="mesa" data-inv="C" data-testid="fila">
            <BarraDaMesa aba={aba} onAba={setAba} cont={cont} busca={busca} onBusca={setBusca} buscaRef={buscaRef} total={totalBarra}
              rotuloTotal={aba === 'recebidas' ? `RECEBIDAS · ${MESES[Number(mes.slice(5, 7)) - 1].slice(0, 3).toUpperCase()}` : aba === 'arquivadas' ? 'ARQUIVADAS' : undefined}
              f={f} onF={mudarF} onVisao={aplicarVisao} onLimpar={limparFiltros} fornecedores={fornecedores} ordem={ordem} onOrdem={proxOrdem}
              todosRecolhidos={chavesDosGrupos.length > 0 && chavesDosGrupos.every((k) => recolhidos.has(k))}
              onRecolher={() => setRecolhidos((s) => (chavesDosGrupos.every((k) => s.has(k)) ? new Set() : new Set(chavesDosGrupos)))}
              filtrosAbertos={filtrosAbertos} onFiltros={() => setFiltrosAbertos((v) => !v)} />
            {naFila
              ? <CabecalhoV4 ordem={ordem} dir={dir} onOrdenar={ordenarPor} marcado={visiveis.length > 0 && visiveis.every((n) => marcadas.has(n.id))} onMarcarTudo={() => marcar(visiveis.map((n) => n.id))} />
              : <CabecalhoDaAbaV4 aba={aba === 'recebidas' ? 'recebidas' : 'arquivadas'} />}
            <div ref={listaRef} style={{ minHeight: piso }} data-testid="lista-da-fila">
              {aba === 'arquivadas' && gruposArq.map((g) => (
                <div key={g.chave} data-grupo-bloco={g.chave}>
                  <CabecaDoGrupoDaAba g={g} recolhido={recolhidos.has(g.chave)} onRecolher={() => alternarGrupo(g.chave)} />
                  {!recolhidos.has(g.chave) && g.linhas.map((a) => <LinhaArquivadaV4 key={a.nfeId} a={a} empresaId={id} onDesarquivar={() => desarquivar(a.nfeId)} />)}
                </div>
              ))}
              {aba === 'recebidas' && diasRec.map((g) => (
                <div key={g.chave} data-grupo-bloco={g.chave} data-dia={g.chave}>
                  <CabecaDoGrupoDaAba g={g} recolhido={recolhidos.has(g.chave)} onRecolher={() => alternarGrupo(g.chave)} />
                  {!recolhidos.has(g.chave) && g.linhas.map((r) => <LinhaRecebidaV4 key={`${r.tipo}-${r.nfeId}`} r={r} empresaId={id} />)}
                </div>
              ))}
              {naFila && grupos.map((g) => {
                const recolhido = recolhidos.has(g.chave)
                const linha = (n: NotaDaFila) => {
                  const i = naTela.indexOf(n)
                  return <LinhaV4 key={n.id} n={n} empresaId={id} hoje={hoje} foco={i === foco} marcada={marcadas.has(n.id)} falha={falhas.get(n.id) ?? null}
                    onFoco={() => setFoco(i)} onMarcar={() => marcar([n.id])} gestos={gestos(n)} menuAberto={menuDe === n.id} onMenu={(v) => setMenuDe(v ? n.id : null)} />
                }
                return (
                  <div key={g.chave} data-grupo-bloco={g.chave}>
                    <CabecaDoGrupo g={g} recolhido={recolhido} extra={g.estado === 'A_CAMINHO' ? proxima : null}
                      onRecolher={() => setRecolhidos((s) => { const x = new Set(s); if (x.has(g.chave)) x.delete(g.chave); else x.add(g.chave); return x })}
                      marcado={g.linhas.every((n) => marcadas.has(n.id))} onMarcar={() => marcar(g.linhas.map((n) => n.id))} />
                    {!recolhido && blocosDaLista(g.linhas).map((bloco) => {
                      if (bloco.length === 1) return linha(bloco[0])
                      // ⭐ R191 ② — o par anda junto e tem 1 botão: "arquivar o par" (o clique é a confirmação)
                      const dev = bloco.find((n) => n.natureza.par?.ladoDevolucao === 'ESTA') ?? bloco[1]
                      return (
                        <div className="par" key={`par-${dev.id}`} data-inv="F42" data-par-na-lista={dev.id}>
                          {bloco.map(linha)}
                          {dev.natureza.gesto === 'ARQUIVAR_PAR' && (
                            <button type="button" className="elo btn amb sm" data-inv="F43" data-arquivar-par={dev.id} onClick={() => arquivarPar(dev)}><Archive size={13} />arquivar o par</button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )
              })}
              {totalDaAba === 0 && <VazioV4 aba={aba} comFiltro={naFila ? contarFiltros(f) > 0 : !!f.dia} onLimpar={limparFiltros} />}
            </div>
            {erro && <div className="ffoot" role="alert"><span className="pill p-ros" style={{ whiteSpace: 'normal' }}>{erro}</span></div>}
            <RodapeV4 mostrando={totalDaAba} total={naFila ? cont.fila + cont.depois : totalDaAba} />
          </section>

          {/* R235 ⑥ — as recebidas "sem data" e os boletos que faltam ir pro financeiro: embaixo, só quando existem */}
          <div style={{ marginTop: 16, display: 'grid', gap: 12 }}>
            <CardFilaBoletos empresaId={id} pele="familia" />
            <ListaNotasSemVencimento empresaId={id} />
          </div>

          {marcadas.size > 0 && naFila && (
            <BarraDoLote n={marcadas.size} v={valorMarcado} todasAdiadas={todasAdiadas} ocupado={loteOcupado} resumo={loteResumo}
              onAdiar={loteAdiar} onRecusar={() => setRecusandoLote(true)} onExportar={loteExportar}
              onLimpar={() => { setMarcadas(new Set()); setFalhas(new Map()); setLoteResumo(null) }} />
          )}
        </>
      )}

      {recusando && <DialogoRecusar empresaId={id} nfeId={recusando.id} fornecedor={recusando.emitNome ?? ''} valor={recusando.vNF} onFechar={() => setRecusando(null)} onRecusou={recarregar} />}
      {recusandoLote && <DialogoRecusarLote n={marcadas.size} v={valorMarcado} onFechar={() => setRecusandoLote(false)} onConfirmar={loteRecusar} />}
      {buscarChave && <DialogoBuscarChave empresaId={id} onAchou={() => { setBuscarChave(false); recarregar() }} onFechar={() => setBuscarChave(false)} />}
      {ajustando && <AjustarParcelasDaNota empresaId={id} nfeId={ajustando} onFechar={() => setAjustando(null)} onSalvo={() => { setAjustando(null); recarregar() }} />}
    </div>
  )
}
