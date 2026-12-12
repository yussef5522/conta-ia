/**
 * ⭐⭐⭐ A RÉGUA DA MESA DE DOIS LIVROS + TURBO (29/11/2026, lei `docs/conciliacao-referencia.html`).
 *
 * Pura e testável: o guard `conciliacao-bate-com-a-lei` roda os 19 pinos do arquivo-lei CONTRA
 * estas funções (não contra as da referência). A tela só desenha o que esta régua decide.
 */
import { parDeLei as parDeLeiDoDinheiro, type LinhaDoPar } from '@/lib/transfers/pareador-de-lei'
import { numeroDeNota } from '@/lib/contas-pagar/busca'
import { ETIQUETA_DO_CDB } from '@/lib/cdb/detect'
import { FECHA_AO_CENTAVO } from './regua-da-diferenca'

export const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const r2 = (n: number) => Math.round(n * 100) / 100
/** S18 — dinheiro inteiro, sempre com sinal e R$ */
export const fmtR = (n: number) => `${n < 0 ? '−' : '+'} R$ ${fmt(Math.abs(n))}`

/** ⭐ R76 — re-exportado: a régua do par é UMA (a do pareador de lei) */
export const parDeLei = (a: LinhaDoPar, b: LinhaDoPar) => parDeLeiDoDinheiro(a, b)
export function chegouDepois(l: { dia: string; chegouEm?: string }): boolean { return !!l.chegouEm && l.chegouEm > l.dia }
export function retroativo(nova: LinhaDoPar, antigas: readonly LinhaDoPar[]): LinhaDoPar | null {
  if (!nova.contaDaCasa) return null
  return antigas.find((x) => parDeLei(nova, x)) ?? null
}

/** ⭐ R82 — o OK do meio: verde (`go`) só com resposta de confiança ALTA; par é roxo; o resto apagado */
export type TipoDoOk = 'go' | 'rox' | 'off'
export const CONFIANCA_DO_OK = 90
export function tipoDoOk(l: { par?: boolean; resposta?: string | null; conf?: number | null }): TipoDoOk {
  if (l.par) return 'rox'
  return l.resposta && (l.conf ?? 0) >= CONFIANCA_DO_OK ? 'go' : 'off'
}
export function linhaMesa<T extends { ds: string; v: number; resposta?: string | null; par?: boolean; conf?: number | null }>(l: T) {
  return { banco: { ds: l.ds, v: l.v }, resposta: l.resposta ?? null, ok: tipoDoOk(l) }
}
/** a confiança do palpite em número (o selo da mesa) */
export const PESO_DA_CONFIANCA = { ALTA: 95, MEDIA: 75, BAIXA: 50 } as const

/** ⭐ R83 — o turbo: o próximo NÃO feito depois de i (−1 = zerou) */
export function turboProximo(fila: readonly { ok?: boolean }[], i: number): number {
  for (let k = i + 1; k < fila.length; k++) if (!fila[k].ok) return k
  return -1
}
/** "~X min no teu ritmo" — `porMin` é o ritmo MEDIDO do dono (gestos/minuto) */
export function tempoRestante(faltam: number, porMin: number): number {
  if (porMin <= 0) return Math.ceil(faltam)
  return Math.ceil(faltam / porMin)
}

/**
 * ⭐ R82 — find & match: a soma das contas marcadas fecha o valor da linha?
 * ⭐ R171 ① / R172 ① (11/12) — a régua é UMA: `FECHA_AO_CENTAVO` (0,02), a mesma do quadro e do
 * servidor (`portaDaDiferenca`). ⛔ Antes era 0,01 aqui — a terceira régua da mesma pergunta.
 */
export function somaFecha(parcelas: readonly number[], alvo: number) {
  const soma = r2(parcelas.reduce((a, b) => a + b, 0))
  return { soma, fecha: Math.abs(r2(soma - alvo)) <= FECHA_AO_CENTAVO, falta: r2(alvo - soma) }
}

/**
 * ⭐ R171 ④ — o selo do porquê corta por PEDAÇO inteiro (" · "), nunca no meio: o primeiro pedaço — o
 * sinal da diferença — sai sempre inteiro. ⛔ Antes `slice(0, 60)` comia o fim ("…depois do venci").
 */
export function seloDoPorque(texto: string, max = 60): string {
  const partes = texto.split(' · ')
  let out = partes[0]
  for (const p of partes.slice(1)) {
    if ((out + ' · ' + p).length > max) break
    out += ' · ' + p
  }
  return out
}

/** ⭐ R78 — o teclado (S pula só no turbo) */
export const TECLAS: Readonly<Record<string, string>> = {
  Enter: 'ok', s: 'pular', u: 'desfazer', '/': 'buscar', l: 'lote', t: 'turbo',
  // ⭐ R174 ⑤ (lei `docs/mesa-emenda-referencia-v4.html`) — a esteira: J leva à próxima pendente ABAIXO
  j: 'proxima',
  ArrowDown: 'navegar', ArrowUp: 'navegar', Escape: 'mesa',
  '1': 'trocar', '2': 'trocar', '3': 'trocar', '4': 'trocar', '5': 'trocar', '6': 'trocar', '7': 'trocar', '8': 'trocar', '9': 'trocar',
}
export function acaoDaTecla(e: { key: string; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean }, digitando: boolean): string | null {
  if (e.metaKey || e.ctrlKey || e.altKey) return null
  if (digitando) return e.key === 'Escape' ? 'mesa' : null
  return TECLAS[e.key.length === 1 ? e.key.toLowerCase() : e.key] ?? null
}

/** ⭐ R79 — todo gesto loga (o par automático também: autor "sistema") */
export const TODO_GESTO_LOGA = true
export function gesto(tipo: string, autor: string) { return { tipo, autor, audit: TODO_GESTO_LOGA } }
export function desfazer<T extends { ok?: boolean }>(l: T): T { return { ...l, ok: false } }

/** ⭐ R77 — o lote: só palpite de confiança alta, nunca par, e idempotente */
export function ehDoLote(l: { ok?: boolean; par?: boolean; resposta?: string | null; conf?: number | null }): boolean {
  return !l.ok && !l.par && !!l.resposta && (l.conf ?? 0) >= CONFIANCA_DO_OK
}
export function confirmarLote(f: Array<{ ok?: boolean; par?: boolean; resposta?: string | null; conf?: number | null }>): number {
  let n = 0
  for (const l of f) if (ehDoLote(l)) { l.ok = true; n++ }
  return n
}

/**
 * ⭐ R120 (v9) — UM gesto igual vira regra (a P13 da lei, sincronizada na v10). O servidor aplica a
 * MESMA régua: `aprenderDoGesto` aprende no 1º gesto com categoria (nenhuma contagem de histórico).
 */
export const VEZES_PRA_APRENDER = 1
export function ofereceRegra(historico: readonly string[], chave: string): boolean {
  return historico.filter((x) => x === chave).length >= VEZES_PRA_APRENDER
}

/** ⭐ R81 — transferência é pareador INLINE, nunca link */
export const ACAO_TRANSFERENCIA = { tipo: 'inline', abre: 'pareador' } as const

/** ⭐ R85 — o seletor: as mais usadas do tipo primeiro, a busca completa no fim */
export function opcoesDaCategoria<T extends { id: string }>(validas: readonly T[], frequentes: readonly string[], max = 3): { frequentes: T[]; temBusca: true } {
  const porId = new Map(validas.map((c) => [c.id, c]))
  return { frequentes: frequentes.map((id) => porId.get(id)).filter((c): c is T => !!c).slice(0, max), temBusca: true }
}

/**
 * ⭐ R86 — a busca nas abertas: nome, valor, vencimento e (R99) Nº DA NOTA; sem teto escondendo conta.
 * O nº da nota usa a MESMA leitura da busca de contas a pagar (`numeroDeNota`, R93): "51.340",
 * "51340" e "nf 51340" acham a conta cuja chave tem o nNF 51340.
 */
/**
 * ⭐⭐ R132 ③ (v12) — a régua da BUSCA: sem acento e sem caixa ("credito" acha "OP.Crédito C/garantia",
 * "servicos" acha "Pacote de Serviços"). UM lugar: a busca da mesa e a das contas abertas leem daqui.
 */
export const textoDeBusca = (s: string | null | undefined): string => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function buscarAbertas<T extends { descricao: string; fornecedor: string | null; valor: number; vencimento: string | null; nota?: string | null }>(todas: readonly T[], q: string): T[] {
  const t = textoDeBusca(q.trim())
  if (!t) return [...todas]
  const num = Number(t.replace(/\./g, '').replace(',', '.'))
  const nota = numeroDeNota(t)
  return todas.filter((c) =>
    textoDeBusca(c.descricao).includes(t) || textoDeBusca(c.fornecedor).includes(t)
    || (!Number.isNaN(num) && num > 0 && Math.abs(c.valor - num) <= 0.01)
    || (!!nota && !!c.nota && c.nota === nota)
    || (c.vencimento ?? '').includes(t) || (c.vencimento ? `${c.vencimento.slice(8, 10)}/${c.vencimento.slice(5, 7)}` : '').includes(t))
}
export function porqueZero(q: string, total: number): string {
  return total === 0
    ? 'Não há nenhuma conta aberta na empresa agora — se é uma despesa sem nota, arquive como avulsa.'
    : `Nenhuma das ${total} contas abertas bate com «${q.trim()}» (nome, valor, vencimento ou nº da nota). Se não tem nota, crie como despesa avulsa.`
}

/**
 * ⭐⭐ v3 CLAREZA — a ETIQUETA DE MODO abre toda resposta (o rótulo repetido "O SISTEMA RESPONDE"
 * morreu dos cartões). A cor diz o TIPO num golpe; as cores moram em `VIDA.modo` (pele-da-mesa).
 */
export type ModoDaResposta = 'CASAR_CONTA' | 'CATEGORIA' | 'PAR' | 'REGRA_TUA' | 'SOMA_FECHA' | 'LIGA_2_LINHAS' | 'RESPONDER' | 'FEITA' | 'SOCIO' | 'FATURA' | 'PARCELA' | 'APORTE' | 'CONTA_GARANTIDA' | 'CDB'
export type TomDoModo = 'ver' | 'amb' | 'rox' | 'ind' | 'ros' | 'fat' | 'parc' | 'apo' | 'c61' | 'cdb'
export const ETIQUETAS: Readonly<Record<ModoDaResposta, { texto: string; tom: TomDoModo }>> = {
  CASAR_CONTA: { texto: 'CASAR CONTA', tom: 'ver' },
  CATEGORIA: { texto: 'CATEGORIA', tom: 'amb' },
  PAR: { texto: 'PAR ⇄', tom: 'rox' },
  REGRA_TUA: { texto: 'REGRA TUA', tom: 'ind' },
  SOMA_FECHA: { texto: 'SOMA FECHA', tom: 'ver' },
  LIGA_2_LINHAS: { texto: 'LIGA 2 LINHAS', tom: 'ver' },
  RESPONDER: { texto: 'RESPONDER', tom: 'ros' },
  FEITA: { texto: 'FEITA ✓', tom: 'ver' },
  /** ⭐ v4 (R101) — o painel do sócio aberto na linha */
  SOCIO: { texto: 'RETIRADA DE SÓCIO', tom: 'ver' },
  /** ⭐⭐ v7 R116/R117 — as PONTES com etiqueta própria (lei: ciano · azul · teal · índigo) */
  FATURA: { texto: 'FATURA', tom: 'fat' },
  PARCELA: { texto: 'PARCELA', tom: 'parc' },
  APORTE: { texto: 'APORTE', tom: 'apo' },
  CONTA_GARANTIDA: { texto: 'CONTA GARANTIDA', tom: 'c61' },
  /** ⭐⭐ v11 R125 — o sweep do CDB tem etiqueta própria (lei `.m-cdb`: teal → índigo) */
  CDB: { texto: 'CDB ⇄ BOLSO', tom: 'cdb' },
}
/** o gesto (palpite ou alternativa escolhida) → o MODO da resposta */
export function modoDaResposta(x: {
  feita?: boolean; par?: boolean; alt?: string | null; acao?: string | null; familia?: string | null
  /** quantas contas a resposta soma (>1 = SOMA FECHA) */ contas?: number
  /** o estorno liga a outra linha do extrato */ ligaLinha?: boolean
}): ModoDaResposta {
  if (x.feita) return 'FEITA'
  const k = x.alt ?? null
  if (!k && x.par) return 'PAR'
  if (k) {
    if (k === 'CASAR') return (x.contas ?? 0) > 1 ? 'SOMA_FECHA' : 'CASAR_CONTA'
    if (k === 'TRANSFERENCIA') return 'PAR'
    if (k === 'ESTORNO') return x.ligaLinha ? 'LIGA_2_LINHAS' : 'CATEGORIA'
    if (k === 'CATEGORIA' || k === 'AVULSA') return 'CATEGORIA'
    if (k === 'PARCELA' || k === 'FATURA' || k === 'APORTE') return k
    return 'RESPONDER'
  }
  const a = x.acao ?? null
  if (!a) return 'RESPONDER'
  // ⭐ v11 R125 — o palpite do detector do CDB (antes da regra: o sweep nunca é regra tua nem venda)
  if (x.familia === ETIQUETA_DO_CDB) return 'CDB'
  if (/REGRA APRENDIDA/.test(x.familia ?? '')) return 'REGRA_TUA'
  if (a === 'CASAR_PAGAR' || a === 'CASAR_RECEBER') return (x.contas ?? 1) > 1 ? 'SOMA_FECHA' : 'CASAR_CONTA'
  if (a === 'ESTORNO') return x.ligaLinha ? 'LIGA_2_LINHAS' : 'CATEGORIA'
  if (a === 'PARCELA_EMPRESTIMO') return 'PARCELA'
  if (a === 'PGTO_CARTAO') return 'FATURA'
  if (a === 'APORTE_INVESTIMENTO') return 'APORTE'
  if (a === 'IGNORAR') return 'RESPONDER'
  return 'CATEGORIA'
}

/**
 * ⭐ R99 — a tecla "/" na linha SEM palpite (e na entrada sem par) busca CONTAS, não a mesa.
 * Com palpite ou par, e na saída pra conta tua (R70), "/" segue buscando na mesa (R78 intacto).
 */
export function alvoDaBarra(l: { palpite: boolean; par: boolean; desconhecido: boolean; sentido: 'SAIDA' | 'ENTRADA' }): 'CONTAS' | 'MESA' {
  if (l.palpite || l.par) return 'MESA'
  if (l.desconhecido && l.sentido === 'SAIDA') return 'MESA'
  return 'CONTAS'
}

/** ⭐ ZERAR A CAIXA — a barra do topo */
export function progressoDaCaixa(total: number, feitas: number, pares: number) {
  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 1000) / 10 : 0)
  return { feitas, faltam: Math.max(0, total - feitas), total, pctFeitas: pct(feitas), pctPares: pct(pares) }
}

/**
 * ⭐⭐ v4 R100/R102 — a RÁDIO-LISTA do sem-palpite: até 2 quase-palpites (valor + Δ) e as DUAS portas
 * como as últimas opções da MESMA lista. Nada abre sozinho — a porta só abre no clique.
 */
export const QUASE_NA_LISTA = 2
export interface OpcaoDaLista { chave: string; texto: string; valor: number | null; delta: number | null; porta: boolean; acao: 'CONTA' | 'BUSCA' | 'CATEGORIA' }
export function opcoesDoSemPalpite(sentido: 'SAIDA' | 'ENTRADA', quase: readonly { contaId: string; texto: string; valor: number; diferenca: number }[]): OpcaoDaLista[] {
  const pagar = sentido === 'SAIDA'
  return [
    ...quase.slice(0, QUASE_NA_LISTA).map((q) => ({ chave: q.contaId, texto: q.texto, valor: q.valor, delta: Math.abs(q.diferenca) > 0.01 ? q.diferenca : null, porta: false, acao: 'CONTA' as const })),
    { chave: 'outra-conta', texto: pagar ? 'outra conta a pagar…' : 'outra conta a receber…', valor: null, delta: null, porta: true, acao: 'BUSCA' },
    { chave: 'direta', texto: pagar ? 'despesa direta (categoria)…' : 'receita direta (categoria)…', valor: null, delta: null, porta: true, acao: 'CATEGORIA' },
  ]
}
/** ⭐ v4 R102 — a entrada sem par: 4 opções (a 1ª é a porta das contas a receber, R99); a saída pra conta tua: 3 */
export function opcoesDoDesconhecido(sentido: 'SAIDA' | 'ENTRADA'): string[] {
  const hoje = ['cadastrar a conta…', 'é transferência minha', 'outra resposta…']
  return sentido === 'ENTRADA' ? ['é conta a receber…', ...hoje] : hoje
}
/** "Δ −13,43" — o chip da diferença (linha − conta) */
export const textoDoDelta = (d: number) => `Δ ${d < 0 ? '−' : '+'}${fmt(Math.abs(d))}`

/**
 * ⭐⭐⭐ R174 ② (11/12, lei `docs/mesa-emenda-referencia-v4.html`) — A LINHA NÃO FOGE DE BAIXO DOS DEDOS.
 *
 * ⛔ Antes: a linha resolvida SAÍA da lista (`sairDaTela`), a faixa "FEITA" aparecia no TOPO e a recarga em
 * fundo podia reordenar — o dono, embaixo, perdia o lugar a cada categoria ("nenhum sistema gigante faz isso").
 * ⭐ Agora a ordem na tela é ESTÁVEL: a recarga em fundo nunca reordena; quem resolveu fica NO LUGAR (FEITA);
 * linha nova entra no FIM. Reordenar só em load novo ou troca de filtro pelo dono (`anterior = null`).
 */
export function ordemQueNaoFoge(e: { anterior: readonly string[] | null; vivas: readonly string[]; feitas: ReadonlySet<string> }): string[] {
  if (!e.anterior) return [...e.vivas]
  const vivas = new Set(e.vivas)
  const fica = e.anterior.filter((id) => vivas.has(id) || e.feitas.has(id))
  const ja = new Set(fica)
  return [...fica, ...e.vivas.filter((id) => !ja.has(id))]
}

/**
 * ⭐⭐ R174 ⑤ — a esteira: a próxima PENDENTE abaixo de `de` (FEITA não conta). `circular` volta à primeira
 * pendente do topo quando acaba (o J e o "próxima ↓"); sem ele, para na última (o ↓). −1 = nenhuma pendente.
 */
export function proximaPendente(itens: readonly { feita: boolean }[], de: number, sentido: 1 | -1 = 1, circular = true): number {
  const n = itens.length
  for (let k = 1; k <= n; k++) {
    const i = de + k * sentido
    if (!circular && (i < 0 || i >= n)) return -1
    const j = ((i % n) + n) % n
    if (!itens[j].feita) return j
  }
  return -1
}


/**
 * ⭐⭐⭐ R175 (12/12, lei `docs/mesa-emenda-referencia-v4.html`) — A FEITA SAI DE CENA SOZINHA.
 *
 * ⛔ Antes (v2): a linha FEITA ficava NO LUGAR pra sempre — "já fez a conciliação delas, a gente tem outra tela só
 * pra isso. O que elas vão ficar fazendo aí?" (pente do dono, 12/12 00:31). FEITA não é morada, é despedida.
 * ⭐ Agora: ~5s no lugar (ler o que aconteceu · desfazer à mão), depois COLAPSA suave (altura → 0 + opacity/transform,
 * R158; reduced-motion = instantâneo). Mouse em cima OU foco do teclado SEGURA (o prazo pausa, saiu → retoma).
 * J despede na hora. Só a FEITA-COMPLETA arma o relógio — o estado intermediário fica (ainda tem trabalho nele).
 *
 * O relógio é PURO (o `agora` vem de fora): cada feita tem o que RESTA do prazo e, quando corre, DESDE quando.
 */
export const PRAZO_DA_FEITA_MS = 5_000
export const COLAPSO_DA_FEITA_MS = 320
export type MaoNaFeita = 'mouse' | 'foco'
export type RelogioDaFeita = { restante: number; desde: number | null; maos: readonly MaoNaFeita[] }
export type RelogioDasFeitas = ReadonlyMap<string, RelogioDaFeita>

/** arma (ou rearma) o prazo das feitas COMPLETAS — corre a partir de `agora` */
export function armarFeitas(m: RelogioDasFeitas, ids: readonly string[], agora: number, prazo = PRAZO_DA_FEITA_MS): RelogioDasFeitas {
  const n = new Map(m)
  for (const id of ids) n.set(id, { restante: prazo, desde: agora, maos: [] })
  return n
}

/** mouse/foco ENTROU: o prazo para (guarda o que resta) */
export function segurarFeita(m: RelogioDasFeitas, id: string, mao: MaoNaFeita, agora: number): RelogioDasFeitas {
  const r = m.get(id)
  if (!r || r.maos.includes(mao)) return m
  const restante = r.desde == null ? r.restante : Math.max(0, r.restante - (agora - r.desde))
  return new Map(m).set(id, { restante, desde: null, maos: [...r.maos, mao] })
}

/** mouse/foco SAIU: sem nenhuma mão, o prazo volta a correr do que restava */
export function soltarFeita(m: RelogioDasFeitas, id: string, mao: MaoNaFeita, agora: number): RelogioDasFeitas {
  const r = m.get(id)
  if (!r || !r.maos.includes(mao)) return m
  const maos = r.maos.filter((x) => x !== mao)
  return new Map(m).set(id, { restante: r.restante, desde: maos.length ? null : agora, maos })
}

/** as feitas cujo prazo venceu (as seguradas nunca vencem) */
export function feitasVencidas(m: RelogioDasFeitas, agora: number): string[] {
  return [...m].filter(([, r]) => r.desde != null && agora - r.desde >= r.restante).map(([id]) => id)
}

/** quanto falta pro próximo vencimento (o único setTimeout da mesa); null = nada correndo */
export function proximoVencimento(m: RelogioDasFeitas, agora: number): number | null {
  const faltas = [...m.values()].filter((r) => r.desde != null).map((r) => Math.max(0, r.restante - (agora - r.desde!)))
  return faltas.length ? Math.min(...faltas) : null
}

/** reduced-motion = a despedida é instantânea (animação que ignora a preferência é acessibilidade quebrada) */
export const duracaoDoColapso = (reduzirMovimento: boolean) => (reduzirMovimento ? 0 : COLAPSO_DA_FEITA_MS)

/**
 * ⭐⭐ R175 ① — o que a tela DESENHA depois da despedida: a ordem é a MESMA (`ordemQueNaoFoge`), só sem as que já
 * foram. ⚠️ A que foi CONTINUA na ordem guardada (por isso o U a devolve no MESMO lugar) — some só do desenho.
 */
export const desenhoSemAsQueForam = (ids: readonly string[], foram: ReadonlySet<string>) => ids.filter((id) => !foram.has(id))

/**
 * ⭐ R175 — a linha ativa segue sendo a MESMA linha quando o buraco fecha: o índice desce o tanto de linhas que
 * saíram ACIMA dela. (A ativa que saiu cai na que tomou o lugar dela.)
 */
export function ativaDepoisDoColapso(ids: readonly string[], ativa: number, saem: ReadonlySet<string>): number {
  const acima = ids.slice(0, Math.max(0, ativa)).filter((id) => saem.has(id)).length
  const resto = ids.length - [...saem].filter((id) => ids.includes(id)).length
  return Math.max(0, Math.min(ativa - acima, resto - 1))
}
