/**
 * ⭐⭐⭐ R88 — A DIFERENÇA DECLARADA TEM SINAL E TEM DESTINO (30/11/2026, lei `docs/contas-referencia.html`).
 *
 * **O defeito (dossiê de 30/11, medido no banco de teste):** a linha de 135 casou com a conta de 110
 * declarando "juros" — e (1) o servidor aceitava "juros" com a diferença NEGATIVA (pagou a MENOS),
 * e (2) os R$ 25 de juros viravam só TEXTO nas notas: o DRE contava 110 na categoria da conta e
 * os juros não existiam em despesa financeira nenhuma.
 *
 * ⭐ SINAL: juros/multa = pagou A MAIS (diferença > 0); desconto = pagou A MENOS (< 0).
 * ⭐ DESTINO: juros/multa numa SAÍDA viram um lançamento de DESPESA FINANCEIRA, FILHO da linha do
 *    banco (`reconciledWithId` = a linha) — exatamente como a conta casada:
 *      · DRE realizado conta as filhas e exclui a linha-pai (`dre/route.ts`): 110 + 25 = 135 ✓
 *      · saldo e fluxo leem só `reconciledWithId: null`: a linha de 135 conta UMA vez ✓
 *    O rastro aponta a conta e a linha (notas + audit). O desfazer da conta apaga o filho junto.
 * ⭐⭐ R171 (11/12, `docs/mesa-emenda-referencia-v4.html`): TODO motivo vira lançamento — desconto
 *    (filho CREDIT em Descontos Obtidos), tarifa (Tarifas Bancárias), outro (a categoria do dono) — e
 *    a diferença AO CENTAVO (≤ 0,02) nasce sozinha, sem pergunta. O "só rastro" acabou.
 */
import type { Prisma } from '@prisma/client'
import { ADJUSTMENT_CATEGORY_TEMPLATES } from './adjustment-categories'
import { avaliarDiferenca, type MotivoDaDiferenca } from './regua-da-diferenca'

type Trx = Prisma.TransactionClient
export interface Autor { id?: string | null; name?: string | null; email?: string | null }
const quem = (a?: Autor | null) => ({ userId: a?.id ?? null, userName: a?.name ?? 'sistema', userEmail: a?.email ?? '' })

export const MOTIVOS_FINANCEIROS: readonly MotivoDaDiferenca[] = ['JUROS', 'MULTA']

/**
 * a régua do sinal — `diferenca` = o que saiu do banco − o valor da conta.
 * ⭐ R171 ③ (11/12): TARIFA também é pagar A MAIS (tarifa a menos não existe — vira lançamento errado).
 */
export function sinalConfere(motivo: MotivoDaDiferenca | null | undefined, diferenca: number): boolean {
  if (motivo === 'JUROS' || motivo === 'MULTA' || motivo === 'TARIFA') return diferenca > 0
  if (motivo === 'DESCONTO') return diferenca < 0
  return true
}

export function porqueDoSinal(motivo: MotivoDaDiferenca, diferenca: number): string {
  const nome = motivo === 'JUROS' ? 'Juros' : motivo === 'MULTA' ? 'Multa' : motivo === 'TARIFA' ? 'Tarifa' : 'Desconto'
  return motivo === 'DESCONTO'
    ? `Desconto é pagar A MENOS — aqui saiu R$ ${Math.abs(diferenca).toFixed(2)} a mais.`
    : `${nome} é pagar A MAIS — aqui saiu R$ ${Math.abs(diferenca).toFixed(2)} a menos.`
}

/**
 * ⭐⭐⭐ R171 (11/12/2026, lei `docs/mesa-emenda-referencia-v4.html`) — A CASA DE CADA DIFERENÇA É FIXA.
 *
 * ⛔ Antes: `categoriaDeJuros` pegava a PRIMEIRA categoria com /juros|multa/ entre três concorrentes
 * ("Juros e Encargos", "Juros e Multas Bancárias", "Multas Administrativas") — o juro caía onde o regex
 * mandasse. Agora cada destino tem UMA casa, pelo NOME EXATO do template E o grupo do DRE dele.
 */
export type CasaDaDiferenca = 'JUROS_MULTAS_BANCARIAS' | 'TARIFAS_BANCARIAS' | 'DESCONTOS_OBTIDOS'

export type LancamentoDaDiferenca = 'DESPESA_FINANCEIRA' | 'RECEITA_FINANCEIRA' | 'CATEGORIA_DO_DONO' | 'SEM_LANCAMENTO'

export interface DestinoDaDiferenca {
  lancamento: LancamentoDaDiferenca
  valor: number
  /** o DRE vê? (todo destino com lançamento) */
  dre: boolean
  /** o filho: DEBIT (saiu a mais) · CREDIT (saiu a menos) */
  tipo: 'DEBIT' | 'CREDIT' | null
  /** a casa fixa; null em OUTRO (a categoria é a que o dono escolheu) */
  casa: CasaDaDiferenca | null
  /** o rótulo curto do lançamento (descrição do filho e selo da tela) */
  rotulo: string
}

/**
 * ⭐⭐⭐ R171 ②③ — O DESTINO DA DIFERENÇA NUMA SAÍDA (`diferenca` = banco − conta).
 *
 * - motivo `null` = a diferença AO CENTAVO (≤ R$ 0,02), sem pergunta: positiva → juros/multa;
 *   negativa → desconto. *Ao centavo, nada se perde, nada se pergunta.*
 * - JUROS/MULTA (a mais) → Juros e Multas Bancárias · TARIFA (a mais) → Tarifas Bancárias ·
 *   DESCONTO (a menos) → Descontos Obtidos · OUTRO → a categoria que o dono escolher.
 * ⛔ Fim do "só rastro": todo motivo com o sinal certo vira lançamento — o DRE vê tudo.
 */
export function destinoDaDiferenca(motivo: MotivoDaDiferenca | null | undefined, diferenca: number): DestinoDaDiferenca {
  const valor = Math.round(Math.abs(diferenca) * 100) / 100
  const sem: DestinoDaDiferenca = { lancamento: 'SEM_LANCAMENTO', valor, dre: false, tipo: null, casa: null, rotulo: 'ajuste declarado' }
  if (valor === 0) return sem
  const aMais = diferenca > 0
  const efetivo: MotivoDaDiferenca | null = motivo ?? (valor <= 0.02 ? (aMais ? 'JUROS' : 'DESCONTO') : null)
  if (!efetivo || !sinalConfere(efetivo, diferenca)) return sem
  switch (efetivo) {
    case 'JUROS':
    case 'MULTA':
      return { lancamento: 'DESPESA_FINANCEIRA', valor, dre: true, tipo: 'DEBIT', casa: 'JUROS_MULTAS_BANCARIAS', rotulo: efetivo === 'MULTA' ? 'Multa' : motivo ? 'Juros de atraso' : 'Juros/multa (centavos)' }
    case 'TARIFA':
      return { lancamento: 'DESPESA_FINANCEIRA', valor, dre: true, tipo: 'DEBIT', casa: 'TARIFAS_BANCARIAS', rotulo: 'Tarifa do boleto' }
    case 'DESCONTO':
      return { lancamento: 'RECEITA_FINANCEIRA', valor, dre: true, tipo: 'CREDIT', casa: 'DESCONTOS_OBTIDOS', rotulo: motivo ? 'Desconto obtido' : 'Desconto obtido (centavos)' }
    case 'OUTRO':
      return { lancamento: 'CATEGORIA_DO_DONO', valor, dre: true, tipo: aMais ? 'DEBIT' : 'CREDIT', casa: null, rotulo: 'Ajuste da diferença' }
  }
}

/** o nome da casa no DRE — o que a tela mostra no selo do destino */
export function nomeDaCasa(casa: CasaDaDiferenca): string {
  return ADJUSTMENT_CATEGORY_TEMPLATES.find((t) => t.key === casa)!.name
}

/** a marca do filho — o desfazer acha por ela (e só por ela) */
export const grupoDaDiferenca = (donoId: string) => `dif-${donoId}`

/**
 * ⭐ R171 ⑤ — a categoria da CASA: nome EXATO do template + o grupo do DRE dele, ativa.
 * Sem ela, nasce do template (a empresa nova não fica sem casa). ⛔ Nada de regex.
 */
export async function categoriaDaCasa(trx: Trx, companyId: string, casa: CasaDaDiferenca): Promise<string> {
  const tpl = ADJUSTMENT_CATEGORY_TEMPLATES.find((t) => t.key === casa)!
  const candidatas = await trx.category.findMany({
    where: { companyId, isActive: true, dreGroup: tpl.dreGroup },
    select: { id: true, name: true },
  })
  const exata = candidatas.find((c) => c.name.trim().toLowerCase() === tpl.name.toLowerCase())
  if (exata) return exata.id
  const nova = await trx.category.create({
    data: { companyId, name: tpl.name, type: tpl.type, dreGroup: tpl.dreGroup, color: tpl.color, icon: tpl.icon } as never,
    select: { id: true },
  })
  return nova.id
}

/**
 * ⭐⭐⭐ R171 ① + R172 ① — O VEREDICTO DO SERVIDOR É UM SÓ (1:1 e N:1).
 *
 * ⛔ Antes havia DUAS réguas: a tela fechava até 0,02 e o reconcile 1:1 recusava a partir de 0,01
 * (a eletrosul do dono, 40,02 × 40,00, sem porta); e o N:1 não era conferido no servidor (o
 * `allowMultiReconcile` pulava tudo). Agora os dois caminhos perguntam AQUI, com a régua da tela
 * (`avaliarDiferenca`): ±0,02 fecha e lança sozinho · acima, só com a diferença NOMEADA (o número
 * bate ao centavo, o sinal confere, OUTRO traz categoria) · acima do teto, recusa.
 *
 * `sentido`: o filho só nasce numa SAÍDA (o R88); numa ENTRADA a régua vale, sem lançamento.
 */
export function portaDaDiferenca(e: {
  valorDaLinha: number
  /** o que foi marcado (1 conta ou a soma do N:1) */
  somaMarcada: number
  sentido: 'SAIDA' | 'ENTRADA'
  diferencaAceita?: number
  motivo?: MotivoDaDiferenca | null
  categoriaDoOutro?: string | null
}): { ok: true; diferenca: number; lancar: { diferenca: number; motivo: MotivoDaDiferenca | null; destino: DestinoDaDiferenca } | null } | { ok: false; erro: string } {
  const diferenca = Math.round((e.valorDaLinha - e.somaMarcada) * 100) / 100
  const nomeada = e.diferencaAceita !== undefined && Math.abs(Math.round(e.diferencaAceita * 100) / 100 - diferenca) < 0.005
  const v = avaliarDiferenca(e.valorDaLinha, diferenca, nomeada)
  const brl = (n: number) => `R$ ${Math.abs(n).toFixed(2)}`
  const lancarSe = (motivo: MotivoDaDiferenca | null) => {
    if (e.sentido !== 'SAIDA' || diferenca === 0) return null
    const destino = destinoDaDiferenca(motivo, diferenca)
    return destino.lancamento === 'SEM_LANCAMENTO' ? null : { diferenca, motivo, destino }
  }

  if (v.degrau === 'FECHA') {
    // ⭐ R171 ② — ao centavo: sem pergunta. Se o dono nomeou mesmo assim, vale o nome dele.
    // ⚠️ diferença ZERO não tem sinal: o nome que veio junto não se confere (nada a lançar)
    const motivo = nomeada && e.motivo && diferenca !== 0 ? e.motivo : null
    if (motivo && !sinalConfere(motivo, diferenca)) return { ok: false, erro: porqueDoSinal(motivo, diferenca) }
    if (motivo === 'OUTRO' && e.sentido === 'SAIDA' && !e.categoriaDoOutro) return { ok: false, erro: 'Escolha a categoria da diferença (motivo "outro").' }
    return { ok: true, diferenca, lancar: lancarSe(motivo) }
  }
  if (v.degrau === 'RECUSA') return { ok: false, erro: v.frase }
  if (!nomeada) {
    return {
      ok: false,
      erro: e.diferencaAceita === undefined
        ? `diferença de ${brl(diferenca)} (pagou ${diferenca > 0 ? 'A MAIS' : 'A MENOS'}); confirme a diferença pra conciliar`
        : `a diferença confirmada (${brl(e.diferencaAceita)}) não bate com a real (${brl(diferenca)})`,
    }
  }
  if (e.motivo && !sinalConfere(e.motivo, diferenca)) return { ok: false, erro: porqueDoSinal(e.motivo, diferenca) }
  if (e.sentido === 'SAIDA' && e.motivo === 'OUTRO' && !e.categoriaDoOutro) {
    return { ok: false, erro: 'Escolha a categoria da diferença (motivo "outro") — ela vira um lançamento no DRE.' }
  }
  return { ok: true, diferenca, lancar: e.motivo ? lancarSe(e.motivo) : null }
}

export interface LancarDiferencaInput {
  companyId: string
  /** a linha do banco (o pai) */
  linha: { id: string; bankAccountId: string | null; date: Date; amount: number }
  /** quem carrega a marca: a conta casada (a MAIOR, no N:1) ou a própria linha, na fatura */
  donoId: string
  descricaoDoDono: string
  supplierId?: string | null
  /** banco − conta, COM sinal (o card da fatura manda o excesso positivo) */
  valor: number
  /** null = a diferença ao centavo (R171 ②) */
  motivo: MotivoDaDiferenca | null
  /** OUTRO: a categoria que o dono escolheu (R171 ③) */
  categoriaDoOutro?: string | null
  autor?: Autor | null
}

/** cria o filho da diferença — idempotente pela marca (regravar não duplica) */
export async function lancarDiferencaFinanceira(trx: Trx, i: LancarDiferencaInput): Promise<string | null> {
  const d = destinoDaDiferenca(i.motivo, i.valor)
  if (!d.dre || !d.tipo || !i.linha.bankAccountId) return null
  if (d.lancamento === 'CATEGORIA_DO_DONO' && !i.categoriaDoOutro) return null
  const grupo = grupoDaDiferenca(i.donoId)
  const ja = await trx.transaction.findFirst({ where: { reconcileGroupId: grupo, origin: 'ADJUSTMENT' }, select: { id: true } })
  if (ja) return ja.id
  let categoryId: string
  if (d.casa) categoryId = await categoriaDaCasa(trx, i.companyId, d.casa)
  else {
    const c = await trx.category.findFirst({ where: { id: i.categoriaDoOutro!, companyId: i.companyId }, select: { id: true } })
    if (!c) throw new Error('A categoria escolhida pra diferença não é desta empresa.')
    categoryId = c.id
  }
  const criado = await trx.transaction.create({
    data: {
      bankAccountId: i.linha.bankAccountId, date: i.linha.date, paymentDate: i.linha.date,
      description: `${d.rotulo} — ${i.descricaoDoDono}`.slice(0, 250),
      amount: d.valor, type: d.tipo, status: 'RECONCILED', origin: 'ADJUSTMENT', lifecycle: 'EFFECTED',
      categoryId, supplierId: i.supplierId ?? null,
      reconciledWithId: i.linha.id, reconcileGroupId: grupo,
      notes: `diferença declarada (${d.rotulo.toLowerCase()}, ${d.tipo === 'CREDIT' ? 'pagou A MENOS' : 'pagou A MAIS'} R$ ${d.valor.toFixed(2)}) ao conciliar «${i.descricaoDoDono}» com a linha do banco de ${i.linha.date.toISOString().slice(0, 10)} (R$ ${i.linha.amount.toFixed(2)})`,
      isInternalTransfer: false, cashCoded: false,
    },
    select: { id: true },
  })
  await trx.auditLog.create({
    data: {
      companyId: i.companyId, ...quem(i.autor), action: 'CREATE', entityType: 'DiferencaFinanceira', entityId: criado.id,
      // ⭐ B2 (22/12) — a auditoria marca a FAIXA NOVA (acima do teto do gesto, até 50% da conta)
      metadata: JSON.stringify({ linhaId: i.linha.id, donoId: i.donoId, motivo: i.motivo ?? 'AO_CENTAVO', valor: d.valor, tipo: d.tipo, lancamento: d.lancamento, categoryId,
        ...(avaliarDiferenca(Math.abs(i.linha.amount), i.valor).degrau === 'ACIMA_DO_TETO' ? { faixa: 'ACIMA_DO_TETO' } : {}) }),
    } as never,
  })
  return criado.id
}

/** o desfazer: apaga SÓ o filho que este dono gerou */
export async function apagarDiferencaFinanceira(trx: Trx, donoId: string, companyId?: string | null, autor?: Autor | null): Promise<number> {
  const grupo = grupoDaDiferenca(donoId)
  const filhos = await trx.transaction.findMany({ where: { reconcileGroupId: grupo, origin: 'ADJUSTMENT' }, select: { id: true, amount: true } })
  if (!filhos.length) return 0
  await trx.transaction.deleteMany({ where: { id: { in: filhos.map((f) => f.id) } } })
  if (companyId) {
    for (const f of filhos) {
      await trx.auditLog.create({
        data: { companyId, ...quem(autor), action: 'DELETE', entityType: 'DiferencaFinanceira', entityId: f.id, metadata: JSON.stringify({ donoId, valor: f.amount, desfeito: true }) } as never,
      })
    }
  }
  return filhos.length
}

/** ⭐ o filho da diferença não é "conta casada" — quem conta reconciledFrom pula ele */
export const ehFilhoDaDiferenca = (t: { origin?: string | null; reconcileGroupId?: string | null }) =>
  t.origin === 'ADJUSTMENT' && !!t.reconcileGroupId?.startsWith('dif-')

/**
 * ⭐⭐ R176 ⑦ — o texto da PILL do motivo: o motivo e a CASA FIXA onde o filho nasce sozinho ("desconto → Descontos
 * Obtidos · sozinho"). O "outro…" diz que ali (e só ali) se escolhe a categoria.
 */
export function fraseDaPillDoMotivo(m: { chave: string; rotulo: string }, diferenca: number): string {
  if (m.chave === 'OUTRO') return `${m.rotulo} → escolher a categoria`
  const d = destinoDaDiferenca(m.chave as Parameters<typeof destinoDaDiferenca>[0], diferenca)
  return d.casa ? `${m.rotulo} → ${nomeDaCasa(d.casa)} · sozinho` : m.rotulo
}
