// ESTOQUE FASE 1 item 2 — POST confirmar a conferência. Gera movimentos + contas a
// pagar sugerido + Confirmação SEFAZ. Só escreve stock_*. Auth + empresa.

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { respostaDoStatus } from '@/lib/stock/recebimentos/guarda-status'
import { PerguntaDeEmbalagemError } from '@/lib/stock/recebimentos/catalogo-db'
import { CategoriaObrigatoriaError } from '@/lib/contas-pagar/categoria-na-origem'
import { lembrarRegra } from '@/lib/contas-pagar/regra-do-fornecedor'
import { guardStock } from '@/lib/stock/require-stock'
import { respostaDeErroDoEstoque } from '@/lib/stock/erro-da-tela'
import { confirmarConferencia } from '@/lib/stock/confirmar-conferencia'
import { getAuthContext } from '@/lib/auth/rbac'
import { enviarParaContasPagar } from '@/lib/stock/ponte-contas-pagar'
import { DESTINOS, type DestinoDaLinha } from '@/lib/stock/destino-da-linha'
import { CATEGORIAS_ESTOQUE, type CategoriaEstoque } from '@/lib/stock/sugestoes'

interface Params { params: Promise<{ id: string; nfeId: string }> }

const itemSchema = z.object({
  nfeItemId: z.string(),
  cProd: z.string().default(''),
  xProd: z.string(),
  uCom: z.string().default(''),
  // ⭐ 05/09: a unidade tributária (o desempate) e a que o dono conferiu
  uTrib: z.string().nullable().optional(),
  unidadeEntrada: z.string().nullable().optional(),
  qtdNota: z.coerce.number(),
  vUnCom: z.coerce.number(),
  qtdRecebida: z.coerce.number().positive('quantidade recebida tem que ser > 0'),
  motivo: z.string().nullable().optional(),
  fotoBase64: z.string().nullable().optional(),
  /**
   * ⭐⭐⭐ O DESTINO DA LINHA (20/10) — e a lista DERIVA do dono único (`DESTINOS`), nunca
   * é digitada aqui.
   *
   * ⛔ Repetir os valores à mão é a cicatriz de 25/09, em que o `z.enum` escrito à mão
   * deixou **dois gestos mortos por dias**: quem acrescenta destino na lib não sabe que
   * existe uma 2ª lista na rota, e o campo passa a ser **recortado em silêncio** pelo zod.
   */
  destino: z.enum(DESTINOS as unknown as [DestinoDaLinha, ...DestinoDaLinha[]]).nullable().optional(),
  /** o nome do equipamento (só vale quando o destino é EQUIPAMENTO) */
  equipamentoNome: z.string().nullable().optional(),
  /** ⭐ R179 ① — a pessoa respondeu a pergunta da embalagem desta linha (gesto, nunca default) */
  embalagemRespondida: z.boolean().optional(),
  /**
   * ⛔ `null` quando a linha é EQUIPAMENTO — máquina não aponta pra item de prateleira.
   * ⚠️ Linha de ESTOQUE sem mapeado é RECUSADA pelo `confirmarConferencia`, com a frase que
   * ensina a saída — nunca ignorada.
   */
  mapeado: z.object({
    itemId: z.string(),
    nome: z.string().min(1),
    unidadeControle: z.enum(['KG', 'UN', 'LT']),
    categoria: z.enum(CATEGORIAS_ESTOQUE as unknown as [CategoriaEstoque, ...CategoriaEstoque[]]).optional(),
    fatorConversao: z.coerce.number().positive().default(1),
    novo: z.boolean(),
  // ⚠️ `.default(null)` e não `.optional()`: corpo sem o campo tem que chegar como `null`
  // explícito, nunca `undefined` — "ausente" e "não é estoque" têm que ser a MESMA coisa
  // aqui, senão o leitor seguinte precisa aprender um 3º estado.
  }).nullable().default(null),
})
const bodySchema = z.object({
  fornecedor: z.object({ cnpj: z.string(), nome: z.string(), uf: z.string().nullable().optional() }),
  /**
   * ⭐ 23/09 — a resposta do dono à pergunta do resíduo (409 `RESIDUO_AO_CRUZAR_O_ZERO`):
   * *"sim, esta entrada pode limpar o custo pendurado do item que estava negativo"*.
   * ⚠️ Nasce ausente de propósito — confirmar tem que ser um GESTO, nunca um default.
   */
  confirmouResiduo: z.boolean().optional(),
  /**
   * ⭐⭐⭐ CORTESIA/BONIFICAÇÃO (04/11/2026) — a mercadoria entra, a cobrança não nasce.
   * ⚠️ Nasce ausente de propósito: marcar cortesia é um GESTO do dono, nunca um default —
   * e o servidor recusa se o XML trouxer duplicata (ver `confirmar-conferencia.ts`).
   */
  cortesia: z.boolean().optional(),
  cortesiaMotivo: z.string().trim().max(200).optional(),
  /**
   * ⭐ O BOLETO DE PAPEL (04/09) — OPCIONAL. Quando o XML não traz duplicata mas o boleto veio
   * junto com a mercadoria, o dono digita aqui e o payable nasce com a data certa, no fluxo
   * normal. ⚠️ Sem isso a parcela nasce "A DEFINIR" — o certo pra pix/dinheiro combinado.
   */
  pagamento: z.object({
    parcelas: z.array(z.object({
      dVenc: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data da parcela inválida.'),
      valor: z.number().positive('Valor da parcela inválido.'),
    })).max(24),
  }).optional(),
  itens: z.array(itemSchema).min(1),
  // PONTE 1 — bloco "BOLETOS DA NOTA": nada vai pro financeiro sem estes campos.
  enviarBoletos: z.boolean().optional(),
  /** nº das duplicatas marcadas (as sugestões só nascem no confirmar); vazio = todas */
  boletosSelecionados: z.array(z.string()).optional(),
  /** aceite pra cadastrar o fornecedor no financeiro com o dado do XML */
  cadastrarFornecedor: z.boolean().optional(),
  /** ⭐ R184 + R177 ⑥ — a categoria (e o meio) da conta a pagar desta nota, escolhidos no Escolhedor */
  classificacao: z.object({
    categoryId: z.string().min(1),
    fonteCategoria: z.enum(['REGRA', 'HISTORIA', 'ESCOLHA']),
    meio: z.enum(['boleto', 'pix', 'dinheiro', 'cartao']).nullable().optional(),
    fonteMeio: z.enum(['REGRA', 'HISTORIA', 'ESCOLHA']).nullable().optional(),
  }).nullable().optional(),
  /** ⭐ R157 ③ — "lembrar pra este fornecedor": grava a REGRA (categoria + meio) depois que a conta nasce */
  lembrarRegra: z.boolean().optional(),
})

export async function POST(request: NextRequest, { params }: Params) {
  const { id: companyId, nfeId } = await params
  const a = await guardStock(request, companyId, 'stock.operate')
  if (a.erro) return a.erro
  const user = a.user

  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ erro: 'Dados inválidos', detalhe: parsed.error.issues[0]?.message }, { status: 400 })

  try {
    const r = await confirmarConferencia({ companyId, nfeId, userId: user.sub, fornecedor: parsed.data.fornecedor, itens: parsed.data.itens,
      confirmouResiduo: parsed.data.confirmouResiduo,
      cortesia: parsed.data.cortesia,
      cortesiaMotivo: parsed.data.cortesiaMotivo,
      classificacao: parsed.data.classificacao ?? null,
      pagamento: parsed.data.pagamento
        ? { parcelas: parsed.data.pagamento.parcelas.map((p) => ({ dVenc: new Date(`${p.dVenc}T00:00:00.000Z`), valor: p.valor })) }
        : undefined })

    // ⭐⭐⭐ UM GESTO SÓ (04/09/2026 — decisão do dono): confirmar a conferência FAZ TUDO —
    // a mercadoria entra no estoque **e** os boletos viram conta a pagar no financeiro,
    // direto. *"Quando eu confirmo a nota, eu JÁ aprovei — me pedir de novo em outra tela é
    // aprovar duas vezes."* A fila intermediária de aprovação foi aposentada.
    //
    // ⚠️ SÓ VAI O QUE TEM DATA. Parcela sem vencimento fica "A DEFINIR" (o dono combina
    // depois e ela vai direto, sem passar por fila) — a ponte recusaria sem `dVenc` de
    // qualquer jeito, e mandar pra recusar seria erro na cara do dono sem motivo.
    //
    // ⚠️⚠️ E NÃO É A MESMA TRANSAÇÃO DO ESTOQUE, por limite real: `createContaPendente` (a
    // função ÚNICA que cria conta a pagar, compartilhada com o formulário do financeiro)
    // abre a própria `$transaction`, e Prisma **não aninha** — a mesma limitação que mordeu
    // na marcação de import em 29/08. Então a ordem é: estoque commita, ponte roda em
    // seguida. Se a ponte falhar, **a mercadoria fica** (ela chegou de verdade) e a resposta
    // DIZ que a conta não nasceu — nunca em silêncio. É o mesmo desenho da Confirmação
    // 210200, que também roda fora da transação pelo mesmo motivo.
    let ponte: Awaited<ReturnType<typeof enviarParaContasPagar>> | null = null
    let ponteErro: string | null = null
    const ctx = await getAuthContext(request, companyId)
    if (ctx.hasPermission('stock.manage')) {
      const sugestoes = await prisma.stockPayableSuggestion.findMany({
        where: { companyId, nfeId, dVenc: { not: null } }, select: { id: true },
      })
      if (sugestoes.length) {
        try {
          ponte = await enviarParaContasPagar({
            companyId, suggestionIds: sugestoes.map((x) => x.id),
            cadastrarFornecedores: parsed.data.cadastrarFornecedor ?? true,
            ctx, userId: user.sub,
          }, prisma)
        } catch (e) {
          // ⛔ falha aqui NÃO desfaz o recebimento físico — mas aparece na tela
          ponteErro = (e as Error).message
        }
      }
    }
    // ⭐ R157 ③ — "lembrar pra este fornecedor": a regra nasce do GESTO, pela porta única, com desfazer
    let regra: { regraId: string; trocou: string | null } | null = null
    if (parsed.data.lembrarRegra && parsed.data.classificacao && ctx.hasPermission('stock.manage')) {
      const link = await prisma.stockPayableLink.findFirst({ where: { companyId, origem: 'NFE', refId: nfeId, supplierId: { not: null } }, select: { supplierId: true } })
      if (link?.supplierId) {
        regra = await lembrarRegra(prisma, ctx, { companyId, supplierId: link.supplierId, categoryId: parsed.data.classificacao.categoryId, meio: parsed.data.classificacao.meio ?? null })
      }
    }
    return NextResponse.json({ ok: true, resultado: r, ponte, ponteErro, regra })
  } catch (e) {
    // ⭐ R178 ④ — nota fora da fila = 409 (nada mudou); o resto segue 422 como sempre
    const st = respostaDoStatus(e)
    if (st) return NextResponse.json(st.body, { status: st.status })
    // ⭐ R179 ① — a pergunta da embalagem: a tela recebe AS LINHAS pra perguntar no lugar certo
    if (e instanceof CategoriaObrigatoriaError) return NextResponse.json({ erro: e.message, codigo: e.code, campo: e.campo }, { status: 422 })
    if (e instanceof PerguntaDeEmbalagemError) return NextResponse.json({ erro: e.message, codigo: e.codigo, linhas: e.linhas }, { status: 422 })
    // ⭐ 23/12 (A) — o erro de DOMÍNIO do estoque (o resíduo ao cruzar o zero, o freio…) sai pelo tradutor único, com o code
    // e os números: sem isto a pergunta do resíduo virava 422 sem code e a tela nunca oferecia "confirmar com ajuste".
    const dom = respostaDeErroDoEstoque(e)
    if (dom) { const { status, ...body } = dom; return NextResponse.json(body, { status }) }
    return NextResponse.json({ erro: (e as Error).message }, { status: 422 })
  }
}
