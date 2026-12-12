// ⛔⛔⛔ O CASO CANCIAN, AO CENTAVO (07/09/2026) — a fixture é o dado REAL de prod.
//
// O dono olhava uma conta a pagar casável sem gesto pra casar. Medido em prod pelo
// matcher de verdade (REGRA 3, `scripts/diag-conciliacao-5.ts`):
//
//     linha do banco R$ 232,81 31/08 × conta a pagar R$ 230,81 venc 29/08
//     score 65 → NO_MATCH  (valor 40 · data 15 · FORNECEDOR 0 · descrição 10)
//
// **Os 15 pontos do fornecedor são o buraco**: a linha do extrato tem `supplierId`
// null (medido: 90 de 6.750 linhas, 1,3%), e o nome do fornecedor mora na DESCRIÇÃO.
// O teste que morde é este — sem reconhecer o nome, a sugestão não existe.

import { describe, it, expect } from 'vitest'
import {
  sugerirVinculos, sugerirVinculosDaConta, reconhecerFornecedor, reconhecerFornecedorComIrmaos,
  CORTE_PRA_SUGERIR, canonizadorDeFornecedor, type LadoDoPar, type FornecedorConhecido,
} from '../sugestao-de-vinculo'

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`)

// ── as linhas REAIS da Caçula (ids e textos de prod) ───────────────────────────
const LINHA_CANCIAN: LadoDoPar = {
  id: 'cmtj0b2ck01ll3qo3fha8igr5',
  descricao: 'CARLOS CANCIAN CIA LTDA - Pagamento',
  valor: 232.81, data: d('2026-08-31'), tipo: 'DEBIT',
  fornecedorId: null,                       // ⛔ é isso que zerava os 15 pontos
  contaBancariaId: 'stone',
}
const CONTA_834771: LadoDoPar = {
  id: 'cmtn9txtz000m109fjlj54iln',
  descricao: 'CARLOS CANCIAN E CIA LTDA — NF 834771 (parcela 001)',
  valor: 230.81, data: d('2026-08-29'), tipo: 'DEBIT',
  fornecedorId: 'forn-cancian', contaBancariaId: null,
}
const CONTA_835271: LadoDoPar = {
  id: 'cmteoiw2u002h5966mgb1pyka',
  descricao: 'CARLOS CANCIAN E CIA LTDA — NF 835271 (parcela 001)',
  valor: 230.81, data: d('2026-09-05'), tipo: 'DEBIT',
  fornecedorId: 'forn-cancian', contaBancariaId: null,
}
// o par FALSO que a régua larga produzia em prod (medido: valor a 0,5% de distância)
const CONTA_ALAN: LadoDoPar = {
  id: 'cmt92phgp0036mzsde21z6o05',
  descricao: 'ALAN SALBEGO DA SILVA — NF 1538 (parcela 001)',
  valor: 231.60, data: d('2026-09-05'), tipo: 'DEBIT',
  fornecedorId: 'forn-alan', contaBancariaId: null,
}

const FORNECEDORES: FornecedorConhecido[] = [
  { id: 'forn-cancian', razaoSocial: 'CARLOS CANCIAN E CIA LTDA', nomeFantasia: null },
  { id: 'forn-alan', razaoSocial: 'ALAN SALBEGO DA SILVA', nomeFantasia: null },
  { id: 'forn-frigo', razaoSocial: 'FRIGORIFICO SILVA INDUSTRIA E COMERCIO LTDA', nomeFantasia: null },
]

describe('a sugestão de vínculo — o caso Cancian', () => {
  it('⭐ sugere o par que o matcher antigo deixava invisível (65 pts → passa do corte)', () => {
    const s = sugerirVinculos({
      extrato: LINHA_CANCIAN, contas: [CONTA_834771], fornecedores: FORNECEDORES,
    })
    expect(s).toHaveLength(1)
    expect(s[0].contaId).toBe(CONTA_834771.id)
    expect(s[0].score).toBeGreaterThanOrEqual(CORTE_PRA_SUGERIR)
    // ⛔ o fornecedor foi reconhecido pelo NOME — é o que faltava
    expect(s[0].fornecedorPeloNome).toBe('CARLOS CANCIAN E CIA LTDA')
  })

  it('⚠️ INVERTIDO em 13/09: sem os fornecedores o par AINDA aparece — por OUTRA âncora', () => {
    // ⚠️⚠️ ESTE TESTE AFIRMAVA O MUNDO DE 07/09, e ele mudou por evidência.
    //
    // Ele era o contrafactual do fix daquele dia: sem os 15 pontos do fornecedor o par
    // dava **65 contra o corte de 70** e sumia. Em 13/09 o corte deixou de ser a única
    // porta: **quase-exato COM âncora de identidade e dentro do teto nomeado (10%) passa**
    // — porque `FOCATTO 2.528,31 × 2.459,76`, com fornecedor EXATO, dava 50 e era
    // invisível. Boleto pago com juros é o caso mais comum de conta vencida.
    //
    // ⭐ Aqui a âncora que sobra é `DESC_MUITO_SIMILAR` — as duas descrições dizem
    // "CANCIAN". **É a MESMA âncora que o guard do falso-amigo já aceitava desde 11/09**,
    // então isto não afrouxa nada: só deixa de esconder o que ela já autorizava.
    const s = sugerirVinculos({
      extrato: LINHA_CANCIAN, contas: [CONTA_834771], fornecedores: [],
    })
    expect(s).toHaveLength(1)
    // ⭐ e nasce ABAIXO do corte: confiança baixa, ranqueado sob quem fecha ao centavo
    expect(s[0].score).toBeLessThan(CORTE_PRA_SUGERIR)
    expect(s[0].confianca).toBe('baixa')
  })

  it('⛔⛔ E O FALSO-AMIGO CONTINUA BARRADO — quase-exato SEM nome não passa', () => {
    // ⚠️ é este teste que segura a porta nova: `aluguel caçula × DOCEOLI` tem 88 centavos
    // de diferença (0,02%) e passaria no teto de 10% — o que o barra é NÃO TER ÂNCORA.
    // **Diferença de centavos não compra identidade.**
    const s = sugerirVinculos({
      extrato: { id: 'lx', descricao: 'DOCEOLI ALIMENTOS LTDA - Pagamento', valor: 5234.88, data: new Date('2026-09-10'), tipo: 'DEBIT', fornecedorId: null, contaBancariaId: 'b1' },
      contas: [{ id: 'cx', descricao: 'aluguel caçula', valor: 5234.00, data: new Date('2026-09-10'), tipo: 'DEBIT', fornecedorId: null, contaBancariaId: null }],
      fornecedores: [],
    })
    expect(s).toHaveLength(0)
  })

  it('a sugestão SEMPRE traz o motivo escrito — sugestão sem porquê não existe', () => {
    const [s] = sugerirVinculos({
      extrato: LINHA_CANCIAN, contas: [CONTA_834771], fornecedores: FORNECEDORES,
    })
    // ⚠️ `toLocaleString` de moeda usa ESPAÇO NÃO-SEPARÁVEL entre "R$" e o número.
    // Comparar com espaço comum falha por um caractere invisível — a asserção
    // usa o mesmo formatador da fonte, não uma cópia digitada à mão.
    const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    // ⭐ R171 ④ (11/12, lei `docs/mesa-emenda-referencia-v4.html`) — o palpite fala o SINAL (era "R$ 2,00 de diferença")
    expect(s.porQue).toContain(`pagou ${brl(2)} A MAIS · juros/multa?`)
    expect(s.porQue).toContain('2 dias depois do vencimento')
    expect(s.porQue).toContain('CARLOS CANCIAN E CIA LTDA')
    expect(s.diferenca).toBe(2)
  })

  it('⛔ o par FALSO da régua larga não entra: ALAN SALBEGO × linha do CANCIAN', () => {
    const s = sugerirVinculos({
      extrato: LINHA_CANCIAN, contas: [CONTA_ALAN], fornecedores: FORNECEDORES,
    })
    expect(s).toHaveLength(0)
  })

  it('as DUAS notas do mesmo fornecedor aparecem — quem escolhe é o dono, não a régua', () => {
    const s = sugerirVinculos({
      extrato: LINHA_CANCIAN, contas: [CONTA_834771, CONTA_835271], fornecedores: FORNECEDORES,
    })
    // ⚠️ as duas são plausíveis (mesmo valor, mesmo fornecedor, dias diferentes).
    // Esconder uma seria a régua decidindo qual nota foi paga — e é justamente a
    // confusão que já aconteceu em 30/08. O card mostra a NF; a escolha é humana.
    expect(s.map((x) => x.contaId)).toEqual([CONTA_834771.id, CONTA_835271.id])
    expect(s[0].score).toBeGreaterThan(s[1].score) // a mais próxima primeiro
    expect(s[1].porQue).toContain('antes de vencer')
  })
})

describe('o sentido inverso — a metade que não existia', () => {
  it('⭐ partindo da CONTA A PAGAR, acha a linha do extrato (o caso do dono nos Pendentes)', () => {
    const s = sugerirVinculosDaConta({
      conta: CONTA_834771,
      extratos: [LINHA_CANCIAN],
      fornecedores: FORNECEDORES,
    })
    expect(s).toHaveLength(1)
    expect(s[0].extratoId).toBe(LINHA_CANCIAN.id)
  })

  it('⛔ os dois sentidos dão a MESMA resposta — uma régua só (a lição do B1)', () => {
    const daLinha = sugerirVinculos({
      extrato: LINHA_CANCIAN, contas: [CONTA_834771], fornecedores: FORNECEDORES,
    })
    const daConta = sugerirVinculosDaConta({
      conta: CONTA_834771, extratos: [LINHA_CANCIAN], fornecedores: FORNECEDORES,
    })
    expect(daConta).toEqual(daLinha)
  })
})

describe('"não é isso" — a recusa que fica', () => {
  it('o par recusado não volta a ser sugerido', () => {
    const recusados = [{ extratoId: LINHA_CANCIAN.id, contaId: CONTA_834771.id }]
    expect(sugerirVinculos({
      extrato: LINHA_CANCIAN, contas: [CONTA_834771], fornecedores: FORNECEDORES, recusados,
    })).toHaveLength(0)
  })

  it('⚠️ a recusa é do PAR, não da linha: a outra nota do mesmo fornecedor continua sugerida', () => {
    const recusados = [{ extratoId: LINHA_CANCIAN.id, contaId: CONTA_834771.id }]
    const s = sugerirVinculos({
      extrato: LINHA_CANCIAN, contas: [CONTA_834771, CONTA_835271], fornecedores: FORNECEDORES, recusados,
    })
    expect(s.map((x) => x.contaId)).toEqual([CONTA_835271.id])
  })

  it('a recusa vale nos DOIS sentidos — recusar na Conciliação cala nos Pendentes', () => {
    const recusados = [{ extratoId: LINHA_CANCIAN.id, contaId: CONTA_834771.id }]
    expect(sugerirVinculosDaConta({
      conta: CONTA_834771, extratos: [LINHA_CANCIAN], fornecedores: FORNECEDORES, recusados,
    })).toHaveLength(0)
  })
})

describe('reconhecer o fornecedor pelo nome — 15 pontos que não podem ser palpite', () => {
  it('acha o fornecedor dentro da descrição do extrato', () => {
    expect(reconhecerFornecedor('CARLOS CANCIAN CIA LTDA - Pagamento', FORNECEDORES)?.id)
      .toBe('forn-cancian')
  })

  // ⚠️⚠️ TESTE INVERTIDO COM O MOTIVO ESCRITO (10/09/2026), não apagado.
  //
  // Ele afirmava que **nome IDÊNTICO em dois cadastros → NULL**. Medido em prod, isso
  // era dinheiro parado: **11 fornecedores da Caçula estão cadastrados 2×** com o nome
  // igual, e `FRIGORIFICO SILVA … - Pagamento` — descrição que NOMEIA o fornecedor com
  // todas as letras — não era reconhecida. As **6 contas dele (R$ 19.491,46)** não
  // apareciam em card nenhum.
  //
  // ⭐ A METADE CERTA DO TESTE CONTINUA TRAVADA logo abaixo: nome DIFERENTE e parecido
  // segue devolvendo NULL (a trava que nasceu do homônimo "PAO DE MEL"). O que mudou é
  // que **nome idêntico não é dúvida sobre QUEM é** — é duplicata de cadastro.
  it('⭐ nome IDÊNTICO em 2 cadastros = o MESMO fornecedor, não ambiguidade', () => {
    const gemeos: FornecedorConhecido[] = [
      { id: 'a', razaoSocial: 'COMERCIAL SILVA LTDA', nomeFantasia: null },
      { id: 'b', razaoSocial: 'COMERCIAL SILVA LTDA', nomeFantasia: null },
    ]
    const r = reconhecerFornecedorComIrmaos('COMERCIAL SILVA LTDA - Pagamento', gemeos)
    expect(r).not.toBeNull()
    // ⭐ e os DOIS ids voltam: as contas dele podem estar em qualquer um dos registros
    expect(r!.ids.sort()).toEqual(['a', 'b'])
  })

  it('⛔ mas nome DIFERENTE e parecido continua NÃO decidindo (o caso PAO DE MEL)', () => {
    const homonimos: FornecedorConhecido[] = [
      { id: 'a', razaoSocial: 'M. IVAN LUNARDI OURIQUE LTDA', nomeFantasia: null },
      { id: 'b', razaoSocial: 'MAURO IVAN LUNARDI', nomeFantasia: 'PAO DE MEL' },
    ]
    expect(reconhecerFornecedor('IVAN LUNARDI - Pagamento', homonimos)).toBeNull()
  })

  it('⭐⭐ o CNPJ na descrição VENCE o nome — é identidade, não semelhança', () => {
    const fs: FornecedorConhecido[] = [
      { id: 'certo', razaoSocial: 'FOCATTO DISTRIBUIDORA DE ALIMENTOS LTDA', nomeFantasia: null, cnpj: '04.902.760/0001-45' },
      { id: 'outro', razaoSocial: 'OUTRA EMPRESA QUALQUER LTDA', nomeFantasia: null, cnpj: '88.728.027/0001-46' },
    ]
    const r = reconhecerFornecedorComIrmaos('LIQUIDACAO BOLETO- 04902760000145 DIVERSOS', fs)
    expect(r?.fornecedor.id).toBe('certo')
    expect(r?.porCnpj).toBe(true)
  })

  it('⚠️ CNPJ que não está em cadastro nenhum não inventa fornecedor', () => {
    const fs: FornecedorConhecido[] = [
      { id: 'a', razaoSocial: 'FOCATTO DISTRIBUIDORA DE ALIMENTOS LTDA', nomeFantasia: null, cnpj: '04.902.760/0001-45' },
    ]
    expect(reconhecerFornecedor('LIQUIDACAO BOLETO- 99999999000199 DIVERSOS', fs)).toBeNull()
  })

  it('⛔ nome que não bate não vira fornecedor (o Pix de salário não é o Frigorífico)', () => {
    expect(reconhecerFornecedor('JESSICA PERES DE ABREU - Transferência | Pix', FORNECEDORES))
      .toBeNull()
  })

  it('zero candidato é zero — sem contas, sem sugestão (nunca lista fantasma)', () => {
    expect(sugerirVinculos({ extrato: LINHA_CANCIAN, contas: [], fornecedores: FORNECEDORES }))
      .toEqual([])
  })
})

describe('⭐⭐ VALOR EXATO NUMA JANELA CURTA APARECE — os dois casos reais de 09/09', () => {
  // ⛔ Medido em prod: os dois marcavam 55 e 65 pontos (corte 70) e ficavam INVISÍVEIS.
  // A conta foi lançada à mão, sem fornecedor, e o nome que o dono digitou
  // ("contabilidade") não parece com o do extrato ("I. V. S. LTDA").
  // ⚠️ os horários são os REAIS do banco: vencimento à meia-noite, linha do extrato ao
  // meio-dia UTC. Idealizar os dois em 12:00 dá 4 dias onde a produção arredonda 5 — é a
  // fixture escondendo a convenção do banco, erro que já mordeu neste projeto.
  const conta = (id: string, descricao: string, valor: number, venc: string): LadoDoPar => ({
    id, descricao, valor, data: new Date(`${venc}T00:00:00.000Z`),
    tipo: 'DEBIT', fornecedorId: null, contaBancariaId: null,
  })
  const linha = (descricao: string, valor: number, quando: string): LadoDoPar => ({
    id: `ext-${valor}`, descricao, valor, data: new Date(`${quando}T12:00:00.000Z`),
    tipo: 'DEBIT', fornecedorId: null, contaBancariaId: 'stone',
  })

  it('⭐ "contabilidade" R$ 1.621,00 × "I. V. S. LTDA - Pagamento" 5 dias depois', () => {
    const [s] = sugerirVinculos({
      extrato: linha('I. V. S. LTDA - Pagamento', 1621, '2026-09-08'),
      contas: [conta('c-contab', 'contabilidade', 1621, '2026-09-04')],
      fornecedores: FORNECEDORES,
    })
    expect(s).toBeDefined()
    expect(s.score).toBeLessThan(70)          // ⚠️ o score NÃO foi inflado
    expect(s.confianca).toBe('baixa')          // ⭐ aparece, sem se fingir de certeza
    expect(s.porQue).toContain('valor exato')
    expect(s.porQue).toContain('5 dias depois do vencimento')
  })

  it('⭐ "di car" R$ 1.000,00 × "DI CAR SUSPENSOES LTDA" 4 dias depois', () => {
    const [s] = sugerirVinculos({
      extrato: linha('DI CAR SUSPENSOES LTDA - Pagamento', 1000, '2026-09-08'),
      contas: [conta('c-dicar', 'di car', 1000, '2026-09-05')],
      fornecedores: FORNECEDORES,
    })
    expect(s).toBeDefined()
    expect(s.diferenca).toBe(0)
  })

  it('⛔ mas valor exato LONGE continua fora — a janela curta é o que segura', () => {
    expect(sugerirVinculos({
      extrato: linha('I. V. S. LTDA - Pagamento', 1621, '2026-09-30'),
      contas: [conta('c-contab', 'contabilidade', 1621, '2026-09-04')],
      fornecedores: FORNECEDORES,
    })).toHaveLength(0)
  })

  it('⛔⛔ e valor PRÓXIMO abaixo do corte continua fora — exato ≠ parecido', () => {
    expect(sugerirVinculos({
      extrato: linha('I. V. S. LTDA - Pagamento', 1615, '2026-09-08'),
      contas: [conta('c-contab', 'contabilidade', 1621, '2026-09-04')],
      fornecedores: FORNECEDORES,
    })).toHaveLength(0)
  })
})

// ⭐⭐⭐ O SUFIXO SOCIETÁRIO NÃO É IDENTIDADE — o caso CIA DA FRUTA (13/09/2026).
//
// **Medido em prod:** `…VERDURAS LTDA` (sem CNPJ, MANUAL, 05/06) e `…VERDURAS EIRELI`
// (CNPJ 36603841000130, ESTOQUE_NF, 04/09) são a MESMA empresa. As 2 contas abertas
// (790,49 + 472,64 = **1.263,13**, o valor EXATO da linha) vivem na EIRELI, e a linha
// empatava entre as duas → o reconhecedor devolvia NULL e o card nunca nascia.
describe('⭐⭐ LTDA e EIRELI do mesmo nome são IRMÃOS (leitura, não fusão)', () => {
  const LTDA = { id: 'ltda', razaoSocial: 'CIA DA FRUTA COMERCIO DE FRUTAS E VERDURAS LTDA', nomeFantasia: null, cnpj: null }
  const EIRELI = { id: 'eireli', razaoSocial: 'CIA DA FRUTA COMERCIO DE FRUTAS E VERDURAS EIRELI', nomeFantasia: null, cnpj: '36603841000130' }
  const LINHA = 'CIA DA FRUTA COMERCIO DE FRUTAS E VERDURAS LTDA - Transferência | Pix'

  it('⛔⛔ REPONDO O MUNDO DE ONTEM: com um cadastro só, ele reconhece', () => {
    // ⚠️ o contrafactual que dá sentido ao teste seguinte — o problema NÃO era o nome
    expect(reconhecerFornecedorComIrmaos(LINHA, [EIRELI])?.fornecedor.id).toBe('eireli')
  })

  it('⭐⭐ com os DOIS cadastros, devolve os dois como irmãos — em vez de NULL', () => {
    const r = reconhecerFornecedorComIrmaos(LINHA, [LTDA, EIRELI])
    expect(r, 'o empate LTDA×EIRELI ainda devolve NULL').not.toBeNull()
    expect([...r!.ids].sort()).toEqual(['eireli', 'ltda'])
  })

  it('⭐ e o canonizador aponta os dois pro MESMO grupo — as contas viram de um só', () => {
    const canon = canonizadorDeFornecedor([LTDA, EIRELI])
    expect(canon('ltda')).toBe(canon('eireli'))
  })

  it('⛔⛔ mas nome DIFERENTE com o mesmo sufixo continua sendo dois fornecedores', () => {
    // ⚠️ o que muda é só o sufixo; a identidade continua sendo o NOME. Sem isto, a régua
    // viraria "tudo que termina em LTDA é o mesmo", que é o oposto do que ela faz.
    const outro = { id: 'x', razaoSocial: 'CARGNELUTTI E CIA LTDA', nomeFantasia: null, cnpj: '98417645000129' }
    const canon = canonizadorDeFornecedor([LTDA, outro])
    expect(canon('ltda')).not.toBe(canon('x'))
  })

  it('⛔ e o sufixo só cai no FIM — "ME" no meio da razão social não se toca', () => {
    const a = { id: 'a', razaoSocial: 'ME COMERCIO DE ALIMENTOS', nomeFantasia: null, cnpj: null }
    const b = { id: 'b', razaoSocial: 'COMERCIO DE ALIMENTOS', nomeFantasia: null, cnpj: null }
    expect(canonizadorDeFornecedor([a, b])('a')).not.toBe(canonizadorDeFornecedor([a, b])('b'))
  })
})
