// ESTOQUE FASE 3 passo 2 — BAIXA_VENDA. A venda baixa o estoque: produto que MONTA na
// venda (PRODUTO_FINAL) EXPLODE nos componentes recursivamente; intermediário produzido em
// lote (beef, porção) baixa o PACK; matéria-prima/revenda baixa direto. Idempotente por dia
// (reprocessar estorna as baixas anteriores e refaz — movimento é imutável). Só stock_.

import { gravarVendaDoPdv, centavosPorMeioDaSuit, fonteDoMaterializado, type FonteDoPdv } from '@/lib/vendas/venda-do-pdv'
import type { PrismaClient } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { explodirReceita } from '@/lib/stock/explodir-receita'
import { parseSuitable } from './parse-suitable'
import { lerComQuarentena } from './quarentena-venda'
import { registrarArquivoDoImport } from './registrar-arquivo'
import { medirSanidade, SanidadeNaoConfirmadaError } from './medir-sanidade'
import type { ResultadoDaSanidade } from './sanidade-do-import'
import { criarMovimento, estornarMovimento } from '../movement'
import { recomputeSaldoCache } from '../saldo'
import { resolvedorDeGrafia, mapaQueDecide } from './grafia-canonica'
import { custoDaBaixa, estadoParaBaixa, valorPrevistoDaBaixa } from './custo-da-baixa'
import { BaixaComItemBarradoError, semOsPendentes, type ItemBarrado } from './itens-pendentes-da-baixa'
import { MovementInvalidError } from '../movement'
import { ORIGEM_BAIXA_DO_FECHAMENTO } from './baixou-na-hora'
import { contadosDesdeODia } from './trava-da-contagem'

const round2 = (n: number) => Math.round((n + 1e-9) * 100) / 100
/**
 * ⭐⭐ A QUANTIDADE ANDA EM 6 CASAS (29/09/2026), o dinheiro continua em 2.
 *
 * ⛔ **Este era o SEGUNDO motor com o mesmo defeito** (REGRA 4 — achar todas as cópias): a
 * explosão da ficha somava com `round2`, então componente dosado em décimo de grama
 * (fermento 0,0003 KG) virava **0,00** na baixa de uma unidade — e movimento com quantidade
 * zero o ledger RECUSA. A venda simplesmente não baixaria aquele componente.
 *
 * ⚠️ Só a QUANTIDADE muda de degrau; `custoTotal` segue em 2 casas, porque dinheiro tem 2
 * casas e o CHECK do ledger tolera ±0,01 por linha.
 */
const round6 = (n: number) => Math.round((n + 1e-9) * 1_000_000) / 1_000_000
const TIPO_BAIXA = 'BAIXA_VENDA'

// ⭐ EXPORTADOS (27/08) pro hub do cardápio calcular o custo do produto pela MESMA explosão
// que a venda usa pra BAIXAR. Se o cardápio tivesse fórmula própria, o custo da tela e o
// custo que sai do estoque divergiriam no 1º caso de borda — a doença dos 7 detectores de
// par. Nenhuma linha de lógica mudou aqui: só a visibilidade.
import { semearSecoesDeNovos } from '@/lib/stock/cardapio/secoes-db'
import { mensagemSegura } from '@/lib/security/erro-seguro'

/**
 * ⚠️ ESTE CTX **É** O `GrafoDeFichas` da porta única (02/10/2026) — os dois primeiros campos
 * têm a forma que `explodirReceita` pede, de propósito. Montar um grafo "parecido" aqui seria
 * a segunda representação da mesma receita, e as duas divergiriam no 1º campo novo.
 */
export interface Ctx {
  componentesByFicha: Map<string, { itemId: string; qtdPlanejada: number }[]>
  fichaByItemProduzido: Map<string, { id: string; tipoProduto: string; itemProduzidoId: string }>
  fichaById: Map<string, { id: string; tipoProduto: string; itemProduzidoId: string }>
  nomeItem: Map<string, string>
}

/**
 * ⭐⭐⭐ CONTAGEM FIXA DE CONSULTAS — 4, qualquer que seja o tamanho do cardápio (21/10/2026).
 *
 * ⛔ **Ele fazia 2 consultas POR FICHA** (`findFirst` da versão atual + `findMany` dos
 * componentes dela). Medido em prod: **196 fichas ativas → 394 consultas em 258 ms**, e isso
 * roda em TODA baixa de venda, em todo plano de complementos, no hub do Cardápio, na tela da
 * margem e no montador. ⚠️ Ele **não** cresce com os dias (o N+1 da lista morreu em 20/10) —
 * **cresce com o CARDÁPIO**, que é o que mais cresce neste módulo.
 *
 * ⭐ A régua é a de 28/09: **o que o N+1 custa é round-trip, e round-trip se CONTA** — por isso
 * o guard mede CONTAGEM (`montar-ctx-em-lote.integration.test.ts`), nunca milissegundo: teste em
 * ms passa ou falha pela máquina de quem roda.
 *
 * ⚠️ **A ORDEM foi MEDIDA antes de trocar, não suposta:** o lote devolve os componentes de
 * **196 de 196 fichas idênticos byte a byte** ao laço — então nenhum consumidor muda, nem na
 * ordem em que o `acc` da explosão é preenchido (que é o que serializa o plano).
 *
 * ⚠️ `versaoId: { in: ... }` em vez de um `OR` de 196 pares `(fichaId, versao)`: o IN usa índice
 * e não gera SQL gigante — o par exato é filtrado em memória, onde é de graça.
 *
 * ⚠️ **Nenhuma linha de LÓGICA mudou.** Ficha sem versão atual continua com `[]` (era o
 * `v ? … : []`) e, havendo duas versões com o mesmo número, **a primeira ganha** — o mesmo que
 * o `findFirst` que isto substitui fazia.
 */
export async function montarCtx(companyId: string, db: PrismaClient): Promise<Ctx> {
  const fichas = await db.stockFicha.findMany({ where: { companyId, ativo: true }, select: { id: true, tipoProduto: true, itemProduzidoId: true, versaoAtual: true } })
  const componentesByFicha = new Map<string, { itemId: string; qtdPlanejada: number }[]>()
  // ⚠️ pré-inserido na ordem de `fichas` — é o que mantém a ordem das CHAVES do Map igual à do laço
  for (const f of fichas) componentesByFicha.set(f.id, [])

  if (fichas.length) {
    const versaoAtualDaFicha = new Map(fichas.map((f) => [f.id, f.versaoAtual]))
    const versoes = await db.stockFichaVersao.findMany({
      where: { companyId, fichaId: { in: fichas.map((f) => f.id) } },
      select: { id: true, fichaId: true, versao: true },
    })
    const versaoIdDaFicha = new Map<string, string>()
    for (const v of versoes) {
      if (v.versao !== versaoAtualDaFicha.get(v.fichaId)) continue
      if (!versaoIdDaFicha.has(v.fichaId)) versaoIdDaFicha.set(v.fichaId, v.id)
    }
    if (versaoIdDaFicha.size) {
      const fichaDaVersao = new Map([...versaoIdDaFicha].map(([fichaId, versaoId]) => [versaoId, fichaId]))
      const comps = await db.stockFichaComponente.findMany({
        where: { companyId, versaoId: { in: [...versaoIdDaFicha.values()] } },
        select: { versaoId: true, itemId: true, qtdPlanejada: true },
      })
      for (const c of comps) {
        const fichaId = fichaDaVersao.get(c.versaoId)
        if (!fichaId) continue
        // ⚠️ a forma do objeto é a MESMA do `select` antigo (itemId, qtdPlanejada, nessa ordem):
        // o plano serializado é comparado byte a byte, e chave a mais mudaria o byte.
        componentesByFicha.get(fichaId)!.push({ itemId: c.itemId, qtdPlanejada: c.qtdPlanejada })
      }
    }
  }

  const itens = await db.stockItem.findMany({ where: { companyId }, select: { id: true, nome: true } })
  return {
    componentesByFicha,
    fichaByItemProduzido: new Map(fichas.map((f) => [f.itemProduzidoId, { id: f.id, tipoProduto: f.tipoProduto, itemProduzidoId: f.itemProduzidoId }])),
    fichaById: new Map(fichas.map((f) => [f.id, { id: f.id, tipoProduto: f.tipoProduto, itemProduzidoId: f.itemProduzidoId }])),
    nomeItem: new Map(itens.map((i) => [i.id, i.nome])),
  }
}

/**
 * ⭐ CASCA FINA SOBRE A PORTA ÚNICA (`explodirReceita`, 02/10/2026).
 *
 * ⛔ **A recursão e a régua ESTOCADO×ATRAVESSA saíram daqui** — a decisão *"desce ou para?"*
 * tem um dono só agora. Esta função existe porque os chamadores (plano de venda, baixa de
 * complemento, custo do cardápio) acumulam **várias** explosões no mesmo `acc`, uma por linha
 * do PDV; a porta responde por UMA.
 *
 * ⚠️ **O `acc` fica EXATO** — quem arredonda é a borda de gravação (o `round6` já existe em
 * `montarPlanoDeLinhas`). Somar arredondado a cada linha é o arredondamento composto que o
 * dono proibiu: 500 linhas de 0,0003 KG perdiam dose de verdade.
 *
 * ⭐ `rastro` (opcional) colhe as FICHAS que a explosão atravessou. É o que permite o juiz
 * M1 perguntar *"a receita mudou depois desta baixa?"* sobre as fichas CERTAS — sem ele, a
 * pergunta viraria *"alguma ficha da empresa mudou?"*, e qualquer edição de receita daria
 * perdão geral à divergência de todos os dias.
 *
 * ⚠️ O parâmetro `depth` que existia aqui MORREU: o teto de profundidade (e o aviso de ciclo)
 * é da porta agora. Nenhum chamador o passava — conferido antes de trocar.
 */
export function explodir(alvo: { tipo: 'REVENDA'; itemId: string } | { tipo: 'FICHA'; fichaId: string }, qtd: number, ctx: Ctx, acc: Map<string, number>, rastro?: Set<string>): void {
  const r = explodirReceita(
    alvo.tipo === 'REVENDA' ? { itemId: alvo.itemId } : { fichaId: alvo.fichaId },
    qtd,
    ctx,
    'VENDA',
  )
  for (const c of r.consumos) {
    acc.set(c.itemId, (acc.get(c.itemId) ?? 0) + c.qtd)
    if (rastro) for (const f of c.viaFichas) rastro.add(f)
  }
}

export interface ProdutoBaixa { nome: string; quantidade: number; alvoTipo: 'FICHA' | 'REVENDA'; alvoNome: string; /** ⭐ 08/11 — a ficha que decidiu, e a grafia irmã por onde veio (null = grafia exata) */ fichaId?: string | null; viaGrafia?: string | null; baixa: { itemId: string; nome: string; qtd: number; custoMedio: number | null }[] }
export interface PlanoVenda {
  data: string
  produtos: ProdutoBaixa[]
  pendentes: { nome: string; quantidade: number }[]
  /**
   * ⛔ 08/11 — GRAFIAS EM CONFLITO: o nome cru não tem linha no mapa e as irmãs do mesmo
   * canônico apontam pra destinos DIFERENTES. Não baixa (continua também em `pendentes`, pra
   * nenhum contador perder a linha) e a tela mostra as candidatas pra o dono escolher.
   */
  conflitos: { nome: string; quantidade: number; candidatas: string[] }[]
  fora: { nome: string; quantidade: number }[] // mapeado, mas o dono NÃO marcou pra este processamento
  /** ⭐ decisão do dono: não controla estoque. Não baixa e NÃO é pendente (14/09) */
  ignorados: { nome: string; quantidade: number }[]
  agregada: { itemId: string; nome: string; qtd: number; custoMedio: number | null; valor: number | null }[]
  totalUnidades: number
  totalMapeados: number
  totalPendentes: number
  /**
   * ⭐ As FICHAS que a explosão atravessou neste plano (o rastro da porta única).
   * O juiz M1 usa pra perguntar *"a receita mudou depois desta baixa?"* sobre as fichas
   * CERTAS — ver `lib/stock/vendas/juiz-da-baixa.ts`.
   */
  fichasUsadas: string[]
  /** ⭐ o que perguntar antes de baixar (N× a média) — o plano CARREGA a pergunta */
  sanidade: ResultadoDaSanidade
}

export interface LinhaVenda { produto: string; quantidade: number; valorTotal: number }

/** DRY-RUN a partir de LINHAS (parseadas ou do banco). incluir = nomes marcados pelo dono
 *  (null = todos os mapeados). Mapeado não-marcado → "fora" (não baixa, não é pendente). */
export async function montarPlanoDeLinhas(companyId: string, data: string, linhas: LinhaVenda[], incluir: string[] | null, db: PrismaClient = defaultPrisma): Promise<PlanoVenda> {
  /**
   * ⭐⭐ O PREVIEW LÊ O MESMO ESTADO QUE A GRAVAÇÃO (19/10/2026).
   *
   * ⛔ Antes o `valor` do plano saía de `qtd × custoMedioArredondado` enquanto a gravação
   * usava precisão cheia (desde 19/09) — uma deriva de centavos entre o que o modal promete
   * e o que o ledger escreve. *Preview e confirm discordando* é a doença mais cara deste
   * módulo. ⚠️ O `custoMedio` exibido segue arredondado: é LEITURA, e é o número da Posição.
   */
  const [mapa, ctx, estado, sanidade, ignoradosDb] = await Promise.all([
    db.stockVendaProdutoMap.findMany({ where: { companyId }, select: { nomeSuitable: true, alvoTipo: true, fichaId: true, itemId: true } }),
    montarCtx(companyId, db),
    estadoParaBaixa(db, companyId),
    medirSanidade(companyId, linhas.map((l) => ({ produto: l.produto, quantidade: l.quantidade })), db, data),
    db.stockVendaIgnorado.findMany({ where: { companyId }, select: { nomeSuitable: true } }),
  ])
  /**
   * ⭐⭐ 19/11 — O IGNORADO DO PRODUTO MORA EM `stock_venda_ignorado` (é lá que `upsertVendaMap` grava o
   * IGNORAR: apaga o mapa e marca o nome). ⛔ O plano só lia o mapa — o nome ignorado voltava como
   * PENDENTE, e a guarda diária seguia acusando "sem vínculo" o que o dono já tinha decidido. Agora a
   * decisão vale aqui também: ignorado não baixa, não é pendente, aparece nomeado em `ignorados`.
   */
  const ignoradoPeloDono = new Set(ignoradosDb.map((i) => i.nomeSuitable))
  const custoDeLeitura = (itemId: string) => estado.porItem.get(itemId)?.custoMedio ?? null
  /**
   * ⭐⭐ 08/11 — A GRAFIA CANÔNICA CHEGA AOS PRODUTOS. O lookup era `mapaPorNome.get(l.produto)`,
   * string EXATA: `Xis Completo` (o PDV às vezes manda assim) não casava com o `XIS COMPLETO`
   * mapeado, virava pendente e NÃO BAIXAVA — 28 un em 15 dias, medido. A régua é a MESMA dos
   * complementos (`canonicoDaGrafia`), e o conflito de destino nunca se resolve sozinho.
   */
  const resolver = resolvedorDeGrafia(mapa)
  const conflitos: { nome: string; quantidade: number; candidatas: string[] }[] = []
  const incluirSet = incluir ? new Set(incluir) : null
  const nomeAlvo = (m: { alvoTipo: string; fichaId: string | null; itemId: string | null }) =>
    m.alvoTipo === 'FICHA' ? ctx.nomeItem.get(ctx.fichaById.get(m.fichaId ?? '')?.itemProduzidoId ?? '') ?? '(ficha)' : ctx.nomeItem.get(m.itemId ?? '') ?? '(item)'

  const produtos: ProdutoBaixa[] = []
  const pendentes: { nome: string; quantidade: number }[] = []
  const fora: { nome: string; quantidade: number }[] = []
  /** ⭐ decisão do dono: este nome não controla estoque (14/09). NOMEADO, nunca só contado. */
  const ignorados: { nome: string; quantidade: number }[] = []
  const agregada = new Map<string, number>()
  /** ⭐ o rastro da porta: por quais fichas a explosão passou (o juiz M1 lê isto) */
  const fichasUsadas = new Set<string>()

  for (const l of linhas) {
    if (ignoradoPeloDono.has(l.produto)) { ignorados.push({ nome: l.produto, quantidade: l.quantidade }); continue }
    const r = resolver(l.produto)
    const m = mapaQueDecide(r)
    if (!m) {
      pendentes.push({ nome: l.produto, quantidade: l.quantidade })
      if (r.tipo === 'CONFLITO') conflitos.push({ nome: l.produto, quantidade: l.quantidade, candidatas: r.candidatas.map((c) => c.nomeSuitable) })
      continue
    }
    // ⛔ IGNORAR é DECISÃO, não ausência: não baixa, não volta pra fila, e aparece
    // nomeado no plano — "exclusão escondida é tão ruim quanto exclusão nenhuma" (25/08).
    if (m.alvoTipo === 'IGNORAR') { ignorados.push({ nome: l.produto, quantidade: l.quantidade }); continue }
    if (incluirSet && !incluirSet.has(l.produto)) { fora.push({ nome: l.produto, quantidade: l.quantidade }); continue }
    const acc = new Map<string, number>()
    if (m.alvoTipo === 'FICHA' && m.fichaId) explodir({ tipo: 'FICHA', fichaId: m.fichaId }, l.quantidade, ctx, acc, fichasUsadas)
    else if (m.alvoTipo === 'REVENDA' && m.itemId) explodir({ tipo: 'REVENDA', itemId: m.itemId }, l.quantidade, ctx, acc, fichasUsadas)
    const baixa = [...acc.entries()].map(([itemId, qtd]) => ({ itemId, nome: ctx.nomeItem.get(itemId) ?? '(item)', qtd: round6(qtd), custoMedio: custoDeLeitura(itemId) }))
    for (const [itemId, qtd] of acc) agregada.set(itemId, round6((agregada.get(itemId) ?? 0) + qtd))
    produtos.push({ nome: l.produto, quantidade: l.quantidade, alvoTipo: m.alvoTipo as 'FICHA' | 'REVENDA', alvoNome: nomeAlvo(m), fichaId: m.fichaId, viaGrafia: r.tipo === 'CANONICA' ? r.viaGrafia : null, baixa })
  }

  return {
    data, produtos, pendentes, conflitos, fora, ignorados,
    agregada: [...agregada.entries()].map(([itemId, qtd]) => ({ itemId, nome: ctx.nomeItem.get(itemId) ?? '(item)', qtd: round6(qtd), custoMedio: custoDeLeitura(itemId), valor: valorPrevistoDaBaixa(itemId, round6(qtd), estado) })),
    totalUnidades: linhas.reduce((s, l) => s + l.quantidade, 0),
    totalMapeados: produtos.length,
    totalPendentes: pendentes.length,
    fichasUsadas: [...fichasUsadas],
    sanidade,
  }
}

/** DRY-RUN a partir do HTML do Suitable. */
export async function montarPlanoVenda(companyId: string, data: string, html: string, db: PrismaClient = defaultPrisma, incluir: string[] | null = null): Promise<PlanoVenda> {
  // ⭐ a leitura passa pela porta ÚNICA: guarda o arquivo (falhe ou feche) e a recusa ensina
  const { resultado } = await lerComQuarentena({ companyId, relatorio: 'PRODUTOS', html, data }, parseSuitable, db)
  return montarPlanoDeLinhas(companyId, data, resultado.linhas, incluir, db)
}

export interface ReciboVenda { importId: string; data: string; baixados: number; itensBaixados: number; pendentes: number; valorBaixado: number }

/** EXECUTA a partir do HTML (import novo do dia). */
export async function processarVendas(companyId: string, data: string, html: string, userId: string | undefined, db: PrismaClient = defaultPrisma, incluir: string[] | null = null, confirmouSanidade = false, itensPendentes: string[] = [], nomeArquivo?: string, sobrescreverDiaDaApi = false): Promise<ReciboVenda> {
  // ⛔ ANTES de ler/gravar qualquer coisa: dia que a Suit já entregou não leva XLS por cima calado
  await exigirDiaSemApi(companyId, data, sobrescreverDiaDaApi, db)
  const { resultado } = await lerComQuarentena({ companyId, relatorio: 'PRODUTOS', html, data, userId }, parseSuitable, db)
  const recibo = await gravarVenda(companyId, data, resultado.linhas, incluir, userId, db, confirmouSanidade, itensPendentes, 'XLS')
  if (sobrescreverDiaDaApi) await marcarXlsPorCima(companyId, data, db)
  /**
   * ⭐ O Σ DO ARQUIVO passa a ser GUARDADO (08/10) — era a lacuna que o retrato achou.
   *
   * ⚠️ DEPOIS do `gravarVenda` e fail-soft: o dado que importa já está no ledger, e um
   * problema no registro não pode derrubar um import legítimo. ⛔ E vem do `resultado.linhas`
   * — o que o ARQUIVO trouxe, antes de mapa, `incluir` ou pendente —, que é o único lado
   * capaz de desmentir o gravado mais tarde.
   */
  if (nomeArquivo) {
    await registrarArquivoDoImport({
      companyId, data, relatorio: 'PRODUTOS', nomeArquivo,
      linhasArquivo: resultado.linhas.length,
      somaQuantidade: resultado.linhas.reduce((t, l) => t + l.quantidade, 0),
      somaValor: Math.round(resultado.linhas.reduce((t, l) => t + l.valorTotal, 0) * 100) / 100,
      userId,
    }, db)
  }
  return recibo
}

type Tx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0]

/** ⭐ AS LINHAS DO DIA têm UM escritor (10/11): o `gravarVenda` e o dia da API que espera o
 *  dono passam pelo mesmo lugar — `mapeadoNoImport` é o MESMO critério nos dois.
 *
 *  ⭐⭐ (25/11) `mapeadoNoImport` é o REGISTRO DO EVENTO: "esta linha BAIXOU de fato" — estava no
 *  plano executado e a explosão tinha o que tirar. ⛔ Era "a grafia exata tem linha no mapa", que
 *  não via a irmã canônica e não é o que aconteceu. Quem lê o evento: `baixou-na-hora.ts`. */
async function gravarLinhasDoImport(tx: Tx | PrismaClient, companyId: string, importId: string, dataDate: Date, linhas: LinhaVenda[], baixaram: ReadonlySet<string>): Promise<void> {
  await tx.stockVendaLinha.deleteMany({ where: { companyId, importId } })
  await tx.stockVendaLinha.createMany({ data: linhas.map((l) => ({ companyId, importId, data: dataDate, nomeSuitable: l.produto, quantidade: l.quantidade, valorTotal: l.valorTotal, mapeadoNoImport: baixaram.has(l.produto) })) })
}

/** os nomes que o plano BAIXA de fato (destino + explosão com quantidade, fora os itens deixados pendentes) */
export const nomesQueBaixam = (plano: PlanoVenda, itensPendentes: readonly string[] = []): Set<string> => {
  const fora = new Set(itensPendentes)
  return new Set(plano.produtos.filter((p) => p.baixa.some((b) => b.qtd > 0 && !fora.has(b.itemId))).map((p) => p.nome))
}

/** "SuitAPI · pedidos de D" — o nome do "arquivo" do dia que entrou pela API (StockVendaArquivo) */
export const nomeArquivoDaApi = (data: string) => `SuitAPI · pedidos de ${data}`

function registrarSomaDaApi(companyId: string, data: string, linhas: LinhaVenda[], db: PrismaClient) {
  return registrarArquivoDoImport({
    companyId, data, relatorio: 'PRODUTOS', nomeArquivo: nomeArquivoDaApi(data),
    linhasArquivo: linhas.length,
    somaQuantidade: linhas.reduce((t, l) => t + l.quantidade, 0),
    somaValor: Math.round(linhas.reduce((t, l) => t + l.valorTotal, 0) * 100) / 100,
    userId: undefined,
  }, db)
}

/**
 * ⭐ O DIA QUE ENTRA PELA SUITAPI (10/11/2026) — a MESMA esteira do XLS, sem o HTML.
 * Mesmo `gravarVenda` (plano → sanidade → baixa → linhas), com o que o dono escolheria por
 * padrão: `incluir = null` (todos os mapeados) e NENHUMA pergunta respondida por ele —
 * ⛔ `itensPendentes = []` é FIXO e `confirmouSanidade` é false por padrão: a máquina nunca responde
 * pelo dono. Se a esteira perguntar, a exceção sobe e quem chama deixa o dia esperando ele.
 * (16/11) O único `true` vem da resposta DELE na tela (`responderDiaParado`).
 */
export async function processarLinhasDaApi(companyId: string, data: string, linhas: LinhaVenda[], db: PrismaClient = defaultPrisma, confirmouSanidade = false): Promise<ReciboVenda> {
  // ⛔ `confirmouSanidade` só chega true pela RESPOSTA do dono (lib/suit/dia-parado.ts) — o laço sempre passa false
  const recibo = await gravarVenda(companyId, data, linhas, null, undefined, db, confirmouSanidade, [], 'API')
  await registrarSomaDaApi(companyId, data, linhas, db)
  return recibo
}

/**
 * ⛔⛔ (16/11) NÃO EXISTE MAIS "gravar o dia da API SEM baixa". Até 15/11 o dia em que a esteira
 * perguntava (sanidade / item barrado) era gravado PELA METADE — import e linhas sim, baixa não — e
 * o 15/11 ficou assim: 114 produtos, R$ 5.701 de custo sem baixar, contagem feita em cima. Agora o
 * dia fica INTEIRO retido (`materializarDia` → `AGUARDANDO_DONO` sem import) até o dono responder
 * (`lib/suit/dia-parado.ts`). A porta foi removida pra que o meio-estado seja impossível, não raro.
 */

/** ⛔ O XLS NÃO PASSA POR CIMA DO DIA DA API sem o dono dizer (10/11/2026). */
export class DiaDaApiError extends Error {
  readonly code = 'DIA_DA_API'
  constructor(readonly data: string) {
    super(`As vendas de ${data.split('-').reverse().join('/')} já entraram sozinhas pela Suit. Subir o arquivo por cima troca o dia inteiro pelo do arquivo — confirme se é isso mesmo.`)
    this.name = 'DiaDaApiError'
  }
}

/** a guarda anti-duplicata: dia já entregue pela API recusa o XLS sem confirmação explícita */
export async function exigirDiaSemApi(companyId: string, data: string, sobrescrever: boolean, db: PrismaClient = defaultPrisma): Promise<void> {
  const m = await db.suitDiaMaterializado.findUnique({ where: { companyId_dia: { companyId, dia: data } }, select: { id: true, status: true } })
  if (!m || m.status === 'XLS_POR_CIMA') return
  if (!sobrescrever) throw new DiaDaApiError(data)
}

/** ⚠️ só DEPOIS que o XLS entrou de fato — se ele falhar, o dia segue sendo da API */
async function marcarXlsPorCima(companyId: string, data: string, db: PrismaClient): Promise<void> {
  await db.suitDiaMaterializado.updateMany({ where: { companyId, dia: data, NOT: { status: 'XLS_POR_CIMA' } }, data: { status: 'XLS_POR_CIMA', motivo: 'o dono subiu o arquivo por cima do dia da Suit', atualizadoEm: new Date() } })
}

/**
 * ⭐⭐ A BLINDAGEM DO REPROCESSO (27/11/2026) — reprocessar um dia já fechado NÃO desfaz o que veio depois.
 *
 * ⛔ O CASO (auditoria 26/11): reprocessar 24/11 estornava TODA BAIXA_VENDA do recibo — inclusive o
 * ACERTO da ficha tardia (93 caixas do PROMOO, datado de 25/11) — e rebaixava o PROMOO inteiro com a
 * ficha de hoje: o queijo e a bolinha que a contagem de 25/11 já tinha fixado saíam de novo.
 *
 * ⭐ A REGRA:
 *   · só se estorna o que nasceu DO PRÓPRIO FECHAMENTO (`ORIGEM_BAIXA_DO_FECHAMENTO`); o acerto fica de pé;
 *   · o produto que já tem ACERTO não é rebaixado — o acerto É a baixa dele (com a trava aplicada);
 *   · ⛔ TRAVA DA CONTAGEM (a mesma da ficha tardia, `trava-da-contagem.ts`): item contado desde o início
 *     do dia não é estornado NEM rebaixado — a baixa original fica, a contagem já fixou a verdade.
 */
async function blindagemDoReprocesso(db: Tx | PrismaClient, companyId: string, importId: string): Promise<{ acertados: Set<string> }> {
  const acertos = await db.stockAcertoFichaTardia.findMany({ where: { companyId, importId }, select: { nomeSuitable: true } })
  return { acertados: new Set(acertos.map((a) => a.nomeSuitable)) }
}

/** as BAIXA_VENDA ATIVAS (sem estorno) nascidas do fechamento deste recibo — o acerto não entra */
async function baixasAtivasDoFechamento(db: Tx | PrismaClient, companyId: string, importId: string): Promise<{ id: string; itemId: string }[]> {
  const baixas = await db.stockMovement.findMany({ where: { companyId, receiptId: importId, tipo: TIPO_BAIXA, origem: ORIGEM_BAIXA_DO_FECHAMENTO }, select: { id: true, itemId: true } })
  if (!baixas.length) return []
  const estornados = new Set((await db.stockMovement.findMany({ where: { companyId, tipo: 'ESTORNO', estornoDeId: { in: baixas.map((b) => b.id) } }, select: { estornoDeId: true } })).map((e) => e.estornoDeId))
  return baixas.filter((b) => !estornados.has(b.id))
}

/** DRY-RUN do reprocesso: o que vai acontecer se refizer um dia já importado (com o mapa
 *  ATUAL) + quantas baixas ativas serão estornadas. Não grava. */
export async function montarPlanoReprocesso(companyId: string, data: string, db: PrismaClient = defaultPrisma): Promise<{ plano: PlanoVenda; estornaItens: number } | null> {
  const dataDate = new Date(`${data}T12:00:00`)
  const imp = await db.stockVendaImport.findUnique({ where: { companyId_data: { companyId, data: dataDate } }, select: { id: true } })
  if (!imp) return null
  const linhas = await db.stockVendaLinha.findMany({ where: { companyId, importId: imp.id }, select: { nomeSuitable: true, quantidade: true, valorTotal: true } })
  const blindagem = await blindagemDoReprocesso(db, companyId, imp.id)
  const plano = await montarPlanoDeLinhas(companyId, data, linhas.filter((l) => !blindagem.acertados.has(l.nomeSuitable)).map((l) => ({ produto: l.nomeSuitable, quantidade: l.quantidade, valorTotal: l.valorTotal })), null, db)
  const ativas = await baixasAtivasDoFechamento(db, companyId, imp.id)
  const travados = await contadosDesdeODia(db, companyId, data, [...new Set([...ativas.map((b) => b.itemId), ...plano.agregada.map((a) => a.itemId)])])
  return { plano, estornaItens: ativas.filter((b) => !travados.has(b.itemId)).length }
}

/** REPROCESSA um dia já importado a partir das linhas GRAVADAS (sem re-upload) — quando o
 *  dono mapeia mais fichas depois. incluir = null → todos os mapeados atuais. Idempotente. */
export async function reprocessarDia(companyId: string, data: string, userId: string | undefined, db: PrismaClient = defaultPrisma, confirmouSanidade = false, itensPendentes: string[] = []): Promise<ReciboVenda> {
  const dataDate = new Date(`${data}T12:00:00`)
  const imp = await db.stockVendaImport.findUnique({ where: { companyId_data: { companyId, data: dataDate } }, select: { id: true } })
  if (!imp) throw new Error('Não há import desse dia pra reprocessar.')
  const linhas = await db.stockVendaLinha.findMany({ where: { companyId, importId: imp.id }, select: { nomeSuitable: true, quantidade: true, valorTotal: true } })
  return gravarVenda(companyId, data, linhas.map((l) => ({ produto: l.nomeSuitable, quantidade: l.quantidade, valorTotal: l.valorTotal })), null, userId, db, confirmouSanidade, itensPendentes)
}

/** quem entregou o dia, pelo REGISTRO: dia materializado pela Suit (e não sobrescrito por XLS) = API */
async function fonteRegistradaDoDia(db: PrismaClient, companyId: string, data: string): Promise<FonteDoPdv> {
  const m = await db.suitDiaMaterializado.findUnique({ where: { companyId_dia: { companyId, dia: data } }, select: { status: true } })
  return fonteDoMaterializado(m?.status)
}

/** EXECUTA: cria/atualiza o import do dia (idempotente), estorna baixas anteriores e refaz,
 *  grava BAIXA_VENDA no ledger + as linhas (pra pendentes/reprocessar). */
async function gravarVenda(companyId: string, data: string, linhas: LinhaVenda[], incluir: string[] | null, userId: string | undefined, db: PrismaClient = defaultPrisma, confirmouSanidade = false, itensPendentes: string[] = [], fonte?: FonteDoPdv): Promise<ReciboVenda> {
  // ⭐ BLINDAGEM DO REPROCESSO: o produto que já tem ACERTO (ficha tardia) não entra no plano — o acerto é a baixa dele
  const jaExiste = await db.stockVendaImport.findUnique({ where: { companyId_data: { companyId, data: new Date(`${data}T12:00:00`) } }, select: { id: true } })
  const { acertados } = jaExiste ? await blindagemDoReprocesso(db, companyId, jaExiste.id) : { acertados: new Set<string>() }
  const plano = await montarPlanoDeLinhas(companyId, data, linhas.filter((l) => !acertados.has(l.produto)), incluir, db)
  // ⛔⛔ ANTES DE ESCREVER: o import de 10/09 baixou 1.499 FANTA UVA porque nada perguntou.
  // Quem recusa é o SERVIDOR (a régua do FREIO da contagem) — aviso que mora na tela some
  // no dia em que a rota for chamada por outro caminho.
  if (plano.sanidade.precisaConfirmar && !confirmouSanidade) throw new SanidadeNaoConfirmadaError(plano.sanidade)
  const dataDate = new Date(`${data}T12:00:00`)
  const totalUnidades = linhas.reduce((s, l) => s + l.quantidade, 0)
  /**
   * ⭐⭐⭐ R142 (08/12) — a dona única: o dia do PDV vira VendaDiaria (origem PDV) DENTRO da mesma
   * transação das linhas. O meio vem da SuitAPI quando é ela que entregou o dia; o XLS não
   * diz o meio → OUTRO (nunca inventa). Reprocesso/lançamento sem `fonte`: quem entregou o dia
   * é o registro do fechamento da Suit (`suit_dia_materializado`), não um palpite.
   */
  const fonteDoDia: FonteDoPdv = fonte ?? await fonteRegistradaDoDia(db, companyId, data)
  const pesosDoMeio = fonteDoDia === 'API' ? await centavosPorMeioDaSuit(db, companyId, data) : null
  const totalCentDoDia = linhas.reduce((s, l) => s + Math.round(l.valorTotal * 100), 0)

  const importId = await db.$transaction(async (tx) => {
    // import do dia (idempotente por data)
    const imp = await tx.stockVendaImport.upsert({
      where: { companyId_data: { companyId, data: dataDate } },
      create: { companyId, data: dataDate, totalLinhas: linhas.length, totalUnidades, status: 'CONFIRMADO', criadoPorId: userId ?? null },
      update: { totalLinhas: linhas.length, totalUnidades, status: 'CONFIRMADO' },
    })
    // REPROCESSO: estorna as BAIXA_VENDA ativas deste import (movimento imutável → estorno)
    // ⛔ BLINDAGEM: só o que nasceu do fechamento (o acerto fica de pé); item contado desde o dia fica como está
    const ativas = await baixasAtivasDoFechamento(tx, companyId, imp.id)
    const travados = jaExiste
      ? await contadosDesdeODia(tx, companyId, data, [...new Set([...ativas.map((b) => b.itemId), ...plano.agregada.map((a) => a.itemId)])])
      : new Map<string, Date>()
    for (const b of ativas) if (!travados.has(b.itemId)) await estornarMovimento(tx, b.id, { criadoPorId: userId ?? null })

    /**
     * ⭐⭐ BAIXA NOVA — **custo em PRECISÃO CHEIA** (19/09).
     *
     * ⛔⛔ Antes: `custoMedioPorItem` devolve o custo **arredondado em 2 casas**, e a baixa
     * multiplicava pela quantidade — o erro **cresce com a quantidade**. Medido em prod:
     * zerar 1.019 ovos a `0,55` deixava **R$ −4,81** de resíduo, e **55 dos 215 itens**
     * estavam nesse estado. Era isso que barrava o lote inteiro do dono.
     *
     * ⭐ *O ledger guarda precisão cheia; quem arredonda é a leitura* — a lição que já
     * mordeu na reunitização do pão (2,3125) e na conclusão de produção. Com o custo cheio,
     * zerar a quantidade zera o valor **por construção**: o resíduo não nasce.
     *
     * ⚠️ E quando a baixa ZERA o item, ela leva o valor que sobrou do histórico junto —
     * dentro do teto do arredondamento (`avaliarResiduo`). Acima do teto continua recusando:
     * ali não é centavo, é dado torto.
     */
    /**
     * ⭐⭐ O CUSTO DA BAIXA TEM UM DONO SÓ (19/10/2026) — `custo-da-baixa.ts`.
     *
     * ⛔ A aritmética (precisão cheia de 19/09 + memória do saldo ≤ 0 de 15/10) **morava
     * aqui** e o `baixa-complemento.ts` — que compartilha o MOTOR de explosão com esta
     * função desde 03/09 — ficou com a versão antiga. Resultado medido em 19/10: a baixa dos
     * complementos de 17/10 **barrada** pelo guarda do estado impossível (calabresa ralada
     * 49 UN → final 0 UN / −R$ 0,12). *Uma régua pra "quanto vale esta baixa", dois leitores.*
     *
     * ⚠️ **DEPOIS dos estornos e DENTRO da transação:** num reprocesso o estado que importa é
     * o de depois de desfazer as baixas antigas. E em **2 consultas pro lote**, nunca uma por
     * item (a doença dos 4.909 ms de 28/09).
     */
    const estado = await estadoParaBaixa(tx, companyId)
    const barrados: ItemBarrado[] = []
    const aBaixar = semOsPendentes(plano.agregada, itensPendentes).filter((a) => !travados.has(a.itemId))
    for (const a of aBaixar) {
      if (a.qtd <= 0) continue
      const { custoUnitario: custo, custoTotal } = custoDaBaixa(a.itemId, a.qtd, estado)
      try {
        await criarMovimento(tx, { companyId, itemId: a.itemId, tipo: TIPO_BAIXA, quantidade: -a.qtd, custoUnitario: custo, custoTotal, receiptId: imp.id, origem: ORIGEM_BAIXA_DO_FECHAMENTO, criadoPorId: userId ?? null, dataMovimento: dataDate })
      } catch (e) {
        /**
         * ⛔ O LOTE NÃO É REFÉM DE UM: em vez de estourar no primeiro barrado, junta TODOS
         * e devolve a recusa com o caminho ("baixa os outros N e deixa estes pendentes").
         * ⚠️ A transação ainda é tudo-ou-nada — o `throw` abaixo a desfaz. O que mudou é
         * que a recusa agora NOMEIA e OFERECE.
         */
        if (e instanceof MovementInvalidError) { barrados.push({ itemId: a.itemId, nome: e.culpado?.nome ?? a.nome, motivo: e.message }); continue }
        throw e
      }
    }
    if (barrados.length) throw new BaixaComItemBarradoError(barrados, aBaixar.filter((x) => x.qtd > 0).length - barrados.length)

    // linhas (todas) pra pendentes/reprocessar — reescreve
    // o travado cuja baixa original ficou de pé conta como "baixou"; o travado sem baixa antiga, não
    const mantidos = new Set(ativas.filter((b) => travados.has(b.itemId)).map((b) => b.itemId))
    const naoBaixaram = [...itensPendentes, ...[...travados.keys()].filter((id) => !mantidos.has(id))]
    await gravarLinhasDoImport(tx, companyId, imp.id, dataDate, linhas, nomesQueBaixam(plano, naoBaixaram))
    await gravarVendaDoPdv(tx, companyId, data, totalCentDoDia, pesosDoMeio)
    return imp.id
  })

  await recomputeSaldoCache(db, companyId)

  // ⭐⭐ PRODUTO NOVO ENTRA COM A SEÇÃO SUGERIDA, MARCADA (08/09) — decisão do dono:
  // *"entra com a seção sugerida pela mesma régua, marcada 'sugerida' até eu confirmar"*.
  //
  // ⛔ DEPOIS do commit e fail-soft, no padrão do recebimento: classificar é um bônus, e
  // um problema aqui não pode derrubar um import de vendas legítimo. ⚠️ E quem já tem
  // seção NÃO é tocado — reavaliar a cada import reabriria a decisão do dono.
  try {
    await semearSecoesDeNovos(companyId, linhas.map((l) => l.produto), db)
  } catch (e) {
    console.warn('[vendas] semear seções falhou (import seguiu):', mensagemSegura(e))
  }

  return {
    importId, data,
    baixados: plano.totalMapeados,
    itensBaixados: plano.agregada.length,
    pendentes: plano.totalPendentes,
    valorBaixado: round2(plano.agregada.reduce((s, a) => s + (a.valor ?? 0), 0)),
  }
}

export interface DiaProcessado { data: string; totalLinhas: number; totalUnidades: number; baixados: number; itensBaixados: number; valorBaixado: number; pendentes: number; status: string }

/** Histórico "Processados" — um dia por linha, com o que baixou e quantos pendentes. */
export async function listProcessados(companyId: string, db: PrismaClient = defaultPrisma): Promise<DiaProcessado[]> {
  const imports = await db.stockVendaImport.findMany({ where: { companyId }, orderBy: { data: 'desc' }, take: 90 })
  const out: DiaProcessado[] = []
  for (const imp of imports) {
    const [movs, linhas, mapa] = await Promise.all([
      db.stockMovement.findMany({ where: { companyId, receiptId: imp.id, tipo: 'BAIXA_VENDA' }, select: { id: true, itemId: true, custoTotal: true } }),
      db.stockVendaLinha.findMany({ where: { companyId, importId: imp.id }, select: { nomeSuitable: true } }),
      db.stockVendaProdutoMap.findMany({ where: { companyId }, select: { nomeSuitable: true, alvoTipo: true, fichaId: true, itemId: true } }),
    ])
    // baixas ATIVAS (sem estorno) — custo total baixado
    const estornos = new Set((await db.stockMovement.findMany({ where: { companyId, tipo: 'ESTORNO', estornoDeId: { in: movs.map((m) => m.id) } }, select: { estornoDeId: true } })).map((e) => e.estornoDeId))
    const ativas = movs.filter((m) => !estornos.has(m.id))
    // ⭐ 08/11 — mapeado = a porta `resolvedorDeGrafia` (grafia exata OU irmã canônica de mesmo destino);
    // a grafia em CONFLITO segue pendente. Antes era a string exata e contradizia a lista da revisão.
    const resolver = resolvedorDeGrafia(mapa)
    const pendentes = new Set(linhas.filter((l) => !mapaQueDecide(resolver(l.nomeSuitable))).map((l) => l.nomeSuitable)).size
    out.push({
      data: imp.data.toISOString().slice(0, 10), totalLinhas: imp.totalLinhas, totalUnidades: imp.totalUnidades,
      baixados: linhas.length - pendentes, itensBaixados: new Set(ativas.map((m) => m.itemId)).size,
      valorBaixado: round2(ativas.reduce((s, m) => s + Math.abs(m.custoTotal), 0)), pendentes, status: imp.status,
    })
  }
  return out
}

/** Pendentes de mapa (linhas de qualquer dia cujo nome ainda não foi mapeado). */
export async function vendasPendentesDeMapa(companyId: string, db: PrismaClient = defaultPrisma) {
  const [linhas, mapa] = await Promise.all([
    db.stockVendaLinha.findMany({ where: { companyId }, orderBy: { data: 'desc' }, select: { nomeSuitable: true, quantidade: true, data: true } }),
    db.stockVendaProdutoMap.findMany({ where: { companyId }, select: { nomeSuitable: true } }),
  ])
  const mapeados = new Set(mapa.map((m) => m.nomeSuitable))
  const agg = new Map<string, { quantidade: number; dias: number; ultima: string }>()
  for (const l of linhas) {
    if (mapeados.has(l.nomeSuitable)) continue
    const cur = agg.get(l.nomeSuitable) ?? { quantidade: 0, dias: 0, ultima: l.data.toISOString() }
    cur.quantidade += l.quantidade; cur.dias += 1
    agg.set(l.nomeSuitable, cur)
  }
  return [...agg.entries()].map(([nome, v]) => ({ nome, ...v })).sort((a, b) => b.quantidade - a.quantidade)
}
