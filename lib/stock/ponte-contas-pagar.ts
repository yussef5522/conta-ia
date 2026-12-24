// ESTOQUE ↔ FINANCEIRO — PONTE 1 (24/08): o boleto da nota vira CONTA A PAGAR de verdade.
//
// ⚠️ AQUI O ESTOQUE ATRAVESSA A FRONTEIRA. É a exceção DESENHADA, e ela tem tamanho:
//   · escreve em `transactions` (a conta, lifecycle=PAYABLE, origin='ESTOQUE_NF')
//   · escreve em `suppliers` SÓ quando o dono confirma (fonte='ESTOQUE_NF')
//   · escreve em `category` UMA linha, e só quando há nota de EQUIPAMENTO (20/10):
//     a categoria "Equipamentos (investimento)" com `dreGroup: INVESTIMENTOS`, por nome e
//     grupo FIXOS, idempotente. ⛔ O motivo de o SISTEMA criar em vez de pedir pro dono:
//     o que mantém a máquina fora do DRE é o `dreGroup`, e é justamente a parte invisível
//     da decisão — categoria criada à mão nasce com o grupo errado em silêncio.
//     Ver `lib/stock/categoria-equipamento.ts`.
//   · nada mais. Guard de teste prova que nenhum outro caminho do estoque escreve lá.
//
// REGRA 4 — não existe um segundo jeito de criar conta a pagar: esta ponte chama
// `createContaPendente`, a MESMA função do formulário do financeiro. Se as regras de
// conta a pagar mudarem (validação de lifecycle, vínculo obrigatório, audit), a ponte
// muda junto de graça. Um caminho de escrita, não dois.
//
// IDEMPOTÊNCIA por construção: `stock_payable_link` tem UNIQUE (companyId, origem, refId,
// nDup). Mandar a mesma nota 2× não cria a 2ª conta — o banco recusa.
//
// O DADO DO FORNECEDOR VEM DO XML (razão social + CNPJ assinados pela SEFAZ) — cadastro
// mais limpo que digitação, decisão do dono.

import type { PrismaClient } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import type { AuthContext } from '@/lib/auth/rbac'
import { createContaPendente } from '@/lib/contas-ap-ar/create'
import { idsRecusados } from './recusa-nota'
// ⚠️ leitura de função PURA da conciliação — o estoque continua sem ESCREVER lá fora;
// a exceção desenhada (transactions/suppliers) é só a ponte, e ela não muda com isto.
import { chaveDeIdentidadeDoFornecedor } from '@/lib/conciliacao/sugestao-de-vinculo'
// ⭐ equipamento: a nota de máquina segue o fluxo financeiro NORMAL, só com categoria própria
import { notasInteirasDeEquipamento } from './equipamento'
import { getOrCreateCategoriaEquipamento } from './categoria-equipamento'

export const ORIGEM_PONTE = 'ESTOQUE_NF'

export class PonteError extends Error {}

const round2 = (n: number) => Math.round((n + 1e-9) * 100) / 100
const soDigitos = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '')

// ---------------------------------------------------------------------------
// O QUE ESTÁ ESPERANDO (a lista que o dono aprova em lote)
// ---------------------------------------------------------------------------

export interface PendentePonte {
  suggestionId: string
  nfeId: string
  chave: string
  nDup: string | null
  fornecedorNome: string
  fornecedorCnpj: string | null
  /** já existe no financeiro? (se não, o dono confirma o cadastro no mesmo gesto) */
  fornecedorNoFinanceiro: boolean
  valor: number
  dVenc: string | null
  /** nº da nota extraído da chave (posições 25-34), pra o dono reconhecer */
  nNF: string | null
}

const nNFdaChave = (chave: string) => (chave?.length === 44 ? String(Number(chave.slice(25, 34))) : null)

export async function listarPendentes(companyId: string, db: PrismaClient = defaultPrisma): Promise<PendentePonte[]> {
  // ⛔⛔ TRAVA NA FONTE (04/09): mercadoria não conferida NUNCA vira dívida aprovável, e nota
  // RECUSADA não aparece. Hoje isso já era verdade **por acidente** (sugestão só nasce no
  // `confirmarConferencia`); agora é verdade **por desenho** — no dia em que outro caminho
  // criar sugestão, ela não entra aqui sem passar pela conferência.
  const [notasOk, recusados] = await Promise.all([
    db.stockNfe.findMany({ where: { companyId, status: 'CONFIRMADA' }, select: { id: true } }),
    idsRecusados(db, companyId),
  ])
  const conferidas = new Set(notasOk.map((n) => n.id).filter((id) => !recusados.has(id)))

  const sugestoes = (await db.stockPayableSuggestion.findMany({
    where: { companyId },
    orderBy: { dVenc: 'asc' },
  })).filter((s) => conferidas.has(s.nfeId))
  if (sugestoes.length === 0) return []

  // já enviadas? (o link é a verdade — status da sugestão é conveniência)
  const enviados = await db.stockPayableLink.findMany({
    where: { companyId, origem: 'NFE', suggestionId: { in: sugestoes.map((s) => s.id) } },
    select: { suggestionId: true },
  })
  const jaEnviada = new Set(enviados.map((e) => e.suggestionId))

  const cnpjs = [...new Set(sugestoes.map((s) => soDigitos(s.supplierCnpj)).filter(Boolean))]
  const forn = cnpjs.length
    ? await db.supplier.findMany({ where: { companyId }, select: { id: true, cnpj: true } })
    : []
  const temNoFinanceiro = new Set(forn.map((f) => soDigitos(f.cnpj)).filter(Boolean))

  return sugestoes
    .filter((s) => !jaEnviada.has(s.id))
    .map((s) => ({
      suggestionId: s.id,
      nfeId: s.nfeId,
      chave: s.chave,
      nDup: s.nDup,
      fornecedorNome: s.supplierNome ?? '(sem nome)',
      fornecedorCnpj: s.supplierCnpj,
      fornecedorNoFinanceiro: temNoFinanceiro.has(soDigitos(s.supplierCnpj)),
      valor: s.valor,
      dVenc: s.dVenc ? s.dVenc.toISOString() : null,
      nNF: nNFdaChave(s.chave),
    }))
}

// ---------------------------------------------------------------------------
// ENVIAR (o gesto do dono)
// ---------------------------------------------------------------------------

export interface EnviarResult {
  criadas: number
  puladas: number // já tinham sido enviadas (idempotência)
  fornecedoresCadastrados: number
  valorTotal: number
  erros: { suggestionId: string; motivo: string }[]
  transactionIds: string[]
}

/**
 * Resolve o Supplier do financeiro: acha por CNPJ ou — SE o dono confirmou — cadastra
 * com os dados do XML. Nunca cadastra sem o aceite explícito.
 */
/**
 * ⭐⭐⭐ A CHAVE É A MESMA DA LEITURA — A FÁBRICA FECHOU NA ESCRITA (13/09/2026).
 *
 * **Autorizado pelo dono** depois da mescla da CIA DA FRUTA: *"a ponte passa a procurar
 * pela MESMA `chaveDeIdentidadeDoFornecedor` da leitura (sufixo societário fora), com as
 * regras de 11/09 intactas."*
 *
 * ⛔ **O QUE ESTAVA ABERTO:** esta chave casava por nome **cru** (só caixa/acento/
 * pontuação). `CIA DA FRUTA … LTDA` × `… EIRELI` são a mesma empresa e **não casavam** —
 * então toda NF-e nova criava o segundo cadastro de novo. Foi exatamente o que o fix de
 * 11/09 (*"a porta fechou na origem"*) **não** alcançou, e ninguém viu até a duplicata
 * matar o reconhecimento da linha de 1.263,13.
 *
 * ⭐⭐ **E A TROCA FOI MEDIDA ANTES, contra os 69 cadastros reais** — porque este é um
 * caminho de **ESCRITA** e a chave da leitura é agressiva de propósito (ela nasceu pra
 * descrição de banco: corta "- Pagamento", "| Pix", datas, códigos no fim):
 *
 *   chave VELHA → 1 grupo com 2+ cadastros    chave NOVA → 1 grupo (o MESMO)
 *   grupos que só a chave nova junta: 1 — o TOZZO, e a trava do CNPJ o RECUSA
 *
 * Ou seja: **zero colisão nova na base real**. ⚠️ O risco que fica nomeado é um fornecedor
 * cujo nome TERMINE numa dessas palavras ("ALFA TED" viraria "alfa") — não existe hoje, e
 * se aparecer o escape é o `permitirNomeDuplicado` do POST.
 */
export function chaveDoNomeDoFornecedor(nome: string): string {
  return chaveDeIdentidadeDoFornecedor(nome)
}

async function resolverFornecedor(
  db: PrismaClient,
  companyId: string,
  nome: string,
  cnpj: string | null,
  podeCadastrar: boolean,
): Promise<{ supplierId: string | null; criou: boolean }> {
  const doc = soDigitos(cnpj)
  const todos = await db.supplier.findMany({
    where: { companyId, isActive: true },
    select: { id: true, cnpj: true, razaoSocial: true, nomeFantasia: true },
  })
  if (doc) {
    const achou = todos.find((f) => soDigitos(f.cnpj) === doc)
    if (achou) return { supplierId: achou.id, criou: false }
  }

  /**
   * ⛔⛔⛔ ESTA ERA A PORTA QUE CRIAVA AS DUPLICATAS (10/09/2026).
   *
   * A busca era **só por CNPJ** — e os cadastros antigos da Caçula (05-07/06, vindos do
   * Excel) **não têm CNPJ**. Resultado medido: **11 fornecedores cadastrados 2× com o
   * nome IDÊNTICO**, um velho sem CNPJ e um novo de agosto/setembro criado aqui. E foi
   * essa duplicata que matou o reconhecimento na conciliação (o empate devolvia NULL) e
   * deixou o Frigorífico, com 6 contas abertas, fora de card nenhum.
   *
   * ⭐ AGORA O NOME TAMBÉM PROCURA — e o velho é COMPLETADO em vez de duplicado: o
   * cadastro ganha o CNPJ que a SEFAZ assinou, que é dado melhor do que ele tinha.
   *
   * ⛔ E A TRAVA: nome idêntico com CNPJ **DIFERENTE** não é o mesmo fornecedor — matriz
   * e filial têm o mesmo nome. Aí cadastra o novo, como sempre fez. É a régua de 04/09
   * (*"fusão errada de fornecedor é pior que duplicata visível"*), aplicada na ORIGEM.
   */
  const alvo = chaveDoNomeDoFornecedor(nome)
  const mesmoNome = todos.filter((f) => chaveDoNomeDoFornecedor(f.nomeFantasia ?? f.razaoSocial) === alvo)
  const semCnpj = mesmoNome.find((f) => !soDigitos(f.cnpj))
  if (semCnpj) {
    if (doc) {
      // ⚠️ completa o cadastro antigo com o CNPJ da nota — e o `@@unique(companyId,cnpj)`
      // garante que isso não cria colisão (se houvesse outro com esse CNPJ, o find acima
      // já o teria achado).
      await db.supplier.update({ where: { id: semCnpj.id }, data: { cnpj: doc } })
    }
    return { supplierId: semCnpj.id, criou: false }
  }

  if (!podeCadastrar) return { supplierId: null, criou: false }
  const novo = await db.supplier.create({
    data: {
      companyId,
      cnpj: doc || null,
      razaoSocial: nome,
      // marca a origem: foi a ponte do estoque que trouxe, com dado da SEFAZ
      fonte: ORIGEM_PONTE,
    },
    select: { id: true },
  })
  return { supplierId: novo.id, criou: true }
}

/**
 * ⭐ v4 parte 1 (B6, 23/12/2026) — O FORNECEDOR DA REGRA ("lembrar pra este fornecedor"), UMA PORTA PRA TODAS AS PORTAS.
 *
 * ⛔ O defeito: a rota do confirmar só achava o fornecedor pelo `stock_payable_link` — que só nasce quando a ponte cria a
 * conta. Na porta "sem data (defino depois)" a conta não nasce na hora, então o "lembrar" morria calado.
 * Agora: o link (quando a conta nasceu) → senão o MESMO `resolverFornecedor` que a ponte usa (CNPJ, depois nome; cadastra
 * só se `podeCadastrar`, como as outras portas com `cadastrarFornecedor`).
 */
export async function fornecedorDaNotaParaRegra(db: PrismaClient, companyId: string, nfeId: string, podeCadastrar: boolean): Promise<string | null> {
  const link = await db.stockPayableLink.findFirst({ where: { companyId, origem: 'NFE', refId: nfeId, supplierId: { not: null } }, select: { supplierId: true } })
  if (link?.supplierId) return link.supplierId
  const nfe = await db.stockNfe.findFirst({ where: { id: nfeId, companyId }, select: { emitNome: true, emitCnpj: true } })
  if (!nfe) return null
  return (await resolverFornecedor(db, companyId, nfe.emitNome ?? '(sem nome)', nfe.emitCnpj, podeCadastrar)).supplierId
}

export async function enviarParaContasPagar(
  input: {
    companyId: string
    suggestionIds: string[]
    /** aceite explícito pra cadastrar fornecedor que ainda não existe no financeiro */
    cadastrarFornecedores: boolean
    ctx: AuthContext
    userId?: string
  },
  db: PrismaClient = defaultPrisma,
): Promise<EnviarResult> {
  const out: EnviarResult = { criadas: 0, puladas: 0, fornecedoresCadastrados: 0, valorTotal: 0, erros: [], transactionIds: [] }
  if (input.suggestionIds.length === 0) return out

  const sugestoes = await db.stockPayableSuggestion.findMany({
    where: { companyId: input.companyId, id: { in: input.suggestionIds } },
  })
  if (sugestoes.length !== input.suggestionIds.length) throw new PonteError('Alguma parcela não é desta empresa.')

  // ⭐⭐ A CATEGORIA DO EQUIPAMENTO — e ela só vale quando a nota é INTEIRA de máquina.
  // ⚠️ Nota MISTA (equipamento + mercadoria) fica SEM categoria, como toda nota fica hoje:
  // atribuir "Equipamentos (investimento)" ali tiraria do DRE a parte que É despesa.
  // ⛔ Lido do FATO GRAVADO (`stock_equipamento` → `nfeItemId`), nunca inferido de
  // "a linha não gerou movimento" — e em UMA leitura em lote, nunca uma por nota.
  const notasDeEquipamento = await notasInteirasDeEquipamento(
    db, input.companyId, sugestoes.map((s) => s.nfeId),
  )
  // ⚠️ a categoria é resolvida UMA vez (idempotente), e só se houver nota de equipamento:
  // criar a linha em `category` é a extensão declarada da fronteira — não se paga esse
  // preço num envio que não tem equipamento nenhum.
  const categoriaEquipamento = notasDeEquipamento.size
    ? await getOrCreateCategoriaEquipamento(db, input.companyId)
    : null

  for (const s of sugestoes) {
    try {
      // idempotência: o UNIQUE do banco é a garantia; esta checagem dá a contagem boa
      const ja = await db.stockPayableLink.findFirst({
        where: { companyId: input.companyId, origem: 'NFE', refId: s.nfeId, nDup: s.nDup },
        select: { id: true },
      })
      if (ja) { out.puladas++; continue }

      if (!(s.valor > 0)) throw new PonteError('parcela sem valor')
      if (!s.dVenc) throw new PonteError('parcela sem vencimento — o Contas a Pagar precisa da data')

      const { supplierId, criou } = await resolverFornecedor(db, input.companyId, s.supplierNome ?? '(sem nome)', s.supplierCnpj, input.cadastrarFornecedores)
      if (!supplierId) {
        throw new PonteError(`"${s.supplierNome}" ainda não é fornecedor no financeiro — confirme o cadastro pra enviar esta parcela`)
      }
      if (criou) out.fornecedoresCadastrados++

      const nNF = nNFdaChave(s.chave)
      const ehEquip = notasDeEquipamento.has(s.nfeId)
      // ⭐ R184 + R177 ⑥ — a categoria e o meio escolhidos NA NOTA (stock_nfe_classificacao)
      const classif = ehEquip ? null : await db.stockNfeClassificacao.findUnique({
        where: { companyId_nfeId: { companyId: input.companyId, nfeId: s.nfeId } }, select: { categoryId: true, meio: true },
      })
      const conta = await createContaPendente({
        companyId: input.companyId,
        lifecycle: 'PAYABLE',
        description: `${s.supplierNome ?? 'Fornecedor'}${nNF ? ` — NF ${nNF}` : ''}${s.nDup ? ` (parcela ${s.nDup})` : ''}`,
        amount: round2(s.valor),
        dueDate: s.dVenc,
        supplierId,
        // ⭐ a categoria é a DECLARAÇÃO do dono no funil ("🏭 Equipamento"), repetida aqui —
        // nunca um palpite sobre o nome do produto.
        ...(ehEquip && categoriaEquipamento ? { categoryId: categoriaEquipamento } : {}),
        ...(classif ? { categoryId: classif.categoryId, meioPlanejado: classif.meio ?? null } : {}),
        // rastro pro humano; o vínculo de máquina é o stock_payable_link
        notes: `Gerada pelo estoque na conferência da NF-e ${s.chave}.`
          + (ehEquip ? ' Nota de EQUIPAMENTO (imobilizado): não entra no DRE como despesa.' : ''),
        origin: ORIGEM_PONTE,
        // ⭐ R177 — a exceção DITA, agora SÓ pro LEGADO (nota recebida antes da porta R184 existir — sem
        // classificação gravada). Nota nova sempre tem classificação: a confirmação recusa sem categoria.
        ...(classif || (ehEquip && categoriaEquipamento) ? {} : { semCategoriaPorLei: 'ESTOQUE_NF' as const }),
      }, input.ctx)

      await db.stockPayableLink.create({
        data: {
          companyId: input.companyId, origem: 'NFE', refId: s.nfeId, suggestionId: s.id,
          nDup: s.nDup, chave: s.chave, transactionId: conta.id, supplierId,
          valor: round2(s.valor), dVenc: s.dVenc, criadoPorId: input.userId ?? null,
        },
      })
      await db.stockPayableSuggestion.update({ where: { id: s.id }, data: { status: 'ENVIADA' } })

      out.criadas++
      out.valorTotal = round2(out.valorTotal + s.valor)
      out.transactionIds.push(conta.id)
    } catch (e) {
      out.erros.push({ suggestionId: s.id, motivo: (e as Error).message })
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// ENTRADA MANUAL — mesmo fluxo, mesma origem
// ---------------------------------------------------------------------------

export async function enviarEntradaManual(
  input: { companyId: string; entradaId: string; cadastrarFornecedor: boolean; ctx: AuthContext; userId?: string },
  db: PrismaClient = defaultPrisma,
): Promise<EnviarResult> {
  const out: EnviarResult = { criadas: 0, puladas: 0, fornecedoresCadastrados: 0, valorTotal: 0, erros: [], transactionIds: [] }
  const e = await db.stockEntradaManual.findFirst({ where: { id: input.entradaId, companyId: input.companyId } })
  if (!e) throw new PonteError('Entrada não encontrada.')
  if (!e.geraPayable || !e.payableVenc || !e.payableValor) return out // compra à vista: nada a fazer

  const ja = await db.stockPayableLink.findFirst({
    where: { companyId: input.companyId, origem: 'ENTRADA_MANUAL', refId: e.id, nDup: null },
    select: { id: true },
  })
  if (ja) { out.puladas++; return out }

  const forn = await db.stockSupplier.findFirst({ where: { id: e.supplierId, companyId: input.companyId }, select: { cnpj: true, razaoSocial: true } })
  const { supplierId, criou } = await resolverFornecedor(db, input.companyId, forn?.razaoSocial ?? e.fornecedorNome, forn?.cnpj ?? null, input.cadastrarFornecedor)
  if (!supplierId) throw new PonteError(`"${e.fornecedorNome}" ainda não é fornecedor no financeiro — confirme o cadastro pra gerar a parcela`)
  if (criou) out.fornecedoresCadastrados++

  const conta = await createContaPendente({
    companyId: input.companyId,
    lifecycle: 'PAYABLE',
    description: `${e.fornecedorNome} — compra sem nota`,
    amount: round2(e.payableValor),
    dueDate: e.payableVenc,
    supplierId,
    notes: `Gerada pelo estoque na entrada manual de ${e.data.toISOString().slice(0, 10)}.`,
    origin: ORIGEM_PONTE,
    // ⭐ R177 — a exceção DITA (mesma da NF-e): compra de estoque sem nota, destino no DRE é do dono
    semCategoriaPorLei: 'ESTOQUE_NF',
  }, input.ctx)

  await db.stockPayableLink.create({
    data: {
      companyId: input.companyId, origem: 'ENTRADA_MANUAL', refId: e.id, nDup: null,
      transactionId: conta.id, supplierId, valor: round2(e.payableValor), dVenc: e.payableVenc,
      criadoPorId: input.userId ?? null,
    },
  })
  out.criadas = 1
  out.valorTotal = round2(e.payableValor)
  out.transactionIds.push(conta.id)
  return out
}
