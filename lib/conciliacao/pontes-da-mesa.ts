/**
 * ⭐⭐⭐ v7 R116 — A PONTE TEM PORTA COM NOME E CANDIDATO (01/12/2026, lei v7 · TELA 1C · P31).
 *
 * ⛔ O caso do dono: fatura de cartão, parcela de empréstimo e aporte sempre existiram nos MOTORES
 * (`casarPagamentoDeCartao`, `vincularPagamentoDeParcela`, `registrarAporte`) — mas na mesa as três
 * portas moravam ENTERRADAS no ⌄ da etiqueta. A linha sem resposta oferecia só "outra conta a
 * pagar…" e "despesa direta…": o débito da CEF de R$ 2.988,34 tinha a parcela nº 34 batendo AO
 * CENTAVO e a mesa não dizia.
 *
 * ⭐ Aqui mora a RÉGUA (pura, testada): o candidato de cada ponte, o texto dela e a ORDEM.
 *   · CANDIDATO = um alvo só, ao centavo (±0,01). Dois batendo = nenhum nomeado (a porta abre o seletor).
 *     A porta NOMEADA só existe com candidato (P31 `portaNomeadaSoComCandidato`).
 *   · SEM candidato, a porta existe IGUAL ("…→") e abre o seletor ALI MESMO (R100, contido).
 *   · A ORDEM segue o CHEIRO do texto do extrato (CONSORCIO/CAPITALIZ sobe aporte; CARTAO/FATURA sobe
 *     fatura; EMPRESTIMO/PRESTA sobe parcela) — o cheiro ORDENA, nunca decide (heurística sugere).
 * ⛔ Só SAÍDA tem ponte: crédito não paga fatura, parcela nem aporte (a lei do sentido, no servidor).
 */
import type { OpcaoDeContrato, OpcaoDeAporte } from './sub-portas'
import type { FaturaPraQuitar } from '@/lib/credit-card-pj/faturas-pra-quitar'

export type Ponte = 'FATURA' | 'PARCELA' | 'APORTE'
export const PONTES_DA_MESA: readonly Ponte[] = ['FATURA', 'PARCELA', 'APORTE']
const CENTAVO = 0.01
const r2 = (n: number) => Math.round(n * 100) / 100
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
/** "2026-11" → "nov/2026" (a lei escreve assim) */
export const mesDaFatura = (ym: string) => `${MESES[Number(ym.slice(5, 7)) - 1] ?? ym.slice(5, 7)}/${ym.slice(0, 4)}`

/** o rótulo da porta SEM candidato — o mesmo texto do ⌄ (uma língua só, R102) */
export const ROTULO_DA_PONTE: Readonly<Record<Ponte, string>> = {
  FATURA: 'pagamento de fatura', PARCELA: 'parcela de empréstimo', APORTE: 'aporte em investimento',
}

const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
/** ⭐ a ORDEM pelo cheiro do texto: quem cheira sobe; o resto segue fatura · parcela · aporte */
export function ordemDasPontes(descricao: string): Ponte[] {
  const d = sem(descricao ?? '')
  const sobe: Ponte[] = []
  if (/CONSORC|CAPITALIZ/.test(d)) sobe.push('APORTE')
  if (/CART(A|O)O|FATURA/.test(d)) sobe.push('FATURA')
  if (/EMPREST|PRESTA/.test(d)) sobe.push('PARCELA')
  return [...sobe, ...PONTES_DA_MESA.filter((p) => !sobe.includes(p))]
}

export interface ApoioDasPontes {
  cartoes: readonly { id: string; nome: string; faturas: readonly FaturaPraQuitar[] }[]
  contratos: readonly OpcaoDeContrato[]
  investimentos: readonly OpcaoDeAporte[]
}

/** um alvo do seletor de UMA ponte (o que o clique grava) */
export interface AlvoDaPonte {
  ponte: Ponte
  /** o que vai pro corpo do gesto: `cardId|mes` · `loanId` · `contractId` */
  id: string
  texto: string
  /** o valor que a ponte espera (falta da fatura / da parcela · parcela cadastrada do aporte); null = a apurar */
  valor: number | null
  /** diferença linha − esperado (null = a apurar) */
  delta: number | null
}

/** ⭐ os alvos do SELETOR de cada ponte (a lei: "cartão + fatura aberta", "contrato + próxima parcela", "contrato de investimento") */
export function alvosDaPonte(ponte: Ponte, valorDaLinha: number, a: ApoioDasPontes): AlvoDaPonte[] {
  const v = Math.abs(valorDaLinha)
  const d = (esperado: number | null) => (esperado == null ? null : r2(v - esperado))
  if (ponte === 'FATURA') {
    return a.cartoes.flatMap((k) => k.faturas.filter((f) => !f.jaPaga).map((f) => ({
      ponte, id: `${k.id}|${f.invoiceMonth}`, texto: `${k.nome} · ${mesDaFatura(f.invoiceMonth)}`, valor: f.falta, delta: d(f.falta),
    })))
  }
  if (ponte === 'PARCELA') {
    return a.contratos.map((c) => ({
      ponte, id: c.id, texto: `${c.credor ?? c.nome} · nº ${c.parcela}`, valor: c.falta ?? null, delta: d(c.falta ?? null),
    }))
  }
  // ⭐ aporte: o mais PERTO primeiro (o Δ guia o olho; a escolha é do dono — valor ≠ parcela NÃO trava)
  return a.investimentos
    .map((c) => ({ ponte, id: c.id, texto: c.nome, valor: c.valorParcela, delta: d(c.valorParcela) }))
    .sort((x, y) => Math.abs(x.delta ?? Infinity) - Math.abs(y.delta ?? Infinity))
}

/** ⭐ o CANDIDATO de uma ponte: UM alvo ao centavo. Zero ou dois = nenhum (a porta não nomeia) */
export function candidatoDaPonte(ponte: Ponte, valorDaLinha: number, a: ApoioDasPontes): AlvoDaPonte | null {
  const exatos = alvosDaPonte(ponte, valorDaLinha, a).filter((x) => x.delta != null && Math.abs(x.delta) <= CENTAVO)
  return exatos.length === 1 ? exatos[0] : null
}

export interface OpcaoDaPonte {
  ponte: Ponte
  /** com candidato: "parcela de empréstimo → CEF · nº 34"; sem: "parcela de empréstimo…" */
  texto: string
  candidato: AlvoDaPonte | null
}

/**
 * ⭐⭐ AS TRÊS PONTES DA LINHA, SEMPRE (P31 `sempreNoRadio`) — as NOMEADAS primeiro (têm candidato
 * ao centavo), depois as sem candidato; cada grupo na ordem do cheiro. Só SAÍDA.
 */
export function pontesDaLinha(sentido: 'SAIDA' | 'ENTRADA', descricao: string, valorDaLinha: number, a: ApoioDasPontes): OpcaoDaPonte[] {
  if (sentido !== 'SAIDA') return []
  const todas = ordemDasPontes(descricao).map((ponte) => {
    const c = candidatoDaPonte(ponte, valorDaLinha, a)
    return { ponte, candidato: c, texto: c ? `${ROTULO_DA_PONTE[ponte]} → ${c.texto}` : `${ROTULO_DA_PONTE[ponte]}…` }
  })
  return [...todas.filter((o) => o.candidato), ...todas.filter((o) => !o.candidato)]
}

/** ⭐ a ETIQUETA da linha sem resposta: a da primeira ponte NOMEADA (lei: a linha da CEF diz PARCELA) */
export function etiquetaDasPontes(opcoes: readonly OpcaoDaPonte[]): Ponte | null {
  return opcoes.find((o) => o.candidato)?.ponte ?? null
}

/**
 * ⭐⭐ R116 · 1.3 — a FATURA PAGA A MAIOR na gramática da diferença: "430,51 de 527,82 · 97,31 a mais".
 * O destino padrão é o ACRÉSCIMO DA FATURA (o campo que o motor já grava: `FaturaCartaoPJ.acrescimo`) —
 * motivo OUTRO com o texto dito, que NÃO lança despesa financeira (só juros/multa lançam: é o
 * `destinoDaDiferenca` de sempre). O dono troca o motivo nos chips; nada de comportamento novo.
 */
export const ACRESCIMO_DA_FATURA = 'acréscimo da fatura'
export function somaDaFatura(valorDaLinha: number, falta: number) {
  const v = Math.abs(valorDaLinha)
  const aMais = r2(v - falta)
  return { falta: r2(falta), linha: r2(v), aMais: aMais > 0.02 ? aMais : 0, aMenos: aMais < -0.02 ? r2(-aMais) : 0 }
}
