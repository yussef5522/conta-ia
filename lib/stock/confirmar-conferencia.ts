// ESTOQUE FASE 1 item 2 — CONFIRMAR a conferência. O coração: transforma a nota + a
// conferência do funcionário em ESTOQUE de verdade. Numa transação:
//  (a) cadastra fornecedor + itens novos (nota a nota) + APRENDE o mapeamento cProd→item
//  (b) grava a conferência (item a item, divergência/motivo/foto)
//  (c) gera 1 movimento ENTRADA_NF por item (qtd RECEBIDA, custo convertido pelo fator)
//  (d) gera contas a pagar SUGERIDO das duplicatas (ponte OFF — não toca o financeiro)
//  (e) tira a nota da fila (status CONFIRMADA)
// Depois (fora da transação): recomputa saldo + envia Confirmação 210200 à SEFAZ.
// Isolado: só escreve stock_*. Idempotente: nota já confirmada não duplica.

import { exigirNotaNaFila, StatusDaNotaError } from './recebimentos/guarda-status'
import { perguntasDeEmbalagemPendentes, PerguntaDeEmbalagemError, registrarConferenciaNoCatalogo } from './recebimentos/catalogo-db'
import { custoPorUnidadeDeEstoque } from './recebimentos/sentinela'
import { CategoriaObrigatoriaError } from '@/lib/contas-pagar/categoria-na-origem'
import { bloqueioDaManifestacao } from './sefaz/manifestacao'
import { autorizacaoDoXml, diaBr, situacaoDoPrazo } from './recebimentos/prazo-sefaz'
import { reguaDoNome } from '@/lib/nomes/regua-do-nome'
import { itemComMesmoNome, registrarApelido } from './itens/porta-do-nome'
import type { PrismaClient } from '@prisma/client'
import { prisma } from '@/lib/db'
import { normalizarBusca } from '@/lib/busca-texto'
import { criarMovimento, MovementInvalidError, type ResiduoDoItem } from './movement'
import { avaliarUnidadeDeEntrada, custoNaUnidadeDeEntrada, normalizarUnidade } from './unidade-de-entrada'
import { reunitizarNaTransacao, previewReunitizar, ReunitizarError } from './reunitizar-item'
import { recomputeSaldoCache } from './saldo'
import { enviarEvento } from './sefaz/ciencia'
import { TP_EVENTO } from './sefaz/evento'
import { combinadoDaNota } from './ponte/combinado'
import {
  destinoDaLinha, DESTINO_ESTOQUE, DESTINO_EQUIPAMENTO, type DestinoDaLinha,
} from './destino-da-linha'
import { registrarEquipamento, esquecerDestinoEquipamento } from './equipamento'

import { registrarVencimentoNoRecebimento, conferirPagamentoDoPapel } from './ponte/vencimento'

const round2 = (n: number) => Math.round((n + 1e-9) * 100) / 100

export interface ConfirmItemInput {
  nfeItemId: string
  cProd: string
  xProd: string
  uCom: string
  qtdNota: number
  vUnCom: number
  qtdRecebida: number
  motivo?: string | null
  fotoBase64?: string | null
  /** `uTrib` da linha — o desempate que sugere a correção de unidade (ver `unidade-de-entrada.ts`) */
  uTrib?: string | null
  /** ⭐ 05/09: a unidade que o DONO conferiu, quando a nota veio errada. A nota fica como veio. */
  unidadeEntrada?: string | null
  /**
   * ⭐⭐⭐ PRA ONDE ESTA LINHA VAI (20/10) — ausente = `ESTOQUE`, o caminho de sempre.
   *
   * `EQUIPAMENTO` é **DESTINO, não categoria** (ver `destino-da-linha.ts`): a linha **NÃO**
   * cria item, **NÃO** gera movimento, **NÃO** entra em `valorEntrada` nem em custo médio.
   *
   * ⛔⛔ E isso não é um `if` a lembrar: as listas são partidas no TOPO da transação e **o
   * laço que cria item/movimento só vê a de estoque** (REGRA 5 — impossibilidade, não
   * combinado). ⚠️ `mapeado` é IGNORADO quando o destino é equipamento — máquina não tem
   * item de prateleira pra apontar.
   */
  destino?: DestinoDaLinha | null
  /**
   * ⭐ o nome com que o equipamento vai pro cadastro — o dono pode ajustar na tela.
   * ⚠️ Vazio cai no `xProd` da nota: o nome que a SEFAZ carimbou é pior que o dele e
   * melhor que um registro sem nome, que ele não reconheceria na lista.
   */
  equipamentoNome?: string | null
  /**
   * ⛔⛔ `null` quando o destino é EQUIPAMENTO — **máquina não tem item de prateleira**.
   * As duas respostas são mutuamente exclusivas por desenho; a trava de verdade é a lista
   * partida no topo da transação (o laço que cria item só vê `paraEstoque`).
   */
  mapeado: { itemId: string; nome: string; unidadeControle: string; categoria?: string; fatorConversao: number; novo: boolean } | null
  /**
   * ⭐ R179 ① (13/12) — a pessoa RESPONDEU a pergunta da embalagem desta linha (nova, ou herdada
   * "a confirmar"). ⚠️ Nasce ausente de propósito: responder é GESTO, nunca default.
   */
  embalagemRespondida?: boolean
}
/** ⭐ R184 + R177 ⑥ — a categoria e o meio da conta a pagar que a nota vai gerar (escolhidos na porta do pagamento) */
export interface ClassificacaoDaNota {
  categoryId: string
  /** de onde veio o que valeu: REGRA do fornecedor · HISTORIA (sugestão marcada, clicada) · ESCOLHA */
  fonteCategoria: 'REGRA' | 'HISTORIA' | 'ESCOLHA'
  /** null/ausente = "sem meio" (não trava — R159) */
  meio?: 'boleto' | 'pix' | 'dinheiro' | 'cartao' | null
  fonteMeio?: 'REGRA' | 'HISTORIA' | 'ESCOLHA' | null
}
export interface ConfirmInput {
  companyId: string
  nfeId: string
  userId: string
  /** ⭐ R184 — obrigatória quando a nota gera conta a pagar (não é cortesia e tem linha de estoque) */
  classificacao?: ClassificacaoDaNota | null
  fornecedor: { cnpj: string; nome: string; uf?: string | null }
  itens: ConfirmItemInput[]
  /**
   * ⭐ 23/09 — o dono viu na tela o resíduo de custo pendurado num item que estava NEGATIVO
   * e confirmou que esta entrada pode limpá-lo. Sem isso, o `criarMovimento` **PERGUNTA**
   * (409 `RESIDUO_AO_CRUZAR_O_ZERO`) em vez de gravar calado — ou de barrar a nota.
   */
  confirmouResiduo?: boolean
  /**
   * ⭐⭐⭐ CORTESIA/BONIFICAÇÃO (04/11/2026) — *"a mercadoria entra, a cobrança não nasce"*.
   *
   * A nota de brinde de fábrica (CFOP 1910/2910 na entrada) traz valor nos produtos por
   * obrigação de ICMS, mas **não há nada a pagar**. Com isto `true`:
   *   • estoque entra pela MESMA porta (`criarMovimento`), com o `vUnCom` da nota no custo;
   *   • **nenhuma** `StockPayableSuggestion` nasce ⇒ nenhuma conta a pagar, nada no A DEFINIR;
   *   • a nota fica marcada em `StockNfeCortesia`, com autor e data.
   *
   * ⚠️ É DECLARAÇÃO do dono, não dedução do CFOP — e recusada se o XML trouxer duplicata
   * (o emitente já disse que há cobrança). O porquê, com os números de prod, está no model
   * `StockNfeCortesia` do `schema.prisma`.
   */
  cortesia?: boolean
  /** livre, opcional — ex.: "bonificação de volume do trimestre" */
  cortesiaMotivo?: string
  /**
   * ⭐ O BOLETO DE PAPEL, quando o XML não traz duplicata (04/09). OPCIONAL: sem ele a
   * parcela nasce "A DEFINIR", que é o caminho certo pra pix/dinheiro combinado.
   * ⚠️ A soma tem que fechar com o total da nota AO CENTAVO (`conferirPagamentoDoPapel`).
   */
  pagamento?: {
    parcelas?: { dVenc: Date; valor: number }[]
    /**
     * ⭐⭐ "SEM DATA — DEFINIR DEPOIS" (13/09): a resposta EXPLÍCITA pro pix/dinheiro que
     * ainda não foi combinado. **O estado é o mesmo de antes (A DEFINIR); o que muda é que
     * agora ele é uma ESCOLHA, não um silêncio.**
     *
     * ⛔ E a porta fecha: nota sem duplicata no XML **não confirma sem resposta** — ou vêm
     * as parcelas, ou vem este aceite. **O silêncio era a fábrica das 21 notas** que o F5
     * conta (R$ 8.588,75 fora do fluxo de caixa, sem alarme nenhum).
     */
    semDataDefinirDepois?: boolean
  }
}
export interface ConfirmResult {
  conferenceId: string
  movimentos: number
  valorEntrada: number
  itensCadastrados: number
  payableSugeridas: number
  divergente: boolean
  sefaz: { ok: boolean; cStat: string; xMotivo: string; nProt?: string } | null
  /** ⭐ 20/10 — quantas linhas foram pro cadastro de EQUIPAMENTO (fora do estoque) */
  equipamentos: number
  /**
   * ⚠️ Valor dos equipamentos, **à parte de `valorEntrada`** de propósito: somar os dois
   * faria o recibo dizer que R$ 21.000 de máquina "entraram no estoque". São duas coisas, e
   * o recibo mostra as duas separadas.
   */
  valorEquipamentos: number
}

export async function confirmarConferencia(input: ConfirmInput): Promise<ConfirmResult> {
  const { companyId, nfeId, userId } = input

  // ⛔ a conferência do pagamento vem ANTES de abrir a transação: parcela que não fecha com
  // a nota é erro de digitação, e recusar cedo evita meia-gravação.
  const nfePreCheck = await prisma.stockNfe.findFirst({ where: { id: input.nfeId, companyId: input.companyId }, select: { vNF: true } })
  if (input.pagamento?.parcelas?.length) {
    const c = conferirPagamentoDoPapel(input.pagamento.parcelas, nfePreCheck?.vNF ?? 0)
    if (!c.ok) throw new Error(c.erros.join(' '))
  }

  const nfe = await prisma.stockNfe.findFirst({ where: { id: nfeId, companyId }, select: { id: true, chave: true, status: true, temXmlCompleto: true, vNF: true, dataEmissao: true } })
  if (!nfe) throw new Error('Nota não encontrada.')
  // ⭐⭐ R178 ④ — a guarda de status: nota CONFIRMADA/ARQUIVADA/recusada → 409 e NADA muda
  await exigirNotaNaFila(prisma, companyId, nfeId)

  // ⛔⛔ A PORTA QUE FECHA A FÁBRICA DAS 21 (13/09) — nota sem duplicata no XML NÃO confirma
  // em silêncio: ou o dono digita o(s) vencimento(s), ou marca "sem data — definir depois".
  //
  // ⚠️ A trava mora AQUI, no servidor, e não num diálogo de tela — é a régua do FREIO da
  // contagem (23/08): aviso que vive no componente some no dia em que a rota for chamada
  // por outro caminho, e foi por outro caminho que estas 21 entraram.
  const temDup = await prisma.stockNfeDup.count({ where: { companyId, nfeId } })
  /**
   * ⭐⭐⭐ A CORTESIA É A TERCEIRA RESPOSTA — e ela é "não vai ser paga" (04/11/2026).
   *
   * ⛔ Até aqui a porta aceitava DUAS respostas: *as parcelas* ou *"sem data, defino
   * depois"*. A nota de bonificação não tem nenhuma das duas — o dono não sabe o
   * vencimento porque **não existe vencimento**. Ele era empurrado pro `A DEFINIR`, que
   * cria sugestão de conta a pagar e acende o F5: *um alarme sobre uma dívida que não
   * existe*. Medido na caçula: **10 notas CFOP 5910 paradas, zero duplicata**, a mais
   * antiga de 23/09.
   *
   * ⚠️ **É uma DECLARAÇÃO do dono, nunca uma dedução do CFOP.** O CFOP 1910/2910/5910
   * *sugere* (a tela mostra o selo), mas quem decide é o dedo dele — e aqui está medido
   * por que a dedução seria errada: as notas 5910 que esta empresa já confirmou **têm
   * duplicata** (SPAL `vNF` 100,50 com boleto de 67,14), porque são notas MISTAS, parte
   * brinde parte venda. *Heurística sugere; nunca decide em silêncio.*
   *
   * ⛔ E a porta NÃO afrouxou: nota COM duplicata no XML não vira cortesia por capricho —
   * o emitente já declarou que há cobrança, e aceitar as duas coisas ao mesmo tempo seria
   * gravar estoque sem a dívida que o próprio XML afirma.
   */
  if (input.cortesia && temDup > 0) {
    throw new Error(
      'Esta nota traz boleto no XML: ela não pode ser marcada como cortesia. '
      + 'Se o fornecedor cancelou a cobrança, ajuste as parcelas da nota antes de confirmar.',
    )
  }
  if (temDup === 0 && !input.cortesia && !input.pagamento?.parcelas?.length && !input.pagamento?.semDataDefinirDepois) {
    throw new Error(
      'Esta nota não traz boleto no XML: diga como ela vai ser paga — digite o(s) vencimento(s), '
      + 'ou marque "sem data, defino depois" (ela entra na fila de notas sem vencimento), '
      + 'ou marque "cortesia/bonificação" se não há nada a pagar.',
    )
  }
  // De onde veio o QUE está sendo conferido: XML da SEFAZ, ou os itens que o dono digitou
  // do DANFE de papel porque o XML não tinha chegado. Fica no ledger pra auditoria — é a
  // diferença entre "a SEFAZ me disse" e "eu li do papel".
  const origem = nfe.temXmlCompleto ? 'SEFAZ' : 'DANFE_MANUAL'
  const jaConf = await prisma.stockReceiptConference.findFirst({ where: { companyId, nfeId }, select: { id: true, status: true } })
  if (jaConf && jaConf.status !== 'EM_CONFERENCIA') throw new Error('Essa nota já foi conferida.')

  // ⭐ O COMBINADO manda, não a duplicata crua (29/08/2026 — caso BOX PAPER).
  // Se o dono já ajustou as parcelas antes de confirmar (o fornecedor cancelou os 3
  // boletos da nota e mandou 4), é o COMBINADO que vira sugestão de conta a pagar.
  // Sem renegociação, `combinadoDaNota` devolve as próprias duplicatas do XML — mesmo
  // resultado de antes. Resolvedor ÚNICO (REGRA 4): a tela e a gravação leem a mesma fonte.
  const combinado = await combinadoDaNota(companyId, nfeId, prisma)
  const dups = (combinado?.parcelas ?? []).map((p) => ({ nDup: p.numero, dVenc: p.dVenc, vDup: p.valor }))
  const divergente = input.itens.some((i) => i.motivo)
  let itensCadastrados = 0

  /**
   * ⭐⭐⭐ AS DUAS LISTAS, PARTIDAS AQUI — e **é esta linha que cumpre o guard do brief**
   * (*"essa categoria NUNCA gera posição"*), não um `if` lá embaixo.
   *
   * ⛔⛔ Daqui pra frente, **todo laço de estoque percorre `paraEstoque`**: criar item,
   * aprender o mapa de (cnpj,cProd), reunitizar, gerar `ENTRADA_NF`, somar `valorEntrada`.
   * Um laço que **não vê** a linha de equipamento não pode criar posição pra ela — não há o
   * que lembrar de checar, e não há `if` pra alguém remover num refactor (REGRA 5).
   *
   * ⚠️ É o oposto de pôr `EQUIPAMENTO` dentro de `CategoriaEstoque`, onde cada um dos ~10
   * leitores de estoque teria que **aprender a excluí-la** — e o primeiro que esquecesse
   * criaria posição de uma máquina, em silêncio.
   */
  type LinhaDeEstoque = ConfirmItemInput & { mapeado: NonNullable<ConfirmItemInput['mapeado']> }
  const paraEstoque = input.itens.filter((i): i is LinhaDeEstoque => destinoDaLinha(i) === DESTINO_ESTOQUE)
  const paraEquipamento = input.itens.filter((i) => destinoDaLinha(i) === DESTINO_EQUIPAMENTO)

  /**
   * ⛔⛔ LINHA DE ESTOQUE SEM ITEM **RECUSA**, nunca some em silêncio.
   *
   * O `filter` acima estreita o TIPO; sem esta checagem, uma linha de estoque com `mapeado`
   * nulo passaria pelo laço e estouraria no meio da transação (ou, pior, num `?.` futuro,
   * **desapareceria**) — e a nota entraria com um item a menos sem nada dizer. É a classe
   * do *"erro disfarçado de vazio"*: a tela já barra, mas a rota pode ser chamada por outro
   * caminho, e aí a recusa que ENSINA é a única proteção que sobra.
   */
  const semItem = paraEstoque.filter((i) => !i.mapeado)
  if (semItem.length) {
    throw new Error(
      `Falta dizer que item de estoque é: ${semItem.map((i) => i.xProd).join(' · ')}. `
      + 'Se não é estoque, escolha "🏭 Equipamento (investimento)" no funil.',
    )
  }

  /**
   * ⛔⛔ R179 ① — FATOR DIVERGENTE NUNCA SOBRESCREVE CALADO (o molho OESA 103180: 12,12 virou 1,01
   * no mapa em 28/08 sem ninguém saber). Embalagem nova ou herdada "a confirmar" sem a resposta da
   * pessoa → 422 com as linhas, e nada é gravado. A pergunta mora na linha da tela; a trava, aqui.
   */
  const cnpjDaNota = input.fornecedor.cnpj.replace(/\D/g, '')
  const pendentes = await perguntasDeEmbalagemPendentes(prisma, {
    companyId, supplierCnpj: cnpjDaNota,
    linhas: paraEstoque.map((i) => ({
      nfeItemId: i.nfeItemId, xProd: i.xProd, cProd: i.cProd || null, uCom: i.uCom ?? null,
      fator: i.mapeado.fatorConversao || 1, itemId: i.mapeado.novo ? null : i.mapeado.itemId, respondida: i.embalagemRespondida === true, vUnCom: i.vUnCom,
    })),
  })
  if (pendentes.length) throw new PerguntaDeEmbalagemError(pendentes)
  // ⭐ B (v3.1 fecho) — o custo que alguém CONFIRMOU ("veio assim") fica gravado: a próxima nota com custo dentro da
  // tolerância do item em torno dele não pergunta de novo (`sentinelaPergunta`). Toda linha RESPONDIDA conta.
  const custoAConfirmar = new Set(paraEstoque.filter((i) => i.embalagemRespondida === true && !i.mapeado.novo && i.vUnCom > 0).map((i) => i.nfeItemId))
  /**
   * ⛔⛔ R177 ⑥ + R184 — A CONTA A PAGAR DA NOTA NASCE COM CATEGORIA. Nota que vai gerar cobrança (não é
   * cortesia, tem mercadoria) sem categoria escolhida → recusa COM NOME, e nada é gravado. Sem a exceção
   * ESTOQUE_NF pra nota nova: ela só sobra pro legado (nota recebida antes desta porta), na ponte.
   */
  const geraConta = !input.cortesia && paraEstoque.length > 0
  if (geraConta) {
    const cat = input.classificacao?.categoryId
      ? await prisma.category.findFirst({ where: { id: input.classificacao.categoryId, companyId }, select: { id: true } })
      : null
    if (!cat) throw new CategoriaObrigatoriaError(`a conta desta nota (${input.fornecedor.nome})`)
    if (input.classificacao!.meio && !['boleto', 'pix', 'dinheiro', 'cartao'].includes(input.classificacao!.meio)) throw new Error('Meio de pagamento inválido.')
  }
  // ⭐ R179 ⑥ — o nItem da linha vai pro movimento (rastreio nota ↔ movimento fechado)
  const nItemDe = new Map((await prisma.stockNfeItem.findMany({ where: { companyId, nfeId }, select: { id: true, nItem: true } })).map((x) => [x.id, x.nItem]))

  const conf = await prisma.$transaction(async (tx) => {
    // (a) fornecedor
    const cnpj = input.fornecedor.cnpj.replace(/\D/g, '')
    if (cnpj) {
      const existe = await tx.stockSupplier.findFirst({ where: { companyId, cnpj }, select: { id: true } })
      if (!existe) await tx.stockSupplier.create({ data: { companyId, cnpj, razaoSocial: input.fornecedor.nome, uf: input.fornecedor.uf ?? null, criadoVia: 'CONFERENCIA', criadoPorId: userId } })
    }

    // (a) itens novos + mapeamento aprendido
    const itemIdReal = new Map<string, string>() // nfeItemId → stock_item.id
    // ⭐⭐ PREVENÇÃO DO DUPLICADO (29/08/2026) — o caso das 2 BOBINAS.
    //
    // ⚠️ A MESMA nota trouxe o produto em DUAS linhas e cada uma criou seu item: dois
    // "BOBINA 02 LITROS 21X31CM LINHA LEVE 2.8", 0,93 e 0,926 UN. O `POST /itens` já
    // deduplicava por nome exato — mas a conferência **não passa por ele**, cria direto.
    // Agora um nome só vira UM item, mesmo repetido na nota (as duas linhas viram dois
    // MOVIMENTOS no mesmo item, que é o certo: o saldo soma).
    const criadosNestaNota = new Map<string, string>() // nome normalizado → itemId
    // ⭐ (16/11) a RÉGUA OFICIAL do nome — antes `trim().toLowerCase()`, que deixava "COCA-COLA 2L" e
    // "COCA COLA 2L" virarem dois itens na mesma nota
    const chaveNome = (n: string) => reguaDoNome(n)
    // ⛔ `paraEstoque`, nunca `input.itens`: ver a separação das listas acima
    for (const it of paraEstoque) {
      let itemId = it.mapeado.itemId
      if (it.mapeado.novo) {
        const k = chaveNome(it.mapeado.nome)
        const jaCriado = criadosNestaNota.get(k)
        // ⚠️ e confere também no CADASTRO: item com o mesmo nome que já existe no catálogo
        // é reusado em vez de duplicado (o dono pode ter criado antes, por outro caminho).
        // ⭐⭐ (16/11) A PORTA DO NOME — caminho AUTOMÁTICO: igual sob a régua (nome ou apelido, mesma
        // prateleira) USA o existente, e a grafia da nota vira apelido pra próxima casar sozinha
        const jaNoCatalogo = jaCriado
          ? null
          : await itemComMesmoNome(tx, companyId, it.mapeado.nome, it.mapeado.categoria ?? 'USO_INTERNO')
        if (jaCriado || jaNoCatalogo) {
          itemId = jaCriado ?? jaNoCatalogo!.id
          if (jaNoCatalogo) await registrarApelido(tx, companyId, jaNoCatalogo.id, it.mapeado.nome, userId ?? null)
        } else {
          const novo = await tx.stockItem.create({ data: { companyId, nome: it.mapeado.nome, unidadeControle: it.mapeado.unidadeControle, categoria: it.mapeado.categoria ?? 'USO_INTERNO', criadoVia: 'CONFERENCIA', criadoPorId: userId } })
          itemId = novo.id
          criadosNestaNota.set(k, novo.id)
          itensCadastrados++
        }
      }
      itemIdReal.set(it.nfeItemId, itemId)
      if (cnpj && it.cProd) {
        // ⭐ R179 ① — a conferência entra no CATÁLOGO (adiciona/confirma; nunca apaga a outra embalagem)
        await registrarConferenciaNoCatalogo(tx, {
          companyId, supplierCnpj: cnpj, cProd: it.cProd, itemId, unidadeNota: it.uCom ?? null,
          fator: it.mapeado.fatorConversao || 1, agora: new Date(), userId: userId ?? null,
        })
        await tx.stockSupplierProduct.upsert({
          where: { companyId_supplierCnpj_cProd: { companyId, supplierCnpj: cnpj, cProd: it.cProd } },
          create: { companyId, supplierCnpj: cnpj, cProd: it.cProd, xProd: it.xProd, itemId, fatorConversao: it.mapeado.fatorConversao, unidadeNota: it.uCom },
          update: { itemId, fatorConversao: it.mapeado.fatorConversao, unidadeNota: it.uCom },
        })
      }

      // ⭐⭐ O MAPA POR NOME (31/08) — é o que faz o trabalho de digitar o DANFE valer pra
      // próxima nota. Sem isto o dono digitava os itens, mapeava um a um, e na nota
      // seguinte do MESMO fornecedor recomeçava do zero ("0/0 mapeados").
      //
      // ⚠️ GRAVA NOS DOIS CASOS, com a ORIGEM diferente: nota com XML aprende
      // `origem: 'CODIGO'` (o vínculo nasceu de um identificador do fornecedor); nota
      // digitada aprende `origem: 'NOME'` (nasceu de um texto que alguém leu no papel).
      // O dono pediu essa distinção pra poder AUDITAR depois — se um dia der problema, ele
      // precisa saber por qual das duas réguas aquele item foi casado.
      const nomeNorm = normalizarBusca(it.xProd ?? '')
      if (cnpj && nomeNorm) {
        await tx.stockSupplierProdutoNome.upsert({
          where: { companyId_supplierCnpj_xProdNormalizado: { companyId, supplierCnpj: cnpj, xProdNormalizado: nomeNorm } },
          create: {
            companyId, supplierCnpj: cnpj, xProd: it.xProd ?? '', xProdNormalizado: nomeNorm,
            itemId, fatorConversao: it.mapeado.fatorConversao, unidadeNota: it.uCom,
            origem: it.cProd ? 'CODIGO' : 'NOME', criadoPorId: userId ?? null,
          },
          update: { itemId, fatorConversao: it.mapeado.fatorConversao, unidadeNota: it.uCom },
        })
      }

      /**
       * ⛔⛔ A OUTRA METADE DA EXCLUSÃO MÚTUA (20/10): esta linha é ESTOQUE, então o
       * aprendizado de *"é equipamento"* daquela chave **morre**.
       *
       * ⚠️ Roda em TODA linha de estoque, mesmo quando não havia nada a apagar — custa um
       * `deleteMany` que não acha nada e paga o dia em que o dono corrige uma classificação
       * errada. Sem os dois sentidos, a exclusão mútua seria mútua só no papel.
       */
      if (cnpj) {
        await esquecerDestinoEquipamento(tx, {
          companyId, supplierCnpj: cnpj, cProd: it.cProd || null, xProd: it.xProd || null,
        })
      }
    }

    // ⭐ R184 — a decisão de categoria/meio fica COM a nota (as parcelas podem virar conta depois)
    if (geraConta && input.classificacao) {
      const c = input.classificacao
      await tx.stockNfeClassificacao.upsert({
        where: { companyId_nfeId: { companyId, nfeId } },
        create: { companyId, nfeId, categoryId: c.categoryId, fonteCategoria: c.fonteCategoria, meio: c.meio ?? null, fonteMeio: c.meio ? c.fonteMeio ?? 'ESCOLHA' : null, definidaPorId: userId ?? null },
        update: { categoryId: c.categoryId, fonteCategoria: c.fonteCategoria, meio: c.meio ?? null, fonteMeio: c.meio ? c.fonteMeio ?? 'ESCOLHA' : null, definidaPorId: userId ?? null, definidaEm: new Date() },
      })
    }

    // (b) conferência
    const conference = await tx.stockReceiptConference.create({
      data: { companyId, nfeId, chave: nfe.chave, status: divergente ? 'DIVERGENTE_ACEITA' : 'CONFIRMADA', conferidoPorId: userId, confirmadoPorId: userId, confirmadoEm: new Date() },
    })
    /**
     * ⭐ TODAS as linhas entram na conferência — **inclusive as de equipamento**, com
     * `itemId` NULL. O dono conferiu a boleadora; o rastro de que ela foi recebida é um
     * fato, e apagá-lo pra "limpar" a conta do E2 seria trocar um alarme falso por um buraco.
     *
     * ⚠️ É exatamente por isso que o **E2 e o E16 precisam da régua única**
     * (`linhasDeEquipamento`): a linha existe, foi conferida, e não tem movimento.
     */
    for (const it of input.itens) {
      await tx.stockConferenceItem.create({
        data: { companyId, conferenceId: conference.id, nfeItemId: it.nfeItemId, itemId: itemIdReal.get(it.nfeItemId), xProd: it.xProd, cProd: it.cProd || null, qtdNota: it.qtdNota, unidadeNota: it.uCom, qtdRecebida: it.qtdRecebida, divergencia: !!it.motivo, motivo: it.motivo ?? null, fotoBase64: it.fotoBase64 ?? null },
      })
    }

    /**
     * ⭐⭐⭐ (b2) O CADASTRO DE EQUIPAMENTO — e o que ele **não** faz é o ponto:
     * nenhum `stockItem`, nenhum `criarMovimento`, nada somado em `valorEntrada`.
     *
     * ⚠️ A DATA é a **emissão da nota** (o fato), com fallback no `confirmadoEm` quando a nota
     * não declara — nunca `new Date()` cru, que faria a lista datar a compra pelo dia do
     * conserto (a cicatriz do *"o relógio nunca entra em decisão"*).
     *
     * ⛔ E o valor é o da LINHA (`qtdRecebida × vUnCom`), não o total da nota: nota mista tem
     * máquina E mercadoria, e o investido é só a parte da máquina.
     */
    let valorEquipamentos = 0
    for (const it of paraEquipamento) {
      const valor = round2(it.qtdRecebida * it.vUnCom)
      await registrarEquipamento(tx, {
        companyId,
        // ⚠️ o nome do DONO manda; o `xProd` da SEFAZ é o fallback (nunca registro sem nome)
        nome: it.equipamentoNome?.trim() || it.xProd,
        valor,
        quantidade: it.qtdRecebida,
        unidade: normalizarUnidade(it.unidadeEntrada || it.uCom) || 'UN',
        data: nfe.dataEmissao ?? new Date(),
        supplierCnpj: cnpj || null,
        supplierNome: input.fornecedor.nome,
        chave: nfe.chave,
        nfeId,
        nfeItemId: it.nfeItemId,
        conferenceId: conference.id,
        cProd: it.cProd || null,
        xProd: it.xProd,
        userId,
      })
      valorEquipamentos = round2(valorEquipamentos + valor)
    }

    // (c) movimentos ENTRADA_NF (qtd RECEBIDA; custo por unidade de controle = vUnCom/fator)
    let valorEntrada = 0
    const residuos: ResiduoDoItem[] = []
    // ⛔ `paraEstoque`: a linha de equipamento NÃO chega aqui, por construção
    for (const it of paraEstoque) {
      // ⚠️⚠️ CUSTO EM PRECISÃO CHEIA — arredondar AQUI perde dinheiro proporcional à
      // QUANTIDADE (29/08/2026). Caso real: BOX PAPER, 6.313 caixas de pizza. O custo
      // certo é 17.310,25 / 6.313 = 2,742145…; arredondado pra 2,74 e multiplicado dá
      // 17.297,62 — **R$ 12,63 a menos** do que a nota diz, num item só. A varredura
      // achou o mesmo padrão em 8 notas (SPAL, Menon, Dalmolin, Cancian: centavos).
      //
      // É a MESMA regra que o módulo já tinha aprendido duas vezes — na conclusão de
      // produção e na reunitização do pão (2,3125): **o ledger guarda precisão cheia;
      // quem arredonda é a LEITURA**. E não é só estética: com o fator certo,
      // qtdRecebida × (vUnCom/fator) == qCom × vUnCom == vProd **exato**, então o que
      // entra no estoque passa a bater ao centavo com o que a nota declara.
      // ⛔⛔ A UNIDADE DE ENTRADA PASSA PELA MESMA RÉGUA DO FATOR (05/09, guard do dono):
      // identidade só entre unidades IGUAIS; entre diferentes, fator conhecido — **nada de
      // fator 1 silencioso entre KG e UN**, que é como 12 quilos de leite em pó virariam
      // 12 latas sem ninguém decidir.
      const aval = avaliarUnidadeDeEntrada({
        unidadeNota: it.uCom, unidadeTributaria: it.uTrib, unidadeEntrada: it.unidadeEntrada,
        unidadeItem: it.mapeado.unidadeControle, fator: it.mapeado.fatorConversao,
      })
      if (!aval.ok) throw new Error(`${it.xProd}: ${aval.bloqueio}`)

      /**
       * ⛔⛔⛔ SUCESSO DISFARÇADO — A CORREÇÃO VIRAVA A ENTRADA E NÃO VIRAVA O ITEM (11/09).
       *
       * **Caso real:** NF 179646, QUEIJO MUSSARELA FATIADO 2KG. O dono trocou pra KG na
       * conferência (1 peça = 2 KG), o recibo disse *"16 UN → Recebido 32 · custo 34,45"* —
       * **conta certa** — e o ITEM continuou `unidadeControle: 'UN'`, somando os 32 KG com
       * as 8 peças antigas no mesmo saldo. `59,2 UN` é um número sem significado físico.
       *
       * ⭐ Agora a correção faz as TRÊS coisas na MESMA transação: converte a entrada (já
       * fazia), grava o fator no mapa (já fazia) e **reunitiza o item** — aqui, ANTES de o
       * movimento novo nascer, pra ele entrar já na régua nova e não ser convertido 2×.
       */
      const itemDoBanco = await tx.stockItem.findUnique({
        where: { id: itemIdReal.get(it.nfeItemId)! },
        select: { id: true, nome: true, unidadeControle: true, estoqueMin: true, estoqueMax: true },
      })
      if (aval.corrigida && itemDoBanco && normalizarUnidade(aval.unidade) !== normalizarUnidade(itemDoBanco.unidadeControle)) {
        try {
          await reunitizarNaTransacao(tx as unknown as PrismaClient, {
            companyId, itemId: itemDoBanco.id, fator: it.mapeado.fatorConversao || 1,
            unidadeControle: normalizarUnidade(aval.unidade) as 'KG' | 'UN' | 'LT',
            // ⚠️ o mapa deste (cnpj,cProd) já foi gravado com o fator certo alguns passos
            // acima; deixar o reunitizar multiplicá-lo de novo dobraria a próxima nota.
            ajustarFatorDasNotas: false,
            userId,
          }, itemDoBanco)
        } catch (e) {
          /**
           * ⛔⛔ NUNCA CONVERTE METADE E CALA (ordem do dono): se o item não pode reunitizar
           * agora — produção aberta com ele, ou linha numa terceira unidade —, a conferência
           * INTEIRA para com o motivo na tela. Gravar a entrada convertida deixando o item na
           * régua velha é exatamente o sucesso disfarçado que estamos consertando.
           */
          throw new Error(
            `${it.xProd}: a troca de unidade não pôde ser aplicada ao item — ${(e as Error).message}`,
          )
        }
      }

      const custoUnitario = custoNaUnidadeDeEntrada(it.vUnCom, it.mapeado.fatorConversao)
      const custoTotal = round2(it.qtdRecebida * custoUnitario)
      valorEntrada = round2(valorEntrada + custoTotal)
      try {
        await criarMovimento(tx, {
          companyId, itemId: itemIdReal.get(it.nfeItemId)!, tipo: 'ENTRADA_NF',
          quantidade: it.qtdRecebida, custoUnitario, custoTotal,
          receiptId: conference.id, nfeChave: nfe.chave, nItem: nItemDe.get(it.nfeItemId) ?? null, origem, criadoPorId: userId,
          confirmouResiduo: input.confirmouResiduo,
        })
      } catch (e) {
        /**
         * ⭐ 23/12 (A) — o resíduo é PERGUNTA: junta o de CADA item e pergunta UMA vez, depois do laço (a transação
         * desfaz tudo). ⚠️ O `criarMovimento` pergunta ANTES de gravar qualquer linha daquele movimento — pular aqui
         * não deixa meio-movimento. Qualquer outra recusa segue como sempre.
         */
        const c = e instanceof MovementInvalidError ? e.culpado : undefined
        if (c?.code !== 'RESIDUO_AO_CRUZAR_O_ZERO') throw e
        if (!residuos.some((r) => r.itemId === c.itemId)) residuos.push({ itemId: c.itemId, item: c.nome, residuo: c.residuo ?? 0, explicacao: (e as Error).message })
        continue
      }
      if (custoAConfirmar.has(it.nfeItemId)) {
        await tx.stockCustoConfirmado.create({ data: { companyId, itemId: itemIdReal.get(it.nfeItemId)!, custo: custoPorUnidadeDeEstoque(it.vUnCom, it.mapeado.fatorConversao || 1), conferenceId: conference.id, nfeItemId: it.nfeItemId, confirmadoPorId: userId } })
      }

      // ⭐⭐ O RASTRO DA CORREÇÃO — só quando houve correção de verdade. A NOTA fica como
      // veio (12 KG, assinada); o que se registra é o que o dono conferiu. E é daqui que
      // sai o aprendizado por (fornecedor, cProd) na próxima nota.
      if (aval.corrigida) {
        await tx.stockUnidadeCorrigida.create({
          data: {
            companyId, supplierCnpj: cnpj, cProd: it.cProd || null,
            nfeItemId: it.nfeItemId, conferenceId: conference.id, itemId: itemIdReal.get(it.nfeItemId),
            unidadeNota: normalizarUnidade(it.uCom), qtdNota: it.qtdNota,
            unidadeEntrada: aval.unidade, qtdEntrada: it.qtdRecebida,
            fatorConversao: it.mapeado.fatorConversao || 1, corrigidoPorId: userId,
          },
        })
      }
    }
    // ⭐ 23/12 (A) — a pergunta do resíduo, UMA vez, com todos os itens (a 1ª frase continua sendo a mensagem)
    if (residuos.length) {
      const c = residuos[0]!
      throw new MovementInvalidError(c.explicacao, { itemId: c.itemId, nome: c.item, saldoDepois: 0, valorDepois: c.residuo, code: 'RESIDUO_AO_CRUZAR_O_ZERO', residuo: c.residuo, residuos })
    }

    // (d) contas a pagar SUGERIDO (ponte OFF)
    //
    // ⭐⭐⭐ NA CORTESIA, ESTE BLOCO INTEIRO NÃO RODA — é aqui que a cobrança nasceria.
    //
    // ⚠️ O corte é NESTE ponto, e não no `enviarParaContasPagar` lá fora, porque a
    // `StockPayableSuggestion` **é** o gatilho: a ponte dispara "sempre que existe sugestão
    // com `dVenc != null`", sem flag nenhuma (`ponte-contas-pagar.ts:316`). Sugestão que não
    // nasce é conta a pagar que não existe — e também nada na fila do A DEFINIR e nada pro
    // F5 vigiar. *Cortar depois deixaria a dívida nascer pra ser apagada em seguida.*
    //
    // ⛔ E repare no que fica FORA deste `if`: `criarMovimento` (acima) já rodou com o
    // `custoUnitario` da nota. A cortesia muda o lado do dinheiro e **nada** no estoque —
    // mesma porta, mesmo custo médio, mesmo invariante E16.
    if (input.cortesia) {
      await tx.stockNfeCortesia.create({
        data: {
          companyId, nfeId, chave: nfe.chave,
          motivo: input.cortesiaMotivo?.trim() || null,
          marcadaPorId: userId,
        },
      })
    }
    for (const d of input.cortesia ? [] : dups) {
      await tx.stockPayableSuggestion.create({ data: { companyId, nfeId, chave: nfe.chave, supplierCnpj: cnpj || null, supplierNome: input.fornecedor.nome, nDup: d.nDup, dVenc: d.dVenc, valor: d.vDup } })
    }
    // ⭐⭐ NOTA SEM BOLETO TAMBÉM VIRA SUGESTÃO — com `dVenc = null` ("A DEFINIR").
    //
    // ⛔ MEDIDO EM PROD (03/09): **21 notas · R$ 8.588,75** passaram por aqui sem gerar
    // sugestão nenhuma, porque o laço acima roda sobre as DUPLICATAS e elas não têm. Pix e
    // dinheiro combinados com o fornecedor viravam dívida invisível: o dinheiro sai e nunca
    // aparece no fluxo de caixa. ⚠️ E o juiz também não via — o F3 vigia sugestão parada, e
    // sugestão que não nasce não pára (a cegueira do E15).
    if (!dups.length && !input.cortesia) {
      // ⭐⭐ O BOLETO DE PAPEL (04/09): o XML não traz duplicata, mas o boleto veio junto com a
      // mercadoria e o dono SABE o vencimento. Digitar aqui — na hora em que a informação
      // está na mão dele — faz o payable nascer no fluxo normal, sem passar pelo A DEFINIR.
      //
      // ⚠️ E É OPCIONAL: nota de pix combinado segue direto pro A DEFINIR. **A apurar > número
      // inventado** — obrigar uma data aqui só produziria data falsa.
      const doPapel = input.pagamento?.parcelas ?? []
      if (doPapel.length) {
        for (const [i, p] of doPapel.entries()) {
          const sug = await tx.stockPayableSuggestion.create({
            data: {
              companyId, nfeId, chave: nfe.chave, supplierCnpj: cnpj || null,
              supplierNome: input.fornecedor.nome,
              nDup: doPapel.length > 1 ? `P${String(i + 1).padStart(2, '0')}` : null,
              dVenc: p.dVenc, valor: round2(p.valor),
            },
          })
          // ⭐ o rastro nasce junto: data sem quem-decidiu é número sem dono
          await registrarVencimentoNoRecebimento(tx, companyId, sug.id, p.dVenc, userId)
        }
      } else {
        await tx.stockPayableSuggestion.create({
          data: {
            companyId, nfeId, chave: nfe.chave, supplierCnpj: cnpj || null,
            supplierNome: input.fornecedor.nome, nDup: null,
            dVenc: null, // ⚠️ NUNCA uma data inventada: sem documento, quem sabe é o dono
            valor: round2(nfe.vNF ?? 0),
          },
        })
      }
    }

    // (e) tira da fila
    // ⛔ R178 ④ — troca CONDICIONAL: se outra aba confirmou/arquivou no meio, count 0 → 409 e a
    // transação inteira volta (nenhum movimento, conta ou conferência fica de meia-gravação)
    const saiuDaFila = await tx.stockNfe.updateMany({ where: { id: nfeId, companyId, status: 'AGUARDANDO_MERCADORIA' }, data: { status: 'CONFIRMADA' } })
    if (saiuDaFila.count !== 1) throw new StatusDaNotaError('Esta nota saiu da fila enquanto você conferia — nada foi gravado.', 409)

    // ⚠️ `movimentos` conta o que de fato virou movimento — `input.itens.length` passaria a
    // mentir na nota mista (diria 4 movimentos numa nota com 3 itens + 1 máquina).
    return {
      conferenceId: conference.id, valorEntrada, movimentos: paraEstoque.length,
      payableSugeridas: dups.length, valorEquipamentos,
    }
  })

  // fora da transação: saldo + Confirmação SEFAZ (falha não desfaz o recebimento físico)
  await recomputeSaldoCache(prisma, companyId)
  let sefaz: ConfirmResult['sefaz'] = null
  // ⭐ R178 ③ — o limite OFICIAL da troca (2 por tipo, 90 dias): receber uma nota que já tinha outra
  // manifestação conclusiva É uma troca — vale a última, mas só dentro do limite. Fora dele, não chama a SEFAZ.
  const bloqueio = bloqueioDaManifestacao({
    enviadosDoTipo: await prisma.stockSefazEvent.count({ where: { companyId, chave: nfe.chave, tpEvento: TP_EVENTO.CONFIRMACAO, status: 'ENVIADO' } }),
    prazo: situacaoDoPrazo(autorizacaoDoXml((await prisma.stockNfe.findUnique({ where: { id: nfeId }, select: { docXml: true } }))?.docXml), diaBr(new Date()), false),
  })
  if (bloqueio) {
    sefaz = { ok: false, cStat: 'BLOQUEADO', xMotivo: bloqueio === 'LIMITE' ? 'Limite oficial: esta nota já tem 2 Confirmações registradas.' : 'Prazo oficial de 90 dias da autorização vencido — a SEFAZ já considera a operação confirmada.' }
  } else {
    try {
      const r = await enviarEvento({ companyId, chave: nfe.chave, tpEvento: TP_EVENTO.CONFIRMACAO })
      sefaz = { ok: r.ok, cStat: r.cStat, xMotivo: r.xMotivo, nProt: r.nProt }
    } catch (e) {
      sefaz = { ok: false, cStat: 'ERRO', xMotivo: (e as Error).message }
    }
  }

  return { ...conf, itensCadastrados, divergente, sefaz, equipamentos: paraEquipamento.length }
}
