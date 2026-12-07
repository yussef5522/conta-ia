/**
 * ⭐⭐⭐ DATA DISTANTE PERGUNTA, NÃO RECUSA (25/09/2026) — régua do dono.
 *
 * **O caso da LAMANA:** venceu **15/09**, paga **21/09** — seis dias de atraso, rotina de
 * caixa. A conciliação respondia *"Datas distantes — 6 dias. Máximo 5"* **sem porta**.
 *
 * ⭐ *"A régua de datas existe pra evitar casamento ERRADO, não pra proibir atraso
 * VERDADEIRO."* Mesma família da diferença de valor (24/09): **o sinal vira pergunta**, a
 * resposta viaja no gesto e fica no rastro.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  avaliarDistanciaDeDatas, rastroDaDistancia, diasEntre,
  PASSA_DIRETO_DIAS, JANELA_ESTENDIDA_DIAS,
} from '../regua-da-data'
import { montarRastro } from '../rastro-da-conciliacao'
import { corpoDoGesto } from '../prontos'

const ler = (p: string) => readFileSync(join(process.cwd(), p), 'utf-8')
/** ⚠️ sem comentário: o arquivo que DOCUMENTA o defeito não pode ser o que o absolve */
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
/** as datas do módulo são carimbadas ao MEIO-DIA UTC — é a convenção do banco */
const d = (iso: string) => new Date(`${iso}T12:00:00.000Z`)

/** ⭐ o caso REAL que abriu a frente */
const LAMANA_VENC = d('2026-09-15')
const LAMANA_PAGO = d('2026-09-21')

describe('⛔⛔ o caso da LAMANA — 6 dias de atraso deixa de ser muro', () => {
  it('⛔ SEM confirmar, o Conciliar NÃO acende — a pergunta é de verdade', () => {
    const v = avaliarDistanciaDeDatas(LAMANA_PAGO, LAMANA_VENC)
    expect(v.dias).toBe(6)
    expect(v.degrau).toBe('PERGUNTA')
    expect(v.podeFechar, 'passou sem o dono responder — a trava virou enfeite').toBe(false)
  })

  it('⭐ CONFIRMANDO os 6 dias, concilia', () => {
    const v = avaliarDistanciaDeDatas(LAMANA_PAGO, LAMANA_VENC, 6)
    expect(v.podeFechar).toBe(true)
  })

  it('⛔⛔ e NÃO é um `force`: número que não bate com os dias reais continua recusado', () => {
    /**
     * ⚠️ É a mesma régua do `diferencaAceita` (07/09): *bater exato é o que separa "vi os 6
     * dias e aceito" de "ignora a trava"*. Sem isto, bastaria mandar qualquer número.
     */
    expect(avaliarDistanciaDeDatas(LAMANA_PAGO, LAMANA_VENC, 1).podeFechar).toBe(false)
    expect(avaliarDistanciaDeDatas(LAMANA_PAGO, LAMANA_VENC, 60).podeFechar).toBe(false)
    expect(avaliarDistanciaDeDatas(LAMANA_PAGO, LAMANA_VENC, 0).podeFechar).toBe(false)
  })

  it('⭐ a pergunta diz AS DUAS DATAS e o sentido — nunca só "datas distantes"', () => {
    const v = avaliarDistanciaDeDatas(LAMANA_PAGO, LAMANA_VENC)
    expect(v.frase).toContain('15/09')
    expect(v.frase).toContain('21/09')
    expect(v.frase).toContain('6 dias depois')
    expect(v.frase).toContain('Foi pago com atraso?')
    expect(v.rotuloDaConfirmacao).toBe('sim, pago atrasado')
  })

  it('⭐ e o rastro NOMEIA o sentido — "distância" faria o contador perguntar pra que lado', () => {
    expect(rastroDaDistancia(6, 'ATRASO')).toBe('6 dias de atraso, confirmado por quem conciliou')
    expect(rastroDaDistancia(6, 'ADIANTAMENTO')).toBe('6 dias de adiantamento, confirmado por quem conciliou')
    // ⛔ dentro dos 5 dias não há o que registrar
    expect(rastroDaDistancia(3, 'ATRASO')).toBeNull()
  })
})

describe('⭐ os três degraus', () => {
  it('⭐ até 5 dias PASSA direto, sem pergunta nenhuma', () => {
    for (const n of [0, 1, 5]) {
      const v = avaliarDistanciaDeDatas(d('2026-09-21'), new Date(d('2026-09-21').getTime() - n * 86_400_000))
      expect(v.degrau, `${n} dias devia passar direto`).toBe('PASSA')
      expect(v.podeFechar).toBe(true)
      expect(v.frase, 'o que passa direto não faz pergunta').toBe('')
    }
  })

  it('⭐ de 6 a 45 PERGUNTA', () => {
    for (const n of [6, 30, JANELA_ESTENDIDA_DIAS]) {
      const v = avaliarDistanciaDeDatas(d('2026-09-21'), new Date(d('2026-09-21').getTime() - n * 86_400_000))
      expect(v.degrau, `${n} dias devia perguntar`).toBe('PERGUNTA')
    }
  })

  it('⛔⛔ acima de 45 RECUSA — e a recusa ENSINA a saída', () => {
    const v = avaliarDistanciaDeDatas(d('2026-09-21'), d('2026-07-21')) // 62 dias
    expect(v.dias).toBe(62)
    expect(v.degrau).toBe('RECUSA')
    // ⛔ confirmar NÃO abre a porta aqui — senão o teto não existe
    expect(avaliarDistanciaDeDatas(d('2026-09-21'), d('2026-07-21'), 62).podeFechar).toBe(false)
    // ⭐ e ela diz PRA ONDE ir: recusa sem caminho é o beco de novo
    expect(v.frase).toContain('procurar outra')
    expect(v.frase).toContain('sem janela de data')
  })
})

describe('⭐ ADIANTAMENTO não é chamado de atraso', () => {
  /**
   * ⚠️ A caixa da Caçula tem várias linhas *"pago N dias antes de vencer"*. Perguntar *"foi
   * pago com atraso?"* sobre um adiantamento é o sistema errando o nome do fato na cara de
   * quem sabe a verdade.
   */
  it('⭐ pago 10 dias ANTES do vencimento', () => {
    const v = avaliarDistanciaDeDatas(d('2026-09-05'), d('2026-09-15'))
    expect(v.sentido).toBe('ADIANTAMENTO')
    expect(v.frase).toContain('10 dias antes')
    expect(v.frase).toContain('Foi pago adiantado?')
    expect(v.rotuloDaConfirmacao).toBe('sim, pago adiantado')
    expect(rastroDaDistancia(v.dias, v.sentido)).toContain('adiantamento')
  })

  it('⭐ mesmo dia não tem sentido nenhum, e passa', () => {
    const v = avaliarDistanciaDeDatas(d('2026-09-15'), d('2026-09-15'))
    expect(v.sentido).toBe('MESMO_DIA')
    expect(v.degrau).toBe('PASSA')
  })
})

describe('⛔⛔ a régua tem UM DONO — a tela pergunta o que o servidor exige', () => {
  it('⭐ o SERVIDOR consome a régua, e a régua velha MORREU', () => {
    const r = semComentario(ler('lib/conciliacao/reconcile.ts'))
    expect(r, 'o servidor tem régua própria de novo').toContain('avaliarDistanciaDeDatas(ofx.date, candidateDate, input.distanciaAceita)')
    expect(r, 'o `MAX_DAYS_APART` voltou como constante órfã — a 2ª régua esperando religar')
      .not.toContain('MAX_DAYS_APART')
    // ⛔ e a recusa seca de antes não pode voltar
    expect(r).not.toMatch(/if \(days > /)
  })

  // ⭐ REAPONTADO NA FAXINA FASE 1 (07/12/2026): a tela antiga (`caixa-de-entrada.tsx`) morreu; a MESA
  // pergunta o atraso pelo quadro (`quadro-da-diferenca.ts`, R88) — é ele quem tem de consumir a régua.
  it('⭐ a MESA (o quadro) consome a MESMA função — nunca uma cópia', () => {
    const t = semComentario(ler('lib/conciliacao/quadro-da-diferenca.ts'))
    expect(t).toContain("from './regua-da-data'")
    expect(t).toContain('avaliarDistanciaDeDatas(')
  })

  // ⭐ REAPONTADO NA FAXINA FASE 1 (07/12/2026): o corpo da mesa é montado por `corpoDoGesto` — e aqui
  // ele é EXECUTADO (REGRA 3), não lido.
  it('⛔⛔ e a resposta CHEGA NO GESTO — coletar e não enviar foi o bug de 12/09', () => {
    const corpo = corpoDoGesto('emp', 'tx', 'CASAR_PAGAR', { contaId: 'c1' }, { distanciaAceita: 6 })
    expect(corpo.distanciaAceita, 'a confirmação do atraso ficou num estado de tela que ninguém envia').toBe(6)
  })

  it('⛔⛔ e a ROTA declara o campo — o que o schema não declara SOME em silêncio', () => {
    /** ⚠️ a cicatriz do `empresaId` do lote (23/09): zod recorta, e a tela promete sozinha */
    const r = semComentario(ler('lib/conciliacao/schema-do-resolver.ts') + ler('app/api/conciliacao/resolver/route.ts'))
    expect(r).toMatch(/distanciaAceita: z\./)
    // ⛔ faxina fase 1: a asserção da rota /confirmar saiu — a rota morreu com a tela antiga.
  })
})

describe('⭐⭐ O CASO COMBINADO — atrasou E pagou juros, um confirmar só', () => {
  /**
   * ⭐ É o caso COMUM (o dono nomeou): *"se tiver diferença de valor TAMBÉM (juros do
   * atraso), as DUAS perguntas aparecem juntas no mesmo card e um confirmar só resolve"*.
   */
  // ⛔ Faxina fase 1 (07/12/2026): os its "o botão espera AS DUAS" e "o aviso DIZ as duas" liam o botão
  // da tela antiga (`caixa-de-entrada.tsx`, morta). O corpo com as duas é cobrado executando `corpoDoGesto`.
  it('⭐ o corpo do gesto leva as DUAS confirmações juntas', () => {
    const corpo = corpoDoGesto('emp', 'tx', 'CASAR_PAGAR', { contaId: 'c1' }, { diferenca: { valor: 35.12, motivo: 'JUROS' }, distanciaAceita: 6 })
    expect(corpo).toMatchObject({ diferencaAceita: 35.12, motivoDaDiferenca: 'JUROS', distanciaAceita: 6 })
  })

  it('⭐⭐ e o RASTRO guarda as duas — meia história é o contador sem resposta', () => {
    /**
     * ⚠️⚠️ **ESTE TESTE VEIO VERDE COM O RASTRO ARRANCADO**, porque ele conferia a MENÇÃO
     * (`rastroDaDistancia(`) dentro de uma função que só roda com banco. ⭐ O problema era
     * de DESENHO: a regra morava enterrada em 300 linhas. Extraída pra `montarRastro`, ela
     * é EXECUTADA aqui — com os números reais da LAMANA.
     */
    const os_dois = montarRastro({
      dataDaLinha: '2026-09-21', valorDaLinha: 918.46,
      diferenca: { valor: 35.12, motivo: 'JUROS' },
      distancia: { dias: 6, sentido: 'ATRASO' },
    })
    expect(os_dois).toContain('R$ 35.12')
    expect(os_dois, 'o rastro do atraso sumiu — a conta guarda meia história')
      .toContain('6 dias de atraso, confirmado por quem conciliou')
    // ⭐ UM rastro com os dois pedaços, nunca dois textos brigando pelo mesmo campo
    expect((os_dois!.match(/pagamento conciliado/g) ?? []).length).toBe(1)
  })

  it('⭐ e cada confirmação sozinha também fica escrita', () => {
    expect(montarRastro({
      dataDaLinha: '2026-09-21', valorDaLinha: 918.46,
      distancia: { dias: 6, sentido: 'ATRASO' },
    })).toContain('6 dias de atraso')
    expect(montarRastro({
      dataDaLinha: '2026-09-21', valorDaLinha: 918.46,
      diferenca: { valor: 35.12, motivo: 'JUROS' },
    })).toContain('R$ 35.12')
    // ⛔ conciliação limpa não ganha nota nenhuma
    expect(montarRastro({ dataDaLinha: '2026-09-21', valorDaLinha: 918.46 })).toBeNull()
  })
})

// ⛔ Faxina fase 1 (07/12/2026): o describe "o caminho manual continua sem teto" lia as rotas
// /find-and-match e /find-and-match/reconcile (mortas; 0 chamador vivo, 0 acesso 01–07/12). Não há
// mais caller vivo de `allowMultiReconcile: true` — fichado no relatório da faxina.

describe('⛔⛔ DIAS DE CALENDÁRIO — as duas datas vêm com HORAS DIFERENTES do banco', () => {
  /**
   * ⚠️⚠️ **ACHADO NA PROVA EM PROD, com a própria LAMANA.** As horas REAIS são:
   * ```
   * linha do extrato : 2026-09-21T12:00:00Z   (meio-dia — a convenção das transações)
   * dueDate da conta : 2026-09-15T00:00:00Z   (data de calendário pura)
   * ```
   * A diferença crua é **6,5 dias**, e `Math.round` dava **7** — enquanto o dono conta 6.
   * ⛔ *Número que o dono sabe estar errado destrói a confiança na tela*, e o rastro
   * mentiria pro contador.
   */
  const LINHA_REAL = new Date('2026-09-21T12:00:00.000Z')
  const VENC_REAL = new Date('2026-09-15T00:00:00.000Z')

  it('⛔⛔ a LAMANA real dá 6 dias, não 7', () => {
    expect(diasEntre(LINHA_REAL, VENC_REAL), 'voltou a contar horas em vez de dias').toBe(6)
    const v = avaliarDistanciaDeDatas(LINHA_REAL, VENC_REAL)
    expect(v.dias).toBe(6)
    expect(v.frase).toContain('6 dias depois')
  })

  it('⛔⛔ e a BORDA: 5 dias de calendário com meia diferença de horas PASSA DIRETO', () => {
    /**
     * ⚠️ Este é o caso que a régua VELHA recusava **sem porta**: 5 dias de calendário
     * viravam 5,5 crus → `round` = 6 → `days > 5` → recusa. Parte da queixa do dono
     * nascia daqui, e não do teto em si.
     */
    const linha = new Date('2026-09-20T12:00:00.000Z')
    const venc = new Date('2026-09-15T00:00:00.000Z')
    expect(diasEntre(linha, venc)).toBe(5)
    expect(avaliarDistanciaDeDatas(linha, venc).degrau).toBe('PASSA')
  })

  it('⭐ e continua simétrico e exato quando as horas batem', () => {
    expect(diasEntre(d('2026-09-21'), d('2026-09-15'))).toBe(6)
    expect(diasEntre(d('2026-09-15'), d('2026-09-21'))).toBe(6)
    expect(PASSA_DIRETO_DIAS).toBe(5)
  })
})
