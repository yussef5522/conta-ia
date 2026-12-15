// ESTOQUE FASE 1 item 2 — dados da conferência da NOTA REAL (mesma forma do preview,
// pra a tela ser UMA só). Read-only: mostra itens, mapeamento existente e sugestões.
// Enquanto o CONFIRMAR não liga, NÃO grava. Só LÊ.

import { categoriaPelaRegra, sugestoesPorHistoria, sugestoesDeMeioPorHistoria } from '@/lib/contas-pagar/regra-do-fornecedor'
import { meioPelaRegra } from '@/lib/contas-pagar/meio'
import { catalogoDoCodigo, historicoDeCusto, ultimoCustoConfirmado } from './recebimentos/catalogo-db'
import { provaDaNota, type Embalagem } from './recebimentos/embalagem'
import { avaliarUnidadeDeEntrada, normalizarUnidade } from './unidade-de-entrada'
import type { PrismaClient, Prisma } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { normalizarBusca } from '@/lib/busca-texto'
import { sugerirCategoria, sugerirUnidade, sugerirNome, type CategoriaEstoque, type UnidadeControle } from './sugestoes'
import { combinadoDaNota } from './ponte/combinado'
import { destinosEquipamentoAprendidos } from './equipamento'
import { DESTINO_EQUIPAMENTO, type DestinoDaLinha } from './destino-da-linha'

type Db = PrismaClient | Prisma.TransactionClient

export interface ConfItem {
  nfeItemId: string
  xProd: string
  cProd: string
  ncm: string
  uCom: string
  qCom: number
  vUnCom: number
  vProd: number
  /**
   * ⭐ O CFOP da linha, pro selo "parece bonificação" (04/11). Ele já era gravado
   * (`sefaz/persist-nfe.ts`) e nunca chegava à tela.
   * ⛔ SUGERE, não decide: a cortesia é marcada pelo dono — notas 5910 desta empresa vieram
   * COM boleto (mistas, parte brinde parte venda). Medido em prod, 04/11.
   */
  cfop: string | null
  mapeado: { itemId: string; nome: string; unidadeControle: UnidadeControle; fatorConversao: number } | null
  /** ⭐⭐ O DESTINO DA LINHA — `EQUIPAMENTO` quando o dono já ensinou que este produto é
   *  máquina (item 2 do brief: "BOLEADORA → equipamento, uma vez só").
   *
   *  ⛔ Ausente = ESTOQUE. O destino é FATO GRAVADO (há linha em `stock_supplier_equipamento`
   *  apontando pra este produto), nunca inferido de `mapeado == null` — inferir da ausência
   *  é a doença do `?? 'CAIXA'` que sumiu com o CASPER (20/09). */
  destino?: DestinoDaLinha | null
  sugestao: { nome: string; unidade: UnidadeControle | null; categoria: CategoriaEstoque }
  uTrib: string // unidade de tributação da nota (às vezes já é a de controle: UN/KG)
  /** ⭐ 05/09: a última vez que o dono corrigiu a unidade DESTE (fornecedor, cProd) */
  correcaoAnterior: { unidadeNota: string; unidadeEntrada: string; em: string } | null
  /** ⭐ o que o sistema SUGERE sobre a unidade, com o motivo medido (nunca decide) */
  sugestaoDeUnidade: string | null
  fatorNota: number | null // qTrib/qCom quando uTrib é unidade de controle → o fator vem DA NOTA
  /** ⭐ R179 ① — o CATÁLOGO de embalagens deste (fornecedor, código): alimenta o campo "1 UN = __" */
  catalogo?: Embalagem[]
  /** ⭐ R179 ② — custos por unidade de estoque das últimas entradas do item (mais recente primeiro):
   *  a tela roda `sentinelaDeCusto` AO VIVO com o fator que a pessoa escolher (a mesma função pura) */
  historicoDeCusto?: number[]
  /** ⭐ B — o último custo confirmado fora da banda (a sentinela não pergunta de novo dentro da tolerância dele) */
  custoConfirmado?: number | null
  /** ⭐ R179 ⑦ — o fator que a própria nota declara (qTrib/uTrib); a tela mostra ao lado do lembrado quando divergem */
  provaDaNota?: number | null
  vUnTrib?: number | null
}
export interface ConfView {
  modoTeste: false
  nfeId: string
  fornecedor: { nome: string; cnpj: string; uf: string; jaCadastrado: boolean }
  chave: string
  dataEmissao: string | null
  valorNota: number | null
  temItens: boolean
  itens: ConfItem[]
  /** PONTE 1 — as duplicatas (boletos) da nota, pro bloco "BOLETOS DA NOTA".
   *  Vêm de `stock_nfe_dup` (o dado CRU da NF-e): na hora da conferência as sugestões
   *  ainda não existem — elas nascem no CONFIRMAR. Por isso a seleção é por `nDup`.
   *  `jaEnviada` = essa parcela já virou conta a pagar (idempotência à vista). */
  duplicatas: { nDup: string | null; valor: number; dVenc: string | null; jaEnviada: boolean }[]
  /** houve renegociação? (o combinado ≠ as duplicatas do XML) */
  renegociada: boolean
  motivoRenegociacao: string | null
  /** o que a NOTA diz — referência, nunca editável (dado da SEFAZ) */
  duplicatasXml: { nDup: string | null; valor: number; dVenc: string | null }[]
  /** o fornecedor da nota já existe no FINANCEIRO? (≠ `fornecedor.jaCadastrado`, que é o estoque) */
  fornecedorNoFinanceiro: boolean
  /**
   * ⭐ R184 + R177 ⑥ — o que a porta do pagamento SUGERE (nunca vale sem 1 clique — a tela marca, a pessoa
   * escolhe): REGRA do fornecedor primeiro, senão a HISTÓRIA dele. Fornecedor novo = tudo null (campo neutro).
   */
  pagamentoSugerido?: {
    supplierId: string | null
    categoria: { categoryId: string; nome: string; fonte: 'REGRA' | 'HISTORIA'; regraId: string | null } | null
    meio: { meio: string; fonte: 'REGRA' | 'HISTORIA' } | null
    /** a classificação JÁ gravada pra esta nota (re-abrir não perde a escolha) */
    jaEscolhida: { categoryId: string; meio: string | null } | null
  }
}

const r2 = (n: number) => Math.round((n + 1e-9) * 100) / 100
const CONTROLE = new Set(['KG', 'UN', 'LT'])

/** Fator que a PRÓPRIA nota resolve: quando a unidade de tributação (uTrib) é a de controle
 *  (UN/KG/LT), o fator = qTrib/qCom (ex: 1 CX comercial = 20 UN tributadas). A tela confirma,
 *  não pergunta. null quando a nota não resolve (uTrib = a mesma comercial, ou não bate). */
function fatorDaNota(uCom: string | null, qCom: number | null, uTrib: string | null, qTrib: number | null): number | null {
  if (!uTrib || !CONTROLE.has(uTrib.toUpperCase())) return null
  if (!qCom || !qTrib || qCom <= 0 || qTrib <= 0) return null
  const f = r2(qTrib / qCom)
  if (f < 1.5) return null // 1:1 (uCom já é a de controle) → não é conversão de embalagem
  return f
}

export async function buildConferenceView(companyId: string, nfeId: string, db: Db = defaultPrisma): Promise<ConfView | null> {
  const nfe = await db.stockNfe.findFirst({ where: { id: nfeId, companyId }, select: { id: true, chave: true, emitCnpj: true, emitNome: true, vNF: true, dataEmissao: true } })
  if (!nfe) return null

  const [emit, itensNfe] = await Promise.all([
    db.stockNfeEmit.findUnique({ where: { nfeId }, select: { cnpj: true, xNome: true, uf: true } }),
    db.stockNfeItem.findMany({ where: { companyId, nfeId }, orderBy: { nItem: 'asc' } }),
  ])
  const cnpj = (emit?.cnpj ?? nfe.emitCnpj ?? '').replace(/\D/g, '')

  const [fornecedor, mapeamentos, porNome] = await Promise.all([
    cnpj ? db.stockSupplier.findFirst({ where: { companyId, cnpj }, select: { id: true } }) : Promise.resolve(null),
    db.stockSupplierProduct.findMany({ where: { companyId, supplierCnpj: cnpj }, select: { cProd: true, itemId: true, fatorConversao: true } }),
    // ⭐ 2º DEGRAU: o mapa por NOME. Item digitado do DANFE não tem `cProd`, então o
    // vínculo que o dono criou digitando morreria com a nota. Agora ele vale pras
    // próximas — inclusive pras que vierem COM XML, que é o caso que o mapa por código
    // sozinho não cobre (o XML traz um cProd que o manual nunca teve).
    cnpj ? db.stockSupplierProdutoNome.findMany({ where: { companyId, supplierCnpj: cnpj }, select: { xProdNormalizado: true, itemId: true, fatorConversao: true, origem: true } }) : Promise.resolve([]),
  ])
  // ⭐⭐ O APRENDIZADO DO EQUIPAMENTO (item 2 do brief) — mesma anatomia do mapa de item:
  // o dono aponta UMA vez e a próxima nota do mesmo fornecedor já vem com o destino.
  // ⚠️ Lida em bloco (duas consultas pro fornecedor inteiro), nunca uma por linha.
  const equip = cnpj
    ? await destinosEquipamentoAprendidos(db, companyId, cnpj)
    : { porCodigo: new Set<string>(), porNome: new Set<string>() }

  const mapaPorCProd = new Map(mapeamentos.map((m) => [m.cProd, m]))
  const mapaPorNome = new Map(porNome.map((m) => [m.xProdNormalizado, m]))
  const itemIds = [...new Set([...mapeamentos.map((m) => m.itemId), ...porNome.map((m) => m.itemId)])]
  const itensEstoque = itemIds.length ? await db.stockItem.findMany({ where: { companyId, id: { in: itemIds } }, select: { id: true, nome: true, unidadeControle: true } }) : []
  const itemById = new Map(itensEstoque.map((i) => [i.id, i]))

  // ⭐⭐ O APRENDIZADO DA CORREÇÃO (05/09) — "da última vez você conferiu como UN".
  //
  // ⚠️ SUGERE, NÃO DECIDE: o mesmo cProd pode um dia vir a granel DE VERDADE, e aí a
  // unidade da nota está certa. Decidir por ele aqui seria a mesma classe do "casar por
  // semelhança" que o módulo recusa em toda parte.
  const cProdsDaNota = itensNfe.map((i) => i.cProd).filter((c): c is string => !!c)
  const correcoes = cnpj && cProdsDaNota.length
    ? await db.stockUnidadeCorrigida.findMany({
      where: { companyId, supplierCnpj: cnpj, cProd: { in: cProdsDaNota } },
      orderBy: { criadoEm: 'desc' },
      select: { cProd: true, unidadeNota: true, unidadeEntrada: true, criadoEm: true },
    })
    : []
  const ultimaCorrecao = new Map<string, (typeof correcoes)[number]>()
  for (const c of correcoes) if (c.cProd && !ultimaCorrecao.has(c.cProd)) ultimaCorrecao.set(c.cProd, c)

  const itens: ConfItem[] = itensNfe.map((it) => {
    // ⚠️ ORDEM DE RESOLUÇÃO — o CÓDIGO manda; o NOME é o 2º degrau, nunca o 1º. Código é
    // identificador do fornecedor; nome é texto que ele pode reescrever a qualquer nota.
    const porCodigo = it.cProd ? mapaPorCProd.get(it.cProd) : undefined
    const m = porCodigo ?? mapaPorNome.get(normalizarBusca(it.xProd ?? ''))
    const estoque = m ? itemById.get(m.itemId) : undefined
    const correcao = it.cProd ? ultimaCorrecao.get(it.cProd) : undefined
    return {
      nfeItemId: it.id,
      xProd: it.xProd,
      cProd: it.cProd ?? '',
      ncm: it.ncm ?? '',
      uCom: it.uCom ?? '',
      qCom: it.qCom ?? 0,
      vUnCom: it.vUnCom ?? 0,
      vProd: it.vProd ?? r2((it.qCom ?? 0) * (it.vUnCom ?? 0)),
      cfop: it.cfop ?? null,
      mapeado: m && estoque ? { itemId: m.itemId, nome: estoque.nome, unidadeControle: estoque.unidadeControle as UnidadeControle, fatorConversao: m.fatorConversao } : null,
      // ⭐ o destino aprendido: código PRIMEIRO (identificador do fornecedor), nome depois
      // (texto que ele reescreve) — a MESMA ordem do mapa de item, logo acima.
      destino: ((it.cProd && equip.porCodigo.has(it.cProd)) || equip.porNome.has(normalizarBusca(it.xProd ?? '')))
        ? DESTINO_EQUIPAMENTO
        : null,
      // ⛔ a unidade sugerida pro item NOVO segue a TRIBUTÁRIA quando as duas divergem —
      // senão o item nasce na unidade errada do fornecedor e a correção nunca dispara.
      sugestao: { nome: sugerirNome(it.xProd), unidade: sugerirUnidade(it.uCom, it.uTrib), categoria: sugerirCategoria(it.xProd, it.ncm) },
      uTrib: it.uTrib ?? '',
      fatorNota: fatorDaNota(it.uCom, it.qCom, it.uTrib, it.qTrib),
      correcaoAnterior: correcao
        ? { unidadeNota: correcao.unidadeNota, unidadeEntrada: correcao.unidadeEntrada, em: correcao.criadoEm.toISOString().slice(0, 10) }
        : null,
      // ⭐ a memória do dono vem PRIMEIRO; a evidência da própria nota (uCom × uTrib) é o
      // 2º degrau — a mesma ordem do fator (mapa aprendido > nota > palpite).
      sugestaoDeUnidade: correcao && normalizarUnidade(correcao.unidadeNota) === normalizarUnidade(it.uCom)
        ? `Da última vez (${correcao.criadoEm.toISOString().slice(8, 10)}/${correcao.criadoEm.toISOString().slice(5, 7)}) este produto veio como ${correcao.unidadeNota} e você conferiu como ${correcao.unidadeEntrada}. Conferir igual?`
        : avaliarUnidadeDeEntrada({
          unidadeNota: it.uCom, unidadeTributaria: it.uTrib,
          unidadeItem: estoque?.unidadeControle ?? null, fator: m?.fatorConversao ?? null,
        }).sugestao,
    }
  })

  // ⭐⭐ AS PARCELAS QUE VALEM HOJE — o COMBINADO, não a duplicata crua (29/08/2026).
  //
  // ⚠️⚠️ BUG QUE ISTO CONSERTA, e ele foi MEU: eu criei `combinadoDaNota` justamente pra
  // ser o resolvedor ÚNICO, liguei no confirmar e na tela de boletos... e deixei ESTA
  // leitura no `stock_nfe_dup`. Resultado no uso real: o dono ajustou as parcelas, o
  // combinado GRAVOU (5 linhas em prod, 18:29), ele voltou pra tela e viu as 3 do XML —
  // **falha em silêncio**, a classe proibida. Segundo leitor da mesma pergunta = tela e
  // gravação discordando, exatamente a doença dos 7 detectores de par.
  // ⭐ R179 ① ② ⑦ — catálogo, régua da sentinela e a prova da própria nota, por linha
  const porItemNfe = new Map(itensNfe.map((x) => [x.id, x]))
  for (const ci of itens) {
    const raw = porItemNfe.get(ci.nfeItemId)
    ci.vUnTrib = raw?.vUnTrib ?? null
    ci.catalogo = cnpj && ci.cProd ? (await catalogoDoCodigo(db, { companyId, supplierCnpj: cnpj, cProd: ci.cProd, itemId: ci.mapeado?.itemId ?? null })).catalogo : []
    ci.historicoDeCusto = ci.mapeado ? await historicoDeCusto(db, companyId, ci.mapeado.itemId) : []
    ci.custoConfirmado = ci.mapeado ? await ultimoCustoConfirmado(db, companyId, ci.mapeado.itemId) : null
    ci.provaDaNota = ci.mapeado ? provaDaNota({ qCom: raw?.qCom ?? null, uTrib: raw?.uTrib ?? null, qTrib: raw?.qTrib ?? null, unidadeControle: ci.mapeado.unidadeControle }) : null
  }

  const combinado = await combinadoDaNota(companyId, nfeId, db)
  const dups = (combinado?.parcelas ?? []).map((p) => ({ nDup: p.numero, vDup: p.valor, dVenc: p.dVenc }))
  const enviadas = new Set((await db.stockPayableLink.findMany({
    where: { companyId, origem: 'NFE', refId: nfeId }, select: { nDup: true },
  })).map((l) => l.nDup))
  const soDigitos = (x: string | null | undefined) => (x ?? '').replace(/\D/g, '')
  const fornFin = soDigitos(cnpj)
    ? (await db.supplier.findMany({ where: { companyId }, select: { cnpj: true } })).some((f) => soDigitos(f.cnpj) === soDigitos(cnpj))
    : false

  return {
    modoTeste: false,
    nfeId: nfe.id,
    fornecedor: { nome: emit?.xNome ?? nfe.emitNome ?? '(sem nome)', cnpj, uf: emit?.uf ?? '', jaCadastrado: !!fornecedor },
    chave: nfe.chave,
    dataEmissao: nfe.dataEmissao?.toISOString() ?? null,
    valorNota: nfe.vNF,
    temItens: itens.length > 0,
    itens,
    duplicatas: dups.map((d) => ({
      nDup: d.nDup, valor: d.vDup,
      dVenc: d.dVenc ? d.dVenc.toISOString() : null,
      jaEnviada: enviadas.has(d.nDup),
    })),
    // ⭐ o que a NOTA diz fica visível como REFERÊNCIA quando o combinado difere — os
    // dois na tela, nenhum sobrescrevendo o outro (a regra do módulo).
    renegociada: combinado?.renegociado ?? false,
    motivoRenegociacao: combinado?.motivo ?? null,
    duplicatasXml: (combinado?.xml ?? []).map((x) => ({
      nDup: x.numero, valor: x.valor, dVenc: x.dVenc ? x.dVenc.toISOString() : null,
    })),
    fornecedorNoFinanceiro: fornFin,
    pagamentoSugerido: await sugestaoDoPagamento(db, companyId, nfeId, cnpj),
  }
}

/** ⭐ R184 — regra do fornecedor → história; nunca preenche "valendo": só a sugestão marcada. */
async function sugestaoDoPagamento(db: Db, companyId: string, nfeId: string, cnpj: string): Promise<NonNullable<ConfView['pagamentoSugerido']>> {
  const so = (x: string | null | undefined) => (x ?? '').replace(/\D/g, '')
  const fornecedores = so(cnpj) ? await db.supplier.findMany({ where: { companyId }, select: { id: true, cnpj: true } }) : []
  const supplierId = fornecedores.find((f) => so(f.cnpj) === so(cnpj))?.id ?? null
  const ja = await db.stockNfeClassificacao.findUnique({ where: { companyId_nfeId: { companyId, nfeId } }, select: { categoryId: true, meio: true } })
  let categoria: NonNullable<ConfView['pagamentoSugerido']>['categoria'] = null
  let meio: NonNullable<ConfView['pagamentoSugerido']>['meio'] = null
  if (supplierId) {
    const pelaRegra = await categoriaPelaRegra(db, supplierId, null)
    const catId = pelaRegra.categoryId ?? (await sugestoesPorHistoria(db, companyId, [supplierId])).get(supplierId)?.categoryId ?? null
    if (catId) {
      const c = await db.category.findFirst({ where: { id: catId, companyId }, select: { name: true } })
      if (c) categoria = { categoryId: catId, nome: c.name, fonte: pelaRegra.categoryId ? 'REGRA' : 'HISTORIA', regraId: pelaRegra.categoriaRegraId }
    }
    const m = await meioPelaRegra(db, supplierId, null)
    if (m.meioPlanejado) meio = { meio: m.meioPlanejado, fonte: 'REGRA' }
    else {
      const h = (await sugestoesDeMeioPorHistoria(db, companyId, [supplierId])).get(supplierId)
      if (h) meio = { meio: h.meio, fonte: 'HISTORIA' }
    }
  }
  return { supplierId, categoria, meio, jaEscolhida: ja ? { categoryId: ja.categoryId, meio: ja.meio } : null }
}
