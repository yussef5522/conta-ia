'use client'

/**
 * ⭐⭐⭐ A MESA DE DOIS LIVROS + MODO TURBO (29/11/2026, lei `docs/conciliacao-referencia.html` v2).
 *
 * R82 dois livros com o OK no meio · R83 turbo (um por vez, ⏎ avança, S pula, U desfaz; padrão no
 * celular) · R84 pele própria · R77 "confirmar N prontos" (bulk, idempotente no servidor) · R78
 * teclado · R79 desfazer na faixa + rastro · R80 regras vivas · R86 busca nas abertas.
 * ⛔ R87: os gestos saem pelas MESMAS portas do botão velho (`/api/conciliacao/resolver`,
 * `/conciliation/apply-active-transfers`, `/transferencias/[g]/unpair`, `/fluxo-caixa/fila`).
 */
import { CategoryCombobox } from '@/components/transacoes/category-combobox'
import { Bolinha } from '@/components/categoria/escolhedor'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { fetchComTimeout } from '@/lib/http/fetch-com-timeout'
import { PELE, ACABAMENTO, VIDA, CONCILIADAS, PREVIA } from '@/lib/conciliacao/pele-da-mesa'
import { criarFilaSerial, podarSaidas, type FilaSerial } from '@/lib/conciliacao/fila-de-gestos'
import { CHIPS_DE_DIRECAO, contarDirecoes, naDirecao, type Direcao } from '@/lib/conciliacao/filtro-de-direcao'
import { VistaDasConciliadas } from './vista-das-conciliadas'
import { textoDeBusca, fmt, fmtR, turboProximo, tempoRestante, acaoDaTecla, progressoDaCaixa, alvoDaBarra, ordemQueNaoFoge, proximaPendente,
  armarFeitas, segurarFeita, soltarFeita, feitasVencidas, proximoVencimento, duracaoDoColapso, desenhoSemAsQueForam, ativaDepoisDoColapso,
  COLAPSO_DA_FEITA_MS, type RelogioDasFeitas, type MaoNaFeita } from '@/lib/conciliacao/regua-da-mesa'
import type { CategoriaDoMenu } from '@/lib/conciliacao/categorias-do-gesto'
import type { ExtrasDaMesa } from '@/lib/conciliacao/mesa-extras'
import type { FaturaPraQuitar } from '@/lib/credit-card-pj/faturas-pra-quitar'
import { opcoesDeContrato, opcoesDeAporte, type EmprestimoDaLista, type InvestimentoDaLista } from '@/lib/conciliacao/sub-portas'
import { LinhaDaMesa, LadoDoBanco, EtiquetaDeModo, Selo, SeloCurto, Opcao, alternativasDoSentido, type ApoioDaMesa, type Execucao, type LinhaDaCaixaDTO } from './linha-da-mesa'
import { SocioNaMesa } from './socio-na-mesa'
import { PreviaDoLote } from './previa-do-lote'
import { TravaDaVenda } from './trava-da-venda'
import { CODIGO_DA_VENDA_EM_SWEEP } from '@/lib/cdb/detect'
import { gruposDaPrevia, chaveDoGrupo, confirmarEmFatias, type PlacarDoLote } from '@/lib/conciliacao/previa-do-lote'
import { familiaDaLinha, contagemDaFamilia, nomeDaFamilia, TIPO_FAMILIA, ETIQUETA_DA_FAMILIA } from '@/lib/conciliacao/familia'
import { daFamiliaNoLote } from '@/lib/conciliacao/prontos'
import { LinhaDaContaGarantida } from './linha-da-conta-garantida'
import { gruposDaContaGarantida } from '@/lib/conciliacao/conta-garantida-na-mesa'
import { posicaoDoSocio } from '@/lib/conciliacao/socio-na-mesa'

interface CaixaDTO {
  linhas: (LinhaDaCaixaDTO & { soPeloCaso?: boolean })[]; contadores: { saidas: number; entradas: number; arquivo: number; total: number }
  /** ⭐ R173 ④ — conciliadas sem categoria (só linha real do banco) */
  sentinela?: { n: number; soma: number; fora: readonly string[] }
  /** ⭐ 18/12 (B5) — a linha que chega em foco (`abrir`/`conta` da URL), resolvida pela API */
  apontada?: string | null
}
interface Feito { linhaId: string; rotulo: string; quem: string; hora: string; desfazer: { tipo: 'GESTO'; txId: string; categoriaAnterior: string | null } | { tipo: 'PAR'; groupId: string } | null; aprendeu?: { regraId: string; rotulo: string; categoria: string } | null; familia?: { txId: string; categoryId: string; categoria: string; prefixo: string; sentido: 'ENTRADA' | 'SAIDA'; conta: string | null; pagador: string } | null; consequencia?: string | null
  /** ⭐ R177 ③ — a categoria que FICOU (a da resposta: a escolhida no gesto, ou a herdada da conta casada) */
  categoria?: { nome: string; dreGroup: string | null } | null }

const hora = () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
const ehCelular = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches

async function postar<T = Record<string, unknown>>(url: string, corpo: unknown): Promise<T> {
  const r = await fetchComTimeout<T & { erro?: string; code?: string }>(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo), timeoutMs: 30_000 })
  if (!r.ok || !r.data) {
    const corpoErro = r.corpo as { erro?: string; code?: string } | null
    const e = new Error(corpoErro?.erro ?? r.erro ?? 'Não gravou — nada foi alterado.') as Error & { code?: string }
    e.code = corpoErro?.code
    throw e
  }
  return r.data
}

/**
 * ⭐ R174 ⑤ (lei `docs/mesa-emenda-referencia-v4.html`) — os atalhos documentados (o ⓘ da mesa). O J é a esteira;
 * ↓ ↑ andam só pelas pendentes.
 */
export const ATALHOS_DA_MESA: readonly (readonly [string, string])[] = [
  ['↓ ↑', 'navegar (pendentes)'], ['J', 'próxima pendente ↓'], ['⏎', 'OK'], ['1–9', 'trocar resposta'], ['U', 'desfazer'], ['/', 'buscar'], ['L', 'lote'], ['⚡T', 'turbo'],
]

/** R175 — a preferência do sistema: menos movimento = a despedida é instantânea */
const prefereMenosMovimento = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function MesaDeDoisLivros({ empresaId, nomeDoDono, abrir, conta, vista = false, onVista }: {
  empresaId: string; nomeDoDono: string; abrir?: string | null
  /** ⭐ 18/12 (B5) — a conta a pagar do "procurar no extrato": a API monta o cartão dela e diz qual linha abrir */
  conta?: string | null
  /** ⭐ R114 — a mesa virada pra trás: a vista das conciliadas (endereço próprio, `?vista=conciliadas`) */
  vista?: boolean; onVista?: (aberta: boolean) => void
}) {
  const [caixa, setCaixa] = useState<CaixaDTO | null>(null)
  const [extras, setExtras] = useState<ExtrasDaMesa | null>(null)
  const [apoioBase, setApoioBase] = useState<Omit<ApoioDaMesa, 'linhasPorId' | 'frequentes' | 'abertas' | 'empresaId' | 'quase'>>({ categorias: [], cartoes: [], contratos: [], investimentos: [] })
  const [erroDeCarga, setErroDeCarga] = useState<string | null>(null)
  const [modo, setModo] = useState<'mesa' | 'turbo'>('mesa')
  const [ativa, setAtiva] = useState(0)
  const [turboI, setTurboI] = useState(0)
  /**
   * ⭐⭐⭐ R128 ③ — o "ocupado" é POR LINHA (era UM espaço pra mesa inteira: clicar na B devolvia o botão
   * da A ainda em voo, e o `finally` da 1ª apagava o "…" das outras). Cliques em série entram na FILA.
   */
  const [emVooDaFila, setEmVooDaFila] = useState<ReadonlySet<string>>(new Set())
  /** os desfazeres (fora da fila de gestos) também marcam a linha deles */
  const [desfazendo, setDesfazendo] = useState<ReadonlySet<string>>(new Set())
  const ocupados = useMemo(() => new Set([...emVooDaFila, ...desfazendo]), [emVooDaFila, desfazendo])
  const ocupar = useCallback((id: string) => setDesfazendo((s) => new Set([...s, id])), [])
  const soltar = useCallback((id: string) => setDesfazendo((s) => { const n = new Set(s); n.delete(id); return n }), [])
  /** a fila serial dos gestos (`lib/conciliacao/fila-de-gestos.ts`): um atrás do outro, nenhum se perde, nenhum trava os outros */
  const filaDeGestos = useRef<FilaSerial | null>(null)
  if (!filaDeGestos.current) filaDeGestos.current = criarFilaSerial(setEmVooDaFila)
  /**
   * ⭐⭐ R128 ④ — a linha confirmada SAI DA TELA NA HORA: o id e o instante em que o gesto terminou. A
   * recarga pesada (/caixa + /mesa, 1,5–2,5 s medidos) roda em FUNDO e, ao chegar, é a verdade — só
   * esquece as saídas registradas ANTES de ela começar (a que terminou durante a viagem continua fora).
   */
  const [saidas, setSaidas] = useState<ReadonlyMap<string, number>>(new Map())
  const timerDaRecarga = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [erros, setErros] = useState<Record<string, string>>({})
  const [pedeCat, setPedeCat] = useState<Record<string, boolean>>({})
  /** ⭐ v11 R125 ① — a venda em linha de sweep que o servidor recusou: a pergunta fica embaixo da linha */
  const [travaVenda, setTravaVenda] = useState<Record<string, { e: Execucao; categoriaAnterior: string | null }>>({})
  // ⭐ v7 R117 — os grupos da conta garantida que o dono mandou tratar um a um
  const [separados, setSeparados] = useState<ReadonlySet<string>>(new Set())
  const [feitos, setFeitos] = useState<Feito[]>([])
  /**
   * ⭐⭐⭐ R174 ② (lei `docs/mesa-emenda-referencia-v4.html`) — A LINHA FEITA FICA NO LUGAR: o retrato dela no
   * instante do gesto (a recarga já não a traz, ela foi pro arquivo) — pintada verde, com rastro e desfazer ali.
   */
  const [feitasNoLugar, setFeitasNoLugar] = useState<ReadonlyMap<string, LinhaDaCaixaDTO>>(new Map())
  /**
   * ⭐⭐⭐ R175 (lei `docs/mesa-emenda-referencia-v4.html`) — A FEITA SAI DE CENA SOZINHA. `relogio` = o prazo de
   * cada FEITA-COMPLETA (puro, `armarFeitas`…); `saindo` = as que estão colapsando agora; `foram` = as que já se
   * despediram (somem do DESENHO, mas seguem na ORDEM guardada — o U as devolve no MESMO lugar).
   * ⚠️ `completa = false` (estado intermediário) NÃO arma o relógio: a linha fica, ainda tem trabalho nela.
   */
  const [relogio, setRelogio] = useState<RelogioDasFeitas>(new Map())
  const [saindo, setSaindo] = useState<ReadonlySet<string>>(new Set())
  const [foram, setForam] = useState<ReadonlySet<string>>(new Set())
  const ressuscitar = useRef<string | null>(null)
  /** ⭐ 18/12 (B5) — a linha apontada pela URL ganha o foco UMA vez (recarga em fundo não rouba o foco do dono) */
  const jaFocou = useRef<string | null>(null)
  const feitasRef = useRef<ReadonlyMap<string, LinhaDaCaixaDTO>>(new Map())
  const desenhoRef = useRef<string[]>([])
  const marcarFeita = useCallback((ls: LinhaDaCaixaDTO[], completa = true) => {
    setFeitasNoLugar((m) => new Map([...m, ...ls.map((l) => [l.id, l] as [string, LinhaDaCaixaDTO])]))
    if (completa) setRelogio((m) => armarFeitas(m, ls.map((l) => l.id), Date.now()))
  }, [])
  /** ⭐ R174 ② — a ordem da tela: só um load novo ou um filtro do DONO reordena (`ordemQueNaoFoge`) */
  const ordemRef = useRef<{ chave: string; ids: string[] } | null>(null)
  /** ⭐ R88 — a retirada que o servidor abriu (PONTE_PJ_PF): o painel do sócio abre NA MESA, igual à tela antiga */
  const [ponte, setPonte] = useState<{ linha: LinhaDaCaixaDTO; titulo: string; ondeReabrir: string; tipo: 'PRO_LABORE' | 'DISTRIBUICAO' | null; antesDe: string | null } | null>(null)
  /** ⭐ v4 R101 — a fila de agora (o painel do sócio abre no LUGAR da linha, mesmo depois dela sair da caixa) */
  const filaRef = useRef<LinhaDaCaixaDTO[]>([])
  const [feitasNaSessao, setFeitasNaSessao] = useState(0)
  const [totalInicial, setTotalInicial] = useState<number | null>(null)
  const [busca, setBusca] = useState('')
  /** ⭐⭐ R130 — o filtro de direção (foco de sessão); combina com a busca */
  const [direcao, setDirecao] = useState<Direcao>('TODAS')
  const [troca, setTroca] = useState<{ id: string; n: number; seq: number } | null>(null)
  // ⭐ R112 — na rádio-lista, 1/2 escolhem o quase-palpite (o MESMO caminho do clique)
  const [quasePedido, setQuasePedido] = useState<{ id: string; n: number; seq: number } | null>(null)
  const [regrasAbertas, setRegrasAbertas] = useState(false)
  const [lote, setLote] = useState<string | null>(null)
  const [mostrarArquivo, setMostrarArquivo] = useState(false)
  // ⭐ v7 R118 · 3.5 — o desfazer da lista "já resolvidas" (confirma na linha, R102)
  const [desfazendoArq, setDesfazendoArq] = useState<string | null>(null)
  const buscaRef = useRef<HTMLInputElement>(null)
  /** ⭐ R122 — a prévia do L aberta (`filtro` = só a regra recém-nascida, "revisar as N" da faixa) */
  const [previa, setPrevia] = useState<{ filtro: string | null } | null>(null)
  const [loteOcupado, setLoteOcupado] = useState(false)
  const [conciliadasN, setConciliadasN] = useState<number | null>(null)

  // ⭐ celular: o turbo é o modo PADRÃO (R83)
  useEffect(() => { if (ehCelular()) setModo('turbo') }, [])
  // ⭐ R114 — a porta "✓ conciliadas · N" conta do SERVIDOR (N = conciliadas do período)
  const contarConciliadas = useCallback(async () => {
    try {
      const res = await fetch(`/api/conciliacao/conciliadas?empresaId=${empresaId}&so=contagem`)
      if (res.ok) setConciliadasN((await res.json()).noPeriodo)
    } catch { /* a porta segue aberta sem o número */ }
  }, [empresaId])
  useEffect(() => { void contarConciliadas() }, [contarConciliadas, vista])

  const carregar = useCallback(async () => {
    const inicio = Date.now()
    const [c, x] = await Promise.all([
      // ⭐ 18/12 (B5) — `abrir`/`conta` vão à API: é ela que monta o cartão apontado (mesmo fora da fila de sempre)
      fetchComTimeout<CaixaDTO>(`/api/conciliacao/caixa?${new URLSearchParams({ empresaId, ...(abrir ? { abrir } : {}), ...(conta ? { conta } : {}) })}`, { timeoutMs: 45_000 }),
      fetchComTimeout<ExtrasDaMesa>(`/api/conciliacao/mesa?empresaId=${empresaId}`, { timeoutMs: 45_000 }),
    ])
    if (!c.ok || !c.data) { setErroDeCarga(c.erro ?? 'Não consegui carregar a caixa.'); return }
    setErroDeCarga(null)
    setCaixa(c.data)
    setSaidas((m) => podarSaidas(m, inicio))
    if (x.ok && x.data) setExtras(x.data)
    setTotalInicial((t) => t ?? c.data!.linhas.length)
  }, [empresaId, abrir, conta])

  useEffect(() => {
    void carregar()
    void (async () => {
      const [c, k, e, iv] = await Promise.all([
        fetchComTimeout<{ categorias?: CategoriaDoMenu[] }>(`/api/empresas/${empresaId}/categorias?soAtivas=true`),
        fetchComTimeout<{ comFaturas?: { id: string; nome: string; faturas: FaturaPraQuitar[] }[] }>(`/api/empresas/${empresaId}/cartoes`),
        fetchComTimeout<{ loans?: EmprestimoDaLista[] }>(`/api/empresas/${empresaId}/emprestimos`),
        fetchComTimeout<{ contratos?: InvestimentoDaLista[] }>(`/api/empresas/${empresaId}/investimentos`),
      ])
      setApoioBase({
        categorias: c.data?.categorias ?? [],
        cartoes: k.data?.comFaturas ?? [],
        // ⭐ R88 — as MESMAS opções da tela antiga (contrato + parcela + vencimento; aporte + acumulado)
        contratos: opcoesDeContrato(e.data?.loans ?? []),
        investimentos: opcoesDeAporte(iv.data?.contratos ?? []),
      })
    })()
  }, [empresaId, carregar])

  // ── a fila da mesa: a caixa; o par mora na linha da SAÍDA (uma decisão, um lugar) ──
  /** ⭐⭐ R129 — a dupla recusada sai do par NA HORA (o servidor já gravou a memória; a recarga confirma) */
  const [paresRecusados, setParesRecusados] = useState<ReadonlySet<string>>(new Set())
  const pares = useMemo(() => (extras?.pares ?? []).filter((p) => !paresRecusados.has(`${p.debitoId}|${p.creditoId}`)), [extras, paresRecusados])
  const parDaLinha = useMemo(() => {
    const m = new Map<string, (typeof pares)[number]>()
    for (const p of pares) { m.set(p.debitoId, p); m.set(p.creditoId, p) }
    return m
  }, [pares])
  const todas = useMemo(() => (caixa?.linhas ?? []).filter((l) => !saidas.has(l.id)), [caixa, saidas])
  const linhasPorId = useMemo(() => new Map(todas.map((l) => [l.id, l])), [todas])
  // ── ⭐⭐ v7 R117 — os pedaços do dia (conta garantida) viram UM cartão: a cabeça fica na fila, os outros saem dela ──
  const grupos = useMemo(() => gruposDaContaGarantida(todas.map((l) => ({ id: l.id, descricao: l.descricao, data: l.data, conta: l.conta, valor: l.valor, sentido: l.sentido })))
    .filter((g) => !separados.has(g.chave)), [todas, separados])
  const grupoDaCabeca = useMemo(() => new Map(grupos.map((g) => [g.pedacos[0].id, g])), [grupos])
  const pedacosEscondidos = useMemo(() => new Set(grupos.flatMap((g) => g.pedacos.slice(1).map((p) => p.id))), [grupos])
  const filaDaBusca = useMemo(() => {
    const q = textoDeBusca(busca.trim())
    const num = Number(q.replace(/\./g, '').replace(',', '.'))
    return todas
      .filter((l) => !pedacosEscondidos.has(l.id))
      .filter((l) => { const p = parDaLinha.get(l.id); return !p || p.debitoId === l.id || !linhasPorId.has(p.debitoId) })
      .filter((l) => !q || textoDeBusca(l.descricao).includes(q) || textoDeBusca(l.conta).includes(q) || textoDeBusca(l.contraparte).includes(q) || (!Number.isNaN(num) && num > 0 && Math.abs(Math.abs(l.valor) - num) <= 0.01))
  }, [todas, parDaLinha, linhasPorId, busca, pedacosEscondidos])
  // ⭐⭐ R130 — as contagens vivas são do que os OUTROS filtros deixaram; o chip só escolhe o sentido
  const contagemDaDirecao = useMemo(() => contarDirecoes(filaDaBusca), [filaDaBusca])
  const fila = useMemo(() => naDirecao(filaDaBusca, direcao), [filaDaBusca, direcao])
  filaRef.current = fila
  /**
   * ⭐⭐⭐ R174 ② — O QUE A TELA DESENHA: a fila viva + as FEITAS no lugar delas, numa ordem que só o DONO muda
   * (load novo · busca · chip de direção). A recarga em fundo NUNCA reordena (`ordemQueNaoFoge`, puro e testado).
   */
  const chaveDoFiltro = `${busca.trim()}|${direcao}`
  const naTela = useMemo(() => {
    const anterior = ordemRef.current && ordemRef.current.chave === chaveDoFiltro ? ordemRef.current.ids : null
    const ids = ordemQueNaoFoge({ anterior, vivas: fila.map((l) => l.id), feitas: new Set(feitasNoLugar.keys()) })
    ordemRef.current = { chave: chaveDoFiltro, ids }
    const vivas = new Map(fila.map((l) => [l.id, l]))
    // ⭐ R175 ① — a que se despediu sai só do DESENHO (a ordem guardada a mantém: nada reordena, o U a devolve no lugar)
    return desenhoSemAsQueForam(ids, foram).flatMap((id) => {
      const f = feitasNoLugar.get(id)
      if (f) return [{ l: f, feita: true }]
      const v = vivas.get(id)
      return v ? [{ l: v, feita: false }] : []
    })
  }, [fila, feitasNoLugar, chaveDoFiltro, foram])
  feitasRef.current = feitasNoLugar
  desenhoRef.current = naTela.map((x) => x.l.id)
  // ⭐ R122/R123 — o que o L leva pra PRÉVIA: os prontos (caso PALPITE) + a família (que só entra por aqui, nunca sozinha)
  const prontos = useMemo(() => todas.filter((l) => (l.caso?.tipo === 'PALPITE' || daFamiliaNoLote(l.palpite)) && !parDaLinha.has(l.id)), [todas, parDaLinha])
  const desconhecidos = useMemo(() => new Set(extras?.desconhecidos ?? []), [extras])

  const apoio: ApoioDaMesa = useMemo(() => ({
    ...apoioBase, empresaId, linhasPorId,
    frequentes: extras?.frequentes ?? { EXPENSE: [], INCOME: [] }, abertas: extras?.abertas ?? [], quase: extras?.quase ?? {},
  }), [apoioBase, empresaId, linhasPorId, extras])

  // ── ⭐⭐ R119 — a PÍLULA: o "dar nome" pela porta de sempre (R85); a lista lê o nome novo na hora ──
  const darNome = useCallback(async (contaIds: string[], categoryId: string): Promise<string | null> => {
    try {
      const r = await postar<{ categoria: { id: string; nome: string } }>('/api/conciliacao/dar-nome', { empresaId, contaIds, categoryId })
      setExtras((x) => x && { ...x, abertas: x.abertas.map((a) => (contaIds.includes(a.id) ? { ...a, categoria: r.categoria.nome, categoriaId: r.categoria.id } : a)) })
      return null
    } catch (err) {
      return err instanceof Error ? err.message : 'A categoria não gravou.'
    }
  }, [empresaId])

  /** ⭐ R128 ④ — a recarga pesada em FUNDO, uma só depois de uma rajada de gestos (nunca na frente do dedo) */
  const recarregarEmFundo = useCallback(() => {
    if (timerDaRecarga.current) clearTimeout(timerDaRecarga.current)
    timerDaRecarga.current = setTimeout(() => { timerDaRecarga.current = null; void carregar() }, 600)
  }, [carregar])
  /** ⭐ R174 ② — sair da CAIXA não é sumir da TELA: a linha do gesto (`feita`) fica FEITA no lugar */
  const sairDaTela = useCallback((ids: string[], feita?: LinhaDaCaixaDTO) => {
    const t = Date.now()
    setSaidas((m) => new Map([...m, ...ids.map((id) => [id, t] as [string, number])]))
    if (feita) marcarFeita([feita])
  }, [marcarFeita])

  /**
   * ⭐⭐⭐ R175 ① — A DESPEDIDA. `irEmbora`: o buraco fecha (a FEITA sai do desenho), a ATIVA continua sendo a
   * mesma linha (`ativaDepoisDoColapso`) e o contador "conciliadas · N" sobe NESTE instante — nunca antes.
   * ⚠️ Só vai embora quem AINDA é FEITA (um U no meio do colapso a devolveu).
   */
  const irEmbora = useCallback((ids: string[]) => {
    const saem = new Set(ids.filter((id) => feitasRef.current.has(id)))
    setSaindo((s) => { const n = new Set(s); for (const id of ids) n.delete(id); return n })
    if (!saem.size) return
    const desenho = desenhoRef.current
    setAtiva((a) => ativaDepoisDoColapso(desenho, a, saem))
    setForam((f) => new Set([...f, ...saem]))
    void contarConciliadas()
  }, [contarConciliadas])
  /** `despedir`: o relógio delas para e o colapso suave começa (reduced-motion = instantâneo) */
  const despedir = useCallback((ids: string[]) => {
    if (!ids.length) return
    setRelogio((m) => { const n = new Map(m); for (const id of ids) n.delete(id); return n })
    const ms = duracaoDoColapso(prefereMenosMovimento())
    if (ms === 0) { irEmbora(ids); return }
    setSaindo((s) => new Set([...s, ...ids]))
    setTimeout(() => irEmbora(ids), ms)
  }, [irEmbora])
  /** R175 ② — mouse em cima OU foco do teclado SEGURA a feita; saiu, o prazo retoma do que restava */
  const segurar = useCallback((id: string, mao: MaoNaFeita) => setRelogio((m) => segurarFeita(m, id, mao, Date.now())), [])
  const largar = useCallback((id: string, mao: MaoNaFeita) => setRelogio((m) => soltarFeita(m, id, mao, Date.now())), [])
  // ⭐ R175 ① — UM timer pra mesa inteira: o próximo vencimento do relógio (as seguradas não correm)
  useEffect(() => {
    const ms = proximoVencimento(relogio, Date.now())
    if (ms == null) return
    const t = setTimeout(() => {
      const v = feitasVencidas(relogio, Date.now())
      if (v.length) despedir(v); else setRelogio((m) => new Map(m))
    }, ms + 16)
    return () => clearTimeout(t)
  }, [relogio, despedir])

  // ── O GESTO ──
  const executarAgora = useCallback(async (e: Execucao, l: LinhaDaCaixaDTO, categoriaAnterior: string | null) => {
    setErros((x) => ({ ...x, [l.id]: '' }))
    try {
      let desfazer: Feito['desfazer'] = null
      let consequencia: string | null = null
      if (e.tipo === 'GESTO') {
        const r = await postar<{ efeito?: string; deepLink?: string; saiuDaCaixa?: boolean; porQueFica?: string | null; consequencia?: { tipo?: string; titulo: string; ondeReabrir: string; tipoDeRetirada?: 'PRO_LABORE' | 'DISTRIBUICAO' | null } | null }>('/api/conciliacao/resolver', e.corpo)
        desfazer = { tipo: 'GESTO', txId: l.id, categoriaAnterior }
        // ⭐⭐ R88 — distribuição de lucros: o servidor devolve a ponte e o PAINEL DO SÓCIO abre aqui
        // (sócio · retirou ou já gastou · confirmar). ⛔ Antes era só texto na faixa e a retirada ficava pela metade.
        if (r.consequencia?.tipo === 'PONTE_PJ_PF') {
          const i = filaRef.current.findIndex((x) => x.id === l.id)
          setPonte({ linha: l, titulo: r.consequencia.titulo, ondeReabrir: r.consequencia.ondeReabrir, tipo: r.consequencia.tipoDeRetirada ?? null, antesDe: i >= 0 ? filaRef.current[i + 1]?.id ?? null : null })
          consequencia = null
        } else consequencia = r.consequencia ? `${r.consequencia.titulo} → ${r.consequencia.ondeReabrir}` : null
        // ⭐⭐ R129 — "não são par": as duas linhas FICAM (cada uma pro seu caminho) — separar não é ficar preso
        if (e.corpo.acao === 'NAO_SAO_PAR') {
          const outro = String(e.corpo.parTxId)
          setParesRecusados((x) => new Set([...x, l.sentido === 'SAIDA' ? `${l.id}|${outro}` : `${outro}|${l.id}`]))
          desfazer = null
        }
        // ⭐⭐ R128 ② — quem diz se saiu é a ESTAÇÃO relida no servidor; ficou → a linha diz por quê (nunca some calada)
        else if (r.saiuDaCaixa) sairDaTela([l.id], l)
        else setErros((x) => ({ ...x, [l.id]: `gravou ✓ — mas a linha fica: ${r.porQueFica ?? 'ela ainda pede uma resposta'}` }))
      } else if (e.tipo === 'PAR') {
        await postar(`/api/empresas/${empresaId}/conciliation/apply-active-transfers`, { pairs: [{ debitId: e.debitoId, creditId: e.creditoId, confidence: e.confianca }] })
        desfazer = { tipo: 'PAR', groupId: `tx_${e.debitoId}_${e.creditoId}` }
        sairDaTela([e.debitoId, e.creditoId], l)
      } else if (e.tipo === 'PEDACOS') {
        // ⭐⭐ v7 R117 — os pedaços do dia num gesto só: a MESMA rota do detalhe do contrato (registro idêntico, R87).
        // O "U" desfaz pela porta da mesa, que devolve os pedaços do mesmo dia JUNTOS (o gesto inteiro).
        await postar(`/api/empresas/${empresaId}/emprestimos/${e.loanId}/parcelas/${e.installmentNumber}`, { transactionIds: e.transactionIds })
        desfazer = { tipo: 'GESTO', txId: e.transactionIds[0], categoriaAnterior: null }
        sairDaTela(e.transactionIds, l)
      } else {
        // ⭐ R70 — as MESMAS portas da fila do fluxo (cadastrar a conta + "é transferência minha")
        if (e.conta) await postar('/api/contas-bancarias', { empresaId, name: e.conta.nome.trim(), bankName: e.conta.banco.trim(), accountType: 'CHECKING', balance: 0 })
        await postar(`/api/empresas/${empresaId}/fluxo-caixa/fila`, { acao: 'TRANSFERENCIA_MINHA', txIds: [e.txId] })
        sairDaTela([e.txId], l)
      }
      // ⭐⭐ R120 — o gesto ENSINA: UMA resposta com categoria e a regra nasce (pagador declarado, ou a
      // chave da descrição — nunca o valor). Falhar aqui não desfaz o gesto: a linha já foi gravada.
      let aprendeu: Feito['aprendeu'] = null
      if (e.tipo === 'GESTO' && typeof e.corpo.categoryId === 'string' && ['CATEGORIA', 'RECEBIMENTO_VENDA', 'AVULSA_CONFIRMADA'].includes(String(e.corpo.acao))) {
        const a = await fetchComTimeout<{ regra: { regraId: string; rotulo: string; categoria: string } | null }>('/api/conciliacao/regra-oferta', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ empresaId, txId: l.id, categoryId: e.corpo.categoryId }), timeoutMs: 15_000 })
        if (a.ok && a.data?.regra) aprendeu = { regraId: a.data.regra.regraId, rotulo: a.data.regra.rotulo, categoria: a.data.regra.categoria }
      }
      // ⭐⭐ R123 — a linha tem cara de FAMÍLIA (operação + nome)? a oferta ganha o 2º nível (só no clique do dono)
      let familia: Feito['familia'] = null
      if (e.tipo === 'GESTO' && typeof e.corpo.categoryId === 'string' && ['CATEGORIA', 'RECEBIMENTO_VENDA', 'AVULSA_CONFIRMADA'].includes(String(e.corpo.acao)) && l.palpite?.alvo.propriaEmpresa !== true) {
        const fam = familiaDaLinha({ descricao: l.descricao, pagador: l.contraparte }, l.sentido)
        if (fam) familia = { txId: l.id, categoryId: e.corpo.categoryId, categoria: e.rotulo, prefixo: fam.prefixo, sentido: l.sentido, conta: l.conta, pagador: fam.pagador }
      }
      // ⭐ R177 ③ — a FEITA mostra a categoria que ficou: a do gesto, ou a da conta casada (a maior primeiro — R173 N:1)
      const categoria = ((): Feito['categoria'] => {
        if (e.tipo !== 'GESTO') return null
        const porId = (id: string | null | undefined) => { const c = id ? apoioBase.categorias.find((x) => x.id === id) : undefined; return c ? { nome: c.name, dreGroup: c.dreGroup ?? null } : null }
        if (typeof e.corpo.categoryId === 'string') return porId(e.corpo.categoryId)
        const ids = Array.isArray(e.corpo.contaIds) ? (e.corpo.contaIds as unknown[]).filter((x): x is string => typeof x === 'string') : typeof e.corpo.contaId === 'string' ? [e.corpo.contaId] : []
        const contas = ids.map((id) => extras?.abertas.find((a) => a.id === id)).filter((a): a is NonNullable<typeof a> => !!a).sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor))
        return contas[0]?.categoriaId ? porId(contas[0].categoriaId) : contas[0]?.categoria ? { nome: contas[0].categoria, dreGroup: null } : null
      })()
      setFeitos((f) => [{ linhaId: l.id, rotulo: e.rotulo, quem: nomeDoDono, hora: hora(), desfazer, aprendeu, familia, consequencia, categoria }, ...f].slice(0, 20))
      setFeitasNaSessao((n) => n + 1)
      setPedeCat((x) => ({ ...x, [l.id]: false }))
      recarregarEmFundo()
    } catch (err) {
      const code = (err as { code?: string }).code
      /**
       * ⭐⭐ R119 · 2.2 — a recusa PEDE_CATEGORIA nunca mais é beco: a mesa relê as contas do BANCO (a
       * pílula da que perdeu o nome vira âmbar) e a coluna abre o "dar nome" ali mesmo.
       */
      if (code === 'PEDE_CATEGORIA') { setPedeCat((x) => ({ ...x, [l.id]: true })); void carregar() }
      // ⭐ R125 ① — a recusa da venda em sweep vira a PERGUNTA (voltar é o caminho fácil); nada gravou
      if (code === CODIGO_DA_VENDA_EM_SWEEP) { setTravaVenda((x) => ({ ...x, [l.id]: { e, categoriaAnterior } })); return }
      setErros((x) => ({ ...x, [l.id]: err instanceof Error ? err.message : 'Não gravou.' }))
    }
  }, [empresaId, nomeDoDono, carregar, recarregarEmFundo, sairDaTela, apoioBase.categorias, extras])

  /** ⭐⭐ R128 ③ — o clique ENTRA NA FILA: marca a linha na hora e grava na vez dela (serial) */
  const executar = useCallback((e: Execucao, l: LinhaDaCaixaDTO, categoriaAnterior: string | null) => {
    filaDeGestos.current!.enfileirar(l.id, () => executarAgora(e, l, categoriaAnterior))
    return filaDeGestos.current!.ate()
  }, [executarAgora])

  /** ⭐ R174 ② — o desfazer mora NA LINHA FEITA (o dela); o U desfaz o último, como sempre */
  const desfazerFeito = useCallback(async (f: Feito | undefined) => {
    if (!f?.desfazer) return
    ocupar(f.linhaId)
    try {
      if (f.desfazer.tipo === 'PAR') await postar(`/api/transferencias/${f.desfazer.groupId}/unpair`, { naoEPar: true })
      else await postar('/api/conciliacao/desfazer-na-mesa', { empresaId, txId: f.desfazer.txId, categoriaAnterior: f.desfazer.categoriaAnterior })
      setFeitos((xs) => xs.map((x) => (x === f ? { ...x, desfazer: null, rotulo: `↩ desfeito: ${x.rotulo}` } : x)))
      setFeitasNaSessao((n) => Math.max(0, n - 1))
      // ⭐ R128 ④ — a linha desfeita VOLTA: sai do registro de saídas antes da recarga
      setSaidas((m) => { const n = new Map(m); n.delete(f.linhaId); if (f.desfazer?.tipo === 'PAR') for (const id of f.desfazer.groupId.replace(/^tx_/, '').split('_')) n.delete(id); return n })
      await carregar()
      // ⭐ R174 ② / R175 ④ — SÓ AGORA (a linha já voltou viva da recarga) ela deixa de ser FEITA: volta PENDENTE no
      // MESMO lugar (mesmo a que já tinha se despedido — a ordem guardada a manteve), ABERTA (a ativa), e o
      // contador das conciliadas desce. ⚠️ Antes da recarga ela cairia fora da ordem e voltaria no FIM.
      setRelogio((m) => { const n = new Map(m); n.delete(f.linhaId); return n })
      setSaindo((s) => { const n = new Set(s); n.delete(f.linhaId); return n })
      setForam((s) => { const n = new Set(s); n.delete(f.linhaId); return n })
      setFeitasNoLugar((m) => { const n = new Map(m); n.delete(f.linhaId); return n })
      ressuscitar.current = f.linhaId
      void contarConciliadas()
    } catch (err) {
      setErros((x) => ({ ...x, [f.linhaId]: err instanceof Error ? err.message : 'Não consegui desfazer.' }))
    } finally { soltar(f.linhaId) }
  }, [empresaId, carregar, ocupar, soltar, contarConciliadas])
  const desfazerUltimo = useCallback(() => desfazerFeito(feitos.find((x) => x.desfazer)), [feitos, desfazerFeito])

  /** ⭐ 3.5 — cada tipo pela SUA porta: transferência pelo unpair, o resto pela mesa com o `esperado` */
  const desfazerArquivada = useCallback(async (a: NonNullable<ExtrasDaMesa['arquivadas'][number]>) => {
    if (!a.desfazer) return
    ocupar(a.id)
    try {
      if (a.desfazer.modo === 'unpair') await postar(`/api/transferencias/${a.desfazer.groupId}/unpair`, { naoEPar: true })
      else await postar('/api/conciliacao/desfazer-na-mesa', { empresaId, txId: a.id, categoriaAnterior: null, esperado: a.desfazer.esperado })
      setDesfazendoArq(null)
      await carregar()
    } catch (err) {
      setErros((x) => ({ ...x, [a.id]: err instanceof Error ? err.message : 'Não consegui desfazer.' }))
    } finally { soltar(a.id) }
  }, [empresaId, carregar, ocupar, soltar])

  /** ⭐⭐ R122 — o L abre a PRÉVIA (nunca grava às cegas); `filtro` = a regra da faixa */
  const abrirPrevia = useCallback((filtro: string | null = null) => {
    if (!prontos.length) return
    setLote(null)
    setPrevia({ filtro })
  }, [prontos])

  /** as linhas que a prévia mostra: os prontos de AGORA (nada fora deles viaja) */
  const gruposDaVez = useMemo(() => previa
    ? gruposDaPrevia(prontos.filter((l) => !!l.palpite).map((l) => ({ id: l.id, data: l.data, descricao: l.descricao, valor: l.valor, sentido: l.sentido, palpite: l.palpite! })), previa.filtro)
    : [], [previa, prontos])

  /** ⭐ R122 — grava as MARCADAS pelo lote de sempre, em fatias de 200 (idempotente no servidor) */
  const gravarLote = useCallback(async (ids: string[]) => {
    if (!ids.length) return
    setLoteOcupado(true)
    setLote('confirmando…')
    try {
      const r = await confirmarEmFatias(ids, (fatia) => postar<PlacarDoLote>('/api/conciliacao/bulk-confirmar', { empresaId, prontos: fatia }))
      setLote(`✓ ${r.confirmadas} confirmada${r.confirmadas === 1 ? '' : 's'}${r.puladas ? ` · ${r.puladas} já tinham saído` : ''}${r.erros.length ? ` · ${r.erros.length} pediram tua mão` : ''}`)
      setFeitasNaSessao((n) => n + r.confirmadas)
      for (const x of r.erros) setErros((e) => ({ ...e, [x.txId]: x.erro }))
      // ⭐ R174 ② — o lote também não faz a linha fugir: as confirmadas ficam FEITAS no lugar (as que pediram a mão seguem pendentes)
      { const pediram = new Set(r.erros.map((x) => x.txId)); marcarFeita(ids.filter((id) => !pediram.has(id)).map((id) => linhasPorId.get(id)).filter((l): l is LinhaDaCaixaDTO => !!l)) }
      setPrevia(null)
      setFeitos((xs) => xs.map((x, i) => (i === 0 ? { ...x, aprendeu: null } : x)))
      await carregar()
    } catch (err) { setLote(err instanceof Error ? err.message : 'O lote não gravou.') }
    finally { setLoteOcupado(false) }
  }, [empresaId, carregar])

  /** ⭐⭐ R123 — o dono escolheu "a família": a regra nasce (com rastro) e a PRÉVIA abre filtrada nela */
  const aprenderFamilia = useCallback(async (f: NonNullable<Feito['familia']>) => {
    try {
      const r = await postar<{ familia: { regraId: string } }>('/api/conciliacao/regra-familia', { empresaId, txId: f.txId, categoryId: f.categoryId })
      setFeitos((xs) => xs.map((x) => (x.linhaId === f.txId ? { ...x, familia: null, aprendeu: null, rotulo: `${x.rotulo} · ⚙ família aprendida` } : x)))
      await carregar()
      setLote(null)
      setPrevia({ filtro: r.familia.regraId })
    } catch (err) { setErros((x) => ({ ...x, [f.txId]: err instanceof Error ? err.message : 'A família não gravou.' })) }
  }, [empresaId, carregar])

  // ── R78 — o teclado ──
  const linhaAtual = modo === 'turbo' ? fila[turboI] : (naTela[ativa] && !naTela[ativa].feita ? naTela[ativa].l : undefined)
  /** ⭐⭐ R174 ⑤ — a esteira: a próxima PENDENTE abaixo (em ciclo) — o J, o "próxima ↓" da linha FEITA */
  const irParaProxima = useCallback((de: number) => {
    // ⭐ R175 ③ — pular pra próxima despede as FEITAS na hora: a esteira fica limpa atrás de ti
    despedir([...relogio.keys()])
    const k = proximaPendente(naTela, de, 1, true)
    if (k < 0) return
    setAtiva(k)
    // ⚠️ é o DONO pedindo pra ir até ela — o único rolar da mesa, e só até ela aparecer ('nearest')
    requestAnimationFrame(() => document.querySelector(`[data-linha-mesa="${naTela[k].l.id}"]`)?.scrollIntoView({ block: 'nearest' }))
  }, [naTela, relogio, despedir])
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (vista) return // ⭐ R114 — na vista, o teclado é dela (Esc volta pra mesa)
      if (previa) return // ⭐ R122 — com a prévia aberta, o teclado é dela (Esc fecha sem gravar)
      const alvo = ev.target as HTMLElement | null
      const digitando = !!alvo && (alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA' || alvo.tagName === 'SELECT')
      // ⭐ R112 — no casamento, Esc e ← voltam às opções da linha
      const voltarDoCasamento = !digitando && linhaAtual
        ? document.querySelector<HTMLElement>(`[data-linha-mesa="${linhaAtual.id}"] [data-casamento] [data-voltar]`) : null
      if (ev.key === 'ArrowLeft' && voltarDoCasamento) { ev.preventDefault(); voltarDoCasamento.click(); return }
      const a = acaoDaTecla(ev, digitando)
      if (!a) return
      if (a === 'mesa') { if (digitando) (alvo as HTMLElement).blur(); else if (voltarDoCasamento) voltarDoCasamento.click(); else setModo('mesa'); return }
      ev.preventDefault()
      // ⭐ R174 ⑤ — ↓↑ andam só pelas PENDENTES (a FEITA não pede nada); o J anda em ciclo
      if (a === 'navegar' && modo === 'mesa') { const k = proximaPendente(naTela, ativa, ev.key === 'ArrowDown' ? 1 : -1, false); if (k >= 0) setAtiva(k) }
      else if (a === 'proxima' && modo === 'mesa') irParaProxima(ativa)
      else if (a === 'ok' && linhaAtual) (document.querySelector(`[data-linha-mesa="${linhaAtual.id}"] [data-ok-botao]`) as HTMLButtonElement | null)?.click()
      else if (a === 'pular' && modo === 'turbo') setTurboI((i) => { const k = turboProximo(fila.map(() => ({ ok: false })), i); return k < 0 ? i : k })
      else if (a === 'desfazer') void desfazerUltimo()
      else if (a === 'buscar') {
        // ⭐ R99 — na linha SEM palpite (e na entrada sem par), "/" busca CONTAS, não a mesa
        const p = linhaAtual ? parDaLinha.get(linhaAtual.id) : undefined
        const contas = linhaAtual && alvoDaBarra({ palpite: !!linhaAtual.palpite, par: !!p, desconhecido: desconhecidos.has(linhaAtual.id), sentido: linhaAtual.sentido }) === 'CONTAS'
          ? document.querySelector<HTMLElement>(`[data-linha-mesa="${linhaAtual.id}"] [data-busca-contas]`) : null
        if (contas) contas.click(); else buscaRef.current?.focus()
      }
      else if (a === 'lote') abrirPrevia()
      else if (a === 'turbo') setModo((m) => (m === 'turbo' ? 'mesa' : 'turbo'))
      else if (a === 'trocar' && linhaAtual) {
        const n = Number(ev.key)
        const quaseNaLista = document.querySelectorAll(`[data-linha-mesa="${linhaAtual.id}"] [data-radio-lista] [data-quase]`).length
        if (n >= 1 && n <= quaseNaLista) setQuasePedido({ id: linhaAtual.id, n, seq: Date.now() })
        else if (n >= 1 && n <= alternativasDoSentido(linhaAtual.sentido).length) setTroca({ id: linhaAtual.id, n, seq: Date.now() })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [vista, modo, fila, naTela, ativa, irParaProxima, linhaAtual, desfazerUltimo, abrirPrevia, previa, parDaLinha, desconhecidos])

  useEffect(() => { if (turboI >= fila.length) setTurboI(Math.max(0, fila.length - 1)) }, [fila.length, turboI])
  // ⭐ R175 ④ — a desfeita pelo U REAPARECE no mesmo lugar, ABERTA (vira a ativa)
  useEffect(() => {
    const id = ressuscitar.current
    if (!id) return
    const i = naTela.findIndex((x) => x.l.id === id && !x.feita)
    if (i >= 0) { ressuscitar.current = null; setAtiva(i) }
  }, [naTela])
  /**
   * ⭐⭐ 18/12 (B5) — A LINHA APONTADA CHEGA EM FOCO. ⛔ Antes só focava se a linha JÁ estivesse na fila desenhada
   * (a API nem sabia do `abrir`/`conta`): o "procurar no extrato" abria a mesa sem nada a ver com o clique.
   * Se a busca ou o chip de direção a esconderem, eles voltam ao "todas" — o dono pediu ESTA linha.
   */
  const alvoDaUrl = caixa?.apontada ?? abrir ?? null
  useEffect(() => {
    if (!alvoDaUrl || !caixa || jaFocou.current === alvoDaUrl) return
    const naFila = fila.findIndex((l) => l.id === alvoDaUrl)
    if (naFila < 0 && (busca || direcao !== 'TODAS')) { setBusca(''); setDirecao('TODAS'); return }
    const i = naTela.findIndex((x) => x.l.id === alvoDaUrl)
    if (i < 0) return
    jaFocou.current = alvoDaUrl
    setAtiva(i)
    if (naFila >= 0) setTurboI(naFila)
    requestAnimationFrame(() => document.querySelector(`[data-linha-mesa="${alvoDaUrl}"]`)?.scrollIntoView({ block: 'center' }))
  }, [alvoDaUrl, caixa, fila, naTela, busca, direcao])

  if (erroDeCarga) return <div className="rounded-[26px] p-6" style={{ background: ACABAMENTO.fundoDaMesa, color: PELE.tinta }}>{erroDeCarga} <button type="button" onClick={() => void carregar()} className="ml-2 underline">tentar de novo</button></div>
  if (!caixa) return <div className="rounded-[26px] p-6 text-[13px]" style={{ background: ACABAMENTO.fundoDaMesa, color: PELE.tinta2 }}>carregando a mesa…</div>

  const total = Math.max(totalInicial ?? 0, todas.length + feitasNaSessao)
  const prog = progressoDaCaixa(total, feitasNaSessao, pares.length)
  const ritmo = extras?.ritmo
  const minutos = tempoRestante(fila.length, ritmo?.porMinuto ?? 0)
  const regras = extras?.regras ?? []
  const ativas = regras.filter((r) => r.ativa)

  const linha = (l: LinhaDaCaixaDTO, i: number, palco = false) => grupoDaCabeca.get(l.id) ? (
    <LinhaDaContaGarantida key={l.id} g={grupoDaCabeca.get(l.id)!} apoio={apoio} ativa={!palco && modo === 'mesa' && i === ativa} ocupado={ocupados.has(l.id)} erro={erros[l.id] || null}
      onExecutar={(e) => void executar(e, l, null)} onFocar={() => setAtiva(i)} onSeparar={() => setSeparados((x) => new Set([...x, grupoDaCabeca.get(l.id)!.chave]))} />
  ) : (
    <Fragment key={l.id}>
    <LinhaDaMesa l={l} apoio={apoio} par={parDaLinha.get(l.id) ?? null} desconhecido={desconhecidos.has(l.id)}
      ativa={!palco && modo === 'mesa' && i === ativa} palco={palco} ocupado={ocupados.has(l.id)} erro={erros[l.id] || null} pedeCategoria={!!pedeCat[l.id]}
      onExecutar={(e, ln, cat) => void executar(e, ln, cat)} onFocar={() => setAtiva(i)} trocaPedida={troca?.id === l.id ? troca.n + troca.seq * 0 : null}
      quasePedido={quasePedido?.id === l.id ? { n: quasePedido.n, seq: quasePedido.seq } : null} onDarNome={darNome} />
    {travaVenda[l.id] && (
      <TravaDaVenda ocupado={ocupados.has(l.id)}
        onVoltar={() => setTravaVenda(({ [l.id]: _fora, ...resto }) => resto)}
        onVenda={() => {
          const t = travaVenda[l.id]!
          setTravaVenda(({ [l.id]: _fora, ...resto }) => resto)
          // ⭐ a dupla confirmação viaja no corpo: o resolver grava (o dono manda) e o aprender a recusa
          if (t.e.tipo === 'GESTO') void executar({ ...t.e, corpo: { ...t.e.corpo, vendaEmSweep: true } }, l, t.categoriaAnterior)
        }} />
    )}
    </Fragment>
  )

  /** ⭐⭐ v4 R101 — o painel do sócio abre NA LINHA (o banco à esquerda, a retirada à direita), nunca no topo */
  const linhaDoSocio = ponte && (
    <div key={`socio-${ponte.linha.id}`} className="grid grid-cols-1 items-stretch gap-[14px] min-[1100px]:grid-cols-[1fr_92px_1fr]" data-socio-inline={ponte.linha.id}>
      <LadoDoBanco l={ponte.linha} />
      <div className="hidden min-[1100px]:block" />
      <div className="min-w-0 rounded-[16px] border px-4 py-[13px]" style={{ background: VIDA.papelFundo, borderColor: PELE.papelb, boxShadow: VIDA.cartaoSombra, color: PELE.ink }} data-lado="sistema">
        <EtiquetaDeModo modo="SOCIO" />
        <div className="flex items-baseline gap-3"><div className="min-w-0 font-extrabold tracking-[-.01em]" style={{ fontSize: VIDA.px.alvo }}>{ponte.titulo}</div>
          <div className="ml-auto whitespace-nowrap font-extrabold tabular-nums" style={{ fontSize: VIDA.px.dinheiro }}>R$ {fmt(Math.abs(ponte.linha.valor))}</div></div>
        <SocioNaMesa empresaId={empresaId} linhaId={ponte.linha.id} tipoInicial={ponte.tipo}
          onConfirmado={(rotulo) => { setFeitos((f) => [{ linhaId: ponte.linha.id, rotulo, quem: nomeDoDono, hora: hora(), desfazer: null, aprendeu: null, consequencia: null }, ...f].slice(0, 20)); marcarFeita([ponte.linha]); setPonte(null); void carregar() }}
          onPular={() => { setFeitos((f) => [{ linhaId: ponte.linha.id, rotulo: 'retirada gravada · ponte pendente em Retiradas', quem: nomeDoDono, hora: hora(), desfazer: null, aprendeu: null, consequencia: ponte.ondeReabrir }, ...f].slice(0, 20)); marcarFeita([ponte.linha], false); setPonte(null) }} />
      </div>
    </div>
  )
  /** a fila com o painel do sócio no LUGAR da linha (a régua: `posicaoDoSocio`) */
  const comSocio = (ls: LinhaDaCaixaDTO[], desenha: (l: LinhaDaCaixaDTO, i: number) => ReactNode) => {
    const out: ReactNode[] = ls.map((l, i) => desenha(l, i))
    if (ponte) out.splice(posicaoDoSocio(ls.map((l) => l.id), ponte.linha.id, ponte.antesDe), 0, linhaDoSocio)
    return out
  }

  /**
   * ⭐⭐⭐ R174 ②④⑤ (lei `docs/mesa-emenda-referencia-v4.html`) — A LINHA FEITA, NO LUGAR DELA.
   * ⛔ A faixa "FEITA ✓" do TOPO morreu: o dono trabalhava embaixo e a resposta aparecia lá em cima. Tudo o
   * que ela dizia mora AQUI agora — o que foi feito, por quem, rastro ✓, a consequência, o "⚙ aprendi"
   * (parecidas · revisar · agora não), o APRENDER da família, o desfazer DESTA linha e a próxima ↓ (J).
   */
  const linhaFeita = (l: LinhaDaCaixaDTO, i: number) => {
    const f = feitos.find((x) => x.linhaId === l.id)
    const n = f?.aprendeu ? prontos.filter((x) => x.palpite && chaveDoGrupo(x.palpite) === f.aprendeu!.regraId).length : 0
    const fam = f?.familia && !previa ? f.familia : null
    const c = fam ? contagemDaFamilia(todas.map((x) => ({ conta: x.conta, sentido: x.sentido, descricao: x.descricao, pagador: x.contraparte, propriaEmpresa: x.palpite?.alvo.propriaEmpresa === true })), fam) : null
    const doFeito = (mudar: Partial<Feito>) => setFeitos((xs) => xs.map((x) => (x === f ? { ...x, ...mudar } : x)))
    const sai = saindo.has(l.id)
    return (
      // ⭐⭐ R175 — a despedida: altura → 0 (grid 1fr→0fr) + opacity/transform (R158), as de baixo sobem JUNTAS;
      // o `margin` negativo come o gap da lista no mesmo passo (nada pula no fim). Mouse/foco seguram o prazo.
      <div key={l.id} data-despedida={l.id} data-saindo={sai ? 'true' : undefined} className="motion-reduce:transition-none"
        onMouseEnter={() => segurar(l.id, 'mouse')} onMouseLeave={() => largar(l.id, 'mouse')}
        onFocus={() => segurar(l.id, 'foco')} onBlur={(ev) => { if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) largar(l.id, 'foco') }}
        style={{ display: 'grid', gridTemplateRows: sai ? '0fr' : '1fr', opacity: sai ? 0 : 1, transform: sai ? 'scale(.98)' : 'none', marginBottom: sai ? -12 : 0,
          transition: `grid-template-rows ${COLAPSO_DA_FEITA_MS}ms ease, opacity ${COLAPSO_DA_FEITA_MS}ms ease, transform ${COLAPSO_DA_FEITA_MS}ms ease, margin-bottom ${COLAPSO_DA_FEITA_MS}ms ease` }}>
      <div style={{ minHeight: 0, overflow: sai ? 'hidden' : undefined }}>
      <div className="grid grid-cols-1 items-stretch gap-[14px] min-[1100px]:grid-cols-[1fr_92px_1fr]" data-linha-mesa={l.id} data-feita-no-lugar
        onClick={() => setAtiva(i)} style={modo === 'mesa' && i === ativa ? { outline: `2px solid ${PELE.ok}`, outlineOffset: 4, borderRadius: 18 } : undefined}>
        <LadoDoBanco l={l}>
          {/* ⭐ R177 ③ — a FEITA mostra a categoria que ficou (o mesmo reflexo pequeno e mudo do par) */}
          {f?.categoria && (
            <div className="mt-[6px] inline-flex items-center gap-[6px] text-[10.5px] font-semibold" style={{ color: PELE.ink2 }} data-categoria-que-ficou>
              <Bolinha cat={{ color: null, dreGroup: f.categoria.dreGroup }} /><span className="uppercase tracking-[.04em]">{f.categoria.nome}</span>
            </div>
          )}
        </LadoDoBanco>
        <div className="hidden min-[1100px]:block" />
        <div className="min-w-0 rounded-[16px] border px-4 py-[13px] text-[12.5px]" style={{ background: ACABAMENTO.ev.bg, borderColor: PELE.ok, boxShadow: VIDA.cartaoSombra, color: PELE.ink }} data-lado="sistema">
          <div className="flex flex-wrap items-center gap-2">
            <EtiquetaDeModo modo="FEITA" />
            <b style={{ color: ACABAMENTO.ev.cor }}>{f?.rotulo ?? 'resolvida'}</b>
            <span className="text-[10.5px]" style={{ color: PELE.ink2 }} data-rastro-da-feita>{f ? `por ${f.quem} · ${f.hora} · ` : ''}rastro ✓</span>
          </div>
          {f?.consequencia && <div className="mt-1 text-[11.5px]" data-consequencia>{f.consequencia}</div>}
          {f?.aprendeu && (
            <div className="mt-2 flex flex-wrap items-center gap-[10px]" data-aprendi>
              <Selo t="⚙ aprendi" tom="rox" />
              {n > 0 && <>
                <span className="tabular-nums font-extrabold" style={{ color: PREVIA.faixa.parecidas }} data-parecidas>{n} parecida{n === 1 ? '' : 's'} na caixa</span>
                <button type="button" onClick={(e) => { e.stopPropagation(); abrirPrevia(f.aprendeu!.regraId) }} className="rounded-[9px] px-2 py-[5px] text-[11px] font-extrabold"
                  style={{ border: `1px solid ${PREVIA.faixa.revisarBorda}`, color: PREVIA.faixa.parecidas }} data-revisar-parecidas>revisar as {n}</button>
                <button type="button" onClick={(e) => { e.stopPropagation(); doFeito({ aprendeu: null }) }} className="text-[11.5px] font-extrabold"
                  style={{ color: PREVIA.faixa.parecidas }} data-agora-nao>agora não</button>
              </>}
            </div>
          )}
          {/* ⭐⭐ R123 — APRENDER em DOIS NÍVEIS, agora na linha que ensinou: só o pagador · a família (sempre pelo lote) */}
          {fam && c && (
            <div className="mt-2" data-aprender>
              <b className="text-[11px] tracking-[.08em]" style={{ color: PELE.ink2 }}>APRENDER ⌄</b>
              <Opcao texto={`só ${fam.pagador || 'este pagador'}`} valor="1 pagador" dados={{ 'data-aprender-pagador': 'true' }}
                onClick={() => { doFeito({ familia: null }); if (n > 0) abrirPrevia(f!.aprendeu!.regraId) }} />
              <Opcao texto={`${nomeDaFamilia(fam.prefixo, fam.sentido, fam.conta)} → ${fam.categoria}`} extra={<SeloCurto t="SEMPRE PELO LOTE" tom="ng" />}
                valor={`${c.naCaixa} na caixa · ${c.pagadores} pagador${c.pagadores === 1 ? '' : 'es'}`} dados={{ 'data-aprender-familia': 'true' }}
                onClick={() => void aprenderFamilia(fam)} />
            </div>
          )}
          {erros[l.id] && <div className="mt-1 text-[11.5px] font-semibold" style={{ color: PELE.ros2 }}>{erros[l.id]}</div>}
          <div className="mt-[10px] flex flex-wrap items-center gap-3 font-extrabold">
            {f?.desfazer && (
              <button type="button" disabled={ocupados.has(l.id)} onClick={(e) => { e.stopPropagation(); void desfazerFeito(f) }} className="underline disabled:opacity-50" data-desfazer data-desfazer-da-linha={l.id}>
                {ocupados.has(l.id) ? 'desfazendo…' : f === feitos.find((x) => x.desfazer) ? 'desfazer · U' : 'desfazer'}
              </button>
            )}
            <button type="button" onClick={(e) => { e.stopPropagation(); irParaProxima(i) }} className="ml-auto rounded-[10px] px-3 py-[5px]" style={{ background: PELE.ok, color: ACABAMENTO.okGoTinta }} data-proxima>próxima pendente ↓ · J</button>
          </div>
        </div>
      </div>
      </div>
      </div>
    )
  }

  const topo = (
    <div className="mb-2 flex flex-wrap items-center gap-4">
      <h2 className="text-[24px] font-bold tracking-[-.02em]" style={{ color: ACABAMENTO.branco }}>{modo === 'turbo' ? '⚡ Conciliação' : 'Conciliação'}</h2>
      <div className="min-w-[200px] max-w-[560px] flex-1" data-zerar>
        <div className="mb-[6px] flex justify-between text-[11px] font-extrabold tracking-[.08em]" style={{ color: PELE.tinta2 }}>
          <span>ZERAR A CAIXA</span><b style={{ color: ACABAMENTO.branco }}>{prog.feitas} feitas · faltam {fila.length} de {total}</b>
        </div>
        <div className="flex h-[12px] gap-[2px] overflow-hidden rounded-full" style={{ background: ACABAMENTO.trilho, boxShadow: ACABAMENTO.trilhoInset }}>
          <i className="h-full rounded-full" style={{ width: `${prog.pctFeitas}%`, background: ACABAMENTO.barraFeitas, boxShadow: ACABAMENTO.barraFeitasGlow }} />
          <i className="h-full rounded-full" style={{ width: `${prog.pctPares}%`, background: ACABAMENTO.barraPares, boxShadow: ACABAMENTO.barraParesGlow }} />
        </div>
      </div>
      {ritmo && ritmo.dias > 0 && <span className="text-[12px]" style={{ color: PELE.tinta2 }}>teu ritmo: <b style={{ color: ACABAMENTO.branco }}>{fmt(ritmo.porDia).replace(/,00$/, '')}/dia</b> · recorde <b style={{ color: ACABAMENTO.branco }}>{ritmo.recorde}</b></span>}
      <input ref={buscaRef} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="/ buscar valor, nome, banco…" data-busca-mesa
        className="min-w-[180px] rounded-[12px] border px-[14px] py-[9px] text-[13px]" style={{ background: ACABAMENTO.vidro, borderColor: PELE.linha, color: PELE.tinta }} />
      <button type="button" onClick={() => setModo(modo === 'turbo' ? 'mesa' : 'turbo')} className="rounded-[12px] border-0 px-[17px] py-[11px] text-[13px] font-extrabold" style={{ background: ACABAMENTO.btnTurboFundo, boxShadow: ACABAMENTO.btnTurboSombra, color: ACABAMENTO.branco }} data-btn-turbo>
        {modo === 'turbo' ? '▦ mesa' : '⚡ modo turbo'}</button>
      <button type="button" disabled={!prontos.length} onClick={() => abrirPrevia()} className="rounded-[12px] border-0 px-[18px] py-[11px] text-[13.5px] font-extrabold disabled:opacity-50" style={{ background: ACABAMENTO.btnLote, color: ACABAMENTO.okGoTinta, boxShadow: ACABAMENTO.btnLoteSombra }} data-btn-lote>
        ✓ confirmar {prontos.length} pronto{prontos.length === 1 ? '' : 's'} · L</button>
      <button type="button" onClick={() => onVista?.(true)} className="rounded-[12px] px-4 py-[10px] font-extrabold" style={{ fontSize: CONCILIADAS.px.porta, border: CONCILIADAS.porta.borda, background: CONCILIADAS.porta.fundo, color: CONCILIADAS.porta.tinta }} data-porta-conciliadas>
        ✓ conciliadas{conciliadasN != null ? ` · ${conciliadasN.toLocaleString('pt-BR')}` : ''}</button>
      {/* ⭐⭐ R173 ④ — O SENTINELA: conciliadas sem categoria, SÓ linha real do banco; os gestos legítimos ficam fora, no ⓘ */}
      {caixa?.sentinela && (
        <span className="text-[12px] font-extrabold tabular-nums" data-sentinela={caixa.sentinela.n}
          style={{ color: caixa.sentinela.n === 0 ? ACABAMENTO.pos : PELE.ros2 }}
          title={`fora da régua por gesto (resolvem sem categoria): ${caixa.sentinela.fora.join(' · ')}`}>
          conciliadas sem categoria · {caixa.sentinela.n}{caixa.sentinela.n === 0 ? ' ✓' : ` · ${fmt(caixa.sentinela.soma)}`}
          <span className="ml-1 font-semibold" style={{ color: PELE.tinta2 }} data-sentinela-info>ⓘ fora da régua por gesto: {caixa.sentinela.fora.join(' · ')}</span>
        </span>
      )}
      {lote && <span className="w-full text-[12px]" style={{ color: ACABAMENTO.faixaTinta }} data-resultado-lote>{lote}</span>}
    </div>
  )

  const atualTurbo = fila[turboI]
  const turbo = (
    <div data-turbo>
      <div className="mb-[22px] flex flex-wrap items-center gap-[14px]">
        <span className="text-[12px]" style={{ color: PELE.tinta2 }}>⏎ confirma e avança · S pula · U desfaz</span>
        <div className="ml-auto flex items-center gap-[10px] text-[12px]" style={{ color: PELE.tinta2 }} data-anel>
          <svg viewBox="0 0 52 52" width="52" height="52" aria-hidden><circle cx="26" cy="26" r="21" fill="none" stroke={PELE.linha} strokeWidth="7" />
            <circle cx="26" cy="26" r="21" fill="none" stroke={PELE.ok} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(prog.pctFeitas / 100) * 132} 132`} transform="rotate(-90 26 26)" />
            <text x="26" y="31" textAnchor="middle" style={{ fontSize: 13, fontWeight: 800 }} fill={ACABAMENTO.branco}>{prog.feitas}/{total}</text></svg>
          <span>faltam {fila.length}<br />{ritmo && ritmo.porMinuto > 0 ? `~${minutos} min no teu ritmo` : 'teu ritmo ainda sem medida'}</span>
        </div>
      </div>
      {atualTurbo ? (
        <div className="mx-auto flex max-w-[1040px] flex-col gap-3">{ponte && linhaDoSocio}{linha(atualTurbo, turboI, true)}</div>
      ) : (
        <>{ponte && linhaDoSocio}<div className="py-10 text-center text-[15px] font-bold" style={{ color: ACABAMENTO.faixaTinta }}>✓ caixa zerada — nada esperando decisão</div></>
      )}
      <div className="mt-[22px] flex flex-wrap justify-center gap-[14px]" style={{ fontSize: VIDA.px.tecla, color: PELE.tinta2 }} data-teclas-turbo>
        <span>⏎ confirma e puxa o próximo</span>
        <button type="button" onClick={() => setTurboI((i) => (i + 1 < fila.length ? i + 1 : i))}>S pular</button>
        <button type="button" onClick={() => void desfazerUltimo()}>U desfazer o último</button>
        <button type="button" onClick={() => setModo('mesa')}>esc voltar pra mesa</button>
      </div>
      <div className="mt-3 text-center text-[11px] md:hidden" style={{ color: PELE.tinta3 }}>toque no OK confirma · próximos: {Math.max(0, fila.length - turboI - 1)}</div>
    </div>
  )

  return (
    <div data-mesa-de-dois-livros>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-[12px]">
        <div className="flex rounded-full p-[3px] md:hidden" style={{ background: PELE.linha }} data-abas-celular>
          {(['turbo', 'mesa'] as const).map((m) => (
            <button key={m} type="button" onClick={() => setModo(m)} className="rounded-full px-3 py-1 text-[12px] font-extrabold" style={modo === m ? { background: PELE.rox2, color: ACABAMENTO.branco } : { color: PELE.tinta2 }}>{m === 'turbo' ? '⚡ turbo' : '▦ mesa'}</button>
          ))}
        </div>
      </div>
      <div className="rounded-[26px] px-4 pb-[22px] pt-[22px] md:px-[30px]" style={{ background: modo === 'turbo' && !vista ? ACABAMENTO.fundoDoTurbo : ACABAMENTO.fundoDaMesa, color: PELE.tinta, boxShadow: PELE.sh }} data-pele="mesa">
        {vista ? (
          <VistaDasConciliadas empresaId={empresaId} categorias={apoioBase.categorias} frequentes={extras?.frequentes ?? { EXPENSE: [], INCOME: [] }}
            onVoltar={() => onVista?.(false)} onMudouAMesa={() => { void carregar(); void contarConciliadas() }} />
        ) : (<>
        {topo}
        {/* ⭐⭐ R130 — [todas · entradas · saídas] com as contagens vivas (todas = entradas + saídas) */}
        <div className="mx-[2px] mb-[14px] mt-[6px] flex flex-wrap gap-2" data-filtro-direcao>
          {CHIPS_DE_DIRECAO.map((ch) => {
            const on = direcao === ch.d
            return (
              <button key={ch.d} type="button" onClick={() => { setDirecao(ch.d); setAtiva(0); setTurboI(0) }} aria-pressed={on} data-chip-direcao={ch.d}
                className="rounded-full border px-[13px] py-[6px] font-extrabold" style={{ fontSize: CONCILIADAS.px.chip, ...(on ? { background: CONCILIADAS.chip.on, color: ACABAMENTO.branco, borderColor: 'transparent', boxShadow: CONCILIADAS.chip.onSombra } : { background: CONCILIADAS.chip.fundo, borderColor: PELE.linha, color: PELE.tinta2 }) }}>
                {ch.rotulo} · <span className="tabular-nums" data-contagem-direcao={ch.d}>{contagemDaDirecao[ch.d].toLocaleString('pt-BR')}</span>
              </button>
            )
          })}
        </div>
        {/* ⭐⭐ R122 — a prévia do L: o lote se revisa ANTES de gravar (Esc / "não" fecham sem gravar nada) */}
        {previa && gruposDaVez.length > 0 && (
          <PreviaDoLote key={previa.filtro ?? 'todas'} grupos={gruposDaVez} ocupado={loteOcupado}
            onConfirmar={(ids) => void gravarLote(ids)} onFechar={() => setPrevia(null)} />
        )}
        {modo === 'turbo' ? turbo : (
          <>
            <div className="mx-[2px] mb-[10px] mt-[18px] hidden grid-cols-[1fr_92px_1fr] gap-[14px] min-[1100px]:grid">
              <span className="font-extrabold tracking-[.14em]" style={{ fontSize: VIDA.px.livros, color: ACABAMENTO.branco }}>O BANCO DIZ</span><span />
              <span className="font-extrabold tracking-[.14em]" style={{ fontSize: VIDA.px.livros, color: ACABAMENTO.branco }}>O SISTEMA RESPONDE</span>
            </div>
            <div className="flex flex-col gap-3" data-linhas-da-mesa>
              {/* ⭐⭐ R174 ② — vivas e FEITAS na ordem que não foge; a FEITA tem o seu cartão verde, no lugar */}
              {comSocio(naTela.filter((x) => !(ponte && x.l.id === ponte.linha.id)).map((x) => x.l), (l) => { const i = naTela.findIndex((x) => x.l.id === l.id); return naTela[i]?.feita ? linhaFeita(l, i) : linha(l, i) })}
              {fila.length === 0 && <div className="py-8 text-center text-[14px] font-bold" style={{ color: ACABAMENTO.faixaTinta }}>{fila.length === 0 && filaDaBusca.length > 0 ? `nenhuma ${direcao === 'ENTRADAS' ? 'entrada' : 'saída'} aqui — ${filaDaBusca.length} ${filaDaBusca.length === 1 ? 'linha espera' : 'linhas esperam'} em «todas»` : busca ? `nada na caixa bate com «${busca}»` : '✓ caixa zerada — nada esperando decisão'}</div>}
            </div>
          </>
        )}

        {/* ⭐ R79 — as resolvidas, cada uma com quem · quando · gesto */}
        {extras && extras.arquivadas.length > 0 && (
          <div className="mt-4">
            <button type="button" onClick={() => setMostrarArquivo(!mostrarArquivo)} className="text-[12px] font-bold" style={{ color: PELE.tinta2 }}>já resolvidas ({extras.arquivadas.length}) {mostrarArquivo ? '⌃' : '⌄'}</button>
            {mostrarArquivo && (
              <div className="mt-2 flex flex-col gap-[6px]" data-arquivadas>
                {extras.arquivadas.map((a) => {
                  const r = extras.rastro[a.id]
                  return (
                    <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-[10px] px-3 py-[6px] text-[12px]" style={{ background: ACABAMENTO.vidro2 }} data-arquivada={a.id}>
                      <span style={{ color: PELE.tinta3 }}>{a.data.slice(8, 10)}/{a.data.slice(5, 7)} · {a.conta}</span>
                      <b className="min-w-0 break-words">{a.descricao}</b>
                      <b className="tabular-nums">{fmtR(a.sentido === 'SAIDA' ? -a.valor : a.valor)}</b>
                      <EtiquetaDeModo modo="FEITA" /><span style={{ color: ACABAMENTO.faixaTinta }}>{a.resolvidaComo}</span>
                      <span className="ml-auto text-[10.5px]" style={{ color: PELE.tinta3 }} data-rastro>{r ? `por ${r.quem} · ${new Date(r.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · ${r.gesto.toLowerCase().replace(/_/g, ' ')}` : 'sem rastro (decisão anterior ao rastro)'}</span>
                      {a.desfazer && (desfazendoArq === a.id ? (
                        <span className="flex items-center gap-2 font-extrabold" data-confirma-arquivada={a.id}>
                          <span style={{ color: CONCILIADAS.confirma.tinta }}>desfazer? volta pra mesa</span>
                          <button type="button" disabled={ocupados.has(a.id)} onClick={() => void desfazerArquivada(a)} className="rounded-[8px] px-[10px] py-[3px]" style={{ background: CONCILIADAS.confirma.sim, color: ACABAMENTO.branco }} data-sim>{ocupados.has(a.id) ? '…' : 'desfazer'}</button>
                          <button type="button" onClick={() => setDesfazendoArq(null)} className="rounded-[8px] border px-[10px] py-[3px]" style={{ borderColor: PELE.linha, color: PELE.tinta2 }} data-nao>não</button>
                        </span>
                      ) : (
                        <button type="button" onClick={() => setDesfazendoArq(a.id)} className="rounded-[8px] px-2 py-[3px] font-extrabold" style={{ fontSize: CONCILIADAS.px.desfazer, color: CONCILIADAS.desfazer.tinta, border: CONCILIADAS.desfazer.borda }} data-desfazer-arquivada={a.id}>desfazer</button>
                      ))}
                      {erros[a.id] && <span className="basis-full text-[11.5px] font-semibold" style={{ color: PELE.ros2 }}>{erros[a.id]}</span>}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* ⭐ R80 — as regras aprendidas, vivas: ver, pausar, editar */}
        <div className="mt-[14px] flex flex-wrap items-center gap-[10px] rounded-[14px] border px-4 py-[11px] text-[12.5px]" style={{ background: ACABAMENTO.vidro2, borderColor: PELE.linha, color: PELE.tinta2 }} data-regras>
          <span>⚙︎</span><span><b style={{ color: ACABAMENTO.branco }}>{ativas.length} regras aprendidas</b> · {regras.reduce((s, r) => s + r.vezes, 0).toLocaleString('pt-BR')} decisões economizadas · respondeu uma vez → o sistema aprende (R120)</span>
          <button type="button" onClick={() => setRegrasAbertas(!regrasAbertas)} className="ml-auto font-extrabold" style={{ color: ACABAMENTO.btnTurboTinta }}>ver e editar {regrasAbertas ? '⌃' : '⌄'}</button>
          {regrasAbertas && <PainelDeRegras empresaId={empresaId} regras={regras} categorias={apoioBase.categorias} onMudou={() => void carregar()} />}
        </div>
        <div className="mt-3 flex flex-wrap justify-center gap-4" style={{ fontSize: VIDA.px.teclas, color: PELE.tinta2 }} data-teclas>
          <span className="font-extrabold" data-atalhos-info>ⓘ atalhos</span>
          {ATALHOS_DA_MESA.map(([k, t]) => (
            <span key={k}><b className="rounded-[6px] border px-2 py-[2px]" style={{ fontSize: VIDA.px.tecla, background: VIDA.tecla.fundo, borderColor: VIDA.tecla.borda, color: VIDA.tecla.tinta }}>{k}</b> {t}</span>
          ))}
        </div>
        </>)}
      </div>
    </div>
  )
}

function PainelDeRegras({ empresaId, regras, categorias, onMudou }: { empresaId: string; regras: ExtrasDaMesa['regras']; categorias: CategoriaDoMenu[]; onMudou: () => void }) {
  const [erro, setErro] = useState<string | null>(null)
  const [editando, setEditando] = useState<string | null>(null)
  const pausar = async (id: string, ativa: boolean) => {
    setErro(null)
    const r = await fetchComTimeout(`/api/empresas/${empresaId}/regras/${id}/${ativa ? 'pause' : 'resume'}`, { method: 'POST' })
    if (!r.ok) setErro(r.erro ?? 'não consegui mudar a regra'); else onMudou()
  }
  const trocarCategoria = async (id: string, categoryId: string) => {
    setErro(null)
    const r = await fetchComTimeout(`/api/empresas/${empresaId}/regras/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ categoryId }) })
    if (!r.ok) setErro(r.erro ?? 'não consegui editar a regra'); else { setEditando(null); onMudou() }
  }
  return (
    <div className="mt-2 w-full" data-painel-regras>
      {erro && <div className="mb-2 text-[12px]" style={{ color: PELE.ros }}>{erro}</div>}
      <div className="flex max-h-[320px] flex-col gap-[4px] overflow-y-auto">
        {regras.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-[8px] px-2 py-[5px]" style={{ background: ACABAMENTO.vidro2, opacity: r.ativa ? 1 : 0.55 }} data-regra={r.id}>
            <code className="text-[11.5px]" style={{ color: PELE.tinta }}>{r.rotulo ?? (r.tipoMatch === 'CONTA_DESCRICAO' ? r.padrao.split('|')[1] ?? r.padrao : r.padrao)}</code>
            <span className="text-[10.5px]" style={{ color: PELE.tinta3 }} data-regra-tipo={r.tipoMatch}>{r.tipoMatch === TIPO_FAMILIA ? `${ETIQUETA_DA_FAMILIA} · pegou ${r.vezes} pelo lote` : `${r.tipoMatch.toLowerCase()} · ${r.vezes}×`}</span>
            <span>→ {editando === r.id ? (
              // ⭐ R174 ① (lei `docs/mesa-emenda-referencia-v4.html`) — o combobox com busca, nunca o nativo
              <CategoryCombobox value={r.categoryId ?? null} categorias={categorias.filter((c) => c.isActive !== false)} allowClear={false} dataTestId="combobox-categoria"
                className="h-6 rounded border-solid" onChange={(id) => { if (id) void trocarCategoria(r.id, id) }} />
            ) : <b style={{ color: ACABAMENTO.branco }}>{r.categoria ?? '(sem categoria)'}</b>}</span>
            <span className="ml-auto flex gap-3 text-[11.5px] font-bold" style={{ color: ACABAMENTO.btnTurboTinta }}>
              {r.tipoMatch !== 'CONTA_DESCRICAO' && r.tipoMatch !== TIPO_FAMILIA && <button type="button" onClick={() => setEditando(editando === r.id ? null : r.id)}>editar</button>}
              {/* ⭐ R123 — desativar a família = a porta de pausar (rastro RULE_PAUSED); as linhas por confirmar voltam ao normal na recarga */}
              <button type="button" onClick={() => void pausar(r.id, r.ativa)} data-regra-pausar={r.id}>{r.ativa ? (r.tipoMatch === TIPO_FAMILIA ? 'desativar' : 'pausar') : 'retomar'}</button>
            </span>
          </div>
        ))}
        {regras.length === 0 && <span className="text-[12px]">nenhuma regra ainda — responda uma linha e o sistema aprende o pagador</span>}
      </div>
    </div>
  )
}
