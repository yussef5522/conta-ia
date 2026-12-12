'use client'

/**
 * ⭐⭐ R82 — UMA LINHA DA MESA: "O BANCO DIZ" | OK no meio | "O SISTEMA RESPONDE"
 * (lei `docs/conciliacao-referencia.html`). A resposta mostra as EVIDÊNCIAS em selos; quando
 * precisa somar contas, o find & match abre ALI com o saldo faltante até zerar; a categoria
 * (R85) mostra as frequentes do tipo primeiro + busca; destino desconhecido (R70) responde inline;
 * transferência (R81) é pareador inline, nunca link.
 * ⛔ R87: TODO gesto sai por `corpoDoGesto` → `/api/conciliacao/resolver` (a porta do botão velho).
 */
import { useMemo, useState, type ReactNode } from 'react'
import { PELE, ACABAMENTO, VIDA, GRAMATICA, CASAMENTO, PONTES, CDB, seloDoBanco, brilhoDoBanco } from '@/lib/conciliacao/pele-da-mesa'
import { fmt, fmtR, somaFecha, seloDoPorque, buscarAbertas, porqueZero, opcoesDaCategoria, PESO_DA_CONFIANCA, tipoDoOk, ACAO_TRANSFERENCIA, ETIQUETAS, modoDaResposta, opcoesDoSemPalpite, opcoesDoDesconhecido, textoDoDelta, type ModoDaResposta } from '@/lib/conciliacao/regua-da-mesa'
import type { QuasePalpite } from '@/lib/conciliacao/quase-palpite'
import { corpoDoGesto, type EscolhasDoGesto } from '@/lib/conciliacao/prontos'
import { MOTIVOS_DA_DIFERENCA, type MotivoDaDiferenca } from '@/lib/conciliacao/regua-da-diferenca'
import { quadroDaDiferenca, type Quadro } from '@/lib/conciliacao/quadro-da-diferenca'
import { podeDisparar } from '@/lib/conciliacao/categoria-antes-do-gesto'
import { motivoPalpitado, faltaNoCasamento, categoriasDoCasamento, corpoDoCasamento } from '@/lib/conciliacao/casamento'
import { sinalConfere, destinoDaDiferenca, nomeDaCasa, type DestinoDaDiferenca } from '@/lib/conciliacao/diferenca-financeira'
import type { CategoriaDaLinha } from '@/lib/conciliacao/categoria-da-linha'
import { secoesDaMesa, secaoDeTransferencias, type CategoriaDoMenu } from '@/lib/conciliacao/categorias-do-gesto'
import { SELO_NAO_AFETA_DRE, SELO_NUNCA_E_VENDA, SECAO_DE_TRANSFERENCIAS } from '@/lib/cdb/detect'
import { fetchComTimeout } from '@/lib/http/fetch-com-timeout'
import { perguntaAntesDeQuitar, type FaturaPraQuitar } from '@/lib/credit-card-pj/faturas-pra-quitar'
import type { AcaoDoBalcao } from '@/lib/conciliacao/caixa-de-entrada'
import type { PalpiteDaLinha } from '@/lib/conciliacao/palpite-da-linha'
import type { ParSugerido } from '@/lib/transfers/pareador-de-lei'
import { idsDoAlvo } from '@/lib/conciliacao/palpite-da-linha'
import { ROTULO_NAO_SAO_PAR } from '@/lib/conciliacao/nao-sao-par'
import { okQueResolve, ROTULO_AVULSA_QUE_ARQUIVA, SELO_ARQUIVA, ROTULO_CASAR_COM_A_NOTA, type RespostaQueResolve } from '@/lib/conciliacao/ok-que-resolve'
import { reguaDoLote, buscaPodeGravar } from '@/lib/conciliacao/pilula-da-categoria'
import { PilulaDaCategoria, ChipsDaPilula, ListaDeContasComPilula } from './pilula-da-categoria'
import { EspelhoDaResposta } from './espelho-da-resposta'
import { espelhoDaResposta } from '@/lib/conciliacao/espelho-da-resposta'
import type { ContaAberta } from '@/lib/conciliacao/mesa-extras'
import type { OpcaoDeContrato, OpcaoDeAporte } from '@/lib/conciliacao/sub-portas'
import { pontesDaLinha, alvosDaPonte, etiquetaDasPontes, somaDaFatura, mesDaFatura, ACRESCIMO_DA_FATURA, type Ponte } from '@/lib/conciliacao/pontes-da-mesa'

export interface LinhaDaCaixaDTO {
  id: string; tipo: string; valor: number; data: string; descricao: string; conta: string | null
  /** ⭐ R131 ④ — o pagador declarado pelo banco (campo próprio; a família do Banrisul lê daqui) */
  contraparte?: string | null
  sentido: 'SAIDA' | 'ENTRADA'; estacao: string; palpite: PalpiteDaLinha | null; categoriaDaConta: string | null
  caso: { tipo: string } | null; avisoCategoriaSemVinculo?: string | null; categoryId?: string | null
  /** ⭐ R173 ① — o chip da categoria DA LINHA (TEM · SUGERE pela regra do fornecedor · SEM) */
  categoriaDaLinha?: CategoriaDaLinha
}
export interface ApoioDaMesa {
  empresaId: string
  categorias: CategoriaDoMenu[]
  frequentes: { EXPENSE: string[]; INCOME: string[] }
  abertas: ContaAberta[]
  cartoes: { id: string; nome: string; faturas: FaturaPraQuitar[] }[]
  contratos: OpcaoDeContrato[]
  investimentos: OpcaoDeAporte[]
  linhasPorId: Map<string, LinhaDaCaixaDTO>
  /** ⭐ R99 — os quase-palpites POR NOME de cada linha (oferta; o clique abre a busca com o quadro) */
  quase: Record<string, QuasePalpite[]>
}
/** o que a mesa manda executar — o container faz o POST e cuida do desfazer */
export type Execucao =
  | { tipo: 'GESTO'; corpo: Record<string, unknown>; rotulo: string }
  /** ⭐ v7 R117 — os pedaços do dia num gesto só: a rota do detalhe do contrato com `transactionIds` */
  | { tipo: 'PEDACOS'; loanId: string; installmentNumber: number; transactionIds: string[]; rotulo: string }
  | { tipo: 'PAR'; debitoId: string; creditoId: string; confianca: number; rotulo: string }
  | { tipo: 'DESTINO'; txId: string; conta?: { nome: string; banco: string }; rotulo: string }

type Alternativa = 'CASAR' | 'CATEGORIA' | 'AVULSA' | 'TRANSFERENCIA' | 'PARCELA' | 'FATURA' | 'APORTE' | 'ESTORNO' | 'IGNORAR'
const ALTERNATIVAS: Record<'SAIDA' | 'ENTRADA', { k: Alternativa; rotulo: string }[]> = {
  SAIDA: [
    { k: 'CASAR', rotulo: 'casar com conta a pagar' }, { k: 'CATEGORIA', rotulo: 'é despesa: categoria' },
    { k: 'AVULSA', rotulo: 'despesa avulsa — não tem nota' }, { k: 'TRANSFERENCIA', rotulo: 'transferência minha' },
    { k: 'PARCELA', rotulo: 'parcela de empréstimo' }, { k: 'FATURA', rotulo: 'pagamento de fatura' },
    { k: 'APORTE', rotulo: 'aporte em investimento' }, { k: 'IGNORAR', rotulo: 'ignorar' },
  ],
  ENTRADA: [
    { k: 'CASAR', rotulo: 'casar com conta a receber' }, { k: 'CATEGORIA', rotulo: 'receita: categoria' },
    { k: 'ESTORNO', rotulo: 'estorno' }, { k: 'TRANSFERENCIA', rotulo: 'transferência minha' }, { k: 'IGNORAR', rotulo: 'ignorar' },
  ],
}
export const alternativasDoSentido = (s: 'SAIDA' | 'ENTRADA') => ALTERNATIVAS[s]

/** ⭐ v11 R127 — o valor que o dono digitou ("12.345,67" · "12345.67") → número, ou null */
/**
 * ⭐ R171 ③ — o destino do selo. ⚠️ "→ despesa financeira ✓ rastro" é TEXTO DA LEI v5 (o caso DIVINE) e fica
 * palavra por palavra (R95: a emenda só soma); a CASA onde nasce vai num pedaço próprio (`casaDoDestino`).
 */
function rotuloDoDestino(d: DestinoDaDiferenca): string {
  if (d.lancamento === 'DESPESA_FINANCEIRA') return 'despesa financeira'
  if (d.lancamento === 'RECEITA_FINANCEIRA') return 'receita financeira'
  return d.lancamento === 'CATEGORIA_DO_DONO' ? 'lançamento na categoria escolhida' : 'ajuste declarado'
}
const casaDoDestino = (d: DestinoDaDiferenca) => (d.casa ? `em ${nomeDaCasa(d.casa)}` : null)

export function valorDigitado(t: string): number | null {
  const x = t.trim().replace(/\s|R\$/g, '')
  if (!x) return null
  const n = Number(/,\d{1,2}$/.test(x) ? x.replace(/\./g, '').replace(',', '.') : x.replace(/,/g, ''))
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null
}

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const diaBR = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—')

export function Selo({ t, tom }: { t: string; tom?: 'amb' | 'rox' | 'ros' }) {
  const c = tom === 'amb' ? ACABAMENTO.evAmb : tom === 'rox' ? ACABAMENTO.evRox : tom === 'ros' ? ACABAMENTO.evRos : ACABAMENTO.ev
  return <span className="rounded-full px-[10px] py-[3px] text-[10.5px] font-extrabold" style={{ background: c.bg, color: c.cor }}>{t}</span>
}

/** ⭐ v7 — o selo CURTO da lei (`.selo2`): NÃO AFETA DRE · NUNCA DESPESA FINANCEIRA */
export function SeloCurto({ t, tom }: { t: string; tom: 'ok' | 'ng' | 'ros' }) {
  const c = PONTES.selo[tom]
  return <span className="inline-flex items-center whitespace-nowrap rounded-[6px] px-2 py-[3px] font-black tracking-[.5px]" style={{ fontSize: PONTES.px.selo, background: c.fundo, color: c.tinta, border: c.borda }} data-selo-curto={tom}>{t}</span>
}

/**
 * ⭐ v3 CLAREZA — a ETIQUETA DE MODO: o TIPO da resposta num golpe (a cor é da lei).
 * ⭐ v4 R102 — com `onTrocar`, a etiqueta ganha o ⌄: é ALI que mora a troca de resposta (1–9).
 */
export function EtiquetaDeModo({ modo, onTrocar, aberta }: { modo: ModoDaResposta; onTrocar?: () => void; aberta?: boolean }) {
  const e = ETIQUETAS[modo]
  // ⭐ v7 — as pontes têm a cor DELAS (PONTES.modo); o resto, a da v3
  // ⭐ v11 — o CDB ⇄ BOLSO tem a cor dele (lei `.m-cdb`)
  const c = e.tom === 'cdb' ? CDB.modo : e.tom === 'fat' || e.tom === 'parc' || e.tom === 'apo' || e.tom === 'c61' ? PONTES.modo[e.tom] : VIDA.modo[e.tom]
  const estilo = { fontSize: VIDA.px.etiqueta, background: c.fundo, boxShadow: c.sombra, color: ACABAMENTO.branco }
  const classe = 'mb-[6px] inline-flex items-center gap-[5px] rounded-[7px] px-[10px] py-[4px] font-extrabold tracking-[.09em]'
  if (!onTrocar) return <span className={classe} style={estilo} data-modo={modo}>{e.texto}</span>
  return (
    <button type="button" onClick={(x) => { x.stopPropagation(); onTrocar() }} className={classe} style={estilo} data-modo={modo} data-etiqueta-troca aria-expanded={!!aberta} aria-label={`${e.texto} — outras respostas (1–9)`}>
      {e.texto}<i className="not-italic opacity-75">⌄</i>
    </button>
  )
}

/**
 * ⭐⭐ v4 R102 — A LINHA-OPÇÃO: toda escolha da resposta é ESTA (bolinha · texto · número/Δ).
 * `mais` = porta (tracejada, com →). Nunca outra espécie de botão.
 */
export function Opcao({ texto, valor, delta, mais, on, onClick, dados, extra, aberta, cor, compacta }: {
  texto: ReactNode; valor?: ReactNode; delta?: number | null; mais?: boolean; on?: boolean; onClick: () => void; dados?: Record<string, string>
  /** ⭐ v7 — o selo curto depois do número ("ao centavo ✓", "Δ 26,36 · grava 669,31") */
  extra?: ReactNode
  /** ⭐ v7 — a ponte ABERTA no rádio: a seta vira ⌄ e a borda ganha a cor dela */
  aberta?: boolean; cor?: string
  /** ⭐ v7 — a opção do seletor contido (`.selet .opt`, menor) */
  compacta?: boolean
}) {
  const G = GRAMATICA
  return (
    <button type="button" onClick={(x) => { x.stopPropagation(); onClick() }} {...dados} data-opt={mais ? 'mais' : 'opcao'} aria-pressed={!!on}
      className={`flex w-full items-center gap-[10px] rounded-[11px] text-left font-bold ${compacta ? 'mt-[5px] px-3 py-[7px]' : 'mt-[7px] px-[13px] py-[9px]'}`}
      style={{ fontSize: compacta ? PONTES.px.seletOpt : G.px.opt, background: G.opt.fundo, border: `1.5px ${mais && !aberta ? 'dashed' : 'solid'} ${aberta && cor ? cor : on ? G.opt.bordaFoco : G.opt.borda}`, color: mais && !aberta ? G.opt.maisTinta : PELE.ink }}>
      <span className="flex-none rounded-full" style={{ width: G.px.bolinha, height: G.px.bolinha, border: `2px solid ${aberta && cor ? cor : on ? PELE.ok : G.opt.bolinha}`, background: aberta && cor ? `radial-gradient(circle,${cor} 42%,transparent 48%)` : on ? PELE.ok : 'transparent' }} />
      <span className="min-w-0">{texto}</span>
      <b className="ml-auto whitespace-nowrap tabular-nums" style={{ fontSize: G.px.optValor }}>{aberta ? '⌄' : mais ? '→' : valor}</b>
      {extra}
      {delta != null && <span className="ml-1 whitespace-nowrap rounded-full px-[10px] py-[3px] text-[10.5px] font-extrabold" style={{ background: ACABAMENTO.evAmb.bg, color: ACABAMENTO.evAmb.cor }} data-delta>{textoDoDelta(delta)}</span>}
    </button>
  )
}

/** ⭐ v4 R100 — o cabeçalho da porta ABERTA: o nome dela e o "← voltar" que fecha */
export function Cabeca({ titulo, voltar, onVoltar }: { titulo: string; voltar: string; onVoltar: () => void }) {
  return (
    <div className="mt-[2px] flex items-baseline gap-[10px] font-extrabold tracking-[.09em]" style={{ fontSize: GRAMATICA.px.phead, color: GRAMATICA.phead }} data-phead>
      {titulo}
      <button type="button" onClick={(x) => { x.stopPropagation(); onVoltar() }} className="ml-auto font-extrabold tracking-normal" style={{ fontSize: GRAMATICA.px.voltar, color: GRAMATICA.voltar }} data-voltar>{voltar}</button>
    </div>
  )
}

/** ⭐ v3 VIDA — o chip do banco: gradiente + sheen + glow da cor dele */
export function ChipDoBanco({ conta }: { conta: string | null }) {
  return (
    <span className="relative inline-flex items-center overflow-hidden rounded-[6px] px-[9px] font-extrabold tracking-[.05em]" style={{ height: VIDA.px.chip, fontSize: VIDA.px.chipTexto, background: seloDoBanco(conta), boxShadow: brilhoDoBanco(conta), color: ACABAMENTO.branco }} data-chip-banco>
      {(conta ?? 'conta').toUpperCase()}
      <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: VIDA.sheen }} />
    </span>
  )
}

/** ⭐ v3 CLAREZA — NÚMERO CONTRA NÚMERO: o dinheiro que a resposta vai escrever, espelhando o banco */
function Dinheiro({ v }: { v: number | null }) {
  if (v == null) return null
  return <div className="ml-auto whitespace-nowrap font-extrabold tabular-nums tracking-[-.01em]" style={{ fontSize: VIDA.px.dinheiro }} data-dinheiro>R$ {fmt(Math.abs(v))}</div>
}

/** ⭐ v3 CLAREZA — as portas viram CAIXAS BRANCAS tituladas dentro do papel */
function Porta({ titulo, tom, id, children }: { titulo?: ReactNode; tom?: 'ver' | 'amb' | 'rox'; id: string; children?: ReactNode }) {
  return (
    <div className="mt-[7px] rounded-[12px] border px-[13px] py-[10px]" style={{ background: VIDA.porta.fundo, borderColor: PELE.papelb, boxShadow: VIDA.porta.sombra }} data-porta={id}>
      {titulo && <div className="text-[10.5px] font-extrabold tracking-[.09em]" style={{ color: VIDA.tituloDaPorta[tom ?? 'ver'] }}>{titulo}</div>}
      {children}
    </div>
  )
}

/** ⭐ o livro do BANCO (a mesma cara na linha e no painel do sócio inline, R101) */
export function LadoDoBanco({ l, palco, children }: { l: Pick<LinhaDaCaixaDTO, 'conta' | 'data' | 'sentido' | 'descricao' | 'valor'>; palco?: boolean; children?: ReactNode }) {
  return (
      <div className="flex min-w-0 flex-col justify-center rounded-[16px] px-4 py-[13px]" style={{ background: VIDA.bancoFundo, boxShadow: VIDA.cartaoSombra, color: PELE.ink, padding: palco ? '20px 22px' : undefined }} data-lado="banco">
        <div className="flex items-center gap-2 text-[11px] font-extrabold tracking-[.07em]" style={{ color: PELE.ink2 }}>
          <ChipDoBanco conta={l.conta} />
          <span>{diaBR(l.data)} · {l.sentido === 'SAIDA' ? 'SAÍDA' : 'ENTRADA'}</span>
        </div>
        <div className="mt-[5px] break-words font-extrabold" style={{ fontSize: VIDA.px.descricaoDoBanco }}>{l.descricao || '(sem descrição)'}</div>
        <div className={`mt-[3px] font-extrabold tabular-nums tracking-[-.02em] ${palco ? 'text-[24px] md:text-[30px]' : 'text-[24px] min-[1100px]:text-[26px]'}`} style={{ color: l.sentido === 'SAIDA' ? PELE.ros2 : ACABAMENTO.pos }} data-valor-banco>{fmtR(l.sentido === 'SAIDA' ? -Math.abs(l.valor) : Math.abs(l.valor))}</div>
        {/* ⭐⭐⭐ R133 — o espelho da resposta mora AQUI (o lado esquerdo trabalha) */}
        {children}
      </div>
  )
}

export function LinhaDaMesa({ l, apoio, par, desconhecido, ativa, palco, ocupado, erro, pedeCategoria, onExecutar, onFocar, trocaPedida, quasePedido, onDarNome }: {
  l: LinhaDaCaixaDTO
  apoio: ApoioDaMesa
  par: ParSugerido | null
  desconhecido: boolean
  ativa: boolean
  palco?: boolean
  ocupado: boolean
  erro: string | null
  pedeCategoria: boolean
  onExecutar: (e: Execucao, linha: LinhaDaCaixaDTO, categoriaAnterior: string | null) => void
  onFocar: () => void
  /** a tecla 1–9 que o container recebeu pra esta linha */
  trocaPedida: number | null
  /** ⭐ R112 — na rádio-lista, a tecla 1/2 escolhe o quase-palpite (o MESMO caminho do clique) */
  quasePedido?: { n: number; seq: number } | null
  /** ⭐⭐ R119 — a pílula grava pela porta do "dar nome" (R85); devolve o erro, ou null quando gravou */
  onDarNome?: (contaIds: string[], categoryId: string) => Promise<string | null>
}) {
  const [alt, setAlt] = useState<Alternativa | null>(null)
  /** ⭐ R128 — a resposta que RESOLVE escolhida no rádio do palpite (undefined = a marcada pela régua) */
  const [respostaQueResolve, setRespostaQueResolve] = useState<RespostaQueResolve | null | undefined>(undefined)
  const [menu, setMenu] = useState(false)
  const [categoria, setCategoria] = useState<string | null>(null)
  /** ⭐ v11 R127 — "informar posição inicial →" do bolso do CDB (a porta mora no sub da linha) */
  const [posicao, setPosicao] = useState<{ aberta: boolean; valor: string; data: string; erro: string | null; saldo: number | null; ocupado: boolean }>({ aberta: false, valor: '', data: new Date().toISOString().slice(0, 10), erro: null, saldo: null, ocupado: false })
  const [buscaCat, setBuscaCat] = useState('')
  const [busca, setBusca] = useState('')
  const [marcadas, setMarcadas] = useState<string[]>([])
  const [motivo, setMotivo] = useState<MotivoDaDiferenca | null>(null)
  const [livre, setLivre] = useState('')
  /** ⭐ R171 ③ — OUTRO vira lançamento: a categoria do filho da diferença */
  const [categoriaDoOutro, setCategoriaDoOutro] = useState<string | null>(null)
  const [atrasoOk, setAtrasoOk] = useState(false)
  const [alvoEscolhido, setAlvoEscolhido] = useState<string>('')
  const [pagaOk, setPagaOk] = useState(false)
  const [parEscolhido, setParEscolhido] = useState<string>('')
  const [contaNova, setContaNova] = useState({ nome: '', banco: '' })
  const [destinoAberto, setDestinoAberto] = useState<'CADASTRAR' | null>(null)
  // ⭐ R112 — a conta ESCOLHIDA no quase-palpite (o casamento dela, nunca a lista geral)
  const [casamento, setCasamento] = useState<string | null>(null)
  const [ultimoQuase, setUltimoQuase] = useState<number | null>(null)
  // ⭐⭐ v7 R116 — a PONTE escolhida no rádio (nomeada ou do seletor) e a ponte com o seletor ABERTO
  const [ponte, setPonte] = useState<{ tipo: Ponte; id: string } | null>(null)
  const [ponteAberta, setPonteAberta] = useState<Ponte | null>(null)
  // ⭐⭐ R119 — a pílula ABERTA (undefined = a régua decide: a 1ª marcada sem nome abre sozinha)
  const [pilulaAberta, setPilulaAberta] = useState<string | null | undefined>(undefined)
  const [nomeOcupado, setNomeOcupado] = useState<string | null>(null)
  const [nomeErros, setNomeErros] = useState<Record<string, string>>({})
  // ⭐ R119 · 2.2 — a recusa PEDE_CATEGORIA chegou (corrida, outra aba): a pílula que falta abre sozinha
  const [ultimoPede, setUltimoPede] = useState(pedeCategoria)
  if (pedeCategoria !== ultimoPede) { setUltimoPede(pedeCategoria); if (pedeCategoria) setPilulaAberta(undefined) }

  // ⭐ a tecla 1–9 do container troca a resposta desta linha
  const [ultimaTroca, setUltimaTroca] = useState<number | null>(null)
  if (trocaPedida !== ultimaTroca) {
    setUltimaTroca(trocaPedida)
    const op = trocaPedida != null ? alternativasDoSentido(l.sentido)[trocaPedida - 1] : undefined
    if (op) { setAlt(op.k); setMenu(false); setCasamento(null) }
  }

  const valor = Math.abs(l.valor)
  const tipoCat = l.sentido === 'SAIDA' ? 'EXPENSE' : 'INCOME'
  // ⭐ v11 R126 — o menu da MESA: as seções de sempre + TRANSFERÊNCIAS E APLICAÇÕES (nas duas direções)
  const validas = useMemo(() => secoesDaMesa(apoio.categorias, l.sentido).flatMap((s) => s.itens), [apoio.categorias, l.sentido])
  const transferencias = useMemo(() => secaoDeTransferencias(apoio.categorias), [apoio.categorias])
  const freq = opcoesDaCategoria(validas, apoio.frequentes[tipoCat])
  const p = alt ? null : l.palpite
  // ── ⭐⭐ R119 — o NOME de cada conta vem do banco (as abertas da mesa); a pílula grava pela porta R85 ──
  const nomeDe = (contaId: string) => apoio.abertas.find((a) => a.id === contaId)?.categoria ?? null
  const escolherNome = async (contaId: string, categoryId: string) => {
    if (!onDarNome) return
    setNomeOcupado(contaId)
    const e = await onDarNome([contaId], categoryId)
    setNomeOcupado(null)
    setNomeErros((x) => { const y = { ...x }; if (e) y[contaId] = e; else delete y[contaId]; return y })
    if (!e) setPilulaAberta(undefined)
  }
  /** a conta do PALPITE de casar (a pílula dele lê o nome fresco das abertas; cai no DTO se ela não está lá) */
  const contaDoPalpite = l.palpite && (l.palpite.acao === 'CASAR_PAGAR' || l.palpite.acao === 'CASAR_RECEBER')
    ? apoio.abertas.find((a) => a.id === idsDoAlvo(l.palpite!)[0]) : undefined
  const categoriaDoPalpite = contaDoPalpite ? contaDoPalpite.categoria : l.categoriaDaConta
  // ── ⭐ R99 — as contas do MESMO sentido e os quase-palpites por nome ──
  const quase = (apoio.quase[l.id] ?? []).map((q) => ({ q, c: apoio.abertas.find((a) => a.id === q.contaId) })).filter((x): x is { q: QuasePalpite; c: ContaAberta } => !!x.c)
  /**
   * ⭐⭐⭐ R128 — palpite de CATEGORIA que não resolve a linha sozinha: o OK nunca regrava a categoria
   * (o laço das "3 travadas"); ele vira o gesto que RESOLVE — avulsa (arquiva) ou casar com a nota.
   */
  const r128 = p && typeof p.alvo.categoryId === 'string'
    ? okQueResolve({ acao: p.acao, dreGroupDaCategoria: apoio.categorias.find((c) => c.id === p.alvo.categoryId)?.dreGroup, sentido: l.sentido, temContaCandidata: quase.length > 0 })
    : null
  const resposta128 = r128 ? (respostaQueResolve === undefined ? r128.marcada : respostaQueResolve) : null
  /** ⭐⭐ R112 — ESCOLHEU, ESCOLHIDO: o clique (e a tecla 1/2) abre o CASAMENTO desta conta */
  const entrarNoCasamento = (contaId: string) => {
    const c = apoio.abertas.find((a) => a.id === contaId)
    setAlt('CASAR'); setMarcadas([contaId]); setCasamento(contaId); setBusca(''); setMenu(false)
    setCategoria(null); setLivre(''); setAtrasoOk(false)
    setMotivo(c ? motivoPalpitado(Math.round((valor - c.valor) * 100) / 100, l.data, c.vencimento) : null)
  }
  // ── ⭐⭐ v7 R116 — AS TRÊS PONTES, sempre no rádio da saída (nomeadas com candidato ao centavo) ──
  const apoioDasPontes = { cartoes: apoio.cartoes, contratos: apoio.contratos, investimentos: apoio.investimentos }
  const opcoesPontes = pontesDaLinha(l.sentido, l.descricao, valor, apoioDasPontes)
  /** ⭐ 1.3 — fatura paga a maior: o destino PADRÃO é o acréscimo da fatura (motivo OUTRO, dito); juros/multa nos chips */
  const motivoFatura: MotivoDaDiferenca = motivo ?? 'OUTRO'
  const livreFatura = motivo ? livre : ACRESCIMO_DA_FATURA
  const quaseDaLista = opcoesDoSemPalpite(l.sentido, quase.map(({ q, c }) => ({ contaId: c.id, texto: '', valor: c.valor, diferenca: q.diferenca }))).filter((o) => o.acao === 'CONTA').map((o) => o.chave)
  if (quasePedido && quasePedido.seq !== ultimoQuase) {
    setUltimoQuase(quasePedido.seq)
    const id = quaseDaLista[quasePedido.n - 1]
    if (id) entrarNoCasamento(id)
  }

  // ── ⭐ R88 — o QUADRO da diferença: UMA régua pro palpite e pra busca manual (P13) ──
  const qp: Quadro | null = useMemo(() => {
    const d = p?.alvoDetalhe
    if (!d || typeof d.valor !== 'number') return null
    return quadroDaDiferenca({ caminho: 'palpite', valorDaLinha: valor, valorDaConta: d.valor, dataDaLinha: l.data, vencimentoDaConta: d.vencimento ?? null, motivo, livre, categoriaDoOutro, atrasoOk })
  }, [p?.alvoDetalhe, valor, l.data, motivo, livre, categoriaDoOutro, atrasoOk])
  // ⚠️ RECUSA (acima do teto) segue como no botão velho: o OK vai e o servidor diz porquê
  const quadroRespondido = !qp || qp.respondido || (qp.vd.degrau === 'RECUSA' && !qp.perguntaAtraso)

  const faturaDoPalpite = p?.acao === 'PGTO_CARTAO'
    ? apoio.cartoes.find((k) => k.id === p.alvo.cardId)?.faturas.find((f) => f.invoiceMonth === p.alvo.invoiceMonth)
    : undefined
  const pergunta = p?.acao === 'PGTO_CARTAO' ? perguntaAntesDeQuitar(valor, faturaDoPalpite) : { tipo: 'DIRETO' as const }

  const escolhas = (extra: Partial<EscolhasDoGesto> = {}): EscolhasDoGesto => ({
    categoryId: categoria,
    diferenca: qp?.escolhas.diferenca ? { ...qp.escolhas.diferenca, livre, categoriaDoOutro } : null,
    distanciaAceita: qp?.escolhas.distanciaAceita ?? null,
    ...extra,
  })

  // ── ⭐ R88 — a busca manual com UMA conta marcada ganha o MESMO quadro ──
  const contaUnica = marcadas.length === 1 ? apoio.abertas.find((a) => a.id === marcadas[0]) : undefined
  /**
   * ⭐⭐ R172 ① — no N:1 o quadro mede a SOMA (a mesma lei do servidor: ±0,02 fecha · falta exige nome);
   * o vencimento só vale com UMA conta (o atraso de N contas não é uma pergunta só).
   */
  const somaDasMarcadas = Math.round(marcadas.reduce((a, id) => a + (apoio.abertas.find((x) => x.id === id)?.valor ?? 0), 0) * 100) / 100
  const qm: Quadro | null = alt === 'CASAR' && marcadas.length > 0
    ? quadroDaDiferenca({ caminho: 'busca-manual', valorDaLinha: valor, valorDaConta: contaUnica ? contaUnica.valor : somaDasMarcadas, dataDaLinha: l.data, vencimentoDaConta: contaUnica ? contaUnica.vencimento : null, motivo, livre, categoriaDoOutro, atrasoOk })
    : null
  const emCasamento = alt === 'CASAR' && !!casamento && contaUnica?.id === casamento

  // ── o que o OK faz AGORA (null = falta resposta) ──
  const execucao: Execucao | null = (() => {
    if (!alt && par) {
      const outro = apoio.linhasPorId.get(par.debitoId === l.id ? par.creditoId : par.debitoId)
      return { tipo: 'PAR', debitoId: par.debitoId, creditoId: par.creditoId, confianca: par.confianca, rotulo: `transferência casada com ${outro?.conta ?? 'a outra conta'}` }
    }
    // ⛔⛔ R120 · TRAVA DE OURO — a casa pagando a si mesma: a MESMA porta do "é transferência minha" (R70), nunca o resolver
    if (p && p.alvo.propriaEmpresa === true) return { tipo: 'DESTINO', txId: l.id, rotulo: 'transferência minha — aguardando o par' }
    if (p && r128) {
      // ⭐ R128 — só a AVULSA grava daqui; "casar com a nota" abre a busca (vira alt=CASAR, a porta de sempre)
      if (resposta128 !== 'AVULSA' || typeof p.alvo.categoryId !== 'string') return null
      return { tipo: 'GESTO', corpo: corpoDoGesto(apoio.empresaId, l.id, 'AVULSA_CONFIRMADA', {}, escolhas({ categoryId: p.alvo.categoryId, diferenca: null, distanciaAceita: null })), rotulo: `avulsa · ${p.titulo}` }
    }
    if (p) {
      const temCategoria = !!categoria || typeof p.alvo.categoryId === 'string' || ((p.acao === 'CASAR_PAGAR' || p.acao === 'CASAR_RECEBER') && !!categoriaDoPalpite && !pedeCategoria)
      if (!podeDisparar(p.acao, temCategoria) || !quadroRespondido) return null
      if (pedeCategoria && !categoria) return null
      if (pergunta.tipo === 'JA_PAGA' && !pagaOk) return null
      if (pergunta.tipo !== 'DIRETO' && pergunta.excesso > 0 && !(motivoFatura !== 'OUTRO' || livreFatura.trim().length > 1)) return null
      const alvo = pergunta.tipo !== 'DIRETO' && pergunta.excesso > 0
        ? { ...p.alvo, diferencaAceita: pergunta.excesso, motivoDaDiferenca: motivoFatura, ...(motivoFatura === 'OUTRO' ? { motivoLivre: livreFatura } : {}) }
        : p.alvo
      return { tipo: 'GESTO', corpo: corpoDoGesto(apoio.empresaId, l.id, p.acao, alvo, pergunta.tipo === 'DIRETO' ? escolhas() : { categoryId: categoria }), rotulo: p.titulo }
    }
    const g = (acao: AcaoDoBalcao, alvo: Record<string, unknown>, rotulo: string, e: Partial<EscolhasDoGesto> = {}): Execucao =>
      ({ tipo: 'GESTO', corpo: corpoDoGesto(apoio.empresaId, l.id, acao, alvo, escolhas({ diferenca: null, distanciaAceita: null, ...e })), rotulo })
    /** ⭐⭐ v7 R116 — UM gesto por ponte, o mesmo pro rádio e pro ⌄ (os motores de sempre, via resolver) */
    const gestoDaPonte = (tipo: Ponte, id: string): Execucao | null => {
      if (tipo === 'PARCELA') {
        const c = apoio.contratos.find((x) => x.id === id)
        return c ? g('PARCELA_EMPRESTIMO', { loanId: c.id, installmentNumber: c.parcela }, `parcela ${c.parcela} · ${c.nome}`) : null
      }
      if (tipo === 'APORTE') {
        const c = apoio.investimentos.find((x) => x.id === id)
        return c ? g('APORTE_INVESTIMENTO', { contractId: c.id }, `aporte · ${c.nome}`) : null
      }
      const [cardId, invoiceMonth] = id.split('|')
      const f = apoio.cartoes.find((k) => k.id === cardId)?.faturas.find((x) => x.invoiceMonth === invoiceMonth)
      if (!cardId || !invoiceMonth) return null
      const q = perguntaAntesDeQuitar(valor, f)
      if (q.tipo === 'JA_PAGA' && !pagaOk) return null
      if (q.tipo !== 'DIRETO' && q.excesso > 0) {
        if (motivoFatura === 'OUTRO' && livreFatura.trim().length < 2) return null
        return g('PGTO_CARTAO', { cardId, invoiceMonth, diferencaAceita: q.excesso, motivoDaDiferenca: motivoFatura, ...(motivoFatura === 'OUTRO' ? { motivoLivre: livreFatura } : {}) }, `fatura ${invoiceMonth}`)
      }
      return g('PGTO_CARTAO', { cardId, invoiceMonth }, `fatura ${invoiceMonth}`)
    }
    if (!alt && ponte) return gestoDaPonte(ponte.tipo, ponte.id)
    const nomeCat = validas.find((c) => c.id === categoria)?.name ?? ''
    switch (alt) {
      case 'CASAR': {
        const acao = l.sentido === 'SAIDA' ? 'CASAR_PAGAR' : 'CASAR_RECEBER'
        // ⭐⭐ R112/R113 — o casamento: a coluna completa (conta ✓ + diferença declarada + categoria se faltava)
        if (emCasamento && contaUnica) {
          if (faltaNoCasamento({ quadro: qm, contaTemCategoria: !!contaUnica.categoria && !pedeCategoria, categoria }).length) return null
          return { tipo: 'GESTO', corpo: corpoDoCasamento({ empresaId: apoio.empresaId, txId: l.id, sentido: l.sentido, contaId: contaUnica.id, quadro: qm, livre, categoryId: categoria }), rotulo: 'casada com 1 conta' }
        }
        // ⭐ uma conta: o quadro decide (diferença declarada + atraso declarado) — nunca mais zera
        // ⭐⭐ R119 · 2.1 — a trava ÚNICA: uma conta → o quadro decide; N → a soma fecha; e TODAS as marcadas com nome
        if (!buscaPodeGravar({ marcadas, valorDe: (id) => apoio.abertas.find((a) => a.id === id)?.valor ?? 0, valorDaLinha: valor, quadro: qm, nomeDe })) return null
        if (qm) return g(acao, { contaIds: marcadas }, `casada com ${marcadas.length} conta${marcadas.length > 1 ? 's' : ''}`, { diferenca: qm.escolhas.diferenca ? { ...qm.escolhas.diferenca, livre, categoriaDoOutro } : null, distanciaAceita: qm.escolhas.distanciaAceita })
        return g(acao, { contaIds: marcadas }, `casada com ${marcadas.length} conta${marcadas.length > 1 ? 's' : ''}`)
      }
      case 'CATEGORIA': {
        if (!categoria) return null
        const cat = validas.find((c) => c.id === categoria)
        const venda = l.sentido === 'ENTRADA' && cat?.dreGroup === 'RECEITA_BRUTA'
        return g(venda ? 'RECEBIMENTO_VENDA' : 'CATEGORIA', {}, nomeCat)
      }
      case 'AVULSA': return categoria ? g('AVULSA_CONFIRMADA', {}, `avulsa · ${nomeCat}`) : null
      case 'ESTORNO': return categoria ? g('ESTORNO', alvoEscolhido ? { estornoDeTxId: alvoEscolhido } : {}, `estorno · ${nomeCat}`) : null
      case 'IGNORAR': return g('IGNORAR', {}, 'ignorada')
      case 'PARCELA': case 'APORTE': case 'FATURA': return alvoEscolhido ? gestoDaPonte(alt, alvoEscolhido) : null
      case 'TRANSFERENCIA': {
        const outro = apoio.linhasPorId.get(parEscolhido)
        if (!outro) return null
        const [d, c] = l.sentido === 'SAIDA' ? [l.id, outro.id] : [outro.id, l.id]
        return { tipo: 'PAR', debitoId: d, creditoId: c, confianca: 0.85, rotulo: `transferência casada com ${outro.conta ?? 'a outra conta'}` }
      }
      default: return null
    }
  })()

  const conf = p ? PESO_DA_CONFIANCA[p.confianca] : null
  const ok = alt ? (execucao ? 'go' : 'off') : tipoDoOk({ par: !!par, resposta: p?.titulo ?? null, conf: execucao ? conf : 0 })
  const okTxt = ok === 'rox' ? '⇄' : 'OK'

  // ── os candidatos do pareador inline (R81): outra conta, valor igual, sentido oposto, D±3 ──
  const candidatosDoPar = useMemo(() => {
    if (alt !== 'TRANSFERENCIA') return []
    const dia = Date.parse(`${l.data}T00:00:00Z`)
    return [...apoio.linhasPorId.values()].filter((o) => o.id !== l.id && o.conta !== l.conta && o.sentido !== l.sentido
      && Math.abs(Math.abs(o.valor) - valor) <= 0.015 && Math.abs(Date.parse(`${o.data}T00:00:00Z`) - dia) <= 3 * 86_400_000)
  }, [alt, apoio.linhasPorId, l, valor])

  const achadas = useMemo(() => buscarAbertas(apoio.abertas.filter((a) => a.tipo === (l.sentido === 'SAIDA' ? 'PAGAR' : 'RECEBER')), busca), [apoio.abertas, busca, l.sentido])
  const somaMarcadas = somaFecha(marcadas.map((id) => apoio.abertas.find((a) => a.id === id)?.valor ?? 0), valor)
  // ⭐ R119 — a pílula aberta da lista: a escolhida pelo dono, ou (régua) a 1ª MARCADA sem nome
  const semNomeMarcadas = reguaDoLote({ fecha: somaMarcadas.fecha, marcadas, nomeDe }).semNome
  const pilulaDaLista = pilulaAberta !== undefined ? pilulaAberta : (semNomeMarcadas[0] ?? null)
  /** ⭐⭐⭐ R133 — a resposta MONTADA (casar · soma N:1 · escolha manual) se espelha no card do banco */
  // ⚠️ o casamento R112 (cartão único com o DAR NOME dele) segue intocado — o espelho é da resposta MONTADA na busca
  const espelho = alt === 'CASAR' && !emCasamento ? espelhoDaResposta(marcadas, apoio.abertas, valor) : null

  /** ⭐ R85 — a porta da categoria (UMA): chips primeiro + busca; R113 só troca QUAIS chips vêm primeiro */
  const seletor = (chips: { c: CategoriaDoMenu; sufixo: string }[]) => (
    <div className="mt-2" data-seletor-categoria>
      <div className="flex flex-wrap gap-[5px]">
        {chips.map(({ c, sufixo }, i) => (
          <button key={c.id} type="button" onClick={() => setCategoria(c.id)} className="rounded-full px-[9px] py-[3px] text-[10.5px] font-extrabold" data-chip-categoria={c.id}
            style={categoria === c.id ? { background: PELE.ok, color: ACABAMENTO.okGoTinta } : { background: i === 0 ? ACABAMENTO.ev.bg : ACABAMENTO.evAmb.bg, color: i === 0 ? ACABAMENTO.ev.cor : ACABAMENTO.evAmb.cor }}>
            {c.name}{sufixo}
          </button>
        ))}
      </div>
      <input value={buscaCat} onChange={(e) => setBuscaCat(e.target.value)} placeholder="buscar categoria…" data-busca-categoria
        className="mt-2 h-8 w-full rounded-[10px] border px-3 text-[12.5px]" style={{ background: PELE.banco, borderColor: PELE.papelb, color: PELE.ink }} />
      {buscaCat.trim() && (
        <div className="mt-1 flex max-h-[150px] flex-wrap gap-[5px] overflow-y-auto">
          {validas.filter((c) => c.name.toLowerCase().includes(buscaCat.toLowerCase())).map((c) => (
            <button key={c.id} type="button" onClick={() => { setCategoria(c.id); setBuscaCat('') }} className="rounded-full px-[9px] py-[3px] text-[10.5px] font-bold"
              style={{ background: categoria === c.id ? PELE.ok : PELE.banco, color: categoria === c.id ? ACABAMENTO.okGoTinta : PELE.ink2, boxShadow: PELE.shc }}>{c.name}</button>
          ))}
        </div>
      )}
      {/* ⭐⭐ v11 R126 — A PORTA QUE FALTAVA: transferências e aplicações, SEMPRE, nas duas direções */}
      {transferencias && (
        <div className="mt-[10px]" data-secao-transferencias>
          <div className="flex flex-wrap items-center gap-2"><b className="font-extrabold" style={{ fontSize: CDB.secao.px, color: CDB.secao.tinta }}>{SECAO_DE_TRANSFERENCIAS}</b><SeloCurto t={SELO_NAO_AFETA_DRE} tom="ng" /></div>
          <div className="mt-[6px] flex flex-wrap gap-[5px]">
            {transferencias.itens.map((c) => (
              <button key={c.id} type="button" onClick={() => setCategoria(c.id)} className="rounded-full px-[9px] py-[3px] text-[10.5px] font-extrabold" data-chip-categoria={c.id} data-chip-transferencia
                style={categoria === c.id ? { background: PELE.ok, color: ACABAMENTO.okGoTinta } : { background: ACABAMENTO.evRox.bg, color: ACABAMENTO.evRox.cor }}>
                {categoria === c.id ? '✓ ' : ''}{c.name}
              </button>
            ))}
            {/* o "é transferência minha" segue sendo a MESMA porta de sempre (R70 — aguarda o par) */}
            <button type="button" onClick={() => onExecutar({ tipo: 'DESTINO', txId: l.id, rotulo: 'transferência minha — aguardando o par' }, l, null)}
              className="rounded-full px-[9px] py-[3px] text-[10.5px] font-extrabold" style={{ background: PELE.banco, color: PELE.ink2, boxShadow: PELE.shc }} data-chip-transferencia-minha>é transferência minha</button>
          </div>
        </div>
      )}
      {categoria && <div className="mt-1 text-[11px]" style={{ color: ACABAMENTO.pos }}>✓ {validas.find((c) => c.id === categoria)?.name}</div>}
    </div>
  )
  const seletorDeCategoria = seletor(freq.frequentes.map((c, i) => ({ c, sufixo: i === 0 ? ' · frequente' : '' })))

  /** ⭐ R88 — o quadro (palpite e busca manual desenham ESTE) */
  const quadroUI = (q: Quadro, cara: 'linha' | 'casamento' = 'linha') => (q.perguntaDiferenca || q.perguntaAtraso || q.vd.degrau === 'RECUSA' || (q.aoCentavo && l.sentido === 'SAIDA')) ? (
    <div className={cara === 'casamento' ? 'mt-[9px] rounded-[12px] border px-[13px] py-[10px] text-[11.5px]' : 'mt-2 text-[11.5px]'}
      style={cara === 'casamento' ? { background: VIDA.porta.fundo, borderColor: PELE.papelb, boxShadow: VIDA.porta.sombra, color: ACABAMENTO.evAmb.cor } : { color: ACABAMENTO.evAmb.cor }} data-quadro-diferenca={q.caminho} data-cara={cara}>
      {/* ⭐ R112 — no casamento: a pergunta no título, o palpite marcado, o sinal que não confere riscado, o destino na cara */}
      {cara === 'casamento' && q.perguntaDiferenca && (
        <div className="font-extrabold tracking-[.09em]" style={{ fontSize: CASAMENTO.px.pt, color: CASAMENTO.porque }} data-porque>POR QUE PAGOU {fmt(Math.abs(q.diferenca))} A {q.diferenca > 0 ? 'MAIS' : 'MENOS'}?</div>
      )}
      {cara === 'casamento' && q.perguntaDiferenca && (
        <div className="mt-[6px] flex flex-wrap gap-[5px]">{MOTIVOS_DA_DIFERENCA.map((m) => {
          const on = motivo === m.chave
          const riscado = !sinalConfere(m.chave, q.diferenca)
          return (
            <button key={m.chave} type="button" onClick={(x) => { x.stopPropagation(); setMotivo(m.chave) }} className="rounded-full px-[10px] py-[3px] text-[10.5px] font-extrabold" data-motivo={m.chave} data-riscado={riscado || undefined}
              style={{ background: on ? ACABAMENTO.ev.bg : ACABAMENTO.evAmb.bg, color: on ? ACABAMENTO.ev.cor : ACABAMENTO.evAmb.cor, ...(riscado ? { textDecoration: 'line-through', opacity: 0.6 } : {}) }}>
              {m.rotulo}{on ? ' ✓' : ''}{riscado ? ' ⊘ sinal' : ''}
            </button>
          )
        })}</div>
      )}
      {(cara === 'linha' ? (q.perguntaDiferenca || q.vd.degrau === 'RECUSA') : q.vd.degrau === 'RECUSA') && <div>{q.vd.frase}</div>}
      {cara === 'linha' && q.perguntaDiferenca && (
        <div className="mt-1 flex flex-wrap gap-1">{MOTIVOS_DA_DIFERENCA.map((m) => (
          <button key={m.chave} type="button" onClick={() => setMotivo(m.chave)} className="rounded-full px-2 py-[2px] text-[10.5px] font-bold" data-motivo={m.chave}
            style={{ background: motivo === m.chave ? PELE.ok : PELE.banco, color: motivo === m.chave ? ACABAMENTO.okGoTinta : PELE.ink2 }}>{m.rotulo}</button>
        ))}</div>
      )}
      {/* ⭐⭐ R171 ② — AO CENTAVO: sem pergunta; o botão diz o que nasce (o OK grava; o servidor lança o filho sozinho) */}
      {q.aoCentavo && l.sentido === 'SAIDA' && (
        <div className="mt-1" data-porta-ao-centavo>
          <div className="font-extrabold" style={{ color: ACABAMENTO.pos }}>{q.aoCentavo.frase}</div>
          <div className="text-[10.5px]" style={{ color: PELE.ink2 }}>{`nasce o lançamento filho em ${q.aoCentavo.destino.casa ? nomeDaCasa(q.aoCentavo.destino.casa).toUpperCase() : ''} · rastro ✓ · desfazer apaga junto`}</div>
        </div>
      )}
      {q.perguntaDiferenca && motivo === 'OUTRO' && <input value={livre} onChange={(e) => setLivre(e.target.value)} className="mt-1 h-7 w-full rounded-[8px] px-2" style={{ background: PELE.banco, color: PELE.ink }} placeholder="o que é a diferença?" />}
      {/* ⭐ R171 ③ — OUTRO vira lançamento: a categoria é obrigatória (o DRE vê tudo) */}
      {q.perguntaDiferenca && motivo === 'OUTRO' && l.sentido === 'SAIDA' && (
        <select value={categoriaDoOutro ?? ''} onChange={(e) => setCategoriaDoOutro(e.target.value || null)} className="mt-1 h-7 w-full rounded-[8px] px-2" style={{ background: PELE.banco, color: PELE.ink }} data-categoria-do-outro>
          <option value="">em qual categoria lança a diferença?</option>
          {apoio.categorias.filter((c) => c.dreGroup).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      )}
      {q.porqueDoSinal && <div className="mt-1 font-bold" style={{ color: PELE.ros2 }} data-sinal-recusa>{q.porqueDoSinal}</div>}
      {cara === 'linha' && q.destino?.dre && <div className="mt-1" data-destino-financeiro><Selo t={`${fmt(q.destino.valor)} → ${rotuloDoDestino(q.destino)}${casaDoDestino(q.destino) ? ` · ${casaDoDestino(q.destino)}` : ''}`} tom="amb" /></div>}
      {cara === 'casamento' && q.destino && q.sinalOk && (
        <div className="mt-[7px] font-extrabold tabular-nums" style={{ fontSize: CASAMENTO.px.destino, color: CASAMENTO.destino }} data-destino-financeiro>{fmt(q.destino.valor)} → {rotuloDoDestino(q.destino)} ✓ rastro{casaDoDestino(q.destino) && <span className="ml-2 text-[11px] font-bold" data-casa-do-destino>{casaDoDestino(q.destino)}</span>}</div>
      )}
      {q.perguntaAtraso && q.vdata && (
        <label className="mt-2 flex items-center gap-2 font-bold"><input type="checkbox" checked={atrasoOk} onChange={(e) => setAtrasoOk(e.target.checked)} data-atraso /> {q.vdata.frase}</label>
      )}
    </div>
  ) : null

  /**
   * ⭐⭐ v7 R116 · 1.3 — O QUADRO DA FATURA na gramática da diferença: "430,51 de 527,82 · 97,31 a mais"
   * → acréscimo da fatura ✓ (padrão; juros/multa nos chips viram despesa financeira — o destino de
   * sempre, `destinoDaDiferenca`) + o efeito no cartão. Paga a menor: a fatura fica PARCIAL (o motor de hoje).
   */
  const quadroDaFatura = (f: FaturaPraQuitar | undefined) => {
    const q = perguntaAntesDeQuitar(valor, f)
    const excesso = q.tipo === 'DIRETO' ? 0 : q.excesso
    const sf = f ? somaDaFatura(valor, f.falta) : null
    const fin = excesso > 0 && destinoDaDiferenca(motivoFatura, excesso).lancamento === 'DESPESA_FINANCEIRA'
    return (
      <div data-quadro-fatura>
        {sf && (sf.aMais > 0 || sf.aMenos > 0) && (
          <div className="mt-2 flex items-baseline gap-2 pt-2 font-extrabold tabular-nums" style={{ borderTop: PONTES.soma2.borda, fontSize: PONTES.px.soma2, color: PELE.ink2 }} data-soma-fatura>
            {fmt(sf.falta)} de {fmt(sf.linha)} · <b style={{ color: PONTES.soma2.mais }}>{sf.aMais > 0 ? `${fmt(sf.aMais)} a mais` : `faltam ${fmt(sf.aMenos)}`}</b>
          </div>
        )}
        {q.tipo === 'JA_PAGA' && (
          <label className="mt-2 flex items-start gap-2 text-[11.5px] font-bold" style={{ color: ACABAMENTO.evAmb.cor }} data-ja-paga><input type="checkbox" checked={pagaOk} onChange={(e) => setPagaOk(e.target.checked)} />
            Esta fatura JÁ ESTÁ PAGA — é mesmo outro pagamento dela?</label>
        )}
        <div className="mt-2 flex flex-wrap gap-[5px]">
          {excesso > 0 && <span data-destino-fatura><Selo t={`+${fmt(excesso)} → ${fin ? 'despesa financeira' : ACRESCIMO_DA_FATURA} ✓ rastro`} tom="amb" /></span>}
          {sf && sf.aMenos > 0 ? <Selo t={`fatura fica PARCIAL — faltam ${fmt(sf.aMenos)}`} tom="amb" /> : <Selo t="fatura fica PAGA no cartão ✓" />}
          {excesso === 0 && sf && sf.aMais === 0 && sf.aMenos === 0 && <Selo t="valor exato ✓" />}
        </div>
        {excesso > 0 && (
          <div className="mt-[6px] flex flex-wrap gap-1" data-motivos-fatura>
            <button type="button" onClick={(x) => { x.stopPropagation(); setMotivo(null); setLivre('') }} className="rounded-full px-2 py-[2px] text-[10.5px] font-bold" data-motivo="ACRESCIMO"
              style={{ background: !motivo ? PELE.ok : PELE.banco, color: !motivo ? ACABAMENTO.okGoTinta : PELE.ink2 }}>{ACRESCIMO_DA_FATURA}</button>
            {MOTIVOS_DA_DIFERENCA.filter((m) => m.chave !== 'DESCONTO').map((m) => (
              <button key={m.chave} type="button" onClick={(x) => { x.stopPropagation(); setMotivo(m.chave) }} className="rounded-full px-2 py-[2px] text-[10.5px] font-bold" data-motivo={m.chave}
                style={{ background: motivo === m.chave ? PELE.ok : PELE.banco, color: motivo === m.chave ? ACABAMENTO.okGoTinta : PELE.ink2 }}>{m.rotulo}</button>
            ))}
            {motivo === 'OUTRO' && <input value={livre} onChange={(e) => setLivre(e.target.value)} onClick={(x) => x.stopPropagation()} className="mt-1 h-7 w-full rounded-[8px] px-2" style={{ background: PELE.banco, color: PELE.ink }} placeholder="o que são os R$ a mais?" />}
          </div>
        )}
      </div>
    )
  }
  /** ⭐ v7 R116 · 1.4 — o aporte não é despesa: não afeta o DRE e o patrimônio sobe */
  const selosDoAporte = (valorParcela: number | null) => {
    const d = valorParcela == null ? null : Math.round((valor - valorParcela) * 100) / 100
    return (
      <div className="mt-2 flex flex-wrap items-center gap-[5px]" data-selos-aporte>
        {d != null && (Math.abs(d) <= 0.01 ? <Selo t="valor = parcela ✓" /> : <Selo t={`Δ ${fmt(Math.abs(d))} · grava ${fmt(valor)}`} tom="amb" />)}
        <SeloCurto t="NÃO AFETA DRE" tom="ng" />
        <Selo t="patrimônio ↑" tom="rox" />
      </div>
    )
  }
  const trocar = (t: string, onClick: () => void) => (
    <button type="button" onClick={(x) => { x.stopPropagation(); onClick() }} className="font-semibold underline-offset-2 hover:underline" data-trocar-ponte>{t}</button>
  )
  /** ⭐⭐ v7 R116 · 1.1 — o PALPITE das pontes ganha cartão PRÓPRIO (estilo R112): alvo · dinheiro · trocar ⌄ · selos */
  const cartaoDaPonte = (pp: PalpiteDaLinha): ReactNode => {
    if (pp.acao === 'PGTO_CARTAO') {
      const cardId = String(pp.alvo.cardId ?? '')
      const mes = String(pp.alvo.invoiceMonth ?? '')
      const card = apoio.cartoes.find((k) => k.id === cardId)
      return (
        <div data-cartao-ponte="FATURA">
          {linhaAlvo(`${card?.nome ?? 'cartão'} · ${mes ? mesDaFatura(mes) : '—'}`, faturaDoPalpite ? faturaDoPalpite.falta : valor)}
          {sub(trocar('trocar cartão ou fatura ⌄', () => { setAlt('FATURA'); setAlvoEscolhido(`${cardId}|${mes}`) }))}
          {quadroDaFatura(faturaDoPalpite)}
        </div>
      )
    }
    if (pp.acao === 'PARCELA_EMPRESTIMO') {
      const loanId = String(pp.alvo.loanId ?? '')
      const n = Number(pp.alvo.installmentNumber)
      const c = apoio.contratos.find((x) => x.id === loanId)
      const exato = !!c && c.parcela === n && c.falta != null && Math.abs(c.falta - valor) <= 0.01
      return (
        <div data-cartao-ponte="PARCELA">
          {linhaAlvo(`${c?.credor ?? c?.nome ?? 'contrato'} · parcela nº ${n}`, valor)}
          {sub(trocar('trocar parcela ⌄', () => { setAlt('PARCELA'); setAlvoEscolhido(loanId) }))}
          <div className="mt-2 flex flex-wrap gap-[5px]">
            <Selo t={exato ? 'ao centavo ✓' : pp.diferenca.startsWith('✓') ? 'valor exato ✓' : pp.diferenca} tom={exato || pp.diferenca.startsWith('✓') ? undefined : 'amb'} />
            <Selo t={`vínculo ao contrato${c ? ` ${c.nome}` : ''}`} tom="rox" />
          </div>
        </div>
      )
    }
    const contractId = String(pp.alvo.contractId ?? '')
    const inv = apoio.investimentos.find((x) => x.id === contractId)
    return (
      <div data-cartao-ponte="APORTE">
        {linhaAlvo(inv?.nome ?? pp.titulo, valor)}
        {sub(<>{inv ? `parcela cadastrada ${fmt(inv.valorParcela)} · ` : ''}{trocar('trocar contrato ⌄', () => { setAlt('APORTE'); setAlvoEscolhido(contractId) })}</>)}
        {selosDoAporte(inv?.valorParcela ?? null)}
      </div>
    )
  }
  /** ⭐⭐ v7 R116 · 1.2 — o SELETOR da ponte, CONTIDO, ali mesmo no rádio (R100): recuo + traço da lei */
  const seletorDaPonte = (tipo: Ponte) => {
    const alvos = alvosDaPonte(tipo, valor, apoioDasPontes)
    const escolhido = ponte?.tipo === tipo ? ponte.id : null
    const vazio = tipo === 'FATURA' ? 'nenhum cartão com fatura aberta' : tipo === 'PARCELA' ? 'nenhum contrato com parcela aberta' : 'nenhum contrato de investimento ativo'
    return (
      <div className="overflow-y-auto" style={{ margin: `4px 0 6px ${PONTES.selet.recuo}px`, borderLeft: PONTES.selet.borda, paddingLeft: 12, maxHeight: GRAMATICA.px.listaMax }} data-seletor-ponte={tipo}>
        {alvos.map((a, i) => {
          const mostra = escolhido ? escolhido === a.id : i === 0
          const exato = a.delta != null && Math.abs(a.delta) <= 0.01
          const extra = mostra && a.delta != null
            ? <span className="ml-2" data-delta-ponte>{exato ? <Selo t={tipo === 'APORTE' ? 'valor = parcela ✓' : 'ao centavo ✓'} /> : <Selo t={tipo === 'APORTE' ? `Δ ${fmt(Math.abs(a.delta))} · grava ${fmt(valor)}` : `Δ ${fmt(Math.abs(a.delta))}`} tom="amb" />}</span>
            : null
          return <Opcao key={a.id} compacta texto={a.texto} valor={a.valor != null ? fmt(a.valor) : 'a apurar'} extra={extra} on={escolhido === a.id}
            onClick={() => { setPonte({ tipo, id: a.id }); setPagaOk(false); setMotivo(null); setLivre('') }} dados={{ 'data-alvo-ponte': a.id }} />
        })}
        {alvos.length === 0 && <div className="py-1 text-[12px]" style={{ color: PELE.ink2 }}>{vazio}</div>}
      </div>
    )
  }
  /** o que aparece DEBAIXO da ponte escolhida: o quadro da fatura / os selos do aporte */
  const efeitoDaPonte = (tipo: Ponte, id: string) => {
    if (tipo === 'FATURA') {
      const [cardId, mes] = id.split('|')
      return quadroDaFatura(apoio.cartoes.find((k) => k.id === cardId)?.faturas.find((x) => x.invoiceMonth === mes))
    }
    if (tipo === 'APORTE') return selosDoAporte(apoio.investimentos.find((x) => x.id === id)?.valorParcela ?? null)
    return null
  }

  // ── ⭐ R99 — as contas do MESMO sentido e os quase-palpites por nome ──
  const tipoDaConta = l.sentido === 'SAIDA' ? 'PAGAR' : 'RECEBER'
  const abertasDoSentido = apoio.abertas.filter((a) => a.tipo === tipoDaConta)
  const abrirBusca = (ids: string[] = []) => { setAlt('CASAR'); setMarcadas(ids); setBusca(''); setMenu(false); setCategoria(null); setPilulaAberta(undefined) }
  const placeholderDaBusca = `/ buscar nas ${abertasDoSentido.length} abertas — nome · valor · vencimento · nº da nota`
  const comoVence = (iso: string | null) => (iso && iso.slice(0, 10) < l.data.slice(0, 10) ? `venceu ${diaBR(iso)}` : `vence ${diaBR(iso)}`)
  const notaDa = (c: ContaAberta) => (c.nota ? ` · NF ${Number(c.nota).toLocaleString('pt-BR')} ✓` : c.origem === 'NF' ? ' · NF ✓' : '')
  const linhaAlvo = (alvo: ReactNode, din: number | null, cor?: string) => (
    <div className="flex items-baseline gap-3"><div className="min-w-0 font-extrabold tracking-[-.01em]" style={{ fontSize: VIDA.px.alvo, color: cor }}>{alvo}</div><Dinheiro v={din} /></div>
  )
  const sub = (t: ReactNode) => <div className="mt-[3px]" style={{ fontSize: VIDA.px.sub, color: PELE.ink2 }}>{t}</div>

  const respostaDoSistema = (() => {
    if (!alt && par) {
      const outroId = par.debitoId === l.id ? par.creditoId : par.debitoId
      const outro = apoio.linhasPorId.get(outroId)
      return (
        <>
          {linhaAlvo(`É o par — ${outro?.conta ?? 'outra conta tua'}`, outro ? outro.valor : valor)}
          {sub(<>{outro?.descricao ?? ''} · {outro ? fmtR(outro.sentido === 'SAIDA' ? -Math.abs(outro.valor) : Math.abs(outro.valor)) : ''} · {diaBR(outro?.data ?? null)}</>)}
          <div className="mt-2 flex flex-wrap gap-[5px]">{par.evidencias.map((e) => <Selo key={e} t={e} tom={e.endsWith('⚠') ? 'amb' : undefined} />)}{par.retroativo && <Selo t={par.retroativo} tom="amb" />}</div>
          {/* ⭐⭐⭐ R129 — o rádio do PAR: é o par · ⊘ não são par (UM clique separa e a dupla nunca volta) · outra resposta */}
          <div data-radio-lista data-radio-do-par>
            <Opcao texto={`é o par — ${outro?.conta ?? 'outra conta tua'} · ${diaBR(outro?.data ?? null)}`} valor={outro ? fmt(Math.abs(outro.valor)) : null} on onClick={() => {}} dados={{ 'data-e-o-par': 'true' }} />
            <Opcao texto={`${ROTULO_NAO_SAO_PAR} →`} mais
              onClick={() => onExecutar({ tipo: 'GESTO', corpo: corpoDoGesto(apoio.empresaId, l.id, 'NAO_SAO_PAR', { parTxId: outroId }), rotulo: 'não são par — separadas' }, l, null)}
              dados={{ 'data-nao-sao-par': 'true' }} />
            <Opcao texto="outra resposta… →" mais onClick={() => setMenu(true)} dados={{ 'data-outra-resposta': 'true' }} />
          </div>
        </>
      )
    }
    if (!alt && desconhecido && !p) {
      // ⭐ v4 R102 — a entrada sem par fala a MESMA língua: rádio-lista (4 na entrada, 3 na saída)
      const acao: Record<string, () => void> = {
        'é conta a receber…': () => abrirBusca(),
        'cadastrar a conta…': () => setDestinoAberto(destinoAberto === 'CADASTRAR' ? null : 'CADASTRAR'),
        'é transferência minha': () => onExecutar({ tipo: 'DESTINO', txId: l.id, rotulo: 'transferência minha — aguardando o par' }, l, null),
        'outra resposta…': () => setMenu(true),
      }
      return (
        <div data-destino-desconhecido>
          {linhaAlvo('QUE CONTA É ESSA?', valor, ACABAMENTO.evRos.cor)}
          {sub(l.sentido === 'SAIDA' ? 'saída pra uma conta tua sem entrada em conta cadastrada' : 'entrada sem par em conta cadastrada')}
          {opcoesDoDesconhecido(l.sentido).map((o, i) => (
            <Opcao key={o} texto={o} mais={!(l.sentido === 'ENTRADA' && i === 0)} on={o === 'cadastrar a conta…' && destinoAberto === 'CADASTRAR'} onClick={acao[o]}
              dados={o === 'é conta a receber…' ? { 'data-busca-contas': 'true' } : undefined} />
          ))}
          {destinoAberto === 'CADASTRAR' && (
            <Porta id="cadastrar-conta">
              <div className="flex flex-wrap gap-2" data-sub-porta="cadastrar-conta">
                <input value={contaNova.nome} onChange={(e) => setContaNova({ ...contaNova, nome: e.target.value })} placeholder="nome da conta" className="h-8 min-w-0 flex-1 rounded-[10px] border px-3 text-[12.5px]" style={{ background: PELE.banco, borderColor: GRAMATICA.sel.borda, color: PELE.ink }} />
                <input value={contaNova.banco} onChange={(e) => setContaNova({ ...contaNova, banco: e.target.value })} placeholder="banco" className="h-8 min-w-0 flex-1 rounded-[10px] border px-3 text-[12.5px]" style={{ background: PELE.banco, borderColor: GRAMATICA.sel.borda, color: PELE.ink }} />
                <button type="button" disabled={contaNova.nome.trim().length < 2} onClick={() => onExecutar({ tipo: 'DESTINO', txId: l.id, conta: contaNova, rotulo: `conta ${contaNova.nome.trim()} · transferência minha` }, l, null)}
                  className="rounded-[10px] px-3 text-[12.5px] font-extrabold disabled:opacity-50" style={{ background: GRAMATICA.confirmar.fundo, color: GRAMATICA.confirmar.tinta, boxShadow: GRAMATICA.confirmar.sombra }}>cadastrar e marcar como minha</button>
              </div>
            </Porta>
          )}
        </div>
      )
    }
    if (p && (p.acao === 'PGTO_CARTAO' || p.acao === 'PARCELA_EMPRESTIMO' || p.acao === 'APORTE_INVESTIMENTO')) return cartaoDaPonte(p)
    if (p && (p.alvo.cdb === 'RESGATE' || p.alvo.cdb === 'APLICACAO')) {
      // ⭐⭐⭐ v11 R125 + R127 — o SWEEP do CDB (lei TELA 1G): o palpite do bolso, os selos e o saldo do bolso
      const banco = typeof p.alvo.bolso === 'string' ? p.alvo.bolso : 'banco'
      const saldo = posicao.saldo ?? (typeof p.alvo.bolsoSaldo === 'number' ? p.alvo.bolsoSaldo : null)
      return (
        <div data-cdb={String(p.alvo.cdb)}>
          {linhaAlvo(p.titulo, valor)}
          {sub(p.detalhe)}
          <div className="mt-2 flex flex-wrap items-center gap-[5px]">
            <SeloCurto t={SELO_NAO_AFETA_DRE} tom="ng" /><SeloCurto t={SELO_NUNCA_E_VENDA} tom="ros" /><Selo t="⚙ família CDB" tom="rox" />
          </div>
          <div className="mt-[7px]" style={{ fontSize: VIDA.px.sub, color: PELE.ink2 }} data-bolso-cdb>
            bolso CDB: {saldo != null
              ? <b className="tabular-nums" style={{ color: PELE.ink }} data-bolso-saldo>{fmtR(saldo)}</b>
              : <button type="button" onClick={(e) => { e.stopPropagation(); setPosicao({ ...posicao, aberta: !posicao.aberta, erro: null }) }} className="font-extrabold" style={{ color: CDB.bolso.link }} data-informar-posicao>informar posição inicial →</button>}
          </div>
          {posicao.aberta && saldo == null && (
            <Porta id="posicao-do-bolso">
              <div className="flex flex-wrap items-center gap-2" data-sub-porta="posicao-do-bolso" onClick={(e) => e.stopPropagation()}>
                <span className="text-[11.5px]" style={{ color: PELE.ink2 }}>a posição do CDB no app do {banco}, em</span>
                <input type="date" value={posicao.data} onChange={(e) => setPosicao({ ...posicao, data: e.target.value })} className="h-8 rounded-[10px] border px-2 text-[12.5px]" style={{ background: PELE.banco, borderColor: GRAMATICA.sel.borda, color: PELE.ink }} data-posicao-data />
                <input inputMode="decimal" value={posicao.valor} onChange={(e) => setPosicao({ ...posicao, valor: e.target.value })} placeholder="0,00" className="h-8 w-[130px] rounded-[10px] border px-3 text-right text-[12.5px] tabular-nums" style={{ background: PELE.banco, borderColor: GRAMATICA.sel.borda, color: PELE.ink }} data-posicao-valor />
                <button type="button" disabled={posicao.ocupado || !valorDigitado(posicao.valor)} data-posicao-gravar
                  onClick={async () => {
                    setPosicao({ ...posicao, ocupado: true, erro: null })
                    const r = await fetchComTimeout<{ saldo: { saldo: number | null } | null; erro?: string }>('/api/conciliacao/bolso-cdb', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ empresaId: apoio.empresaId, txId: l.id, valor: valorDigitado(posicao.valor), data: posicao.data }), timeoutMs: 15_000 })
                    setPosicao((x) => r.ok && r.data?.saldo ? { ...x, ocupado: false, aberta: false, saldo: r.data.saldo.saldo } : { ...x, ocupado: false, erro: r.erro ?? r.data?.erro ?? 'Não gravou a posição.' })
                  }}
                  className="rounded-[10px] px-3 py-[6px] text-[12.5px] font-extrabold disabled:opacity-50" style={{ background: GRAMATICA.confirmar.fundo, color: GRAMATICA.confirmar.tinta, boxShadow: GRAMATICA.confirmar.sombra }}>gravar posição</button>
              </div>
              {posicao.erro && <div className="mt-1 text-[12px] font-semibold" style={{ color: PELE.ros2 }}>{posicao.erro}</div>}
            </Porta>
          )}
        </div>
      )
    }
    if (p) {
      // ⭐ v4 R100 — o palpite ENXUTO: etiqueta ⌄ + alvo + dinheiro · sub · selos. As alternativas moram no ⌄.
      const casar = p.acao === 'CASAR_PAGAR' || p.acao === 'CASAR_RECEBER'
      return (
        <>
          {linhaAlvo(p.titulo, p.alvoDetalhe?.valor ?? valor)}
          {sub(p.alvoDetalhe ? `${p.alvoDetalhe.fornecedor ?? p.alvoDetalhe.descricao} · ${comoVence(p.alvoDetalhe.vencimento)}` : p.detalhe)}
          <div className="mt-2 flex flex-wrap gap-[5px]">
            <Selo t={p.diferenca.startsWith('✓') ? 'valor exato ✓' : p.diferenca} tom={p.diferenca.startsWith('✓') ? undefined : 'amb'} />
            <Selo t={`${p.familia.replace(/^[^A-Za-zÀ-ú]+/, '').toLowerCase()} · ${conf}%`} tom={p.confianca === 'ALTA' ? undefined : 'amb'} />
            {p.alvoDetalhe?.descricao && p.detalhe && <Selo t={seloDoPorque(p.detalhe)} tom="rox" />}
            {/* ⭐⭐ R119 — a pílula da conta do palpite (o quadro R88 abre logo abaixo dela) */}
            {casar && <PilulaDaCategoria conta={{ id: contaDoPalpite?.id ?? l.id, categoria: categoriaDoPalpite, categoriaId: contaDoPalpite?.categoriaId ?? null, catsDoCredor: contaDoPalpite?.catsDoCredor }}
              aberta={!!contaDoPalpite && pilulaAberta === contaDoPalpite.id}
              onAbrir={contaDoPalpite && categoriaDoPalpite ? () => setPilulaAberta(pilulaAberta === contaDoPalpite.id ? null : contaDoPalpite.id) : undefined} />}
          </div>
          {casar && contaDoPalpite && categoriaDoPalpite && pilulaAberta === contaDoPalpite.id && (
            <ChipsDaPilula conta={contaDoPalpite} validas={validas} frequentesDoTipo={apoio.frequentes[tipoCat]} ocupado={nomeOcupado === contaDoPalpite.id} erro={nomeErros[contaDoPalpite.id] ?? null}
              onEscolher={(cat) => void escolherNome(contaDoPalpite.id, cat)} />
          )}
          {qp && quadroUI(qp)}
          {r128 && (
            <div data-radio-lista data-ok-que-resolve>
              {r128.opcoes.includes('AVULSA') && (
                <Opcao texto={ROTULO_AVULSA_QUE_ARQUIVA} on={resposta128 === 'AVULSA'} extra={<span className="ml-2"><Selo t={SELO_ARQUIVA} /></span>}
                  onClick={() => setRespostaQueResolve(resposta128 === 'AVULSA' ? null : 'AVULSA')} dados={{ 'data-resolve': 'AVULSA' }} />
              )}
              <Opcao texto={`${ROTULO_CASAR_COM_A_NOTA} →`} mais onClick={() => abrirBusca()} dados={{ 'data-resolve': 'CASAR' }} />
            </div>
          )}
          {(pedeCategoria || (casar && !categoriaDoPalpite) || (!casar && !podeDisparar(p.acao, !!categoria || typeof p.alvo.categoryId === 'string'))) && (
            <div className="mt-2 text-[12px]" style={{ color: ACABAMENTO.evAmb.cor }}>a conta não tem categoria — diga qual é (ela fica gravada na conta):{seletorDeCategoria}</div>
          )}
        </>
      )
    }
    if (!alt) {
      // ⭐⭐ R99 + v4 R100/R102 — SEM PALPITE: rádio-lista FECHADA (até 2 quase + as 2 portas). Zero prosa.
      const opcoes = opcoesDoSemPalpite(l.sentido, quase.map(({ q, c }) => ({ contaId: c.id, texto: `${c.fornecedor ?? c.descricao} · ${comoVence(c.vencimento)}${notaDa(c)}`, valor: c.valor, diferenca: q.diferenca })))
      return (
        <div data-sem-palpite>
          {linhaAlvo('O que é isto?', valor)}
          {l.avisoCategoriaSemVinculo && <div className="mt-[6px]"><Selo t={l.avisoCategoriaSemVinculo} tom="amb" /></div>}
          <div data-radio-lista>
            {/* ⭐⭐ v7 R116 — as PONTES nomeadas (candidato ao centavo) primeiro; depois os quase; depois as pontes sem candidato; depois as 2 portas */}
            {opcoesPontes.filter((o) => o.candidato).map((o) => (
              <div key={o.ponte}>
                <Opcao texto={o.texto} valor={o.candidato!.valor != null ? fmt(o.candidato!.valor) : null} on={ponte?.id === o.candidato!.id}
                  extra={<span className="ml-2"><Selo t="ao centavo ✓" /></span>}
                  onClick={() => { setPonte({ tipo: o.ponte, id: o.candidato!.id }); setPonteAberta(null); setPagaOk(false); setMotivo(null); setLivre('') }}
                  dados={{ 'data-ponte': o.ponte, 'data-ponte-nomeada': 'true' }} />
                {ponte?.id === o.candidato!.id && efeitoDaPonte(o.ponte, o.candidato!.id)}
              </div>
            ))}
            {opcoes.filter((o) => o.acao === 'CONTA').map((o) => (
              <Opcao key={o.chave} texto={o.texto} valor={o.valor != null ? fmt(o.valor) : null} delta={o.delta} onClick={() => entrarNoCasamento(o.chave)} dados={{ 'data-quase': o.chave }} />
            ))}
            {opcoesPontes.filter((o) => !o.candidato).map((o) => (
              <div key={o.ponte}>
                <Opcao texto={o.texto} mais aberta={ponteAberta === o.ponte} cor={PONTES.aberta[o.ponte]}
                  onClick={() => { setPonteAberta(ponteAberta === o.ponte ? null : o.ponte); if (ponte?.tipo !== o.ponte) setPonte(null) }}
                  dados={{ 'data-ponte': o.ponte }} />
                {ponteAberta === o.ponte && seletorDaPonte(o.ponte)}
                {ponteAberta === o.ponte && ponte?.tipo === o.ponte && efeitoDaPonte(o.ponte, ponte.id)}
              </div>
            ))}
            {opcoes.filter((o) => o.acao !== 'CONTA').map((o) => (
              <Opcao key={o.chave} texto={o.texto} mais={o.porta}
                onClick={o.acao === 'BUSCA' ? () => abrirBusca() : () => { setAlt('CATEGORIA'); setCategoria(null) }}
                dados={o.acao === 'BUSCA' ? { 'data-busca-contas': 'true' } : { 'data-porta-categoria': 'true' }} />
            ))}
          </div>
        </div>
      )
    }
    return null
  })()

  // ⚠️ sem alternativa escolhida e sem palpite, a categoria escolhida no seletor vira CATEGORIA
  const execucaoFinal: Execucao | null = execucao ?? (!alt && !p && !par && categoria
    ? { tipo: 'GESTO', corpo: corpoDoGesto(apoio.empresaId, l.id, (l.sentido === 'ENTRADA' && validas.find((c) => c.id === categoria)?.dreGroup === 'RECEITA_BRUTA') ? 'RECEBIMENTO_VENDA' : 'CATEGORIA', {}, { categoryId: categoria }), rotulo: validas.find((c) => c.id === categoria)?.name ?? 'categoria' }
    : null)
  const okFinal = execucaoFinal && ok === 'off' ? 'go' : execucaoFinal ? ok : 'off'

  const fecharAlternativa = () => { setAlt(null); setMarcadas([]); setAlvoEscolhido(''); setCategoria(null); setCasamento(null); setMotivo(null); setPilulaAberta(undefined) }
  const voltarPara = l.palpite ? '← voltar ao palpite' : par ? '← voltar ao par' : desconhecido ? '← voltar às opções' : '← voltar às duas portas'
  const tituloDaAlternativa = alt === 'CASAR' ? (l.sentido === 'SAIDA' ? 'CASAR COM CONTA A PAGAR' : 'CASAR COM CONTA A RECEBER')
    : alt === 'CATEGORIA' ? (l.sentido === 'SAIDA' ? 'DESPESA DIRETA (CATEGORIA)' : 'RECEITA DIRETA (CATEGORIA)')
      : (alternativasDoSentido(l.sentido).find((a) => a.k === alt)?.rotulo ?? '').toUpperCase()

  // ⭐ v4 R100 — a porta ABERTA: cabeçalho + "← voltar" + a moldura CONTIDA (lista ≤ 240px, rolagem interna)
  // ⭐⭐ R112 — ESCOLHEU, ESCOLHIDO: cartão único ✓ · soma · quadro aberto · DAR NOME (R113) — uma coluna
  const escolhida = emCasamento ? contaUnica : undefined
  const difDoCasamento = escolhida ? Math.round((valor - escolhida.valor) * 100) / 100 : 0
  const chipsDoCredor = escolhida ? categoriasDoCasamento(validas, escolhida.catsDoCredor ?? [], apoio.frequentes[tipoCat])
    .map(({ cat, doCredor }, i) => ({ c: cat, sufixo: i === 0 ? (doCredor ? ' · frequente deste credor' : ' · frequente') : '' })) : []
  const painelDoCasamento = escolhida && (
    <div data-casamento={escolhida.id}>
      {linhaAlvo(escolhida.fornecedor ?? escolhida.descricao, valor)}
      <div className="mt-[9px] rounded-[12px] px-[13px] py-[10px]" style={{ border: CASAMENTO.cartao.borda, background: CASAMENTO.cartao.fundo }} data-cartao-unico>
        <div className="flex items-center gap-[10px]">
          <span className="inline-flex flex-none items-center justify-center rounded-full font-black" style={{ width: CASAMENTO.visto.tamanho, height: CASAMENTO.visto.tamanho, fontSize: CASAMENTO.visto.fonte, background: CASAMENTO.visto.fundo, color: ACABAMENTO.branco }}>✓</span>
          <b className="min-w-0" style={{ fontSize: CASAMENTO.px.nome }}>{escolhida.fornecedor ?? escolhida.descricao} · {comoVence(escolhida.vencimento)}{notaDa(escolhida)}</b>
          {/* ⭐⭐ R119 · 2.3 — a pílula SEMPRE visível no cartão (R113 segue mandando no fluxo do DAR NOME) */}
          <span className="ml-auto" />
          <PilulaDaCategoria conta={escolhida.categoria ? escolhida : { ...escolhida, categoria: categoria ? (validas.find((c) => c.id === categoria)?.name ?? null) : null }}
            aberta={pilulaAberta === escolhida.id} onAbrir={escolhida.categoria ? () => setPilulaAberta(pilulaAberta === escolhida.id ? null : escolhida.id) : undefined} />
          <b className="whitespace-nowrap tabular-nums" style={{ fontSize: CASAMENTO.px.valor }}>{fmt(escolhida.valor)}</b>
          <button type="button" onClick={(x) => { x.stopPropagation(); setCasamento(null); setBusca('') }} className="whitespace-nowrap font-extrabold" style={{ marginLeft: CASAMENTO.px.trocar, fontSize: GRAMATICA.px.voltar, color: GRAMATICA.voltar }} data-trocar-conta>trocar conta →</button>
        </div>
        <div className="mt-2 flex items-baseline gap-[10px] pt-2 font-extrabold tabular-nums" style={{ borderTop: CASAMENTO.soma.borda, fontSize: CASAMENTO.px.soma }} data-soma-casamento>
          <span>{fmt(escolhida.valor)} de {fmt(valor)}</span>
          {Math.abs(difDoCasamento) > 0.005
            ? <span className="ml-auto" style={{ color: CASAMENTO.soma.diferenca }}>diferença {difDoCasamento > 0 ? '+' : '−'}{fmt(Math.abs(difDoCasamento))}</span>
            : <span className="ml-auto" style={{ color: ACABAMENTO.pos }}>soma fecha o valor ✓</span>}
        </div>
      </div>
      {escolhida.categoria && pilulaAberta === escolhida.id && (
        <ChipsDaPilula conta={escolhida} validas={validas} frequentesDoTipo={apoio.frequentes[tipoCat]} ocupado={nomeOcupado === escolhida.id} erro={nomeErros[escolhida.id] ?? null}
          onEscolher={(cat) => void escolherNome(escolhida.id, cat)} />
      )}
      {qm && quadroUI(qm, 'casamento')}
      {(!escolhida.categoria || pedeCategoria) && (
        <div className="mt-[9px] rounded-[12px] border px-[13px] py-[10px]" style={{ borderColor: CASAMENTO.darNome.borda, background: CASAMENTO.darNome.fundo }} data-dar-nome>
          <div className="font-extrabold tracking-[.09em]" style={{ fontSize: CASAMENTO.px.pt, color: CASAMENTO.porque }}>DAR NOME — {escolhida.origem === 'NF' ? 'a conta veio da nota sem categoria:' : 'a conta está sem categoria:'}</div>
          {seletor(chipsDoCredor)}
        </div>
      )}
      <button type="button" onClick={(x) => { x.stopPropagation(); fecharAlternativa() }} className="sr-only" data-voltar>voltar às opções</button>
    </div>
  )

  const painelDaAlternativa = alt && (emCasamento ? painelDoCasamento : (
    <div className="mt-1" data-alternativa={alt}>
      <Cabeca titulo={tituloDaAlternativa} voltar={voltarPara} onVoltar={fecharAlternativa} />
      {alt === 'CASAR' && (
        <Porta id="busca">
          <div data-find-match>
            <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={placeholderDaBusca} data-busca-abertas
              className="mb-2 h-8 w-full rounded-[10px] border px-3 text-[12px]" style={{ background: PELE.banco, borderColor: PELE.papelb, color: PELE.ink }} />
            <div className="overflow-y-auto" style={{ maxHeight: GRAMATICA.px.listaMax }} data-lista-contas>
              {/* ⭐⭐⭐ R119 — toda conta da lista com a sua PÍLULA (tem → aparece; falta → dar nome ⌄; clicar → troca pela R85) */}
              <ListaDeContasComPilula contas={achadas} marcadas={marcadas} pilulaAberta={pilulaDaLista} validas={validas} frequentesDoTipo={apoio.frequentes[tipoCat]}
                chipsNoEspelho={(id) => !!espelho && marcadas.includes(id)}
                ocupado={nomeOcupado} erros={nomeErros}
                texto={(a) => <>{a.fornecedor ?? a.descricao} <span style={{ color: PELE.ink3 }}>· {comoVence(a.vencimento)} · {a.origem === 'NF' ? `nascida da NF${a.nota ? ` ${Number(a.nota).toLocaleString('pt-BR')}` : ''} ✓` : 'manual'}</span></>}
                onMarcar={(id) => setMarcadas(marcadas.includes(id) ? marcadas.filter((x) => x !== id) : [...marcadas, id])}
                onPilula={(id) => setPilulaAberta(pilulaDaLista === id ? null : id)}
                onEscolher={(id, cat) => void escolherNome(id, cat)} />
              {achadas.length === 0 && (
                <div className="py-2 text-[12px]" style={{ color: PELE.ink2 }} data-busca-zero>{porqueZero(busca, apoio.abertas.length)}
                  <button type="button" onClick={() => setAlt('AVULSA')} className="ml-1 font-bold" style={{ color: ACABAMENTO.evRox.cor }}>criar conta avulsa →</button></div>
              )}
            </div>
            <div className="mt-[6px] flex items-baseline gap-2 border-t pt-2 text-[12.5px] font-extrabold" style={{ borderColor: PELE.papelb }} data-soma>
              {somaMarcadas.fecha ? <span style={{ color: ACABAMENTO.pos }}>soma fecha o valor ✓</span> : <span style={{ color: ACABAMENTO.evAmb.cor }}>falta {fmt(somaMarcadas.falta)}</span>}
              <b className="ml-auto tabular-nums">{fmt(somaMarcadas.soma)} de {fmt(valor)}</b>
            </div>
            {qm && quadroUI(qm)}
          </div>
        </Porta>
      )}
      {(alt === 'CATEGORIA' || alt === 'AVULSA' || alt === 'ESTORNO') && <Porta id="categoria">{seletorDeCategoria}</Porta>}
      {alt === 'ESTORNO' && (
        <Porta id="estorno">
          <Opcao texto="sem par no extrato (só categoriza)" on={!alvoEscolhido} onClick={() => setAlvoEscolhido('')} />
          {[...apoio.linhasPorId.values()].filter((o) => o.sentido === 'SAIDA' && Math.abs(Math.abs(o.valor) - valor) <= 0.015).map((o) => (
            <Opcao key={o.id} texto={`${diaBR(o.data)} · ${o.descricao}`} valor={fmt(Math.abs(o.valor))} on={alvoEscolhido === o.id} onClick={() => setAlvoEscolhido(o.id)} dados={{ 'data-estorno-de': o.id }} />
          ))}
        </Porta>
      )}
      {alt === 'PARCELA' && (
        <Porta id="emprestimo">
          <div data-sub-porta="emprestimo">
            {apoio.contratos.map((c) => <Opcao key={c.id} texto={c.nome} valor={c.detalhe} on={alvoEscolhido === c.id} onClick={() => setAlvoEscolhido(c.id)} dados={{ 'data-contrato': c.id }} />)}
            {apoio.contratos.length === 0 && <span className="text-[12px]" style={{ color: PELE.ink2 }}>nenhum contrato com parcela aberta</span>}
          </div>
        </Porta>
      )}
      {alt === 'APORTE' && (
        <Porta id="investimento">
          <div data-sub-porta="investimento">
            {apoio.investimentos.map((c) => <Opcao key={c.id} texto={c.nome} valor={<span data-acumulado>{c.detalhe}</span>} on={alvoEscolhido === c.id} onClick={() => setAlvoEscolhido(c.id)} dados={{ 'data-investimento': c.id }} />)}
            {apoio.investimentos.length === 0 && <span className="text-[12px]" style={{ color: PELE.ink2 }}>nenhum contrato de investimento ativo</span>}
            {alvoEscolhido && selosDoAporte(apoio.investimentos.find((x) => x.id === alvoEscolhido)?.valorParcela ?? null)}
          </div>
        </Porta>
      )}
      {alt === 'FATURA' && (
        <Porta id="fatura">
          {apoio.cartoes.flatMap((k) => k.faturas.map((f) => ({ k, f }))).map(({ k, f }) => {
            const id = `${k.id}|${f.invoiceMonth}`
            return <Opcao key={id} texto={`${k.nome} · ${mesDaFatura(f.invoiceMonth)}${f.jaPaga ? ' · paga' : ''}`} valor={fmt(f.jaPaga ? f.net : f.falta)} on={alvoEscolhido === id} onClick={() => { setAlvoEscolhido(id); setPagaOk(false); setMotivo(null); setLivre('') }} />
          })}
          {alvoEscolhido && quadroDaFatura(apoio.cartoes.find((k) => k.id === alvoEscolhido.split('|')[0])?.faturas.find((x) => x.invoiceMonth === alvoEscolhido.split('|')[1]))}
        </Porta>
      )}
      {alt === 'TRANSFERENCIA' && (
        <Porta id="pareador">
          <div data-pareador={ACAO_TRANSFERENCIA.abre}>
            {candidatosDoPar.map((o) => (
              <Opcao key={o.id} texto={`${o.conta} · ${diaBR(o.data)} · ${o.descricao}`} valor={fmtR(o.sentido === 'SAIDA' ? -Math.abs(o.valor) : Math.abs(o.valor))} on={parEscolhido === o.id} onClick={() => setParEscolhido(o.id)} />
            ))}
            {candidatosDoPar.length === 0 && <div className="text-[12px]" style={{ color: PELE.ink2 }}>Nenhuma linha de outra conta tua com o mesmo valor em D±3. Se o outro lado ainda não chegou, quando chegar (OFX, PDF ou lançamento) o pareador acha sozinho.</div>}
          </div>
        </Porta>
      )}
    </div>
  ))

  /** ⭐ v4 R102 — o ⌄ da etiqueta abre as respostas 1–9 como rádio-lista (a troca saiu do texto) */
  const menuDeRespostas = menu && (
    <div className="mt-1" data-menu-trocar>
      <Cabeca titulo="OUTRAS RESPOSTAS · 1–9" voltar="← fechar" onVoltar={() => setMenu(false)} />
      {alternativasDoSentido(l.sentido).map((a, i) => (
        <Opcao key={a.k} texto={a.rotulo} valor={String(i + 1)} on={alt === a.k} onClick={() => { setAlt(a.k); setMenu(false); setCategoria(null); setCasamento(null) }} dados={{ 'data-alternativa-n': String(i + 1) }} />
      ))}
    </div>
  )

  // ⭐ v3 CLAREZA — o MODO da resposta (a etiqueta colorida que abre o cartão)
  const modoBase = modoDaResposta({
    par: !!par, alt,
    acao: p?.acao ?? null, familia: p?.familia ?? null,
    contas: alt === 'CASAR' ? marcadas.length : Array.isArray(p?.alvo.contaIds) ? (p!.alvo.contaIds as unknown[]).length : 1,
    ligaLinha: alt === 'ESTORNO' ? !!alvoEscolhido : typeof p?.alvo.estornoDeTxId === 'string',
  })
  // ⭐ v7 R116 — sem resposta: a etiqueta é a da ponte escolhida, ou a da primeira NOMEADA (lei: a linha da CEF diz PARCELA)
  const semResposta = !alt && !p && !par && !desconhecido
  const modo: ModoDaResposta = semResposta ? (ponte?.tipo ?? etiquetaDasPontes(opcoesPontes) ?? modoBase) : modoBase

  const largo = palco ? 'md' : 'min-[1100px]'
  const grade = palco ? 'grid-cols-1 md:grid-cols-[1fr_92px_1fr]' : 'grid-cols-1 min-[1100px]:grid-cols-[1fr_92px_1fr]'
  const farol = palco ? 'h-16 w-16 md:h-[84px] md:w-[84px] md:text-[18px]' : 'h-16 w-16 min-[1100px]:h-[66px] min-[1100px]:w-[66px]'
  return (
    <div className={`grid ${grade} items-stretch gap-[14px]`} data-linha-mesa={l.id} data-ok={okFinal} data-modo-da-linha={modo} onClick={onFocar}
      style={ativa ? { outline: `2px solid ${PELE.rox}`, outlineOffset: 4, borderRadius: 18 } : undefined}>
      {/* O BANCO DIZ — o cartão flutua e CENTRA o conteúdo quando sobra altura */}
      <LadoDoBanco l={l} palco={palco}>
        {/* ⭐⭐ R173 ① — a categoria DA LINHA mora no cartão: verde quando tem; âmbar com a regra do fornecedor + 1 clique */}
        {l.categoriaDaLinha && (
          <div className="mt-[7px] flex flex-wrap items-center gap-[6px] text-[11px] font-extrabold" data-categoria-da-linha={l.categoriaDaLinha.estado} onClick={(e) => e.stopPropagation()}>
            {l.categoriaDaLinha.estado === 'TEM' && (
              <span className="rounded-full px-[9px] py-[2px]" style={{ background: ACABAMENTO.ev.bg, color: ACABAMENTO.ev.cor }} data-chip-categoria>{l.categoriaDaLinha.nome.toUpperCase()} ✓</span>
            )}
            {l.categoriaDaLinha.estado !== 'TEM' && (
              <span className="rounded-full px-[9px] py-[2px]" style={{ background: ACABAMENTO.evAmb.bg, color: ACABAMENTO.evAmb.cor }} data-chip-categoria>sem categoria</span>
            )}
            {l.categoriaDaLinha.estado === 'SUGERE' && (() => {
              const s = l.categoriaDaLinha
              return (
                <button type="button" disabled={!!ocupado} data-aplicar-regra={s.categoryId}
                  onClick={() => onExecutar({ tipo: 'GESTO', corpo: corpoDoGesto(apoio.empresaId, l.id, 'CATEGORIA', {}, { categoryId: s.categoryId }), rotulo: `categoria ${s.nome} (regra do fornecedor)` }, l, categoriaAnteriorDa(l))}
                  className="rounded-full px-[9px] py-[2px] disabled:opacity-50" style={{ background: PELE.banco, color: PELE.ink }}>
                  regra do fornecedor sugere: {s.nome.toUpperCase()} · aplicar ✓
                </button>
              )
            })()}
            {l.categoriaDaLinha.estado !== 'TEM' && (
              <select value="" disabled={!!ocupado} data-combobox-categoria-da-linha className="h-6 max-w-[200px] rounded-[8px] px-1 text-[11px] font-bold" style={{ background: PELE.banco, color: PELE.ink }}
                onChange={(e) => { const id = e.target.value; const c = validas.find((x) => x.id === id); if (c) onExecutar({ tipo: 'GESTO', corpo: corpoDoGesto(apoio.empresaId, l.id, 'CATEGORIA', {}, { categoryId: c.id }), rotulo: `categoria ${c.name}` }, l, categoriaAnteriorDa(l)) }}>
                <option value="">escolher…</option>
                {validas.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
          </div>
        )}
        {espelho && (
          <EspelhoDaResposta e={espelho} contas={apoio.abertas.filter((a) => marcadas.includes(a.id))} pilulaAberta={pilulaDaLista}
            validas={validas} frequentesDoTipo={apoio.frequentes[tipoCat]} ocupado={nomeOcupado} erros={nomeErros}
            onPilula={(id) => setPilulaAberta(pilulaDaLista === id ? null : id)}
            onTirar={(id) => { setMarcadas(marcadas.filter((x) => x !== id)); if (casamento === id) setCasamento(null) }}
            onEscolher={(id, cat) => void escolherNome(id, cat)} />
        )}
      </LadoDoBanco>
      {/* O OK NO MEIO — o FAROL, com o FEIXE que liga os dois livros */}
      <div className={`relative flex flex-row items-center justify-center gap-[7px] ${largo}:flex-col`}>
        <span aria-hidden className={`pointer-events-none absolute -left-[14px] -right-[14px] top-1/2 hidden h-[3px] -translate-y-[14px] rounded-full ${largo}:block`} style={{ background: VIDA.feixe }} data-feixe />
        <button type="button" disabled={!execucaoFinal || ocupado} data-ok-botao
          onClick={(e) => { e.stopPropagation(); if (execucaoFinal) onExecutar(execucaoFinal, l, categoriaAnteriorDa(l)) }}
          className={`relative z-[1] rounded-full border-0 text-[15px] font-black tracking-[.02em] disabled:cursor-not-allowed ${farol}`}
          style={okFinal === 'rox' ? { background: ACABAMENTO.okRox, color: ACABAMENTO.okRoxTinta, boxShadow: ACABAMENTO.okRoxSombra }
            : okFinal === 'go' ? { background: ACABAMENTO.okGo, color: ACABAMENTO.okGoTinta, boxShadow: ACABAMENTO.okGoSombra }
              : { background: PELE.linha, color: PELE.tinta3 }}>
          {ocupado ? '…' : okTxt}{!ocupado && okFinal !== 'rox' && <><br /><span className="text-[11px]">⏎</span></>}
        </button>
        <span className="relative z-[1] font-extrabold tracking-[.04em]" style={{ fontSize: VIDA.px.legenda, color: VIDA.mk }}>{okFinal === 'rox' ? 'casar par' : !p && !alt && !par && !ponte ? 'responder' : !alt && resposta128 === 'AVULSA' ? 'arquivar' : alt === 'CASAR' && !emCasamento ? 'soma fecha' : p?.acao === 'PGTO_CARTAO' || (!alt && ponte?.tipo === 'FATURA') || alt === 'FATURA' ? 'pagar fatura' : 'confirmar'}</span>
      </div>
      {/* A RESPOSTA — a etiqueta de MODO abre o cartão (o rótulo repetido morreu, R-clareza) */}
      <div className="min-w-0 rounded-[16px] border px-4 py-[13px]" style={{ background: VIDA.papelFundo, borderColor: PELE.papelb, boxShadow: VIDA.cartaoSombra, color: PELE.ink, padding: palco ? '20px 22px' : undefined }} data-lado="sistema">
        <div><EtiquetaDeModo modo={modo} onTrocar={() => setMenu(!menu)} aberta={menu} /></div>
        {!menu && respostaDoSistema}
        {!menu && painelDaAlternativa}
        {menuDeRespostas}
        {erro && <div className="mt-2 text-[12px] font-semibold" style={{ color: PELE.ros2 }} data-erro-da-linha>{erro}</div>}
      </div>
    </div>
  )
}

/** a categoria que a linha tinha ANTES do gesto (o "U" devolve a ela) */
function categoriaAnteriorDa(l: LinhaDaCaixaDTO): string | null { return l.categoryId ?? null }
