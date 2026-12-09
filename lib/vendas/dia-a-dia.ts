/**
 * ⭐⭐⭐ O DIA A DIA DE VENDAS — PDV é a verdade, extrato é o fallback (10/10/2026).
 *
 * **Ordem do dono:** *"Venda importada do PDV (dia a dia, da central de importação) = número
 * LISO, sem ~. Extrato vira só fallback pro dia sem import, com ~ e a explicação no ⓘ. Dia de
 * venda sem import = célula «importar ⚠» clicável."*
 *
 * ⛔⛔⛔ **AS DUAS FONTES MEDEM COISAS DIFERENTES, e é por isso que elas divergem — não é bug.**
 * Medido em prod (outubro):
 * ```
 *   02/10 sex  PDV R$ 21.687,63  ·  extrato R$ 36.835,34   ← o extrato traz o BLOCO do fds
 *   06/10 ter  PDV R$ 15.873,77  ·  extrato R$ 15.926,36   ← dia normal: batem de perto
 * ```
 * O PDV diz **o que foi vendido NAQUELE dia**; o extrato diz **o que CAIU na conta atribuído
 * àquele dia pela régua de competência** — e o cartão liquida sex+sáb+dom **junto na segunda**,
 * então o extrato tem um BLOCO de 3 dias onde o PDV tem 3 números. ⭐ É exatamente por isso
 * que o PDV manda: com ele, cada dia é o dia.
 *
 * ⛔⛔ **O BLOCO NÃO SE DIVIDE POR 3.** Quando o dia do fim de semana NÃO tem import, o número
 * dele não existe: o banco não diz quanto de cada dia. A célula então aponta pro bloco
 * (`noBloco`) em vez de mostrar um terço inventado — *"saldo não se chuta"*, a régua da casa.
 *
 * ⚠️ ZERO conta nova de dinheiro: o PDV vem de `totaisDoPdvPorDia` (a lib do estoque, dona
 * daquelas tabelas) e o extrato de `VendaDiaria` (derivada de `Transaction`). Este arquivo
 * **escolhe a fonte e monta o calendário** — ele não soma transação nenhuma.
 */
import { pctBR } from '@/lib/format/percentual'

/** ⭐ de onde o número daquele dia veio — e é ele que decide o `~` na tela */
/**
 * ⛔⛔ `HOJE_ABERTO` É ESTADO PRÓPRIO, e ele nasceu de um defeito achado na prova em prod
 * (10/10): o dia de HOJE, antes do import da madrugada, caía no default `SEM_DADO` e a
 * célula dizia ***"sem dado"*** — que se lê como **"não houve venda"** no dia em que a loja
 * está vendendo. ⚠️ É a família do *"sem contagem" × zero* do estoque: ausência de MEDIÇÃO
 * não é ausência de FATO, e a tela tem que dizer qual das duas é.
 *
 * ⭐ E ele não pede import (o relatório do PDV entra na madrugada — a mesma razão do gate
 * das 10h do aviso de import torto), nem entra na média do dia típico.
 */
export type FonteDoDia = 'PDV' | 'EXTRATO' | 'MANUAL' | 'BLOCO' | 'SEM_DADO' | 'FUTURO' | 'HOJE_ABERTO'

export interface DiaDeVenda {
  /** `YYYY-MM-DD` */
  dia: string
  /** 0=dom … 6=sáb (UTC — a data é de calendário, não instante) */
  diaDaSemana: number
  /** `null` quando não dá pra dizer (sem import e dentro de um bloco, ou sem dado) */
  total: number | null
  fonte: FonteDoDia
  /** ⭐ `true` só quando a fonte é o extrato — é ele que carrega o `~` */
  estimado: boolean
  /** unidades vendidas (só o PDV sabe) */
  unidades: number | null
  /**
   * ⭐ R142/R144 (08/12) — o vendido do dia POR MEIO (o meio da venda). Σ = `total`. É daqui
   * que sai o "como entrou" — nunca de uma 2ª soma por fora.
   */
  porMeio: Record<string, number>
  /**
   * ⭐ R142 (08/12) — o BLOCO de fim de semana do extrato entra no vendido do período UMA vez,
   * no dia em que ele começa (a mesma convenção do SQL por `dataCompetencia`). As células do
   * bloco continuam "no bloco" (sem valor próprio) — o recorde e a média nunca o leem.
   */
  blocoValor: number | null
  blocoPorMeio: Record<string, number> | null
  /**
   * ⭐⭐ v1.1 ⑤ (08/12 21:24, "BLOCO NÃO EMPILHA") — a parte DESTE dia no bloco sex–dom do extrato,
   * rateada em centavos pelos dias que o bloco cobre (dentro do recorte). É só a FORMA do gráfico:
   * o total do período continua sendo `vendidoDoPeriodo` (Σ das partes = o bloco, ao centavo).
   */
  rateioDoBloco: number | null
  /** ⭐ v1.1 ④ — o valor que a BARRA desenha (total do dia + a parte do bloco); `null` = sem dado */
  noGrafico: number | null
  /**
   * ⭐⭐ o dia É de venda e NÃO tem import → a célula vira *"importar ⚠"* clicável.
   * ⚠️ Só vale pra dia que já ACABOU: cobrar import do dia de hoje é cobrar o impossível
   * (o relatório do PDV entra na madrugada — a cicatriz do import de 08/10).
   */
  pedeImport: boolean
  /** ⭐ a composição do número, quando a fonte é o PDV — `null` no extrato (ele não separa) */
  produtos: number | null
  complementos: number | null
  /** quando a célula aponta pro bloco do extrato: `'2026-10-02→2026-10-04'` */
  noBloco: string | null
  /** intensidade 0..1 pro mapa de calor — escala do PRÓPRIO recorte */
  calor: number
  /** ⭐ o recorde do recorte leva ★ */
  recorde: boolean
  /** o dia de hoje, marcado */
  hoje: boolean
}

/** ⭐ o bloco do extrato que cobre mais de um dia (fds liquidado junto) */
export interface BlocoDoExtrato {
  inicio: string
  fim: string
  total: number
  meio: string
}

export interface EntradaDoExtrato {
  dia: string
  fim: string
  total: number
  meio: string
}

export interface MontarDiasInput {
  /** `YYYY-MM-DD` inclusivo */
  de: string
  /** `YYYY-MM-DD` INCLUSIVO — é o recorte que o dono escolheu na tela */
  ate: string
  /** o que o PDV registrou, por dia */
  /**
   * ⭐⭐ `vendeu` É O QUE A PORTA ÚNICA ASSINA — Σ do relatório de PRODUTOS, e só (lei do
   * dono, 16/10). ⛔ Este arquivo **não decide** o que é vender: ele recebe decidido. Somar
   * `produtos + complementos` aqui seria a 2ª definição de "vendeu", e foi exatamente a
   * divergência medida em prod no dia 06/10 (tela R$ 17.102,63 × central R$ 15.873,77).
   *
   * ⚠️ A COMPOSIÇÃO VIAJA JUNTO, mas pra a tela **DIZER** o que ela soma e o que ela não
   * soma — *"número sem régua em tela de dinheiro é pior que ausência"*. O `complementos`
   * é conferência de import, nunca parcela da venda.
   */
  pdv: Map<string, { vendeu: number; unidades: number; produtos?: number; complementos?: number; porMeio?: Record<string, number> }>
  /** o que o extrato atribuiu (dia único ou bloco) */
  extrato: EntradaDoExtrato[]
  /** ⭐ R143 ⑫ — venda lançada à mão (origem MANUAL): SOMA no vendido do dia, qualquer que seja a fonte */
  manual?: Map<string, Record<string, number>>
  /**
   * ⭐ R142 — o dia que TEM import no PDV (stock), mesmo sem linha PDV na VendaDiaria (o passado
   * não se reprocessa): é ele que apaga o "importar ⚠". Ausente = o próprio `pdv`.
   */
  temImport?: Set<string>
  /**
   * ⭐ (08/12, medido em prod na Profit: 19 "importar ⚠" falsos) — a empresa TEM PDV? Sem PDV não
   * existe import a cobrar: o dia nunca "pede import" (alarme falso repetido é como um alarme morre).
   * Ausente = true (o comportamento de antes).
   */
  empresaTemPdv?: boolean
  /** `YYYY-MM-DD` de hoje no fuso de quem olha */
  hoje: string
  /** antes disto o módulo não tem dado — a célula fica cinza "sem dado" */
  moduleInicio: string | null
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** ⭐ v1.1 ⑤ — reparte centavos inteiros pelos dias (maior resto: os primeiros levam o centavo a mais). Σ = total. */
export function rateioEmCentavos(totalCent: number, dias: string[]): Map<string, number> {
  const out = new Map<string, number>()
  if (dias.length === 0) return out
  const sinal = totalCent < 0 ? -1 : 1
  const abs = Math.abs(totalCent)
  const base = Math.floor(abs / dias.length)
  let resto = abs - base * dias.length
  for (const d of dias) { out.set(d, sinal * (base + (resto > 0 ? 1 : 0))); if (resto > 0) resto-- }
  return out
}

/** ⚠️ data de CALENDÁRIO: sempre UTC, nunca `new Date(s)` com fuso local no meio */
const dt = (s: string) => new Date(`${s}T00:00:00.000Z`)
const str = (d: Date) => d.toISOString().slice(0, 10)

/**
 * ⭐⭐ O CALENDÁRIO DO RECORTE — uma célula por dia, SEMPRE.
 *
 * ⛔ O bloco agrupado *"fim de semana 2–4"* MORREU como célula (ordem do dono). O que
 * sobrevive é a VERDADE que ele representava: sem import, aqueles 3 dias não têm número
 * próprio, e a célula DIZ isso apontando pro bloco — em vez de inventar um terço.
 */
export function montarDias(i: MontarDiasInput): DiaDeVenda[] {
  // ── 1. o extrato, separado em dia único × bloco
  const extratoDoDia = new Map<string, number>()
  const extratoPorMeio = new Map<string, Record<string, number>>()
  const blocos: BlocoDoExtrato[] = []
  for (const e of i.extrato) {
    if (e.dia === e.fim) {
      extratoDoDia.set(e.dia, round2((extratoDoDia.get(e.dia) ?? 0) + e.total))
      const pm = extratoPorMeio.get(e.dia) ?? {}
      pm[e.meio] = round2((pm[e.meio] ?? 0) + e.total)
      extratoPorMeio.set(e.dia, pm)
    } else {
      blocos.push({ inicio: e.dia, fim: e.fim, total: e.total, meio: e.meio })
    }
  }
  const somaMeios = (a: Record<string, number>, b: Record<string, number> | undefined) => {
    const o = { ...a }
    for (const [k, v] of Object.entries(b ?? {})) o[k] = round2((o[k] ?? 0) + v)
    return o
  }
  const totalManual = (dia: string) => Object.values(i.manual?.get(dia) ?? {}).reduce((s, v) => s + v, 0)
  /**
   * ⭐ o bloco conta no vendido SE nenhum dia dele tem PDV (com PDV o dia é do PDV e o extrato
   * do bloco é só "recebido") — e conta UMA vez, no dia em que começa, se esse dia está no recorte.
   */
  const blocoNoInicio = new Map<string, { total: number; porMeio: Record<string, number> }>()
  const rateio = new Map<string, number>() // centavos por dia
  for (const b of blocos) {
    if (b.inicio < i.de || b.inicio > i.ate) continue
    let temPdv = false
    for (let d = dt(b.inicio); str(d) <= b.fim; d = new Date(d.getTime() + 86_400_000)) if (i.pdv.has(str(d))) temPdv = true
    if (temPdv) continue
    const cur = blocoNoInicio.get(b.inicio) ?? { total: 0, porMeio: {} }
    cur.total = round2(cur.total + b.total)
    cur.porMeio[b.meio] = round2((cur.porMeio[b.meio] ?? 0) + b.total)
    blocoNoInicio.set(b.inicio, cur)
    // ⑤ o rateio: os dias do bloco DENTRO do recorte (o bloco que começa no recorte é inteiro dele)
    const diasDoBloco: string[] = []
    for (let d = dt(b.inicio); str(d) <= b.fim && str(d) <= i.ate; d = new Date(d.getTime() + 86_400_000)) diasDoBloco.push(str(d))
    for (const [dia, c] of rateioEmCentavos(Math.round(b.total * 100), diasDoBloco)) rateio.set(dia, (rateio.get(dia) ?? 0) + c)
  }
  /** ⚠️ um dia pode ser coberto por mais de um bloco (PIX e CARTÃO liquidam juntos) */
  const blocoQueCobre = (dia: string): BlocoDoExtrato | null => {
    for (const b of blocos) if (dia >= b.inicio && dia <= b.fim) return b
    return null
  }

  // ── 2. uma célula por dia do recorte
  const dias: DiaDeVenda[] = []
  for (let d = dt(i.de); str(d) <= i.ate; d = new Date(d.getTime() + 86_400_000)) {
    const dia = str(d)
    const p = i.pdv.get(dia)
    const ex = extratoDoDia.get(dia)
    const bl = blocoQueCobre(dia)
    const acabou = dia < i.hoje
    const antesDoInicio = i.moduleInicio != null && dia < i.moduleInicio

    let total: number | null = null
    let fonte: FonteDoDia = 'SEM_DADO'
    let noBloco: string | null = null
    let porMeio: Record<string, number> = {}
    const man = i.manual?.get(dia)

    if (p) {
      // ⭐ O PDV MANDA. É o que foi vendido naquele dia, liso — e "vendido" é a Σ do
      //    relatório de PRODUTOS, pela porta única (a lei de 16/10).
      total = round2(p.vendeu + totalManual(dia))
      fonte = 'PDV'
      porMeio = somaMeios(p.porMeio ?? { OUTRO: p.vendeu }, man)
    } else if (ex != null) {
      total = round2(ex + totalManual(dia))
      fonte = 'EXTRATO'
      porMeio = somaMeios(extratoPorMeio.get(dia) ?? {}, man)
    } else if (man) {
      total = round2(totalManual(dia))
      fonte = 'MANUAL'
      porMeio = { ...man }
    } else if (bl) {
      /**
       * ⛔⛔ Dentro de um bloco e sem import: o número do DIA não existe. A célula aponta
       * pro bloco. Dividir por 3 seria inventar — o banco não diz quanto é de cada dia.
       */
      fonte = 'BLOCO'
      noBloco = `${bl.inicio}→${bl.fim}`
    } else if (dia > i.hoje) {
      fonte = 'FUTURO'
    } else if (dia === i.hoje) {
      // ⭐ o dia está CORRENDO — a loja vende agora e o import entra de madrugada
      fonte = 'HOJE_ABERTO'
    } else if (antesDoInicio) {
      fonte = 'SEM_DADO'
    }

    dias.push({
      dia,
      diaDaSemana: d.getUTCDay(),
      total,
      fonte,
      estimado: fonte === 'EXTRATO' || fonte === 'BLOCO',
      unidades: p?.unidades ?? null,
      porMeio,
      blocoValor: blocoNoInicio.get(dia)?.total ?? null,
      blocoPorMeio: blocoNoInicio.get(dia)?.porMeio ?? null,
      rateioDoBloco: rateio.has(dia) ? rateio.get(dia)! / 100 : null,
      noGrafico: total == null && !rateio.has(dia) ? null : round2((total ?? 0) + (rateio.get(dia) ?? 0) / 100),
      produtos: p?.produtos ?? null,
      complementos: p?.complementos ?? null,
      /**
       * ⭐ *"dia de venda sem import"* = o extrato viu dinheiro daquele dia (direto ou em
       * bloco) e o PDV não entrou. ⚠️ E só cobra depois de o dia acabar.
       */
      pedeImport: i.empresaTemPdv !== false && !p && !(i.temImport?.has(dia)) && acabou && !antesDoInicio && (ex != null || bl != null),
      noBloco,
      calor: 0,
      recorde: false,
      hoje: dia === i.hoje,
    })
  }

  // ── 3. o mapa de calor — escala do PRÓPRIO recorte, sobre o que a BARRA desenha (v1.1: o ★ é a barra mais alta)
  const comValor = dias.filter((x) => x.noGrafico != null)
  const max = comValor.reduce((a, x) => Math.max(a, x.noGrafico!), 0)
  for (const x of dias) {
    if (x.noGrafico != null && max > 0) x.calor = x.noGrafico / max
  }
  /** ⚠️ empate leva ★ nos dois — escolher um seria desempatar no escuro */
  for (const x of comValor) if (max > 0 && x.noGrafico === max) x.recorde = true

  return dias
}

/* ═══════════════════════════ OS 4 CARTÕES ═══════════════════════════ */

export interface CartaoDeVendas {
  qual: 'periodo' | 'projecao' | 'melhorDia' | 'semana'
  rotulo: string
  valor: number | null
  sub: string
  /** ⭐ a família do token sólido (a roupa da Opção A dos Custos Fixos) */
  familia: 'indigo' | 'azul' | 'verde' | 'ambar'
  /** `null` quando não há comparação — a sub acende sozinha quando houver histórico */
  delta: string | null
}

const DOW = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const ddmm = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`

/**
 * ⭐⭐ A PROJEÇÃO PELA MÉDIA **POR DIA-DA-SEMANA** — e esse detalhe é o que a torna honesta.
 *
 * **Ordem do dono:** *"projeção pela média POR DIA-DA-SEMANA (fds pesa diferente de
 * segunda) × dias restantes"*. ⛔ Uma média simples do mês projetaria o mês que termina em
 * domingo igual ao que termina em terça — e medido em prod o sábado vende **2,6× a segunda**
 * (28.988,60 contra 11.315,86). A projeção seria otimista ou pessimista por sorte do
 * calendário.
 *
 * ⚠️ **HISTÓRICO INSUFICIENTE = "a apurar", nunca um número.** Sem nenhuma amostra de um
 * dia-da-semana que ainda falta no mês, projetá-lo exigiria inventar — e número inventado
 * numa projeção sai plausível, que é o pior tipo de erro.
 */
export interface MediaDoDiaDaSemana {
  /** 0 = domingo … 6 = sábado */
  dow: number
  /** `null` = sem amostra nenhuma deste dia-da-semana */
  media: number | null
  amostras: number
}

/**
 * ⭐⭐⭐ A MÉDIA POR DIA-DA-SEMANA — extraída de dentro do `projetarOMes` em 15/10, **sem mudar
 * o comportamento dele**, porque a mesa de operações faz a MESMA pergunta em dois módulos (o
 * PAGA × ENTRA de 7 dias e o TUA SEMANA).
 *
 * ⛔ Reimplementá-la lá seria a 2ª derivação de *"quanto este dia-da-semana vende"* — e as duas
 * divergiriam no primeiro caso de borda (o dia de hoje pela metade, o dia sem amostra),
 * fazendo a projeção do mês e a mesa discordarem na mesma sessão.
 *
 * ⚠️ **ELA DEVOLVE A CONTAGEM DE AMOSTRAS E NÃO JULGA.** Quem decide o mínimo é o CONSUMIDOR:
 * `projetarOMes` aceita ≥1 (comportamento que já estava em prod, zero regressão) e a mesa exige
 * `MIN_AMOSTRAS_DO_DIA` — porque *"média de uma amostra"* é o que o dono já recusou em 10/10.
 *
 * ⛔⛔ **O DIA DE HOJE FICA FORA**, qualquer que seja a fonte: ele está pela metade por
 * construção. É a mesma régua do `diaTipico`, pelo mesmo motivo medido em prod (a terça de hoje
 * puxando a média da terça pra baixo).
 */
/**
 * ⚠️ O PARÂMETRO É O MÍNIMO ESTRUTURAL, não `DiaDeVenda` — ela só lê `dia`, `diaDaSemana` e
 * `total`. Alargado em 16/10 pra a tela CONSUMO & COMPRAS poder fazer a MESMA pergunta sobre
 * **consumo** (que não é venda e não tem fonte, nem bloco, nem calor): exigir o objeto inteiro
 * obrigaria a fabricar um `DiaDeVenda` falso com `fonte: 'PDV'` — ou, pior, a escrever a 2ª
 * média por dia-da-semana. ⛔ `DiaDeVenda[]` continua satisfazendo o tipo: zero regressão.
 */
export function mediaPorDiaDaSemana(
  dias: readonly { dia: string; diaDaSemana: number; total: number | null }[],
  hoje: string,
): MediaDoDiaDaSemana[] {
  const medidos = dias.filter((d) => d.total != null && d.dia < hoje)
  const porDow = new Map<number, number[]>()
  for (const d of medidos) {
    const a = porDow.get(d.diaDaSemana) ?? []
    a.push(d.total!)
    porDow.set(d.diaDaSemana, a)
  }
  return [0, 1, 2, 3, 4, 5, 6].map((dow) => {
    const a = porDow.get(dow) ?? []
    return {
      dow,
      media: a.length > 0 ? round2(a.reduce((x, y) => x + y, 0) / a.length) : null,
      amostras: a.length,
    }
  })
}

export function projetarOMes(
  dias: DiaDeVenda[],
  hoje: string,
): { valor: number | null; porque: string } {
  const medidos = dias.filter((d) => d.total != null && d.dia <= hoje)
  if (medidos.length === 0) return { valor: null, porque: 'nenhum dia medido neste mês ainda' }

  /**
   * ⚠️ A média aqui inclui o dia de HOJE (`<= hoje`) — comportamento que já estava em prod
   * desde 10/10 e **não se muda neste sprint**: a projeção do mês soma o realizado (que inclui
   * hoje) e projeta o que falta; tirar hoje da média mudaria o número da tela de Vendas sem
   * ninguém pedir. ⛔ Por isso a média **local** fica, e `mediaPorDiaDaSemana` (que exclui hoje)
   * serve a mesa — são duas perguntas sobre horizontes diferentes, com a diferença escrita.
   */
  const porDow = new Map<number, number[]>()
  for (const d of medidos) {
    const a = porDow.get(d.diaDaSemana) ?? []
    a.push(d.total!)
    porDow.set(d.diaDaSemana, a)
  }
  const media = (n: number) => {
    const a = porDow.get(n)
    return a && a.length > 0 ? a.reduce((x, y) => x + y, 0) / a.length : null
  }

  const realizado = medidos.reduce((a, d) => a + d.total!, 0) +
    dias.filter((d) => d.dia <= hoje).reduce((a, d) => a + (d.blocoValor ?? 0), 0)
  const faltam = dias.filter((d) => d.dia > hoje)
  if (faltam.length === 0) return { valor: round2(realizado), porque: 'o mês já fechou' }

  let projetado = 0
  const semAmostra = new Set<number>()
  for (const d of faltam) {
    const m = media(d.diaDaSemana)
    if (m == null) semAmostra.add(d.diaDaSemana)
    else projetado += m
  }
  if (semAmostra.size > 0) {
    const nomes = [...semAmostra].map((n) => DOW[n]).join(', ')
    return { valor: null, porque: `falta histórico de ${nomes} neste mês` }
  }
  return {
    valor: round2(realizado + projetado),
    porque: `${medidos.length} dia(s) medido(s) + ${faltam.length} pela média de cada dia da semana`,
  }
}

export interface MontarCartoesInput {
  dias: DiaDeVenda[]
  hoje: string
  /** o recorte é o mês inteiro? só aí a projeção faz sentido */
  ehMesInteiro: boolean
  /** ⭐ os dias da semana ANTERIOR, pra a sub "vs semana passada" acender sozinha */
  diasSemanaPassada: DiaDeVenda[]
}

/**
 * ⭐⭐ OS 4 CARTÕES, com a roupa sólida da Opção A (10/10) — e o número é REDONDO ao real,
 * com os centavos no tooltip (quem formata é `valorDoCartao`, o dono único).
 */
export function montarCartoes(i: MontarCartoesInput): CartaoDeVendas[] {
  const medidos = i.dias.filter((d) => d.total != null)
  const totalPeriodo = vendidoDoPeriodo(i.dias)

  // (a) o recorte
  const diasVendidos = medidos.filter((d) => d.total! > 0).length
  const periodo: CartaoDeVendas = {
    qual: 'periodo',
    rotulo: 'Mês até agora',
    valor: totalPeriodo,
    sub: diasVendidos > 0 ? `${diasVendidos} dias vendidos` : 'nenhum dia com venda ainda',
    familia: 'indigo',
    delta: null,
  }

  // (b) a projeção
  const p = i.ehMesInteiro ? projetarOMes(i.dias, i.hoje) : { valor: null, porque: 'projeção só no mês inteiro' }
  const projecao: CartaoDeVendas = {
    qual: 'projecao',
    rotulo: p.valor == null ? 'No ritmo, o mês fecha em' : 'No ritmo, o mês fecha em ~',
    valor: p.valor,
    sub: p.porque,
    familia: 'azul',
    delta: null,
  }

  // (c) o melhor dia
  // ⭐ v1.1: o melhor dia é a barra dourada — o valor que o gráfico desenha (com a parte do bloco, ~)
  const comBarra = i.dias.filter((d) => d.noGrafico != null)
  const melhor = comBarra.reduce<DiaDeVenda | null>((a, d) => (a == null || d.noGrafico! > a.noGrafico! ? d : a), null)
  const melhorDia: CartaoDeVendas = {
    qual: 'melhorDia',
    rotulo: 'Melhor dia do mês ★',
    valor: melhor?.noGrafico ?? null,
    sub: melhor ? `${DOW[melhor.diaDaSemana]} ${ddmm(melhor.dia)}` : 'nenhum dia medido',
    familia: 'verde',
    delta: null,
  }

  // (d) a semana atual + a comparação que ACENDE sozinha
  const seg = segundaDaSemana(i.hoje)
  const daSemana = medidos.filter((d) => d.dia >= seg && d.dia <= i.hoje)
  const totalSemana = daSemana.length > 0 ? round2(daSemana.reduce((a, d) => a + d.total!, 0)) : null
  /**
   * ⛔⛔ A COMPARAÇÃO É **ATÉ O MESMO DIA DA SEMANA**, nunca a semana passada INTEIRA —
   * comparar 3 dias com 7 diria *"caiu 55%"* numa quarta-feira normal, e esse é o tipo de
   * número que faz o dono deixar de olhar o cartão.
   */
  const passados = i.diasSemanaPassada.filter((d) => d.total != null).slice(0, daSemana.length)
  const totalPassada = passados.length === daSemana.length && passados.length > 0
    ? round2(passados.reduce((a, d) => a + d.total!, 0))
    : null
  let delta: string | null = null
  if (totalSemana != null && totalPassada != null && totalPassada > 0) {
    const v = (totalSemana - totalPassada) / totalPassada
    delta = `${v >= 0 ? '+' : ''}${pctBR(v)} vs semana passada`
  }
  const semana: CartaoDeVendas = {
    qual: 'semana',
    rotulo: 'Semana atual',
    valor: totalSemana,
    sub: totalSemana == null
      ? 'nenhum dia medido nesta semana'
      : `${daSemana.length} dia(s) · desde ${ddmm(seg)}`,
    familia: 'ambar',
    delta,
  }

  return [periodo, projecao, melhorDia, semana]
}

/** ⚠️ semana SEG→DOM, a do calendário brasileiro */
/**
 * ⭐⭐⭐ R142 — O VENDIDO DO PERÍODO, de UMA função: Σ dos dias + Σ dos blocos que começam no
 * recorte. A tela (cartão do período, faixa vendido×recebido) e a margem ("Vendeu") leem DAQUI
 * — dois leitores, um número (P-3). `null` = nenhum dia medido (nunca 0).
 */
export function vendidoDoPeriodo(dias: DiaDeVenda[]): number | null {
  const medidos = dias.filter((d) => d.total != null || d.blocoValor != null)
  if (medidos.length === 0) return null
  return round2(medidos.reduce((a, d) => a + (d.total ?? 0) + (d.blocoValor ?? 0), 0))
}

/** ⭐ R144 — o "como entrou" pelo meio da VENDA: Σ `porMeio` (+ blocos) dos dias do recorte */
export function composicaoDoVendido(dias: DiaDeVenda[]): FatiaDoMeio[] {
  const por = new Map<string, number>()
  for (const d of dias) {
    for (const src of [d.porMeio, d.blocoPorMeio ?? {}]) {
      for (const [m, v] of Object.entries(src)) por.set(m, round2((por.get(m) ?? 0) + v))
    }
  }
  const total = [...por.values()].reduce((a, b) => a + b, 0)
  if (total <= 0) return []
  return [...por]
    .filter(([, v]) => v !== 0)
    .map(([meio, valor]) => ({ meio, valor, pct: valor / total, rotulo: pctBR(valor / total) }))
    .sort((a, b) => b.valor - a.valor)
}

export function segundaDaSemana(dia: string): string {
  const d = dt(dia)
  const off = (d.getUTCDay() + 6) % 7
  return str(new Date(d.getTime() - off * 86_400_000))
}

/* ═══════════════════════════ AS SEÇÕES DE BAIXO ═══════════════════════════ */

export interface FatiaDoMeio {
  meio: string
  valor: number
  pct: number
  /** ⭐ pctBR, com vírgula — a régua do projeto */
  rotulo: string
}

/**
 * ⭐ A COMPOSIÇÃO POR MEIO — UMA barra, Σ = 100% por construção.
 *
 * ⚠️⚠️ O MEIO SÓ EXISTE NO EXTRATO. O PDV diz o que foi vendido, **não por onde o dinheiro
 * entrou** — então esta seção é do extrato por natureza, e a tela DIZ isso. Fingir que ela é
 * do PDV seria dar ao número uma precisão que a fonte não tem.
 */
export function composicaoPorMeio(extrato: EntradaDoExtrato[]): FatiaDoMeio[] {
  const por = new Map<string, number>()
  for (const e of extrato) por.set(e.meio, round2((por.get(e.meio) ?? 0) + e.total))
  const total = [...por.values()].reduce((a, b) => a + b, 0)
  if (total <= 0) return []
  return [...por]
    .map(([meio, valor]) => ({ meio, valor, pct: valor / total, rotulo: pctBR(valor / total) }))
    .sort((a, b) => b.valor - a.valor)
}

export interface BarraDoDiaTipico {
  rotulo: string
  /** `null` = a apurar (menos de 2 semanas de amostra) */
  media: number | null
  amostras: number
  /** 0..1 — relativo ao maior, pra a barra comparar entre si */
  fracao: number
}

/** ⚠️ o mínimo que o dono ditou: 2 semanas por dia, senão é média de uma amostra */
export const MIN_AMOSTRAS_DO_DIA = 2

/**
 * ⭐ O DIA TÍPICO — barras horizontais, seg · ter · qua · qui · e o FDS junto.
 *
 * ⚠️ O fim de semana é UM grupo de propósito: sex, sáb e dom se parecem entre si e não se
 * parecem com segunda; separá-los triplicaria a exigência de amostra justamente nos dias de
 * maior volume.
 */
export function diaTipico(dias: DiaDeVenda[]): BarraDoDiaTipico[] {
  const grupos: { rotulo: string; dows: number[] }[] = [
    { rotulo: 'segunda', dows: [1] },
    { rotulo: 'terça', dows: [2] },
    { rotulo: 'quarta', dows: [3] },
    { rotulo: 'quinta', dows: [4] },
    { rotulo: 'fim de semana', dows: [5, 6, 0] },
  ]
  /**
   * ⛔⛔ O DIA DE HOJE FICA FORA DA MÉDIA, qualquer que seja a fonte — **ele está pela metade
   * por construção**. Achado na prova em prod de 10/10: com o extrato do próprio dia já
   * parcialmente caído, a terça de hoje entrava como amostra e **puxava a média da terça pra
   * baixo** — justo o número que o dono usa pra comparar o dia dele. ⚠️ A régua é sobre o
   * DIA, não sobre a fonte: `HOJE_ABERTO` sem número e `EXTRATO` com número parcial são o
   * mesmo problema. ⭐ E o VOLUME do dia continua contado no cartão do período; o que não
   * entra é a média — a mesma separação do *"lote relâmpago"* da produção.
   */
  const medidos = dias.filter((d) => !d.hoje)
  const out = grupos.map((g) => {
    const vs = medidos.filter((d) => d.total != null && g.dows.includes(d.diaDaSemana)).map((d) => d.total!)
    /**
     * ⛔ A AMOSTRA DO FDS É POR **SEMANA**, não por dia: 3 dias de um fim de semana só são
     * uma observação do comportamento de fim de semana, não três.
     */
    const amostras = g.dows.length > 1 ? Math.floor(vs.length / g.dows.length) : vs.length
    const media = amostras >= MIN_AMOSTRAS_DO_DIA && vs.length > 0
      ? round2(vs.reduce((a, b) => a + b, 0) / vs.length)
      : null
    return { rotulo: g.rotulo, media, amostras, fracao: 0 }
  })
  const max = out.reduce((a, x) => Math.max(a, x.media ?? 0), 0)
  for (const x of out) if (x.media != null && max > 0) x.fracao = x.media / max
  return out
}

/* ═══════════════ R143 ⑤ — O DIA TÍPICO DE SEG A DOM (08/12) ═══════════════ */

export interface BarraDaSemana {
  dow: number
  rotulo: string
  /** média dos dias medidos desse dia da semana; `null` com menos de MIN_AMOSTRAS_DO_DIA */
  media: number | null
  amostras: number
  fracao: number
  fds: boolean
}

const DOW_CURTO_SEG = [1, 2, 3, 4, 5, 6, 0]
const ROT_CURTO = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

/**
 * ⭐ A lei pede a média seg→dom (7 barras) + o peso do fim de semana no período. Só dias MEDIDOS
 * (o bloco do extrato não tem dia próprio e nunca vira média inventada); hoje fica de fora.
 */
export function diaTipicoDaSemana(dias: DiaDeVenda[]): { barras: BarraDaSemana[]; fdsPct: number | null } {
  const medidos = dias.filter((d) => !d.hoje && d.total != null)
  const barras = DOW_CURTO_SEG.map((dow) => {
    const vs = medidos.filter((d) => d.diaDaSemana === dow).map((d) => d.total!)
    const media = vs.length >= MIN_AMOSTRAS_DO_DIA ? round2(vs.reduce((a, b) => a + b, 0) / vs.length) : null
    return { dow, rotulo: ROT_CURTO[dow], media, amostras: vs.length, fracao: 0, fds: dow === 0 || dow === 6 }
  })
  const max = barras.reduce((a, b) => Math.max(a, b.media ?? 0), 0)
  for (const b of barras) if (b.media != null && max > 0) b.fracao = b.media / max
  const total = medidos.reduce((a, d) => a + d.total!, 0) + dias.reduce((a, d) => a + (d.blocoValor ?? 0), 0)
  // o bloco do extrato (sex→dom) é fim de semana por construção — entra inteiro no peso do fds
  const fds = medidos.filter((d) => d.diaDaSemana === 0 || d.diaDaSemana === 6).reduce((a, d) => a + d.total!, 0)
    + dias.reduce((a, d) => a + (d.blocoValor ?? 0), 0)
  return { barras, fdsPct: total > 0 ? fds / total : null }
}
