'use client'

// ESTOQUE FASE 1 item 2 — a tela de CONFERÊNCIA, UMA só (REGRA 4). Serve o preview
// (modo teste, dado ilustrativo) E a nota real (read-only enquanto o CONFIRMAR não
// liga). Mobile-first + desktop. Foto por webcam (desktop) OU câmera (celular).

import { Fragment, useEffect, useMemo, useState } from 'react'
import { useEscape } from '@/lib/hooks/use-dismissivel'
import { AvisoDoModo } from './aviso-do-modo'
import { Check, Search, Camera, AlertTriangle, Store, X, ChevronRight, Eye, Loader2, PackageCheck, Keyboard, Receipt } from 'lucide-react'
import { sugerirFator, placeholderFator } from '@/lib/stock/unidade-fator'
import { interpretarAjusteQtd } from '@/lib/stock/ajuste-quantidade'
import { ItensManuaisEditor } from './itens-manuais-editor'
import { EditorParcelas, type ParcelaEditavel } from './editor-parcelas'
import { sanitizarQtd, valorQtd, textoQtd, descreverQtd, aceitaFracao } from '@/lib/stock/quantidade'
import { filtrarPorBusca } from '@/lib/busca-texto'
import { avaliarUnidadeDeEntrada, normalizarUnidade } from '@/lib/stock/unidade-de-entrada'
import type { CategoriaEstoque } from '@/lib/stock/sugestoes'
import type { CategoryLite } from '@/lib/transacoes/category-search'
import type { SituacaoDoPrazo } from '@/lib/stock/recebimentos/prazo-sefaz'
import type { Embalagem } from '@/lib/stock/recebimentos/embalagem'
import { CabecaDaNota } from '@/components/recebimentos/cabeca-da-nota'
import { SeletorDeEmbalagem, ContaDaSentinela, embalagemDaLinha } from '@/components/recebimentos/embalagem-da-linha'
import type { ReguaDaLinha } from '@/lib/stock/recebimentos/pergunta-da-linha'
import { montarCorpoDoConfirmar, type ItemDoCorpo } from '@/lib/stock/recebimentos/corpo-do-confirmar'
import { PortaDoPagamentoV3, provaDasParcelas, type PortaDoPagamento, type EscolhaDaCategoria, type EscolhaDoMeio } from '@/components/recebimentos/porta-do-pagamento'
import { cadastrarFornecedorDaNota } from '@/components/recebimentos/cadastrar-fornecedor'
import { BarraDeFechamento, faltasDaNota, avisosDaNota, type OQueGrava } from '@/components/recebimentos/barra-de-fechamento'
import { DialogoRecusar } from '@/components/recebimentos/dialogos'
import {
  OPCOES_DO_FUNIL, VALOR_EQUIPAMENTO_NO_FUNIL, escolhaDoFunil, ehEquipamento,
  DESTINO_EQUIPAMENTO, type DestinoDaLinha,
} from '@/lib/stock/destino-da-linha'

export type Unidade = 'KG' | 'UN' | 'LT'
/**
 * ⭐⭐ A CATEGORIA E O FUNIL VÊM DO DONO ÚNICO (`destino-da-linha.ts`), não de uma lista
 * escrita aqui (20/10 — REGRA 4).
 *
 * ⛔ A lista desta tela era uma SEGUNDA cópia do vocabulário de categoria de estoque, e
 * **ela é exatamente o lugar onde "🏭 Equipamento" ia nascer como se fosse uma categoria**.
 * Com o funil vindo da porta única, `EQUIPAMENTO` entra como **DESTINO** e nenhum leitor
 * de estoque precisa aprender a excluí-la.
 */
export type Categoria = CategoriaEstoque
const MOTIVOS = ['FALTOU', 'SOBROU', 'AVARIA', 'RECUSADO'] as const
type Motivo = (typeof MOTIVOS)[number]
/** R188 ⑧ — os motivos na língua da lei (faltou · sobrou · avaria · recusado) */
const MOTIVO_LABEL: Record<Motivo, string> = { FALTOU: 'faltou', SOBROU: 'sobrou', AVARIA: 'avaria', RECUSADO: 'recusado' }
const brlNum = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const iniciaisDaLinha = (x: string) => x.replace(/[^A-Za-zÀ-ú ]/g, ' ').split(/\s+/).filter((w) => w.length > 1).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '·'
const AVAS_DA_LINHA = ['a-ver', 'a-ros', 'a-amb', 'a-ind', 'a-slt', 'a-red'] as const
const avatarDaLinha = (x: string) => AVAS_DA_LINHA[[...x].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0) % AVAS_DA_LINHA.length]

export interface ConfItem {
  nfeItemId: string; xProd: string; cProd: string; ncm: string; uCom: string; qCom: number; vUnCom: number; vProd: number
  /** ⭐ CFOP da linha (04/11) — só pro selo "parece bonificação". SUGERE, não decide.
   *  ⚠️ Este tipo é uma 2ª cópia do `ConfItem` de `lib/stock/conference.ts` (dívida antiga,
   *  anotada e NÃO ampliada neste sprint): os dois precisam ganhar o campo junto. */
  cfop?: string | null
  mapeado: { itemId: string; nome: string; unidadeControle: Unidade; fatorConversao: number } | null
  /** ⭐ 05/09: o que o dono corrigiu da última vez neste (fornecedor, cProd) */
  correcaoAnterior?: { unidadeNota: string; unidadeEntrada: string; em: string } | null
  /** ⭐ o que o sistema sugere sobre a unidade, com o motivo — sugere, não decide */
  sugestaoDeUnidade?: string | null
  /** ⭐ destino APRENDIDO deste produto (ausente = ESTOQUE). Ver `destino-da-linha.ts`. */
  destino?: DestinoDaLinha | null
  sugestao: { nome: string; unidade: Unidade | null; categoria: Categoria }
  uTrib?: string; fatorNota?: number | null // dupla unidade da NF-e (o fator vem da nota)
  /** ⭐ R179 — o catálogo de embalagens do código, a régua da sentinela e a prova da própria nota */
  catalogo?: Embalagem[]; historicoDeCusto?: number[]; custoConfirmado?: number | null; provaDaNota?: number | null; vUnTrib?: number | null
}
export interface Duplicata { nDup: string | null; valor: number; dVenc: string | null; jaEnviada: boolean }
export interface ConferenciaData {
  modoTeste: boolean
  fornecedor: { nome: string; cnpj: string; uf: string; jaCadastrado: boolean }
  dataEmissao: string | null
  valorNota: number | null
  itens: ConfItem[]
  /** PONTE 1 — boletos da nota (podem não existir: nota sem duplicata é compra à vista) */
  duplicatas?: Duplicata[]
  /** ⭐ o combinado difere da nota? (renegociação pós-nota, 29/08) */
  renegociada?: boolean
  motivoRenegociacao?: string | null
  /** o que a NOTA diz — referência ao lado do combinado, nunca editável */
  duplicatasXml?: Array<{ nDup: string | null; valor: number; dVenc: string | null }>
  /** o fornecedor já existe no FINANCEIRO? (o do estoque é `fornecedor.jaCadastrado`) */
  fornecedorNoFinanceiro?: boolean
  /** o usuário pode criar conta a pagar? (stock.manage) */
  podeEnviarBoletos?: boolean
  /** ⭐ R184 — a sugestão da porta do pagamento (regra → história; nunca vale sem clique) */
  pagamentoSugerido?: {
    supplierId: string | null
    categoria: { categoryId: string; nome: string; fonte: 'REGRA' | 'HISTORIA'; regraId: string | null } | null
    meio: { meio: string; fonte: 'REGRA' | 'HISTORIA' } | null
    jaEscolhida: { categoryId: string; meio: string | null } | null
  }
}
export interface ItemExistente {
  id: string; nome: string; unidadeControle: string; categoria: string
  /**
   * ⭐ 23/09 — o saldo VIAJA, e **nunca filtra**. Régua do dono: *"o universo COMPRAVEL
   * NUNCA esconde item por saldo; item negativo é quem MAIS precisa aparecer no
   * recebimento — a entrada é o conserto."* Ele serve pra a linha AVISAR.
   */
  saldo?: number
}

export interface MapeadoSel { itemId: string; nome: string; unidadeControle: Unidade; categoria?: Categoria; fatorConversao: number; novo: boolean }

interface Estado {
  mapeado: MapeadoSel | null
  /**
   * ⭐⭐ O DESTINO DA LINHA — `EQUIPAMENTO` significa *"isto NÃO é estoque"*.
   *
   * ⛔ Ele é campo PRÓPRIO, ao lado do `mapeado`, nunca um valor de categoria: a pergunta
   * *"que item de estoque é este?"* e a pergunta *"isto é estoque?"* são diferentes, e
   * colapsá-las obrigaria todo leitor de estoque a aprender a excluir um caso.
   */
  destino?: DestinoDaLinha | null
  /** ⭐ o nome do EQUIPAMENTO como o dono escreveu (só existe quando o destino é equipamento) */
  equipamentoNome?: string | null
  qtdRecebida: number
  /** ⭐ 05/09: a unidade que o dono conferiu, quando a nota veio errada (null = a da nota) */
  unidadeEntrada?: string | null
  motivo: Motivo | null
  fotoBase64: string | null
}

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const fmtCnpj = (c: string) => (c ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : '—')
// TZ-safe: formata do próprio texto (YYYY-MM-DD…) sem new Date (evita rolar o dia).
const fmtDia = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—')

async function comprimirFoto(file: File): Promise<string> {
  const img = document.createElement('img')
  const url = URL.createObjectURL(file)
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url })
  const max = 800
  const scale = Math.min(1, max / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  URL.revokeObjectURL(url)
  return c.toDataURL('image/jpeg', 0.6)
}

interface EfeitoNoItem {
  unidadeControle: string; unidadeNova: string
  antes: { saldo: number; valor: number }; depois: { saldo: number }
  plano: { converte: unknown[]; jaEstaCerto: unknown[]; naoSeiConverter: unknown[] }
  fichas: unknown[]; bloqueios: string[]
}
const brlPequeno = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** ⭐ R186 — a esteira: a nota anterior/seguinte NA ORDEM DECLARADA da fila, e o prazo SEFAZ da nota (R183) */
export interface NavDaNota {
  filaHref: string
  anterior: string | null
  proxima: string | null
  proximaNome: string | null
  posicao: { n: number; de: number } | null
  prazo: SituacaoDoPrazo | null
}

export function ConferenciaView({ data, itensExistentes, companyId, nfeId, podeConfirmar, nav }: {
  data: ConferenciaData; itensExistentes: ItemExistente[]
  companyId?: string; nfeId?: string; podeConfirmar?: boolean
  nav?: NavDaNota | null
}) {
  const [fornCadastrado, setFornCadastrado] = useState(data.fornecedor.jaCadastrado)
  // ⭐ B5 (v4) — o cadastro feito pelo botão do cabeçalho também vale pro "cadastrar no financeiro?" do pagamento
  const [fornNoFinanceiro, setFornNoFinanceiro] = useState(data.fornecedorNoFinanceiro)
  const [estado, setEstado] = useState<Record<string, Estado>>(() => {
    const init: Record<string, Estado> = {}
    // ⭐ o destino aprendido entra PRÉ-PREENCHIDO (item 2 do brief) — e o dono pode trocar
    for (const it of data.itens) init[it.nfeItemId] = { mapeado: it.mapeado ? { ...it.mapeado, novo: false } : null, destino: it.destino ?? null, qtdRecebida: it.qCom * (it.mapeado?.fatorConversao ?? 1), motivo: null, fotoBase64: null }
    return init
  })
  const [sheetItem, setSheetItem] = useState<ConfItem | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  /** ⭐ 23/09 — a pergunta do resíduo (item negativo que esta nota vai consertar) */
  // ⭐ 23/12 (A) — a pergunta do resíduo: uma linha por item (o número), a explicação de hoje no ⓘ
  const [perguntaResiduo, setPerguntaResiduo] = useState<{ itemId: string; item: string; residuo: number; explicacao: string }[] | null>(null)
  const [recibo, setRecibo] = useState<any | null>(null)
  // nota só-resumo: o dono opta por digitar os itens do DANFE de papel
  const [digitando, setDigitando] = useState(false)
  // PONTE 1 — boletos: marcados por default (o dono VÊ e confirma; nada entra às cegas)
  const dupsPendentes = (data.duplicatas ?? []).filter((d) => !d.jaEnviada)
  // ⭐⭐ O BOLETO DE PAPEL (04/09): o XML não traz duplicata, mas o boleto veio com a
  // mercadoria. Digitar aqui — na hora em que a informação está na mão — faz o payable nascer
  // no fluxo normal, em vez de virar "A DEFINIR" e cobrar uma segunda visita.
  // ⚠️ OPCIONAL: vazio = "a definir", que é o certo pra pix/dinheiro combinado.
  const semDuplicataNoXml = (data.duplicatas ?? []).length === 0
  const [parcelasPapel, setParcelasPapel] = useState<{ dVenc: string; valor: string }[]>([])
  // ⭐⭐ A RESPOSTA EXPLÍCITA "sem data, defino depois" (13/09). O estado final é o mesmo
  // de antes (A DEFINIR); o que muda é que ele passa a ser uma ESCOLHA. **O silêncio era
  // a fábrica das 21 notas** (R$ 8.588,75 fora do fluxo de caixa, sem alarme nenhum).
  const [semDataDefinirDepois, setSemDataDefinirDepois] = useState(false)
  /** ⭐ CORTESIA/BONIFICAÇÃO (04/11) — nasce FALSO: marcar é gesto do dono, nunca default */
  const [cortesia, setCortesia] = useState(false)
  const [boletos, setBoletos] = useState<string[]>(() => dupsPendentes.map((d) => d.nDup ?? ''))
  // ⭐ ajustar parcelas (renegociação pós-nota) — REGRA 9: hook no topo, longe do JSX
  const [editandoParcelas, setEditandoParcelas] = useState(false)
  const [salvandoParcelas, setSalvandoParcelas] = useState(false)
  const [cadastrarForn, setCadastrarForn] = useState(true)
  // ⭐⭐ RECEBIMENTOS v3 (R179 ① · R184 · R185) — o que a pele nova acrescenta. REGRA 9: hooks no TOPO.
  /** a pessoa RESPONDEU a pergunta da embalagem desta linha (gesto; o servidor trava sem ele) */
  const [respondidas, setRespondidas] = useState<Record<string, boolean>>({})
  /**
   * ⭐ A1 (22/12, conserto único) — a RÉGUA do item escolhido NA TELA (linha mapeada ou trocada aqui, pra item que já existe):
   * a mesma `reguaDaLinha` do servidor, pela rota `…/regua`. `regua: null` = buscando (a linha conta como "embalagem").
   */
  const [reguas, setReguas] = useState<Record<string, { itemId: string; regua: ReguaDaLinha | null }>>({})
  /** ⭐ A2 — as linhas que o SERVIDOR acusou no 422 de embalagem: acendem com a mesma pergunta (a tela nunca fica cega) */
  const [acusadas, setAcusadas] = useState<Record<string, boolean>>({})
  const [categoria, setCategoria] = useState<EscolhaDaCategoria | null>(null)
  const [meio, setMeio] = useState<EscolhaDoMeio | null>(null)
  const [lembrar, setLembrar] = useState(false)
  const [categorias, setCategorias] = useState<CategoryLite[]>([])
  const [recusandoNota, setRecusandoNota] = useState(false)
  // ⭐ A1 — linha mapeada/trocada NA TELA pra item existente: busca a régua desse item (a MESMA do servidor).
  // Falha de rede → fica a régua da carga (como antes) e o 422 do servidor (A2) acende a linha.
  useEffect(() => {
    if (!companyId || !nfeId) return
    for (const it of data.itens) {
      const e = estado[it.nfeItemId]
      if (!e?.mapeado || e.mapeado.novo || ehEquipamento(e.destino) || e.mapeado.itemId === it.mapeado?.itemId) continue
      const itemId = e.mapeado.itemId
      if (reguas[it.nfeItemId]?.itemId === itemId) continue
      setReguas((r) => ({ ...r, [it.nfeItemId]: { itemId, regua: null } }))
      const vazia: ReguaDaLinha = { catalogo: it.catalogo ?? [], historicoDeCusto: [], custoConfirmado: null }
      fetch(`/api/empresas/${companyId}/estoque/recebimentos/${nfeId}/regua?nfeItemId=${encodeURIComponent(it.nfeItemId)}&itemId=${encodeURIComponent(itemId)}`)
        .then(async (r) => (r.ok ? ((await r.json()).regua as ReguaDaLinha) : vazia))
        .catch(() => vazia)
        .then((regua) => setReguas((r) => (r[it.nfeItemId]?.itemId === itemId ? { ...r, [it.nfeItemId]: { itemId, regua } } : r)))
    }
  }, [estado, companyId, nfeId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!companyId) return
    fetch(`/api/empresas/${companyId}/categorias`).then((r) => r.json())
      .then((j) => setCategorias(((j.categorias ?? []) as CategoryLite[]).filter((c) => c.type !== 'INCOME')))
      .catch(() => setCategorias([]))
  }, [companyId])
  /**
   * ⭐⭐⭐ O EFEITO DA TROCA DE UNIDADE NO ITEM, buscado do servidor (11/09/2026).
   *
   * ⛔ O dono: *"Preview mostra o efeito nos três antes do confirmar"*. A conta vem da
   * MESMA função que o confirmar vai executar (`previewReunitizar`) — se a tela calculasse
   * por conta própria, ela prometeria um resultado que o servidor não entrega, que é
   * exatamente o sucesso disfarçado que esta rodada está consertando.
   */
  const [efeitoNoItem, setEfeitoNoItem] = useState<Record<string, EfeitoNoItem | null>>({})

  /**
   * ⭐ LINHA DE EQUIPAMENTO JÁ ESTÁ RESPONDIDA — ela não espera item de estoque.
   *
   * ⛔ Sem esta isenção o dono ficaria travado: o funil diz *"isto não é estoque"* e o botão
   * cobraria um mapeamento que, por definição, não existe — o beco que a casa proíbe.
   */
  const totalMapeado = useMemo(
    () => data.itens.length > 0 && data.itens.every((it) => {
      const e = estado[it.nfeItemId]
      return ehEquipamento(e?.destino) || !!e?.mapeado
    }),
    [data.itens, estado],
  )

  /**
   * ⭐⭐ O PAGAMENTO FOI RESPONDIDO? (13/09)
   *
   * ⚠️ Isto é UX — **a trava de verdade é o servidor** (`confirmarConferencia` recusa).
   * O botão desabilitado existe pra o dono não clicar e levar um erro; se esta tela fosse
   * a única guardiã, o dia em que a rota for chamada por outro caminho a fábrica das 21
   * reabriria — que é exatamente como elas entraram.
   */
  /**
   * ⭐ O CFOP SUGERE — e só. 1910/2910 (entrada) e 5910/6910 (o espelho que o emitente
   * escreve) são os códigos de brinde/bonificação. ⛔ Ele pinta um selo e **não** marca a
   * caixa: medido em prod, notas 5910 desta empresa vieram COM boleto (notas mistas, parte
   * brinde parte venda). *Heurística sugere; nunca decide em silêncio.*
   */
  const cfopDeBonificacao = useMemo(() => {
    const cfops = new Set(data.itens.map((i) => i.cfop).filter(Boolean))
    for (const c of ['1910', '2910', '5910', '6910']) if (cfops.has(c)) return c
    return null
  }, [data.itens])

  const pagamentoRespondido = useMemo(() => {
    if (!semDuplicataNoXml) return true // a nota trouxe boleto: não há o que perguntar
    if (cortesia) return true // ⭐ "não vai ser paga" é uma resposta
    if (semDataDefinirDepois) return true
    return parcelasPapel.length > 0 && parcelasPapel.every((p) => p.dVenc && Number(p.valor.replace(',', '.')) > 0)
  }, [semDuplicataNoXml, cortesia, semDataDefinirDepois, parcelasPapel])
  const divergencias = useMemo(() => data.itens.filter((it) => { const e = estado[it.nfeItemId]; return e && Math.abs(e.qtdRecebida - it.qCom * (e.mapeado?.fatorConversao ?? 1)) > 0.0001 }).length, [data.itens, estado])
  const setItem = (id_: string, patch: Partial<Estado>) => setEstado((s) => ({ ...s, [id_]: { ...s[id_], ...patch } }))

  // ⭐ R184 — as 3 portas são as MESMAS de hoje (o estado é o mesmo): só a escolha ficou explícita
  const porta: PortaDoPagamento | null = cortesia ? 'CORTESIA' : semDataDefinirDepois ? 'SEM_DATA' : parcelasPapel.length ? 'VENCIMENTO' : null
  const escolherPorta = (p: PortaDoPagamento) => { setCortesia(p === 'CORTESIA'); setSemDataDefinirDepois(p === 'SEM_DATA'); if (p !== 'VENCIMENTO') setParcelasPapel([]) }
  const linhasDeEstoque = data.itens.filter((it) => !ehEquipamento(estado[it.nfeItemId]?.destino))
  const geraConta = !cortesia && linhasDeEstoque.length > 0
  // ⭐ R179 ① + R192 ③ — as linhas cuja embalagem pede resposta (sentinela FORA, embalagem nova ou "a confirmar"):
  // a MESMA régua pura do servidor (`embalagemDaLinha`); a linha diz "embalagem" e a barra lista em "falta"
  /** a linha foi mapeada/trocada NA TELA pra um item existente (≠ do que veio na carga) → a régua da carga não serve */
  const itemMudouNaTela = (it: ConferenciaData['itens'][number]) => {
    const e = estado[it.nfeItemId]
    return !!e?.mapeado && !e.mapeado.novo && !ehEquipamento(e.destino) && e.mapeado.itemId !== it.mapeado?.itemId
  }
  const reguaDe = (it: ConferenciaData['itens'][number]): ReguaDaLinha | null => {
    if (!itemMudouNaTela(it)) return { catalogo: it.catalogo ?? [], historicoDeCusto: it.historicoDeCusto ?? [], custoConfirmado: it.custoConfirmado ?? null }
    const r = reguas[it.nfeItemId]
    return r && r.itemId === estado[it.nfeItemId]!.mapeado!.itemId ? r.regua : null
  }
  const embalagemDe = (it: ConferenciaData['itens'][number]) => {
    const e = estado[it.nfeItemId]
    if (!e?.mapeado || ehEquipamento(e.destino)) return null
    const regua = reguaDe(it)
    if (!regua) return null // buscando a régua do item escolhido: conta em `reguasBuscando`
    const emb = embalagemDaLinha({ uCom: it.uCom, vUnCom: it.vUnCom, fator: e.mapeado.fatorConversao || 1, catalogo: regua.catalogo, historicoDeCusto: regua.historicoDeCusto, custoConfirmado: regua.custoConfirmado, cProd: it.cProd || null, respondida: !!respondidas[it.nfeItemId] })
    // A2 — acusada pelo servidor e ainda sem resposta: pergunta, mesmo que a régua da tela não pergunte
    return acusadas[it.nfeItemId] && !respondidas[it.nfeItemId] ? { ...emb, pendente: true } : emb
  }
  const reguasBuscando = data.itens.filter((it) => { const e = estado[it.nfeItemId]; return !!e?.mapeado && !ehEquipamento(e.destino) && !reguaDe(it) }).length
  const perguntasPendentes = data.itens.filter((it) => embalagemDe(it)?.pendente).length + reguasBuscando
  const provaParcelas = provaDasParcelas(parcelasPapel, data.valorNota)
  // ⭐ R185 — o que FALTA (trava o botão) e o que o confirmar VAI GRAVAR
  const faltas = faltasDaNota({
    semItem: data.itens.filter((it) => { const e = estado[it.nfeItemId]; return !e?.mapeado && !ehEquipamento(e?.destino) }).length,
    perguntasDeEmbalagem: perguntasPendentes, geraConta, categoriaOk: !!categoria, semDuplicataNoXml, porta,
    parcelasComData: parcelasPapel.length > 0 && parcelasPapel.every((x) => !!x.dVenc), parcelasFecham: provaParcelas.fecha,
  })
  // ⭐ B4 (v4) — a divergência sem motivo ACENDE (a mesma régua da coluna "divergência"); só informa: a rota não exige
  const avisos = avisosDaNota({ divergenciaSemMotivo: data.itens.filter((it) => { const e = estado[it.nfeItemId]; return !!e && !e.motivo && Math.abs(e.qtdRecebida - it.qCom * (e.mapeado?.fatorConversao ?? 1)) > 0.0001 }).length })
  const grava: OQueGrava = (() => {
    const porUnidade = new Map<string, number>()
    for (const it of data.itens) { const e = estado[it.nfeItemId]; if (e?.mapeado && !ehEquipamento(e.destino)) porUnidade.set(e.mapeado.unidadeControle, (porUnidade.get(e.mapeado.unidadeControle) ?? 0) + e.qtdRecebida) }
    const como = !semDuplicataNoXml ? `${boletos.length} ${boletos.length === 1 ? 'boleto' : 'boletos'} da nota` : porta === 'VENCIMENTO' ? `${parcelasPapel.length} ${parcelasPapel.length === 1 ? 'parcela' : 'parcelas'}` : porta === 'SEM_DATA' ? 'sem data' : '—'
    return { estoque: [...porUnidade].map(([unidade, qtd]) => ({ unidade, qtd })), conta: geraConta ? { valor: data.valorNota ?? 0, como } : null, sefaz: true, equipamentos: data.itens.length - linhasDeEstoque.length }
  })()
  const somaItens = data.itens.reduce((t, it) => t + (it.vProd ?? 0), 0)

  /**
   * ⚠️ REGRA 9 — hook no TOPO, longe do JSX. Busca o efeito só das linhas em que a unidade
   * de entrada REALMENTE difere da régua do item; nas outras nada muda e nada é buscado.
   */
  useEffect(() => {
    let vivo = true
    /**
     * ⛔⛔⛔ **REUNITIZAR O ITEM NUNCA É EFEITO COLATERAL DO RECEBIMENTO (24/09).**
     *
     * **O caso do dono:** nota do ALAN com *"SAL CISNE REFINADO 1KG · 10 UN · R$ 4,79"*
     * apontada pro `sal` (controlado em **KG**) — e o preview propunha ***"o item passa a
     * ser controlado em UN"***, com **41 movimentos e 18 fichas** convertidos.
     *
     * ⚠️ **SÃO DUAS PERGUNTAS DIFERENTES que "a unidade difere" não separa:**
     *   - **a nota veio noutra unidade** (`uCom` ≠ régua do item) → isso é o **FATOR**, e
     *     converte **SÓ A ENTRADA**: *1 UN da nota = 1 KG* → entram 10 KG a R$ 4,79/KG.
     *     O item continua em KG e as 18 fichas ficam intactas. **É o caso comum.**
     *   - **o dono CORRIGIU a unidade de entrada** (`unidadeEntrada` preenchida) → aí ele
     *     está dizendo *"a régua do item está errada"*, e é o caso do QUEIJO (11/09), em
     *     que reunitizar é o certo.
     *
     * ⛔ A condição antiga (`unidadeEntrada ?? uCom`) colapsava as duas e disparava a
     * reunitização **toda vez que a nota vinha em outra unidade** — ou seja, no caso comum.
     * ***Gesto raro e global não pode nascer de um gesto diário.***
     */
    /**
     * ⭐⭐ E A CONDIÇÃO É **A MESMA FUNÇÃO DO SERVIDOR** (REGRA 4), não uma que concorda
     * por acaso: `avaliarUnidadeDeEntrada` é pura e é ela que o `confirmarConferencia`
     * consulta pra decidir se reunitiza. Duas condições escritas em paralelo divergiriam
     * no 1º caso de borda — e aí a tela voltaria a prometer o que o confirmar não faz.
     */
    const alvos = data.itens.filter((it) => {
      const e = estado[it.nfeItemId]
      if (!e?.mapeado || e.mapeado.novo) return false
      const aval = avaliarUnidadeDeEntrada({
        unidadeNota: it.uCom, unidadeTributaria: it.uTrib, unidadeEntrada: e.unidadeEntrada ?? null,
        unidadeItem: e.mapeado.unidadeControle, fator: e.mapeado.fatorConversao,
      })
      return aval.corrigida && normalizarUnidade(aval.unidade) !== normalizarUnidade(e.mapeado.unidadeControle)
    })
    if (!alvos.length) { setEfeitoNoItem({}); return }
    Promise.all(alvos.map(async (it) => {
      const e = estado[it.nfeItemId]!
      const unidade = normalizarUnidade(e.unidadeEntrada ?? it.uCom)
      const fator = e.mapeado!.fatorConversao || 1
      try {
        const r = await fetch(`/api/empresas/${companyId}/estoque/itens/${e.mapeado!.itemId}/reunitizar?fator=${fator}&unidade=${unidade}`)
        const j = await r.json().catch(() => null)
        return [it.nfeItemId, r.ok ? (j?.preview ?? j) : null] as const
      } catch { return [it.nfeItemId, null] as const }
    })).then((pares) => { if (vivo) setEfeitoNoItem(Object.fromEntries(pares)) })
    return () => { vivo = false }
    // ⚠️ depende da unidade/fator/item escolhidos — não do objeto inteiro, que muda a cada tecla
  }, [companyId, data.itens, estado])

  /**
   * ⭐⭐ 23/09 — A PERGUNTA DO RESÍDUO. Quando um item da nota está NEGATIVO com custo
   * pendurado, o servidor devolve **409 `RESIDUO_AO_CRUZAR_O_ZERO`** — uma pergunta, não
   * uma recusa. A tela mostra a conta e reenvia o MESMO gesto com a resposta.
   *
   * ⛔ Nasce `null` e é limpo a cada tentativa: confirmar tem que ser um GESTO por nota,
   * nunca um estado que fica ligado e vaza pro próximo recebimento.
   */
  async function confirmar(confirmouResiduo = false) {
    if (!companyId || !nfeId) return
    setEnviando(true); setErro(null)
    if (!confirmouResiduo) setPerguntaResiduo(null)
    try {
      const itens: ItemDoCorpo[] = data.itens.map((it) => {
        const e = estado[it.nfeItemId]!
        // ⭐ o DESTINO viaja no gesto. ⛔ Sem ele no corpo, a escolha do funil ficaria só
        // no estado da tela e o servidor criaria item de estoque pra uma máquina — é a
        // cicatriz do "a resposta coletada que ninguém envia" (12/09).
        return { nfeItemId: it.nfeItemId, cProd: it.cProd, xProd: it.xProd, uCom: it.uCom, uTrib: it.uTrib, qtdNota: it.qCom, vUnCom: it.vUnCom, qtdRecebida: e.qtdRecebida, unidadeEntrada: e.unidadeEntrada ?? null, motivo: e.motivo, fotoBase64: e.fotoBase64, mapeado: e.mapeado, destino: e.destino ?? null, equipamentoNome: e.equipamentoNome ?? null,
          // ⭐ R179 ① — a resposta da pergunta da embalagem viaja no gesto (o servidor trava sem ela)
          ...(respondidas[it.nfeItemId] ? { embalagemRespondida: true } : {}) }
      })
      // ⭐⭐ 23/12 — o corpo tem UM dono (`montarCorpoDoConfirmar`, o mesmo tipo que a rota valida): a porta "sem data" morria
      // no 400 porque a tela e a rota tinham cada uma a sua lista de campos.
      const r = await fetch(`/api/empresas/${companyId}/estoque/recebimentos/${nfeId}/confirmar`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(montarCorpoDoConfirmar({
          fornecedor: data.fornecedor, itens, boletos, cadastrarFornecedor: cadastrarForn, confirmouResiduo, cortesia,
          parcelasPapel, semDataDefinirDepois, geraConta, categoria, meio, lembrar,
        })),
      })
      const j = await r.json().catch(() => ({ erro: 'Resposta inválida' }))
      if (!r.ok) {
        // ⭐ pergunta ≠ erro: ela tem RESPOSTA, e a tela oferece o botão em vez do vermelho
        if (j.code === 'RESIDUO_AO_CRUZAR_O_ZERO') { setPerguntaResiduo(j.residuos?.length ? j.residuos : [{ itemId: '', item: j.item ?? '', residuo: j.residuo ?? 0, explicacao: j.erro }]); return }
        // ⭐ R179 ① — o servidor achou embalagem sem resposta: some a "resposta" dessas linhas pra a pergunta voltar
        if (j.codigo === 'PERGUNTA_DE_EMBALAGEM') {
          setRespondidas((r) => { const n = { ...r }; for (const l of j.linhas ?? []) delete n[l.nfeItemId]; return n })
          // ⭐ A2 — cada linha acusada ACENDE com a mesma pergunta ("veio assim" · "outra embalagem")
          setAcusadas((a) => { const n = { ...a }; for (const l of j.linhas ?? []) n[l.nfeItemId] = true; return n })
        }
        setErro(j.erro ?? 'Erro ao confirmar'); return
      }
      // ⭐ R186 ① — a ESTEIRA: confirmou → abre a próxima da fila (a barra dizia qual); sem próxima, o recibo
      if (nav?.proxima) { window.location.assign(`${nav.proxima}?recebida=${nfeId}`); return }
      setRecibo(j.resultado)
    } catch { setErro('Falha de rede ao confirmar.') } finally { setEnviando(false) }
  }

  if (recibo) return <Recibo recibo={recibo} companyId={companyId} />

  const nMapeados = data.itens.filter((it) => estado[it.nfeItemId]?.mapeado).length

  return (
    // Passe de densidade (23/08/2026): era `mx-auto max-w-md` — a tela inteira
    // (mobile-first) espremida em 448px centralizados, com o rodapé fixo TAMBÉM
    // em max-w-md. No desktop virava cabeçalho à esquerda, rodapé deslocado e
    // cards soltos cada um com sua largura. Agora: largura total + TABELA de
    // recebimento no desktop (padrão MarketMan/Apicbase), cards no mobile.
    <section className="card nota" data-testid="nota-aberta">
      {/* ⛔ R193 — a faixa "Nota real…" morreu: o selo "nota real" no header é o único lugar (a frase mora no ⓘ dele) */}
      {data.modoTeste && <AvisoDoModo modoTeste />}
      <CabecaDaNota
        nome={data.fornecedor.nome} cnpj={data.fornecedor.cnpj} uf={data.fornecedor.uf} emitida={data.dataEmissao} nItens={data.itens.length} valor={data.valorNota}
        notaReal={!data.modoTeste} fornecedorNovo={!fornCadastrado} onCadastrar={companyId ? async () => {
          // ⭐ B5 (v4, R245 ⑤) — CADASTRA pela porta do fornecedor (nome e CNPJ da nota; CNPJ repetido = usa o que existe)
          setErro(null)
          const r = await cadastrarFornecedorDaNota(companyId, { nome: data.fornecedor.nome, cnpj: data.fornecedor.cnpj })
          if (r.ok) { setFornCadastrado(true); setFornNoFinanceiro(true) } else setErro(r.erro)
        } : undefined}
        cfops={data.itens.map((i) => i.cfop).filter((c): c is string => !!c)} prazo={nav?.prazo ?? null}
        mapeados={data.itens.filter((it) => { const e = estado[it.nfeItemId]; return !!e?.mapeado || ehEquipamento(e?.destino) }).length}
        embalagens={perguntasPendentes}
        pagamentoOk={faltas.every((f) => !['pagamento', 'vencimento', 'parcelas', 'categoria'].includes(f.chave))}
        filaHref={nav?.filaHref ?? (companyId ? `/empresas/${companyId}/estoque/recebimentos` : '#')}
        anterior={nav?.anterior ?? null} proxima={nav?.proxima ?? null} posicao={nav?.posicao ?? null}
      />
      <div className="nbody">

      {/* NOTA SÓ-RESUMO. ⚠️ O texto anterior afirmava "a Ciência já foi enviada; o XML chega
       * na próxima consulta" — MENTIRA que custou 2 dias de nota presa (23/08): nada
       * disparava a Ciência, então o XML não vinha nunca. Agora o cron horário manda a
       * Ciência sozinho, e o dono NÃO fica refém disso: digita do papel e segue. */}
      {data.itens.length === 0 ? (
        digitando && companyId && nfeId ? (
          <ItensManuaisEditor companyId={companyId} nfeId={nfeId} valorNota={data.valorNota}
            onCancelar={() => setDigitando(false)} onSalvo={() => location.reload()} />
        ) : (
          // ⛔ R190 ③ (v3.1) — sem caixa e sem parágrafo: o fato num selo, a explicação no ⓘ, o gesto no botão
          <div className="ffoot" data-testid="nota-so-resumo" style={{ gap: 8, flexWrap: 'wrap', padding: '14px 4px' }}>
            <Eye size={14} />
            <span className="pill p-slt">só o resumo · itens ainda não liberados</span>
            <span className="inf" title={'A Ciência da operação destrava o XML completo e vai sozinha na consulta de hora em hora. Se o caminhão já chegou, digite os itens do DANFE de papel e confira agora; quando o XML vier, ele só é guardado pra auditoria — não refaz nem duplica o que você conferiu.'} aria-label={'A Ciência da operação destrava o XML completo e vai sozinha na consulta de hora em hora. Se o caminhão já chegou, digite os itens do DANFE de papel e confira agora; quando o XML vier, ele só é guardado pra auditoria — não refaz nem duplica o que você conferiu.'}>i</span>
            <span className="sp" />
            {companyId && nfeId && (
              <button type="button" onClick={() => setDigitando(true)} className="btn dark sm">
                <Keyboard size={14} /> digitar itens do papel
              </button>
            )}
          </div>
        )
      ) : (
      <>
      {/* ===== DESKTOP: a grade v3 (R188) — todos os controles de hoje, na pele da lei ===== */}
      <div className="hidden sm:block" data-testid="itens-da-nota">
        <div className="ith"><span>Item da nota</span><span className="r">Qtd nota</span><span>Destino no estoque</span><span className="r">Qtd recebida</span><span className="r">Divergência</span><span className="r">Status</span></div>
        {data.itens.map((it) => {
          const e = estado[it.nfeItemId]
          const esperada = it.qCom * (e?.mapeado?.fatorConversao ?? 1)
          const diverge = !!e && Math.abs(e.qtdRecebida - esperada) > 0.0001
          const delta = e ? e.qtdRecebida - esperada : 0
          const precisaFator = !!e?.mapeado && it.uCom.toUpperCase() !== e.mapeado.unidadeControle.toUpperCase()
          const setF = (nf: number) => { if (nf > 0 && e?.mapeado) setItem(it.nfeItemId, { mapeado: { ...e.mapeado, fatorConversao: nf }, qtdRecebida: it.qCom * nf }) }
          const fator = e?.mapeado?.fatorConversao || 1
          const emb = embalagemDe(it)
          const responder = () => setRespondidas((r) => ({ ...r, [it.nfeItemId]: true }))
          return (
            <Fragment key={it.nfeItemId}>
              <div className={`it num${emb?.pendente ? ' sent' : ''}`} data-item={it.nfeItemId}>
                <span className="who">
                  <span className={`ava ${avatarDaLinha(it.xProd)}`}>{iniciaisDaLinha(it.xProd)}</span>
                  <span className="wn"><b>{it.xProd}</b><small>cód. {it.cProd} · R$ {brlNum(it.vUnCom)}/{it.uCom}{emb && e?.mapeado && (precisaFator || emb.sentinela.estado === 'FORA') ? <> · <ContaDaSentinela e={emb} unidadeControle={e.mapeado.unidadeControle} /></> : null}</small></span>
                </span>
                <span className="r val">{String(it.qCom).replace('.', ',')} {it.uCom}</span>
                <span className="dst">
                  {e?.mapeado ? (
                    <>
                      <button type="button" onClick={() => setSheetItem(it)} style={{ all: 'unset', cursor: 'pointer' }}><b style={{ color: 'var(--rcb-ver)', display: 'flex', gap: 5, alignItems: 'center' }}><Check size={13} />{e.mapeado.nome}</b></button>
                      {(precisaFator || emb?.pendente) && (
                        <SeletorDeEmbalagem uCom={it.uCom} unidadeControle={e.mapeado.unidadeControle} fator={fator} catalogo={it.catalogo ?? []}
                          pendente={!!emb?.pendente} onVeioAssim={responder}
                          dica={(e.unidadeEntrada ?? it.uCom) === it.uCom ? it.sugestaoDeUnidade ?? null : null}
                          onFator={(f) => { setF(f); setRespondidas((r) => { const n = { ...r }; delete n[it.nfeItemId]; return n }) }} />
                      )}
                      {precisaFator && (() => {
                        const sug = sugerirFator({ xProd: it.xProd, unidadeControle: e.mapeado!.unidadeControle, uCom: it.uCom, fatorNota: it.fatorNota, vUnCom: it.vUnCom })
                        const difere = sug.fator != null && Math.abs(sug.fator - fator) > 0.0001
                        return difere ? <button type="button" className="sug" onClick={() => setF(sug.fator!)} title={sug.explicacao ?? ''} style={{ marginTop: 5 }}>{sug.origem === 'nota' ? 'nota diz' : 'sugestão'} {String(sug.fator).replace('.', ',')}</button> : null
                      })()}
                    </>
                  ) : ehEquipamento(e?.destino) ? (
                    <button type="button" className="pill p-ind" onClick={() => setSheetItem(it)} title="não cria item de estoque">🏭 {e?.equipamentoNome || it.xProd} · equipamento</button>
                  ) : (
                    <button type="button" className="btn ask sm" onClick={() => setSheetItem(it)} data-que-produto={it.nfeItemId}><Search size={13} />Que produto é este?</button>
                  )}
                </span>
                <span className="r">
                  {ehEquipamento(e?.destino) ? (
                    <span className="muted">fora do estoque</span>
                  ) : e?.mapeado ? (
                    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                      {/* ⛔⛔ NUNCA `type="number"` AQUI: sem `step` o navegador recusa 0,6 sozinho (a trava do peso fracionado) */}
                      <CampoQuantidade valor={e.qtdRecebida} unidade={e.mapeado.unidadeControle} onChange={(v) => setItem(it.nfeItemId, { qtdRecebida: v })}
                        className={`inp${diverge ? ' need' : ''}`} />
                      {/* ⭐⭐ a unidade de ENTRADA é editável (05/09): a nota fica como veio, a entrada muda com rastro */}
                      {/* A2 (v3.1 fecho) — a quantidade recebida está na unidade do ITEM (qCom × fator): o seletor mostra ESSA unidade
                          ("1,01 KG ▾" da lei); trocar pra outra é declarar que o item passa a entrar nela (o efeito aparece abaixo) */}
                      <select value={e.unidadeEntrada ?? e.mapeado.unidadeControle} onChange={(ev) => setItem(it.nfeItemId, { unidadeEntrada: ev.target.value === e.mapeado!.unidadeControle ? null : ev.target.value })}
                        className="inp un" title="a unidade que ENTRA no estoque — a nota continua registrada como veio" style={{ font: 'inherit' }}>
                        {[...new Set([it.uCom, it.uTrib, e.mapeado.unidadeControle, 'UN', 'KG', 'LT'].filter(Boolean))].map((u) => <option key={u} value={u}>{u}</option>)}
                      </select>
                    </span>
                  ) : <span className="nada">—</span>}
                </span>
                <span className={`r ${diverge ? '' : 'zero'}`} style={diverge ? { color: 'var(--rcb-amb)', fontWeight: 600 } : undefined}>
                  {e?.mapeado ? `${diverge && delta > 0 ? '+' : ''}${delta.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} ${e.mapeado.unidadeControle}` : <span className="nada">—</span>}
                </span>
                <span className="r">
                  {(() => {
                    if (ehEquipamento(e?.destino)) return <span className="pill p-ind">equipamento</span>
                    if (!e?.mapeado) return <span className="pill p-amb">mapear</span>
                    // ⛔ R179 ② + R192 ③ — embalagem sem resposta NUNCA aparece como "confere": o status diz "embalagem"
                    if (emb?.pendente) return <span className="pill p-amb" data-status="embalagem">embalagem</span>
                    if (diverge) return <span className="pill p-amb">divergência</span>
                    return <span className="pill p-ver"><i className="dotv" />confere</span>
                  })()}
                </span>
              </div>
              {e?.unidadeEntrada && e.unidadeEntrada !== it.uCom && (
                <div className="dica">a nota diz {String(it.qCom).replace('.', ',')} {it.uCom} · entra como {String(e.qtdRecebida).replace('.', ',')} {e.unidadeEntrada}</div>
              )}
              {/* ⭐⭐⭐ O EFEITO NO ITEM, ANTES DO CONFIRMAR (11/09) — a correção vira o ITEM, e o dono vê ANTES de clicar */}
              {efeitoNoItem[it.nfeItemId] && (
                <div className="dica">
                  {efeitoNoItem[it.nfeItemId]!.bloqueios.length ? (
                    <><b style={{ color: 'var(--rcb-ros)' }}>não dá pra trocar a unidade deste item:</b> {efeitoNoItem[it.nfeItemId]!.bloqueios[0]}</>
                  ) : (
                    <>
                      <b>o item passa a ser controlado em {efeitoNoItem[it.nfeItemId]!.unidadeNova}</b> · saldo {efeitoNoItem[it.nfeItemId]!.antes.saldo} {efeitoNoItem[it.nfeItemId]!.unidadeControle} → <b>{efeitoNoItem[it.nfeItemId]!.depois.saldo} {efeitoNoItem[it.nfeItemId]!.unidadeNova}</b>
                      {' · '}valor {brlPequeno(efeitoNoItem[it.nfeItemId]!.antes.valor)} (não muda) · {efeitoNoItem[it.nfeItemId]!.plano.converte.length} movimento(s) convertem · {efeitoNoItem[it.nfeItemId]!.plano.jaEstaCerto.length} já estão certos
                      {efeitoNoItem[it.nfeItemId]!.fichas.length > 0 && ` · ${efeitoNoItem[it.nfeItemId]!.fichas.length} ficha(s) convertem junto`}
                    </>
                  )}
                </div>
              )}
              {/* ⭐ R188 ⑧ — a divergência é número; o MOTIVO só aparece quando ≠ 0 */}
              {diverge && (
                <div className="dica" style={{ background: 'var(--rcb-ambbg)', color: 'var(--rcb-amb)', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }} data-divergencia={it.nfeItemId}>
                  <PerguntaAjusteQtd
                    ajuste={interpretarAjusteQtd({ qtdNota: it.qCom, qtdRecebida: e!.qtdRecebida, vUnCom: it.vUnCom, fatorAtual: e!.mapeado?.fatorConversao ?? 1 })}
                    onConversao={(f) => setItem(it.nfeItemId, { mapeado: { ...e!.mapeado!, fatorConversao: f }, motivo: null })}
                  />
                  <span style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}><AlertTriangle size={13} />veio diferente da nota — por quê?</span>
                  {MOTIVOS.map((m) => <button key={m} type="button" onClick={() => setItem(it.nfeItemId, { motivo: m })} className={`pill ${e!.motivo === m ? 'p-amb' : 'p-slt'}`} style={e!.motivo === m ? { background: 'var(--rcb-ambfill)', color: '#2C1E03' } : undefined}>{MOTIVO_LABEL[m]}</button>)}
                  <label className="pill p-slt" style={{ cursor: 'pointer' }}>
                    <Camera size={12} /> {e!.fotoBase64 ? 'trocar foto' : 'foto'}
                    <input type="file" accept="image/*" capture="environment" className="hidden" onChange={async (ev) => { const f = ev.target.files?.[0]; if (f) setItem(it.nfeItemId, { fotoBase64: await comprimirFoto(f) }) }} />
                  </label>
                  {e!.fotoBase64 && <img src={e!.fotoBase64} alt="foto da divergência" style={{ height: 40, borderRadius: 6 }} />}
                </div>
              )}
            </Fragment>
          )
        })}
      </div>

      {/* ===== MOBILE: cards empilhados (INTOCADO — o dono confere no celular) ===== */}
      <div className="space-y-3 sm:hidden">
          {data.itens.map((it) => {
            const e = estado[it.nfeItemId]
            const esperada = it.qCom * (e?.mapeado?.fatorConversao ?? 1)
            const diverge = e && Math.abs(e.qtdRecebida - esperada) > 0.0001
            return (
              <div key={it.nfeItemId} className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-sm font-semibold text-slate-900">{it.xProd}</p>
                <p className="text-xs text-slate-500">Nota: {it.qCom} {it.uCom} · {brl(it.vUnCom)}/{it.uCom}</p>
                {e?.mapeado ? (
                  <div className="mt-3 space-y-1.5">
                    <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                      <Check className="h-4 w-4 shrink-0" /> <span className="font-medium">{e.mapeado.nome}</span>
                    </div>
                    {/* fator SEMPRE visível e editável quando a unidade da nota difere da de controle.
                        ⛔ R192 (v3.1) — no celular vale o mesmo: sem caixa âmbar, sem frase; a conta é número e a resposta
                        ("veio assim") mora no campo, como no desktop (a MESMA `embalagemDaLinha`) */}
                    {(() => {
                      const emb = embalagemDe(it)
                      if (!(it.uCom.toUpperCase() !== e.mapeado.unidadeControle.toUpperCase() || emb?.pendente)) return null
                      const f = e.mapeado.fatorConversao
                      const setF = (nf: number) => { if (nf > 0) { setItem(it.nfeItemId, { mapeado: { ...e.mapeado!, fatorConversao: nf }, qtdRecebida: it.qCom * nf }); setRespondidas((r) => { const n = { ...r }; delete n[it.nfeItemId]; return n }) } }
                      return (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600" data-embalagem-celular={emb?.pendente ? 'pendente' : 'ok'}>
                          <span>1 {it.uCom} =</span>
                          <input type="number" inputMode="decimal" value={f} onChange={(ev) => setF(Number(ev.target.value))} data-fator-celular={it.nfeItemId} className={`w-16 rounded border px-2 py-1 text-right tabular-nums ${emb?.pendente ? 'border-amber-400' : 'border-slate-300'}`} />
                          <span>{e.mapeado.unidadeControle}</span>
                          {emb && <span className="flex basis-full flex-wrap items-center gap-1.5"><ContaDaSentinela e={emb} unidadeControle={e.mapeado.unidadeControle} /></span>}
                          {it.fatorNota && it.fatorNota !== f && <button onClick={() => setF(it.fatorNota!)} className="rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700">nota diz {it.fatorNota}</button>}
                          {/* C6 (v3.1 fecho) — os DOIS gestos são botões, no celular também */}
                          {emb?.pendente && (
                            <span className="flex w-full gap-2" data-gestos-embalagem>
                              <button type="button" onClick={() => setRespondidas((r) => ({ ...r, [it.nfeItemId]: true }))} className="btn amb sm" data-testid="veio-assim-celular">veio assim</button>
                              <button type="button" onClick={() => { const el = document.querySelector<HTMLInputElement>(`[data-fator-celular="${it.nfeItemId}"]`); el?.focus(); el?.select() }} className="btn ghost sm" data-testid="outra-embalagem-celular">outra embalagem</button>
                            </span>
                          )}
                        </div>
                      )
                    })()}
                  </div>
                ) : ehEquipamento(e?.destino) ? (
                  /* ⭐ a MESMA decisão da tabela, na composição do celular (REGRA 12) */
                  <button onClick={() => setSheetItem(it)} className="mt-3 flex w-full items-center justify-between rounded-lg border border-violet-300 bg-violet-50 px-3 py-2.5 text-left text-sm font-medium text-violet-800 active:bg-violet-100">
                    <span className="min-w-0">
                      🏭 {e?.equipamentoNome || it.xProd}
                      <span className="mt-0.5 block text-[11px] font-normal text-violet-600">
                        equipamento (investimento) · {brl(it.qCom * it.vUnCom)} · não entra no estoque
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0" />
                  </button>
                ) : (
                  <button onClick={() => setSheetItem(it)} className="mt-3 flex w-full items-center justify-between rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm font-medium text-amber-800 active:bg-amber-100">
                    <span className="flex items-center gap-2"><Search className="h-4 w-4" /> Que produto é este?</span><ChevronRight className="h-4 w-4" />
                  </button>
                )}
                {e?.mapeado && (
                  <div className="mt-3">
                    <label className="text-xs font-medium text-slate-600">Quantidade recebida ({e.mapeado.unidadeControle})</label>
                    <div className="mt-1 flex items-center gap-2">
                      <CampoQuantidade
                        valor={e.qtdRecebida} unidade={e.mapeado.unidadeControle}
                        onChange={(v) => setItem(it.nfeItemId, { qtdRecebida: v })}
                        className={`w-32 rounded-lg border px-3 py-2 text-base tabular-nums ${diverge ? 'border-amber-400 bg-amber-50' : 'border-slate-300'}`} />
                      <span className="text-xs text-slate-400">esperado {String(Number(esperada.toFixed(3))).replace('.', ',')}</span>
                    </div>
                    {diverge && (
                      <div className="mt-3 space-y-2 rounded-lg bg-amber-50 p-3">
                        {/* ⭐ a mesma pergunta no CELULAR — é onde o dono confere de verdade */}
                        <PerguntaAjusteQtd
                          ajuste={interpretarAjusteQtd({ qtdNota: it.qCom, qtdRecebida: e.qtdRecebida, vUnCom: it.vUnCom, fatorAtual: e.mapeado?.fatorConversao ?? 1 })}
                          onConversao={(f) => setItem(it.nfeItemId, { mapeado: { ...e.mapeado!, fatorConversao: f }, motivo: null })}
                        />
                        <p className="flex items-center gap-1 text-xs font-semibold text-amber-800"><AlertTriangle className="h-3.5 w-3.5" /> Veio diferente da nota — por quê?</p>
                        <div className="flex flex-wrap gap-1.5">
                          {MOTIVOS.map((m) => <button key={m} onClick={() => setItem(it.nfeItemId, { motivo: m })} className={`rounded-full px-3 py-1 text-xs font-medium ${e.motivo === m ? 'bg-amber-600 text-white' : 'border border-amber-300 bg-white text-amber-700'}`}>{m}</button>)}
                        </div>
                        <label className="flex items-center gap-2 text-xs font-medium text-amber-800">
                          <Camera className="h-4 w-4" /> {e.fotoBase64 ? 'Trocar foto' : 'Adicionar foto (webcam/câmera)'}
                          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={async (ev) => { const f = ev.target.files?.[0]; if (f) setItem(it.nfeItemId, { fotoBase64: await comprimirFoto(f) }) }} />
                        </label>
                        {e.fotoBase64 && <img src={e.fotoBase64} alt="foto" className="h-24 rounded-lg object-cover" />}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
      </div>
      </>
      )}

      {/* ===== R184 — A PORTA DO PAGAMENTO (as mesmas 3 portas de hoje + categoria + meio + parcelas) ===== */}
      {data.itens.length > 0 && (
        <PortaDoPagamentoV3
          semDuplicataNoXml={semDuplicataNoXml} porta={porta} onPorta={escolherPorta}
          parcelas={parcelasPapel} onParcelas={setParcelasPapel}
          categoria={categoria} onCategoria={setCategoria} meio={meio} onMeio={setMeio}
          lembrar={lembrar} onLembrar={setLembrar} categorias={categorias}
          sugestao={data.pagamentoSugerido ?? null} vNF={data.valorNota} emissao={data.dataEmissao}
          cortesiaPermitida={semDuplicataNoXml}
          inputCortesia={
            /* ⭐⭐⭐ A TERCEIRA RESPOSTA (04/11): "não vai ser paga" — o checkbox REAL de sempre, na pele do rádio da lei.
               ⚠️ A trava e a régua moram no SERVIDOR; isto é só o dedo do dono. */
            <input type="checkbox" checked={cortesia}
              onChange={(e) => { setCortesia(e.target.checked); if (e.target.checked) { setSemDataDefinirDepois(false); setParcelasPapel([]) } }}
              data-testid="conferencia-cortesia" disabled={!semDuplicataNoXml}
              className="rad" style={{ appearance: 'none', cursor: 'inherit' }} aria-label="cortesia/bonificação" />
          }
        />
      )}
      {data.itens.length > 0 && semDuplicataNoXml && cfopDeBonificacao && (
        <div className="dica">CFOP {cfopDeBonificacao} — parece bonificação. Se não há nada a pagar, escolha cortesia/bonificação.</div>
      )}

      {/* ===== PONTE 1 — BOLETOS DA NOTA ===== */}
      {data.itens.length > 0 && dupsPendentes.length > 0 && (
        <div className="pay" data-testid="boletos-da-nota">
          <div className="pay-t">
            <Receipt size={15} style={{ color: 'var(--rcb-ind)' }} />
            <b>Boletos da nota ({dupsPendentes.length} {dupsPendentes.length === 1 ? 'parcela' : 'parcelas'})</b>
            {/* ⭐ SELO — o combinado ≠ a nota. Sem ele, o dono ajusta as parcelas, volta e
                não tem como saber se pegou (foi exatamente o que aconteceu). */}
            {data.renegociada && (
              <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 ring-1 ring-sky-200" title={data.motivoRenegociacao ?? 'combinado ajustado com o fornecedor'}>
                renegociado
              </span>
            )}
            {/* ⛔ R190 ③ (v3.1) — a frase virou ⓘ (texto corrido > 8 palavras não mora na tela) */}
            <span className="inf" data-testid="boletos-inf"
              title={data.podeEnviarBoletos === false ? 'Ficam esperando aprovação de quem cuida do financeiro.' : 'Os marcados vão pro Contas a Pagar quando você confirmar; nada entra às cegas.'}
              aria-label={data.podeEnviarBoletos === false ? 'Ficam esperando aprovação de quem cuida do financeiro.' : 'Os marcados vão pro Contas a Pagar quando você confirmar; nada entra às cegas.'}>i</span>
            <span className="flex-1" />
            {/* ⭐ O COMBINADO ≠ A NOTA (29/08) — o fornecedor cancelou os boletos da nota e
                mandou outros. A lista do XML é a SUGESTÃO; quem manda é o combinado. */}
            {data.podeEnviarBoletos !== false && (
              <button
                type="button"
                onClick={() => setEditandoParcelas(true)}
                className="ml-auto rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
              >
                ajustar parcelas
              </button>
            )}
          </div>

          {data.podeEnviarBoletos === false ? (
            <p className="px-3 py-2 text-xs text-slate-500">
              {/* ⛔ R190 ③ (v3.1) — fato em número; a explicação no ⓘ */}
              {dupsPendentes.length} parcelas esperando o dono · <b>Estoque → Contas a pagar</b>{' '}
              <span className="inf" title="Você confere a nota e o estoque entra normal; criar conta a pagar é do dono." aria-label="Você confere a nota e o estoque entra normal; criar conta a pagar é do dono.">i</span>
            </p>
          ) : (
            <>
              <table className="density-normal hidden w-full sm:table">
                <tbody>
                  {dupsPendentes.map((d) => {
                    const k = d.nDup ?? ''
                    const marcado = boletos.includes(k)
                    return (
                      <tr key={k} className="border-b border-slate-50 last:border-b-0">
                        <td className="w-10 px-3 py-1">
                          <input type="checkbox" checked={marcado} onChange={() => setBoletos((b) => marcado ? b.filter((x) => x !== k) : [...b, k])} className="h-4 w-4" />
                        </td>
                        <td className="px-3 py-1 text-[13px] text-slate-600">parcela {d.nDup ?? '—'}</td>
                        <td className="px-3 py-1 text-right text-[13px] font-medium tabular-nums text-slate-900">{brl(d.valor)}</td>
                        <td className="px-3 py-1 text-right text-[13px] tabular-nums text-slate-500">vence {fmtDia(d.dVenc)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <div className="divide-y divide-slate-50 sm:hidden">
                {dupsPendentes.map((d) => {
                  const k = d.nDup ?? ''
                  const marcado = boletos.includes(k)
                  return (
                    <label key={k} className="flex items-center gap-3 p-3">
                      <input type="checkbox" checked={marcado} onChange={() => setBoletos((b) => marcado ? b.filter((x) => x !== k) : [...b, k])} className="h-5 w-5" />
                      <span className="flex-1 text-sm text-slate-700">parcela {d.nDup ?? '—'} · vence {fmtDia(d.dVenc)}</span>
                      <span className="text-sm font-semibold tabular-nums text-slate-900">{brl(d.valor)}</span>
                    </label>
                  )
                })}
              </div>

              {/* fornecedor: o dado vem do XML, assinado pela SEFAZ — cadastro mais limpo que digitação */}
              {fornNoFinanceiro === false && boletos.length > 0 && (
                <label className="flex items-start gap-2 border-t border-slate-100 bg-amber-50/60 px-3 py-2">
                  <input type="checkbox" checked={cadastrarForn} onChange={(e) => setCadastrarForn(e.target.checked)} className="mt-0.5 h-4 w-4" />
                  <span className="text-xs text-amber-900">
                    cadastrar <b>{data.fornecedor.nome}</b> no financeiro?{' '}
                    <span className="inf" title="CNPJ e razão social vêm do XML da nota (dado da SEFAZ). Sem o cadastro a conta a pagar não pode ser criada." aria-label="CNPJ e razão social vêm do XML da nota (dado da SEFAZ). Sem o cadastro a conta a pagar não pode ser criada.">i</span>
                  </span>
                </label>
              )}
              {/* ⚠️ a NOTA continua visível como referência — os dois na tela, nenhum
                  sobrescrevendo o outro (a nota é da SEFAZ e não muda). */}
              {data.renegociada && (data.duplicatasXml?.length ?? 0) > 0 && (
                <p className="border-t border-slate-100 bg-slate-50/60 px-3 py-1.5 text-[11px] text-slate-500">
                  A <b>nota</b> diz {data.duplicatasXml!.length} {data.duplicatasXml!.length === 1 ? 'parcela' : 'parcelas'}:{' '}
                  {data.duplicatasXml!.map((d) => `${brl(d.valor)} (${fmtDia(d.dVenc)})`).join(' · ')}
                  {data.motivoRenegociacao ? ` — motivo do ajuste: ${data.motivoRenegociacao}` : ''}
                </p>
              )}
              <p className="border-t border-slate-100 px-3 py-1.5 text-[11px] text-slate-400">
                {/* ⛔ R190 ③ (v3.1) — número, não frase: "vai pro Contas a Pagar ao confirmar" a barra de fechamento já diz */}
                {boletos.length === 0
                  ? 'nenhum boleto marcado'
                  : `${boletos.length} de ${dupsPendentes.length} marcados · ${brl(dupsPendentes.filter((d) => boletos.includes(d.nDup ?? '')).reduce((s2, d) => s2 + d.valor, 0))}`}
              </p>
            </>
          )}

          {/* ⭐ EDITOR DO COMBINADO — mesmo componente da tela de boletos (REGRA 4) */}
          {companyId && nfeId && (
            <EditorParcelas
              aberto={editandoParcelas}
              onFechar={() => setEditandoParcelas(false)}
              xml={(data.duplicatas ?? []).map((d) => ({ numero: d.nDup ?? '—', valor: d.valor, dVenc: d.dVenc ?? null }))}
              totalNota={data.valorNota ?? 0}
              inicial={dupsPendentes.map((d) => ({
                valor: String(d.valor).replace('.', ','),
                dVenc: (d.dVenc ?? '').slice(0, 10),
              }))}
              salvando={salvandoParcelas}
              onSalvar={async (parcelas: ParcelaEditavel[], motivo: string | null) => {
                setSalvandoParcelas(true)
                try {
                  const res = await fetch(`/api/empresas/${companyId}/estoque/notas/${nfeId}/parcelas`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      parcelas: parcelas.map((p: ParcelaEditavel) => ({
                        valor: Number(p.valor.replace(/\./g, '').replace(',', '.')),
                        dVenc: p.dVenc,
                      })),
                      motivo,
                    }),
                  })
                  const j = await res.json().catch(() => null)
                  if (!res.ok) {
                    alert(j?.erro ?? 'Não foi possível salvar as parcelas.')
                    return
                  }
                  setEditandoParcelas(false)
                  window.location.reload() // recarrega com o combinado novo
                } finally {
                  setSalvandoParcelas(false)
                }
              }}
            />
          )}
        </div>
      )}

      {/* ⭐⭐ A PERGUNTA DO RESÍDUO — com a CONTA na tela (âmbar: a nota é a CURA do item negativo) */}
      {perguntaResiduo && (
        <div className="dica" style={{ background: 'var(--rcb-ambbg)', color: 'var(--rcb-amb)' }} role="alert" data-testid="pergunta-residuo">
          {/* ⛔ R190 ③ — o fato em número, uma linha por item; a frase de hoje, inteira, mora no ⓘ (EMENDA 23/12) */}
          {perguntaResiduo.map((r) => (
            <div key={r.itemId || r.item} className="num" data-residuo-item={r.itemId} style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <b data-dado style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{r.item}</b>
              <span className="pill p-amb">resíduo {brl(Math.abs(r.residuo))}</span>
              <span className="inf" title={r.explicacao} aria-label={r.explicacao}>i</span>
            </div>
          ))}
          <div className="pf">
            <button type="button" className="btn ghost sm" onClick={() => setPerguntaResiduo(null)} disabled={enviando}>agora não</button>
            <button type="button" className="btn amb sm" onClick={() => void confirmar(true)} disabled={enviando}>{enviando ? 'Confirmando…' : 'confirmar com ajuste do resíduo'}</button>
          </div>
        </div>
      )}
      {erro && <div className="pill p-ros" role="alert" style={{ marginTop: 12, whiteSpace: 'normal' }}>{erro}</div>}
      {data.itens.length > 0 && (
        <BarraDeFechamento
          mapeados={data.itens.filter((it) => { const e = estado[it.nfeItemId]; return !!e?.mapeado || ehEquipamento(e?.destino) }).length}
          nItens={data.itens.length} faltas={faltas} avisos={avisos} grava={grava} provaCentavo={{ itens: somaItens, nota: data.valorNota }}
          onConfirmar={() => void confirmar()} onRecusar={() => setRecusandoNota(true)} ocupado={enviando}
          proxima={nav?.proximaNome ?? null} podeConfirmar={!!podeConfirmar}
        />
      )}
      </div>
      {recusandoNota && companyId && nfeId && (
        <DialogoRecusar empresaId={companyId} nfeId={nfeId} fornecedor={data.fornecedor.nome} valor={data.valorNota}
          onFechar={() => setRecusandoNota(false)} onRecusou={() => { if (nav?.filaHref) window.location.assign(nav.filaHref) }} />
      )}

      {sheetItem && <MapearSheet item={sheetItem} existentes={itensExistentes} onClose={() => setSheetItem(null)}
        onEscolher={(m) => {
          setItem(sheetItem.nfeItemId, { mapeado: m, destino: null, qtdRecebida: sheetItem.qCom * m.fatorConversao })
          // ⭐ A1 — trocar o item refaz a régua: a resposta e a acusação do item anterior não valem pro novo
          const tira = (r: Record<string, boolean>) => { const n = { ...r }; delete n[sheetItem.nfeItemId]; return n }
          setRespondidas(tira); setAcusadas(tira)
          setSheetItem(null)
        }}
        /*
          ⭐⭐ EQUIPAMENTO LIMPA O MAPEAMENTO, e isso é a trava de estado: as duas respostas
          são MUTUAMENTE EXCLUSIVAS. Deixar um `mapeado` pendurado numa linha de equipamento
          guardaria no estado da tela a contradição que o servidor existe pra não ter.
          ⚠️ E a quantidade volta pra a da NOTA (fator 1): fator é conversão de PRATELEIRA.
        */
        onEquipamento={(nome) => { setItem(sheetItem.nfeItemId, { mapeado: null, destino: DESTINO_EQUIPAMENTO, equipamentoNome: nome, qtdRecebida: sheetItem.qCom, unidadeEntrada: null, motivo: null }); setSheetItem(null) }} />}
    </section>
  )
}

function MapearSheet({ item, existentes, onClose, onEscolher, onEquipamento }: {
  item: ConfItem; existentes: ItemExistente[]; onClose: () => void
  onEscolher: (m: MapeadoSel) => void
  /** ⭐ gesto PRÓPRIO: a linha não vira item de estoque, vira equipamento (com o nome) */
  onEquipamento: (nome: string) => void
}) {
  const [busca, setBusca] = useState('')
  const [modo, setModo] = useState<'buscar' | 'criar'>(existentes.length > 0 ? 'buscar' : 'criar')
  const [nome, setNome] = useState(item.sugestao.nome)
  const [unidade, setUnidade] = useState<Unidade>(item.sugestao.unidade ?? 'UN')
  /**
   * ⭐⭐ UM ESTADO SÓ PRO FUNIL (o VALOR da opção), e a leitura dele é DERIVADA.
   *
   * ⛔ Guardar "categoria" e "é equipamento?" em dois estados abriria o 3º estado
   * impossível (equipamento COM categoria de estoque) — `escolhaDoFunil` responde as duas
   * perguntas a partir de um valor só, e quem decide é a porta única.
   */
  const [funil, setFunil] = useState<string>(
    item.destino === DESTINO_EQUIPAMENTO ? VALOR_EQUIPAMENTO_NO_FUNIL : item.sugestao.categoria,
  )
  const escolha = escolhaDoFunil(funil)
  // ORDEM: qTrib/uTrib da nota → COMPOSTO ("2,27 KG CX/08 PC") → pack simples ("12UN") →
  // perguntar. A sugestão DEPENDE da unidade de controle: a mesma caixa de cheddar vale
  // 18,16 se o controle é KG e 8 se é UN — por isso ela é recalculada quando a unidade
  // muda, e nunca é decidida em silêncio.
  const sugestaoPara = (un: string) => sugerirFator({ xProd: item.xProd, unidadeControle: un, uCom: item.uCom, fatorNota: item.fatorNota, vUnCom: item.vUnCom })
  const sugestao = useMemo(() => sugestaoPara(unidade), [unidade]) // eslint-disable-line react-hooks/exhaustive-deps
  const [fator, setFator] = useState(sugestao.fator ?? 1)
  // trocar a unidade re-decide a conversão (é outra pergunta, outra resposta)
  useEffect(() => { setFator(sugestaoPara(unidade).fator ?? 1) }, [unidade]) // eslint-disable-line react-hooks/exhaustive-deps
  // item existente selecionado que precisa de conversão (unidade da nota ≠ unidade do item)
  const [selExistente, setSelExistente] = useState<ItemExistente | null>(null)
  const [sugExist, setSugExist] = useState<ReturnType<typeof sugerirFator> | null>(null)
  const [fatorExist, setFatorExist] = useState(1)
  /**
   * ⭐⭐ A BUSCA É A DA CASA (`casaBusca`), não uma segunda régua (23/09 — REGRA 4).
   *
   * ⛔ Aqui era `nome.toLowerCase().includes(busca.toLowerCase())`, uma **segunda
   * implementação** da mesma pergunta — e ela **diverge no acento**: medido em prod,
   * digitar `"feijão"` (como o dono escreve) achava **0** onde a régua da casa acha **2**
   * (`"FEIJAO PRETO CALDO DE OURO"`, como a NOTA escreve). É literalmente o bug de 09/09
   * (*"a nota escreve PAO e o dono escreve Pão"*) sobrevivendo nesta tela.
   *
   * ⭐ E ela casa **palavra em qualquer ordem**: o nome vem da nota, não da cabeça do dono.
   */
  const filtrados = filtrarPorBusca(existentes, busca, (e) => e.nome)
  const difUnidade = item.uCom.toUpperCase() !== unidade
  // fecha no ESC (o backdrop e o X já fechavam). Mesma família do dropdown de ingredientes.
  useEscape(true, onClose)

  return (
    <div className="fixed inset-0 z-30 flex items-end bg-black/40" onClick={onClose}>
      <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-4 sm:mx-auto sm:mb-8 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-semibold text-slate-900">Que produto é este?</h3><button onClick={onClose}><X className="h-5 w-5 text-slate-400" /></button></div>
        <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">Da nota: <b>{item.xProd}</b> · {item.qCom} {item.uCom}</p>
        <div className="mb-3 flex gap-2">
          <button type="button" onClick={() => setModo('buscar')} aria-pressed={modo === 'buscar'} data-aba-do-mapear="buscar" className={`tab flex-1 justify-center ${modo === 'buscar' ? 'on' : ''}`}>Buscar existente</button>
          <button type="button" onClick={() => setModo('criar')} aria-pressed={modo === 'criar'} data-aba-do-mapear="criar" className={`tab flex-1 justify-center ${modo === 'criar' ? 'on' : ''}`}>Criar novo</button>
        </div>
        {modo === 'buscar' ? (
          <div className="space-y-2">
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="buscar no estoque…" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            {/*
              ⛔ O VAZIO DIZ O RECORTE (a régua de 16/09). *"Nenhum item"* faria o dono
              concluir que o produto não existe — quando ele pode só não ser COMPRÁVEL.
            */}
            {filtrados.length === 0 && (
              <p className="py-4 text-center text-xs text-slate-400">
                {busca.trim()
                  ? <>Nada com «{busca.trim()}» entre os {existentes.length} itens que se COMPRAM. Use &quot;Criar novo&quot;.</>
                  : <>Nenhum item ainda. Use &quot;Criar novo&quot;.</>}
              </p>
            )}
            {!selExistente && filtrados.map((e) => {
              const dif = item.uCom.toUpperCase() !== e.unidadeControle.toUpperCase()
              return (
                <button key={e.id} onClick={() => (dif ? (setSelExistente(e), (() => { const sg = sugestaoPara(e.unidadeControle); setSugExist(sg); setFatorExist(sg.fator ?? 1) })()) : onEscolher({ itemId: e.id, nome: e.nome, unidadeControle: e.unidadeControle as Unidade, categoria: e.categoria as Categoria, fatorConversao: 1, novo: false }))} className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 text-sm active:bg-slate-50">
                  <span className="min-w-0 text-left">
                    <span className="font-medium text-slate-800">{e.nome}</span>
                    {/*
                      ⭐ O AVISO DO NEGATIVO, na linha dele. Item negativo é o que MAIS
                      precisa desta tela — a entrada é o conserto —, então ele aparece
                      NOMEANDO o estado em vez de sumir da lista.
                    */}
                    {(e.saldo ?? 0) < 0 && (
                      <span className="mt-0.5 block text-[10.5px] font-medium text-amber-700">
                        saldo {e.saldo} {e.unidadeControle} — saiu mais do que entrou · esta nota conserta
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-xs text-slate-400">{e.unidadeControle}{dif && <span className="ml-1 text-amber-600">· converter de {item.uCom}</span>}</span>
                </button>
              )
            })}
            {/* item existente com unidade diferente da nota → pergunta o fator UMA vez */}
            {selExistente && (
              <div className="rounded-lg border border-sky-200 bg-sky-50 p-3">
                <p className="mb-2 text-sm font-medium text-slate-800">{selExistente.nome} <span className="text-xs text-slate-400">({selExistente.unidadeControle})</span></p>
                <label className="text-xs font-medium text-sky-800">A nota veio em <b>{item.uCom}</b>, você controla em <b>{selExistente.unidadeControle}</b>. Quantas {selExistente.unidadeControle} tem 1 {item.uCom}?</label>
                <input type="number" inputMode="decimal" value={fatorExist || ''} placeholder="12" aria-label={placeholderFator(selExistente.unidadeControle, item.uCom)} onChange={(ev) => setFatorExist(Number(ev.target.value))} className="mt-1 block w-full rounded-lg border border-sky-300 px-3 py-2 text-base tabular-nums" />
                {sugExist?.explicacao && <p className="mt-1 rounded bg-white/70 px-2 py-1 text-[11px] font-medium text-sky-800">sugestão: {sugExist.explicacao}</p>}
                <p className="mt-1 text-[11px] text-sky-600">1 {item.uCom} = {fatorExist} {selExistente.unidadeControle} · {item.qCom} {item.uCom} = {item.qCom * fatorExist} {selExistente.unidadeControle} · {brl(item.vUnCom / (fatorExist || 1))}/{selExistente.unidadeControle}</p>
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => setSelExistente(null)} className="btn ghost" data-mapear-voltar>voltar</button>
                  <button disabled={!(fatorExist > 0)} onClick={() => onEscolher({ itemId: selExistente.id, nome: selExistente.nome, unidadeControle: selExistente.unidadeControle as Unidade, categoria: selExistente.categoria as Categoria, fatorConversao: fatorExist, novo: false })} className="btn pri flex-1 justify-center disabled:opacity-50" data-mapear-usar>Usar (1 {item.uCom} = {fatorExist} {selExistente.unidadeControle})</button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div><label className="text-xs font-medium text-slate-600">Nome do produto <span className="text-slate-400">(sugerido)</span></label><input value={nome} onChange={(e) => setNome(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
            {!ehEquipamento(escolha.destino) && (
              <div><label className="text-xs font-medium text-slate-600">Unidade de controle <span className="text-slate-400">~sugerido {item.sugestao.unidade ?? 'a definir'}</span></label>
                <div className="mt-1 flex gap-2">{(['KG', 'UN', 'LT'] as Unidade[]).map((u) => <button type="button" key={u} onClick={() => setUnidade(u)} aria-pressed={unidade === u} className={`tab flex-1 justify-center ${unidade === u ? 'on' : ''}`}>{u}</button>)}</div>
              </div>
            )}
            {/*
              ⭐⭐⭐ O FUNIL — as opções vêm do DONO ÚNICO (`OPCOES_DO_FUNIL`), e a última
              delas NÃO é uma categoria de estoque: é o destino EQUIPAMENTO.
            */}
            <div><label className="text-xs font-medium text-slate-600">O que é este produto? <span className="text-slate-400">~sugerido</span></label>
              <select value={funil} onChange={(e) => setFunil(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                {OPCOES_DO_FUNIL.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
              </select></div>
            {/*
              ⭐⭐ ESCOLHEU EQUIPAMENTO → a tela PARA de perguntar coisa de estoque.
              Unidade de controle e fator de conversão são perguntas sobre PRATELEIRA; aqui
              não há prateleira. Deixá-las na tela ensinaria que a máquina vira saldo.
            */}
            {ehEquipamento(escolha.destino) ? (
              <div className="rounded-lg border border-violet-200 bg-violet-50 p-3">
                <p className="text-xs font-medium text-violet-900">Isto NÃO entra no estoque.</p>
                <p className="mt-1 text-[11px] leading-relaxed text-violet-800">
                  Vai pro <b>cadastro de equipamentos</b> como investimento — sem saldo, sem custo
                  médio, fora de toda tela de estoque. O boleto desta nota segue o caminho normal
                  do contas a pagar, na categoria <b>Equipamentos (investimento)</b>, que no DRE
                  não come o lucro do mês.
                </p>
                <p className="mt-2 text-[11px] text-violet-700">
                  vai ser registrado: <b>{nome || item.xProd}</b> · {item.qCom} {item.uCom} · {brl(item.qCom * item.vUnCom)}
                </p>
              </div>
            ) : difUnidade && (
              <div className="rounded-lg bg-sky-50 p-3">
                <label className="text-xs font-medium text-sky-800">A nota veio em <b>{item.uCom}</b>, você controla em <b>{unidade}</b>. Quantas {unidade} tem 1 {item.uCom}?</label>
                <input type="number" inputMode="decimal" value={fator || ''} placeholder="12" aria-label={placeholderFator(unidade, item.uCom)} onChange={(e) => setFator(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-sky-300 px-3 py-2 text-base tabular-nums" />
                {sugestao.explicacao && <p className="mt-1 rounded bg-white/70 px-2 py-1 text-[11px] font-medium text-sky-800">sugestão: {sugestao.explicacao}</p>}
                <p className="mt-1 text-[11px] text-sky-600">1 {item.uCom} = {fator} {unidade} · {item.qCom} {item.uCom} = {item.qCom * fator} {unidade}</p>
              </div>
            )}
            {/*
              ⛔⛔ DOIS GESTOS, DOIS DESFECHOS — e o rótulo DIZ qual é.
              Em equipamento não existe item de estoque pra "usar": o que o botão faz é
              registrar o investimento. Reusar o mesmo texto esconderia a diferença que o
              sprint inteiro existe pra tornar visível.
            */}
            {ehEquipamento(escolha.destino) ? (
              <button onClick={() => onEquipamento(nome.trim() || item.xProd)} className="w-full rounded-xl bg-violet-700 py-3 text-sm font-semibold text-white active:bg-violet-800">🏭 Registrar como equipamento</button>
            ) : (
              <button onClick={() => onEscolher({ itemId: `novo-${item.nfeItemId}`, nome, unidadeControle: unidade, categoria: escolha.categoria ?? 'USO_INTERNO', fatorConversao: difUnidade ? fator : 1, novo: true })} className="btn pri xl w-full justify-center" data-mapear-usar-novo>Usar este produto</button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function Recibo({ recibo, companyId }: { recibo: any; companyId?: string }) {
  const brlL = (n: number) => (n ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  return (
    <div className="mx-auto max-w-md p-6">
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
        <PackageCheck className="mx-auto h-12 w-12 text-emerald-600" />
        <h2 className="mt-3 text-lg font-semibold text-slate-900">Recebimento confirmado</h2>
        <p className="mt-1 text-sm text-slate-600">{recibo.movimentos} {recibo.movimentos === 1 ? 'item entrou' : 'itens entraram'} no estoque · {brlL(recibo.valorEntrada)}</p>
      </div>
      <div className="mt-4 space-y-2 text-sm">
        <div className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3"><span className="text-slate-500">Movimentos gerados</span><span className="font-medium tabular-nums">{recibo.movimentos}</span></div>
        {recibo.itensCadastrados > 0 && <div className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3"><span className="text-slate-500">Produtos cadastrados agora</span><span className="font-medium tabular-nums">{recibo.itensCadastrados}</span></div>}
        <div className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3"><span className="text-slate-500">Contas a pagar sugeridas</span><span className="font-medium tabular-nums">{recibo.payableSugeridas} parcela(s)</span></div>
        <div className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3">
          <span className="text-slate-500">Confirmação na SEFAZ</span>
          {recibo.sefaz?.ok ? <span className="font-medium text-emerald-600">✓ cStat {recibo.sefaz.cStat}</span>
            : <span className="font-medium text-amber-600">{recibo.sefaz?.cStat ?? '—'} (o cron reenvia)</span>}
        </div>
        {recibo.divergente && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-700">divergência registrada · entrou a quantidade RECEBIDA</p>}
      </div>
      {companyId && (
        <div className="mt-6 flex gap-2">
          <a href={`/empresas/${companyId}/estoque/posicao`} className="flex-1 rounded-xl bg-[#185FA5] py-3 text-center text-sm font-semibold text-white">Ver posição de estoque</a>
          <a href={`/empresas/${companyId}/estoque/recebimentos`} className="flex-1 rounded-xl border border-slate-300 py-3 text-center text-sm font-medium text-slate-700">Voltar pra fila</a>
        </div>
      )}
    </div>
  )
}

/** ⭐⭐ AS DUAS LEITURAS DE UM AJUSTE DE QUANTIDADE (30/08/2026) — o caso do OVO.
 *
 * O dono mudou 12 → 360 (12 cartelas × 30 ovos) e o sistema manteve o custo por CARTELA
 * em cada OVO: R$ 6.480 no lugar de R$ 216, em duas notas. As duas leituras são legítimas
 * e só ele sabe qual é — então o sistema mostra o NÚMERO das duas e pergunta.
 *
 * ⚠️ Escolher CONVERSÃO zera a divergência de propósito: não é mercadoria a mais, é a
 * mesma mercadoria noutra régua. O motivo só é cobrado na outra leitura. */
function PerguntaAjusteQtd({ ajuste, onConversao }: {
  ajuste: ReturnType<typeof interpretarAjusteQtd>
  onConversao: (fator: number) => void
}) {
  if (!ajuste.conversao) return null
  return (
    <div className="w-full rounded-lg border border-sky-300 bg-sky-50 p-2">
      <p className="text-[11px] font-semibold text-sky-900">
        Mudando {Number(ajuste.qtdNota.toFixed(3))} → {Number(ajuste.qtdRecebida.toFixed(3))}: o que aconteceu?
      </p>
      <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
        <button
          onClick={() => onConversao(ajuste.conversao!.fatorConversao)}
          className="rounded-md border border-sky-300 bg-white p-2 text-left hover:bg-sky-100"
        >
          <span className="block text-[11px] font-semibold text-sky-900">É a mesma mercadoria em outra unidade</span>
          <span className="block text-[11px] text-sky-700 tabular-nums">
            valor fica {brl(ajuste.conversao.valorTotal)} · custo {brl(ajuste.conversao.custoUnitario)}/un
          </span>
          <span className="block text-[10px] text-sky-600" title="o valor da nota não muda">ex: 1 cartela = 30 ovos</span>
        </button>
        <div className="rounded-md border border-slate-200 bg-white p-2">
          <span className="block text-[11px] font-semibold text-slate-700">Recebi uma quantidade diferente</span>
          <span className="block text-[11px] text-slate-600 tabular-nums">
            valor vai pra {brl(ajuste.quantidadeReal.valorTotal)} · custo {brl(ajuste.quantidadeReal.custoUnitario)}/un
          </span>
          <span className="block text-[10px] text-slate-500">selecionado · diga o motivo abaixo</span>
        </div>
      </div>
    </div>
  )
}


/**
 * ⭐⭐ O CAMPO DE QUANTIDADE (08/09/2026) — decisão do dono: *"pra conferir a nota certa eu
 * PRECISO do decimal"*.
 *
 * ⛔⛔ É `text`, não `number`. `<input type="number">` **sem `step` assume `step="1"`** e o
 * navegador recusa `0,6` **sozinho** — a trava não estava em linha nenhuma do nosso código,
 * por isso ninguém achava. `inputMode="decimal"` mantém o teclado numérico no celular, que é
 * onde a nota é conferida de verdade.
 *
 * ⚠️ Guarda o TEXTO enquanto o dono digita: convertendo a cada tecla, `0,` viraria `0` e o
 * cursor pularia — impossível digitar `0,600`. O número sobe no `onChange` só quando dá pra
 * ler, e o texto cru continua na tela até ele sair do campo.
 */
function CampoQuantidade({ valor, unidade, onChange, className }: {
  valor: number; unidade: string; onChange: (v: number) => void; className?: string
}) {
  // ⭐ o TEXTO é o estado enquanto o dono digita; o número é DERIVADO. Guardar o número
  // faria "0," virar 0 e a vírgula sumir da tela — impossível escrever 0,600.
  const [texto, setTexto] = useState<string | null>(null)
  const mostrado = texto ?? textoQtd(valor)
  const descricao = descreverQtd(valorQtd(mostrado), unidade)
  return (
    <span className="inline-flex flex-col items-end">
      <input
        inputMode="decimal"
        autoComplete="off"
        aria-label={`quantidade recebida em ${unidade}`}
        value={mostrado}
        onChange={(ev) => {
          const limpo = sanitizarQtd(ev.target.value, unidade)
          setTexto(limpo)
          const v = valorQtd(limpo)
          if (v !== null) onChange(v)
        }}
        onBlur={() => setTexto(null)}
        className={className}
      />
      {/* ⭐ a confirmação visual que evita o erro de UM ZERO: 0,05 e 0,005 são parecidos
          na tela e 10× diferentes no custo. Só aparece abaixo de 1. */}
      {descricao && <span className="mt-0.5 text-[10px] text-slate-400">= {descricao}</span>}
      {!aceitaFracao(unidade) && <span className="sr-only">{unidade} se conta inteiro</span>}
    </span>
  )
}
