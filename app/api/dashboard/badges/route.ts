// Sprint 4.0.3 — GET /api/dashboard/badges?empresaId=...
// Retorna contadores pra badges do sidebar (polling 60s).

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { contarVinculosEsperandoDecisao } from '@/lib/conciliacao/fila-de-conciliacao'
import { contarLinhasEsperandoDecisao } from '@/lib/conciliacao/leitura-da-caixa'
import { whereDoCartaoEmAberto } from '@/lib/contas-pagar/list-filters'
import { whereDoCartaoAtrasadas } from '@/lib/contas-receber/cartoes'

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams
    const empresaId = sp.get('empresaId')
    if (!empresaId) {
      return NextResponse.json({ erro: 'empresaId obrigatório' }, { status: 400 })
    }

    const ctx = await getAuthContext(request, empresaId)
    ctx.requirePermission('transaction.view')

    // ⚠️ O FILTRO POR TIPO SAIU DAQUI (07/09/2026). Ele existia pra o badge casar
    // com o "apenas-pagamentos" que a tela velha aplicava por default. A fila nova
    // não filtra por tipo — ela pergunta por VÍNCULO, e uma conta a receber sem
    // pagamento casado é trabalho igual. Manter o filtro faria o badge esconder
    // metade do que a tela mostra.

    /**
     * ⭐⭐⭐ O SELO É O NÚMERO DO CARTÃO (18/12/2026, conserto do Financeiro B1).
     *
     * ⛔ Aqui morava uma régua PRÓPRIA: `dueDate < now` (um TIMESTAMP, servidor em UTC) somado a *"vencendo
     * em 3 dias"*. Em 17/12 a tela de Contas a Pagar dizia **VENCIDAS 30** e o selo **81**. Agora o selo de
     * Contas a Pagar é o cartão VENCIDAS (`whereDoCartaoEmAberto`) e o de Contas a Receber é o cartão
     * ATRASADAS (`whereDoCartaoAtrasadas`) — as MESMAS funções que as telas chamam, no dia do Brasil.
     * ⛔ Nenhum `where` de vencimento mora neste arquivo (guard `__tests__/sidebar/selo-e-cartao.test.ts`).
     *
     * (Histórico que segue valendo — Sprint Fix-Badge-Contas-Pagar, 05/07: o selo de Contas a Pagar é SÓ de
     * PAYABLE; as RECEIVABLE têm o selo delas no menu "Contas a Receber".)
     */
    const now = new Date()

    const [
      vencidas,
      conciliacaoPendente,
      linhasEsperandoDecisao,
      arAtrasadas,
    ] = await Promise.all([
      prisma.transaction.count({ where: whereDoCartaoEmAberto(empresaId, 'VENCIDA', now) }),
      // ⛔⛔ ESTE BADGE ERA A SEGUNDA DERIVAÇÃO (corrigido em 07/09/2026).
      //
      // Ele contava `origin=OFX` + `categoryId IS NULL` + `cashCoded=false` — a
      // definição VELHA da fila, que era a de CLASSIFICAÇÃO com nome trocado. Com
      // a tela passando a perguntar "que vínculo falta?", o badge passaria a mentir
      // ao contrário do erro antigo: **0 no menu com 2 pares esperando decisão**.
      //
      // ⭐ Agora o número sai da MESMA função que a tela desenha
      // (`filaDeConciliacao`). É a lição do B1: duas derivações da mesma pergunta
      // divergem no primeiro caso de borda — e este caso de borda já estava aqui.
      contarVinculosEsperandoDecisao(empresaId),
      /**
       * ⭐⭐ REAPONTADO NA FAXINA DE 15/09 — A VIGILÂNCIA FICOU, A RÉGUA MUDOU DE LADO.
       *
       * Era o badge da tela **Pendentes**, contando `NEEDS_REVIEW` (linha sem categoria,
       * **desde sempre**). A tela morreu; a pergunta continua viva, só que agora ela é a
       * da **CAIXA DE ENTRADA**: *"quantas linhas ainda esperam decisão minha?"* — o que
       * inclui o crédito que a régua velha nunca olhou e exclui o que já foi resolvido
       * por qualquer caminho (categoria, vínculo, ignorar).
       *
       * ⛔ **E ELE NÃO SOMA COM `contarVinculosEsperandoDecisao`, de propósito.** Aquele
       * conta **CONTAS a pagar** sem par; este conta **LINHAS do extrato** sem destino.
       * São unidades diferentes do MESMO trabalho: casar uma linha com uma conta apaga
       * os dois de uma vez. Somar seria a **dupla contagem** que esta casa combate desde
       * o cabeçalho dos "69 duplicatas" (07/09).
       *
       * ⭐ Deriva da MESMA função que a tela desenha (`contarEstacoes`), nunca de uma
       * consulta paralela — *"badge e stats da mesma função"* é ordem do dono (10/09).
       */
      contarLinhasEsperandoDecisao(empresaId),
      prisma.transaction.count({ where: whereDoCartaoAtrasadas(empresaId, now) }),
    ])

    return NextResponse.json({
      /** ⭐ = o cartão VENCIDAS da tela de Contas a Pagar */
      contasAPagar: { vencidas },
      /** ⭐ = o cartão ATRASADAS da tela de Contas a Receber */
      contasAReceber: { vencidas: arAtrasadas },
      conciliacao: {
        /** contas a pagar com par sugerido — alimenta os 3 stats do topo da tela */
        pendentes: conciliacaoPendente,
        /** ⭐ linhas do extrato esperando decisão na CAIXA — o badge do menu */
        caixa: linhasEsperandoDecisao,
      },
    })
  } catch (error) {
    return handleApiError(error)
  }
}
