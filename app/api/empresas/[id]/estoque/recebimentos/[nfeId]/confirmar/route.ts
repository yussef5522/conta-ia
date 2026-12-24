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
import { enviarParaContasPagar, fornecedorDaNotaParaRegra } from '@/lib/stock/ponte-contas-pagar'
import { corpoDoConfirmarSchema } from '@/lib/stock/recebimentos/corpo-do-confirmar'

interface Params { params: Promise<{ id: string; nfeId: string }> }

/** as 2 respostas da porta do pagamento, na forma da lib: as parcelas do papel (data do Brasil, meia-noite UTC) OU o "sem data" */
function pagamentoParaALib(p: z.output<typeof corpoDoConfirmarSchema>['pagamento']) {
  if (!p) return undefined
  if ('parcelas' in p) return { parcelas: p.parcelas.map((x) => ({ dVenc: new Date(`${x.dVenc}T00:00:00.000Z`), valor: x.valor })) }
  return { semDataDefinirDepois: true as const }
}

// ⭐⭐ 23/12 — o schema do corpo mora com o dono do corpo (`corpo-do-confirmar.ts`): a TELA monta por `montarCorpoDoConfirmar`
// (o tipo é o `z.input` DESTE schema), a rota valida por ele. ⛔ Era aqui uma 2ª lista de campos — e o "sem data (defino
// depois)" que a tela manda desde 13/09 caía no 400 "Required" (o ramo `semDataDefinirDepois` nunca entrou nesta lista).
const bodySchema = corpoDoConfirmarSchema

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
      pagamento: pagamentoParaALib(parsed.data.pagamento) })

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
      // ⭐ B6 (v4) — o fornecedor sai da porta única (o link, senão o CNPJ/nome da nota): vale no "sem data" também
      const supplierId = await fornecedorDaNotaParaRegra(prisma, companyId, nfeId, parsed.data.cadastrarFornecedor ?? true)
      if (supplierId) {
        regra = await lembrarRegra(prisma, ctx, { companyId, supplierId, categoryId: parsed.data.classificacao.categoryId, meio: parsed.data.classificacao.meio ?? null })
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
