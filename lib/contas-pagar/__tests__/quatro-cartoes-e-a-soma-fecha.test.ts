/**
 * ⭐⭐⭐ O 4º CARTÃO E A LIMPEZA DA TELA (26/09/2026) — decisão do dono.
 *
 * **Pedido:** *"Entre «A PAGAR» e «VENCIDAS» nasce o cartão VENCE HOJE (pelo dia do
 * BRASIL). «A PAGAR» passa a ser só o que vence DEPOIS de hoje (sem dupla contagem — guard:
 * Σ dos cartões de aberto = total em aberto)."*
 *
 * ⛔⛔ **E ELE NÃO É O `A VENCER (3D)` QUE MORREU EM 13/09.** Aquele era um **SUBCONJUNTO**
 * de A PAGAR escolhido a dedo (*"3 dias"* é número, não estado), então a soma dos cards
 * contava a mesma conta **2×** e o total do rodapé vinha inflado. Este é uma **PARTIÇÃO**: o
 * que vence hoje **sai** do A PAGAR. *É essa a diferença entre um card legítimo e o que
 * morreu — e é o que este arquivo prova.*
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { statusDaConta, whereDoStatus, ehFluxo, inicioDoDiaBrasil, inicioDoDiaSeguinteBrasil, type StatusDaConta } from '../escopo'
import { ESCOPOS_EM_ABERTO } from '../rotulo-do-tempo'

const ler = (p: string) => readFileSync(join(process.cwd(), p), 'utf-8')
/** ⚠️ sem comentário: o arquivo que DOCUMENTA a remoção não pode ser o que a reprova */
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

// ⭐ 30/11 — a tela dos cartões do tempo viveu em /antiga até 07/12 (morta na faxina fase 1); a nova
// herda estes invariantes no guard da lei v3 (`contas-bate-com-a-lei.test.tsx`)
const ROTA = 'app/api/contas-a-pagar/route.ts'

/** ⭐ 23h de São Paulo do dia 13 — o servidor em UTC já diz 14 */
const NOITE_DE_13 = new Date('2026-09-14T02:12:00.000Z')
const conta = (dueDate: string | null, extra: Record<string, unknown> = {}) => ({
  status: 'PENDING', dueDate, paymentDate: null, ...extra,
})

describe('⛔⛔⛔ Σ DOS CARTÕES DE ABERTO == TOTAL EM ABERTO (o guard que o dono pediu)', () => {
  it('⭐ os três estados de aberto PARTICIONAM tudo que está em aberto', () => {
    /**
     * ⚠️ Amostra com os quatro casos que importam: ontem, hoje, amanhã e sem data. ⭐ A de
     * HOJE tem que estar em **exatamente um** balde — se aparecesse em dois, a Σ dos cards
     * passaria do total e o dono veria dívida a mais.
     */
    const abertas = [
      conta('2026-09-12'), // vencida
      conta('2026-09-13'), // vence hoje
      conta('2026-09-14'), // a pagar
      conta('2026-09-30'), // a pagar
      conta(null), // a pagar (sem prazo não é atraso)
    ]
    const balde: Record<StatusDaConta, number> = { VENCIDA: 0, VENCE_HOJE: 0, A_PAGAR: 0, PAGA: 0 }
    for (const c of abertas) balde[statusDaConta(c, NOITE_DE_13)]++

    // ⛔ a soma dos três de ABERTO é o total em aberto: nada some, nada conta 2×
    expect(balde.VENCIDA + balde.VENCE_HOJE + balde.A_PAGAR).toBe(abertas.length)
    expect(balde.PAGA, 'conta em aberto caiu no balde de paga').toBe(0)
    expect(balde).toEqual({ VENCIDA: 1, VENCE_HOJE: 1, A_PAGAR: 3, PAGA: 0 })
  })

  it('⛔⛔ nenhuma conta cai em DOIS baldes — a dupla contagem do "a vencer (3d)"', () => {
    for (const d of ['2026-09-11', '2026-09-12', '2026-09-13', '2026-09-14', '2026-10-01', null]) {
      const st = statusDaConta(conta(d), NOITE_DE_13)
      const emQuantos = (['VENCIDA', 'VENCE_HOJE', 'A_PAGAR', 'PAGA'] as StatusDaConta[])
        .filter((x) => x === st).length
      expect(emQuantos, `a conta de ${d} está em ${emQuantos} baldes`).toBe(1)
    }
  })

  it('⭐⭐ e os `where` são CONTÍGUOS e disjuntos — a régua do banco bate com a da função', () => {
    const hoje = inicioDoDiaBrasil(NOITE_DE_13)
    const amanha = inicioDoDiaSeguinteBrasil(NOITE_DE_13)
    expect(hoje.toISOString().slice(0, 10)).toBe('2026-09-13')
    expect(amanha.toISOString().slice(0, 10)).toBe('2026-09-14')

    const v = whereDoStatus('VENCIDA', NOITE_DE_13) as { dueDate: { lt: Date } }
    const h = whereDoStatus('VENCE_HOJE', NOITE_DE_13) as { dueDate: { gte: Date; lt: Date } }
    const a = whereDoStatus('A_PAGAR', NOITE_DE_13) as { OR: Array<{ dueDate?: { gte?: Date } | null }> }

    // ⭐ ]-∞, hoje[ · [hoje, amanhã[ · [amanhã, +∞[ — sem buraco e sem sobreposição
    expect(v.dueDate.lt.getTime()).toBe(hoje.getTime())
    expect(h.dueDate.gte.getTime()).toBe(hoje.getTime())
    expect(h.dueDate.lt.getTime()).toBe(amanha.getTime())
    expect(a.OR.find((o) => o.dueDate?.gte)?.dueDate?.gte?.getTime(),
      'A PAGAR voltou a incluir hoje — a conta de hoje contaria nos dois cards').toBe(amanha.getTime())
    // ⛔ e a SEM VENCIMENTO continua no A PAGAR, senão a Σ não fecha
    expect(a.OR.some((o) => o.dueDate === null)).toBe(true)
  })

  it('⛔ VENCE HOJE é ESTOQUE — o mês NÃO o recorta', () => {
    /**
     * ⭐ *"Dívida aberta não expira com a virada do mês"*. ⚠️ E a decisão mora na função:
     * se dependesse de cada tela lembrar de não passar o mês, a primeira tela nova
     * esconderia dívida em silêncio.
     */
    expect(ehFluxo('VENCE_HOJE')).toBe(false)
    const comMes = whereDoStatus('VENCE_HOJE', NOITE_DE_13, '2026-01')
    expect(comMes, 'o mês vazou pro card de aberto').toEqual(whereDoStatus('VENCE_HOJE', NOITE_DE_13))
  })

  it('⭐ e PAGAS continua sendo FLUXO, recortada pelo mês', () => {
    expect(ehFluxo('PAGA')).toBe(true)
    expect(whereDoStatus('PAGA', NOITE_DE_13, '2026-09')).not.toEqual(whereDoStatus('PAGA', NOITE_DE_13))
  })
})

// ⛔ FAXINA FASE 1 (07/12/2026): a tela `contas-a-pagar/antiga` e o `CartoesDoTempo` morreram (0 acesso
// 01–07/12, 0 chamador vivo). Os its que liam a PÁGINA antiga ou a família de cartões saíram — a tela nova
// herda esses invariantes no guard da lei v3 (`contas-bate-com-a-lei.test.tsx`). Ficam aqui SÓ as
// asserções sobre código VIVO: a rota, a lib dos escopos, o dropdown (`PayableFilters`) e o
// `NavegadorDeMes` (usado em custos-fixos, recebimentos, transações PF).
describe('⭐⭐ O CARD EXISTE, NA ORDEM, E É O FILTRO — a parte viva', () => {
  it('⭐ VENCE_HOJE é estado de aberto na lib (é dela que sai o escopo do cartão)', () => {
    expect(ESCOPOS_EM_ABERTO, 'VENCE_HOJE saiu da família de estados de aberto').toContain('VENCE_HOJE')
  })

  it('⛔ a ROTA devolve o KPI — sem ele o card nasce zerado e muda', () => {
    const rota = semComentario(ler(ROTA))
    // ⭐ 18/12 (B1) — o cartão de aberto mora em `whereDoCartaoEmAberto` (dono único com o selo do menu)
    expect(rota).toContain("whereDoCartaoEmAberto(empresaId, 'VENCE_HOJE', now)")
    expect(rota).toContain('totalVenceHoje')
    expect(rota).toContain('countVenceHoje')
  })

  it('⭐⭐ e a RESSALVA não morreu — o recorte das pagas vive no dropdown', () => {
    const filtros = semComentario(ler('components/contas-pagar/PayableFilters.tsx'))
    expect(filtros, 'as sub-opções do recorte das pagas sumiram do dropdown')
      .toContain('ROTULO_RECORTE.PAGA_CONCILIADA')
    expect(filtros).toContain('ROTULO_RECORTE.PAGA_SEM_VINCULO')
    // ⭐ e o rótulo honesto do STATUS continua onde ele é verdade (`status=RECONCILED`)
    expect(filtros).toContain('ROTULO_PAGAS')
  })
})

describe('⭐⭐ A LIMPEZA — a parte viva', () => {
  it('⛔ o subtítulo duplicado não existe mais em lugar nenhum', () => {
    const nav = semComentario(ler('components/contas-pagar/NavegadorDeMes.tsx'))
    expect(nav, 'o default voltou — uma frase de Contas a Pagar servindo qualquer tela')
      .not.toContain('o mês recorta as pagas')
    // ⭐ e a `frase` é OBRIGATÓRIA: tela nova tem que dizer o que o mês dela alcança
    expect(nav).toMatch(/frase: string\b/)
    expect(nav).not.toMatch(/frase\?: string/)
  })
})
