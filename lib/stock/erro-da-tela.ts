// ⭐⭐⭐ RECUSA ENSINA A SAÍDA — o tradutor único de erro do estoque (16/09/2026).
//
// **A régua do dono:** *"erro sem motivo é defeito. A mensagem de falha diz SEMPRE o
// porquê e a saída — o 409 do fornecedor já faz isso, a contagem herda."*
//
// ⛔⛔ **O DEFEITO QUE ISTO FECHA, medido em prod:** a contagem do fermento respondia
// *"Não consegui gravar a contagem"* — **sem motivo**. O servidor tinha a explicação
// inteira na mão (`MovementInvalidError`: *"deixaria o item com 10 unidades e valor
// R$ −31,04 — dinheiro negativo com saldo positivo é um estado que não existe"*) e ela
// **morria no `throw e`** do catch da rota: sem `ContagemError`, virava **500 sem corpo**,
// e o cliente caía no `j.erro ?? 'Não consegui gravar a contagem.'`.
//
// ⚠️ **ERAM 52 `throw e` nas rotas de estoque** — cada um é um 500 mudo esperando a vez.
// Por isso a cura é um tradutor **único** (REGRA 5): erro de domínio tem mensagem e vira
// 422; o que ninguém previu continua 500 — *aí o genérico é honesto*.

import { ContagemError } from './contagem'
import { MovementInvalidError } from './movement'
import { ItensManuaisError } from './itens-manuais'
import { EntradaManualError } from './entrada-manual'
import { PonteError } from './ponte-contas-pagar'
import { RecusaError } from './recusa-nota'
import { ReunitizarError } from './reunitizar-item'
import { SaidaError } from './saida'
import { portaDoNegativo, type FatosDoNegativo } from './porta-do-negativo'
import { VendaMapError } from './vendas/venda-map'
import { RadarListaError } from './radar/watchlist'
import { GrupoError } from './radar/grupos'
import { GrandezaImplausivelError } from './producao/conclusao'
// ⭐ 04/10 — o assistente de conversão KG→UN: a recusa mais importante dele é a 2ª conversão
// ("já foi convertida enquanto você decidia"), e ela PRECISA chegar ao dono com a frase inteira.
import { ConversaoError } from './producao/aplicar-conversao'
import { ConferenciaError } from './producao/conferencia'
import { PinError } from './producao/pin'

export interface RespostaDeErro {
  erro: string
  /** o gesto que RESOLVE — a tela desenha como link. Recusa sem saída é beco. */
  saida?: { rotulo: string; href: string }
  code?: string
  /** ⭐ o número que a cozinha provavelmente quis dizer — a tela oferece em 1 toque */
  grandeza?: { qtdProvavel: number | null; fator: number | null }
  /** ⭐ 23/09 — o dinheiro pendurado num item que esta entrada vai tirar do negativo */
  residuo?: number
  /** o item da pergunta, pra a tela nomear quem é */
  item?: string
  /** ⭐ 23/12 (A) — o resíduo de CADA item da nota (uma linha por item na tela; a explicação mora no ⓘ) */
  residuos?: import('./movement').ResiduoDoItem[]
  status: number
}

/**
 * ⭐ OS ERROS QUE **TÊM MENSAGEM PRO DONO**. Um erro fora desta lista é coisa que
 * ninguém previu, e aí o 500 genérico é a resposta honesta.
 *
 * ⚠️ Lista FECHADA de propósito: `e instanceof Error` pegaria `TypeError` e
 * `PrismaClientKnownRequestError`, cujas mensagens são para MIM, não para o dono — e
 * jogar stack trace na tela é pior que "não consegui".
 */
const DE_DOMINIO = [
  ContagemError, MovementInvalidError, ItensManuaisError, EntradaManualError,
  PonteError, RecusaError, ReunitizarError, SaidaError, VendaMapError,
  GrandezaImplausivelError, ConversaoError,
  /**
   * ⭐ 09/10 — a conferência do gerente. ⛔ `ConferenciaError` e `PinError` TÊM mensagem pro
   * dono (nomeiam a regra dos quatro olhos, dizem quem já conferiu, pedem o motivo); sem
   * entrar aqui, elas escapariam como **500 sem corpo** e a tela diria "não consegui" sobre
   * uma recusa que ela sabe explicar — o defeito de 16/09, que custou um dia de import parado.
   */
  ConferenciaError, PinError,
  /**
   * ⭐ 14/10 — a trava do `'   '` no radar. ⛔ Ela TEM mensagem pro dono (*"espaço em branco não
   * é uma escolha"*); fora desta lista escaparia como **500 sem corpo** e a tela diria "não
   * consegui" sobre uma recusa que ela sabe explicar — a mesma cicatriz de 16/09.
   * ⚠️ A irmã dela no mapa de venda (`VendaMapError`) já está acima: a rota do mapear traduz
   * aquela em 422 por conta própria, e esta entra pelo tradutor único.
   */
  RadarListaError,
  /**
   * ⭐ 22/10 — os gestos dos grupos do Radar (RT2/RT3). ⛔ As frases dele NOMEIAM o que
   * falhou (*"não achei este grupo nesta empresa"*, *"o nome do grupo não pode ficar em
   * branco"*); fora desta lista escapariam como **500 sem corpo** e o ✎ do dono diria "não
   * consegui" sobre uma recusa que o servidor sabe explicar — a cicatriz de 16/09.
   */
  GrupoError,
] as const

export function ehErroDeDominio(e: unknown): e is Error {
  return DE_DOMINIO.some((C) => e instanceof C)
}

/**
 * ⭐⭐ A SAÍDA DO ESTADO IMPOSSÍVEL — a única recusa do estoque que o dono **não consegue
 * resolver sozinho na tela**, e por isso ela é a que mais precisa ensinar.
 *
 * ⛔ **O caso real (fermento, 16/09):** o item tinha saldo **−1,921** e valor **−R$ 31,04**
 * — resíduo de consumo lançado ANTES da nota de compra. Contar 10 kg (a quantidade
 * CERTA, o que está na prateleira) faz o saldo cruzar o zero com o valor ainda negativo,
 * e o guard de 11/09 recusa, **corretamente**.
 *
 * ⚠️⚠️ **E A MENSAGEM ANTIGA MANDAVA O DONO PRO LUGAR ERRADO:** *"confira a quantidade
 * (ela costuma ser o sintoma)"* — mas aqui a quantidade dele está certa; o sintoma é o
 * VALOR. Mensagem que acusa o campo errado faz o dono caçar um erro que não existe.
 */
/**
 * ⭐⭐ 22/09 — COM OS FATOS, A PORTA É A CERTA; SEM ELES, AINDA EXISTE UMA.
 *
 * ⛔ *"E se NÃO existir ordem nem produção plausível, a saída honesta é a entrada/ajuste
 * com motivo, **nunca beco sem saída**"* — ordem do dono. Por isso esta função **não tem
 * caminho que devolva `undefined`**: a recusa sem porta é o único desfecho proibido.
 */
export function saidaDoEstadoImpossivel(
  empresaId: string, itemId?: string, fatos?: FatosDoNegativo,
): RespostaDeErro['saida'] {
  // ⭐ a decisão mora na função PURA — aqui é só a casca (REGRA 4)
  if (fatos) return portaDoNegativo(fatos)
  return itemId
    ? { rotulo: 'ver o histórico deste item e corrigir a entrada que faltou', href: `/empresas/${empresaId}/estoque/itens/${itemId}` }
    : { rotulo: 'ver a posição do estoque', href: `/empresas/${empresaId}/estoque/posicao` }
}

/**
 * ⭐⭐⭐ O TRADUTOR. Toda rota de estoque chama ele no catch.
 *
 * ⛔ Devolve `null` pro erro que ninguém previu — e aí a rota **re-lança**, que é o certo:
 * inventar uma frase amigável pra um bug desconhecido esconde o bug.
 */
export function respostaDeErroDoEstoque(e: unknown, ctx?: { empresaId?: string; itemId?: string }): RespostaDeErro | null {
  if (!ehErroDeDominio(e)) return null

  const code = (e as { code?: string }).code

  /**
   * ⛔⛔ O MOTIVO DO NEGATIVO é **409, igual ao FREIO** — e pelo mesmo motivo: **é PERGUNTA, não
   * erro final**. A contagem ENTRA assim que a pessoa toca num dos 4 motivos.
   *
   * ⚠️ Ele NÃO ganha `saida` (o link pra lançar a compra): a saída daqui é responder a
   * pergunta, aqui mesmo. Mandar o contador pra outra tela no meio da contagem é o beco de
   * 22/09 com outra roupa.
   */
  if (e instanceof ContagemError && code === 'MOTIVO_DO_NEGATIVO') return { erro: e.message, code, status: 409 }

  // ⛔ o FREIO é 409 de propósito: a tela PERGUNTA de novo, não é erro final (23/08)
  if (e instanceof ContagemError && code === 'FREIO') return { erro: e.message, code, status: 409 }
  /**
   * ⭐⭐ O FREIO COM A PERGUNTA ESPECÍFICA (20/09) — a recusa carrega o NÚMERO CERTO, pra a
   * tela oferecer "usar 16,6" em 1 toque. ⛔ Continua 409 (é pergunta, não erro) e
   * continua confirmável: o que mudou foi a pergunta deixar de ser vaga.
   */
  if (e instanceof ContagemError && code === 'FREIO_ESCALA') {
    // ⭐ REGRA 4: o campo `grandeza` JÁ EXISTE (nasceu pro guard da produção, 19/09) e
    // carrega exatamente isto — o número provável + o fator. Um `sugestao` paralelo faria
    // a tela ter dois lugares pra procurar a MESMA resposta.
    const sug = (e as ContagemError & { sugestao?: { provavel: number; fator: number } }).sugestao
    return {
      erro: e.message, code, status: 409,
      grandeza: { qtdProvavel: sug?.provavel ?? null, fator: sug?.fator ?? null },
    }
  }

  /**
   * ⛔ A GRANDEZA É 409, IGUAL AO FREIO — e pelo mesmo motivo: não é erro final, é uma
   * PERGUNTA. O `22864` pode ser verdade num item de porção; o que a casa não pode é
   * gravar mil vezes o histórico **sem ninguém olhar**.
   *
   * ⭐ E a resposta carrega `qtdProvavel`: a tela oferece o número certo em um toque, em
   * vez de mandar a cozinha recalcular de cabeça no meio do turno.
   */
  if (e instanceof GrandezaImplausivelError) {
    return {
      erro: e.message, status: 409,
      code: e.veredicto.decisao === 'RECUSA' ? 'GRANDEZA' : 'GRANDEZA_AVISO',
      grandeza: { qtdProvavel: e.veredicto.qtdProvavel, fator: e.veredicto.fator },
    }
  }

  /**
   * ⭐⭐ 23/09 — O RESÍDUO AO CRUZAR O ZERO É **PERGUNTA**, NÃO RECUSA.
   *
   * ⛔ Cair no `ESTADO_IMPOSSIVEL` mandaria a tela oferecer *"corrija o histórico"* — a
   * porta ERRADA, porque o histórico está sendo corrigido AGORA, por esta nota. A saída
   * daqui é **confirmar**, e é por isso que ele tem `code` próprio: a tela reenvia o MESMO
   * gesto com `confirmouResiduo`. *Pergunta, nunca recusa cega* (a régua do 05/09).
   */
  if (e instanceof MovementInvalidError && e.culpado?.code === 'RESIDUO_AO_CRUZAR_O_ZERO') {
    return {
      erro: e.message, code: 'RESIDUO_AO_CRUZAR_O_ZERO', status: 409,
      residuo: e.culpado.residuo, item: e.culpado.nome,
      // ⭐ 23/12 (A) — uma linha por item (o confirmar junta todos; o movimento avulso manda o seu)
      residuos: e.culpado.residuos ?? [{ itemId: e.culpado.itemId, item: e.culpado.nome, residuo: e.culpado.residuo ?? 0, explicacao: e.message }],
    }
  }

  /**
   * ⛔⛔ A REGRA DOS QUATRO OLHOS É **422, NÃO 409** — e a diferença importa. 409 nesta casa
   * significa *"é PERGUNTA, reenvie confirmando"* (o freio, a grandeza, o resíduo). Aqui NÃO
   * existe confirmar: quem declarou **não confere**, ponto. Dar 409 faria a tela oferecer um
   * "confirmar assim mesmo" que não existe — e um botão que não funciona é pior que nenhum.
   */
  if (e instanceof ConferenciaError && code === 'CONFERENTE_IGUAL_DECLARANTE') {
    return { erro: e.message, code, status: 422 }
  }
  /** ⚠️ já conferida é 409: não é erro de quem tocou, é o mundo ter mudado embaixo dele */
  if (e instanceof ConferenciaError && code === 'JA_CONFERIDA') {
    return { erro: e.message, code, status: 409 }
  }

  if (e instanceof MovementInvalidError && ctx?.empresaId) {
    const fatos = e.culpado?.fatos
    return {
      erro: e.message, code: 'ESTADO_IMPOSSIVEL', status: 422,
      saida: saidaDoEstadoImpossivel(ctx.empresaId, ctx.itemId ?? fatos?.itemId, fatos),
    }
  }

  return { erro: e.message, code, status: 422 }
}

/**
 * ⭐ A FRASE DA QUANTIDADE INVÁLIDA — o outro pedido do dono: *"formato inválido diz
 * 'usa vírgula: 2,5'"*.
 *
 * ⚠️ Ela mora aqui, e não no componente, porque **quatro telas** digitam quantidade
 * (contagem, entrada manual, saída, produção) e regra que mora em componente é regra que
 * ninguém prova — sem jsdom, o teste não a alcança (a lição do prefill do cardápio).
 */
export function fraseDeQuantidadeInvalida(unidade: string, digitado: string): string {
  const inteira = UNIDADES_INTEIRAS.includes(unidade.toUpperCase())
  if (inteira) {
    return `${unidade} conta em unidades inteiras — "${digitado}" tem fração. `
      + 'Se você usa meia unidade, o item precisa ser cadastrado numa unidade menor.'
  }
  return `Não entendi "${digitado}" — use vírgula pra decimal (ex.: 2,5).`
}

/** ⚠️ a MESMA lista do `lib/stock/quantidade.ts` — unidade que não se parte */
const UNIDADES_INTEIRAS = ['UN', 'UND', 'PC', 'PCT', 'CX', 'DZ', 'PAR', 'FD', 'SC']
