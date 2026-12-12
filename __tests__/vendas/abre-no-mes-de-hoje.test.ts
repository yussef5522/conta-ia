/**
 * ⛔⛔⛔ A TELA DE VENDAS ABRE NO MÊS DE HOJE — SEMPRE (10/10/2026).
 *
 * **O vermelho que o dono pediu:** *"âncora no mês velho de volta = vermelho"*.
 *
 * ⛔⛔ O DEFEITO QUE MOTIVOU: `const [mes, setMes] = useState('2026-08')` — um **mês LITERAL
 * cravado**, com o comentário *"o do início do sistema (agosto) — a Cacula só tem agosto"*.
 * Em outubro a tela abria **dois meses no passado**; pior, a ROTA já tinha o default certo e
 * era sobrescrita pelo `?mes=2026-08` que a própria tela mandava.
 *
 * ***Data fixa não é default: é uma data que o calendário alcança*** — a mesma classe da
 * REGRA 12 de 01/09 (`sem-data-fixa-no-futuro`), do lado do passado.
 *
 * ⚠️ O RELÓGIO É CONTROLADO em todo teste daqui (`agora` é parâmetro) — um guard de "abre no
 * mês de hoje" que dependa do relógio da máquina só prova o mês em que ele rodou.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { semComentarios, usosDe } from '../regras-ui/_leitura-de-fonte'
import { resolverRecorte } from '@/app/api/empresas/[id]/vendas/route'
import { mesCorrente, hojeBrasil } from '@/lib/periodo/mes-corrente'

const R = (p: string) => resolve(process.cwd(), p)
const ler = (p: string) => readFileSync(R(p), 'utf8')
const TELA = semComentarios(ler('app/(dashboard)/empresas/[id]/vendas/page.tsx'))
// ⭐ R143 (08/12): a rota delega a tela inteira a `lerTelaDeVendas` — "a ROTA" é a rota + a lib que ela chama
const ROTA = semComentarios(ler('app/api/empresas/[id]/vendas/route.ts') + '\n' + ler('lib/vendas/tela-de-vendas.ts'))

const q = (s: string) => new URLSearchParams(s)

describe('⛔⛔⛔ 1. O DEFAULT É O MÊS DE HOJE — com relógio controlado', () => {
  it('⭐⭐ sem parâmetro nenhum, o recorte é o mês corrente', () => {
    for (const [agora, mes] of [
      ['2026-10-10T15:00:00Z', '2026-10'],
      ['2026-08-03T12:00:00Z', '2026-08'],
      ['2027-01-19T09:00:00Z', '2027-01'],
    ] as const) {
      const r = resolverRecorte(q(''), new Date(agora))
      expect(r.mes, `em ${agora} o default tem que ser ${mes}`).toBe(mes)
      expect(r.ehMesInteiro).toBe(true)
    }
  })

  /**
   * ⛔⛔ O MÊS É O DO **BRASIL**: o servidor roda em UTC, e no dia 1º às 00h30 de São Paulo o
   * `new Date()` ainda diz o mês anterior. Sem isso a tela abriria em setembro na primeira
   * madrugada de outubro — exatamente a queixa, por outra causa.
   */
  it('⛔⛔ na virada do mês, o fuso do Brasil manda', () => {
    // 01/10 às 00h30 de São Paulo == 01/10 03:30 UTC → ainda tem que ser outubro
    expect(resolverRecorte(q(''), new Date('2026-10-01T03:30:00Z')).mes).toBe('2026-10')
    // 30/09 às 23h30 de São Paulo == 01/10 02:30 UTC → é SETEMBRO pra quem olha
    expect(resolverRecorte(q(''), new Date('2026-10-01T02:30:00Z')).mes).toBe('2026-09')
  })

  it('⭐ o recorte do mês vai do dia 1º ao ÚLTIMO dia (inclusivo na tela)', () => {
    const r = resolverRecorte(q('mes=2026-02'), new Date('2026-10-10T12:00:00Z'))
    // ⚠️ 2026 não é bissexto — a borda de fevereiro sai do calendário, não de um `28` cravado
    expect(r).toMatchObject({ de: '2026-02-01', ate: '2026-02-28' })
    expect(resolverRecorte(q('mes=2026-12'), new Date('2026-10-10T12:00:00Z')))
      .toMatchObject({ de: '2026-12-01', ate: '2026-12-31' })
  })

  it('⭐ `mes` inválido não vira recorte torto — cai no mês corrente', () => {
    for (const bad of ['mes=agosto', 'mes=2026-13-01', 'mes=', 'mes=26-08']) {
      expect(resolverRecorte(q(bad), new Date('2026-10-10T12:00:00Z')).mes).toBe('2026-10')
    }
  })

  /**
   * ⛔⛔⛔ O VERMELHO DO DONO. A busca é por mês LITERAL em posição de default — e ignora
   * comentário, senão morderia a própria documentação do defeito.
   */
  it('⛔⛔⛔ nem a TELA nem a ROTA têm mês literal como default', () => {
    for (const [nome, src] of [['tela', TELA], ['rota', ROTA]] as const) {
      const achados = [...src.matchAll(/useState\(\s*['"`](\d{4}-\d{2})['"`]|mes\s*=\s*['"`](\d{4}-\d{2})['"`]/g)]
      expect(
        achados.map((m) => m[0]),
        `${nome}: mês literal em posição de default — é o defeito de 10/10`,
      ).toHaveLength(0)
    }
    // ⭐ e o dono da pergunta É consumido pela tela
    expect(usosDe(TELA, 'mesCorrente'), 'a tela tem que derivar o mês de hoje').toBeGreaterThan(0)
  })

  it('⭐ a navegação ‹ › continua existindo pra passear', () => {
    expect(usosDe(TELA, 'mesVizinho'), 'o ‹ › do cabeçalho').toBeGreaterThan(1)
  })

  /** ⚠️ auto-teste do detector: ele PEGA o padrão antigo (senão passaria por cegueira) */
  it('⚠️ o detector morde o código que existia antes', () => {
    const antigo = `const [mes, setMes] = useState('2026-08')`
    expect([...antigo.matchAll(/useState\(\s*['"`](\d{4}-\d{2})['"`]/g)]).toHaveLength(1)
  })
})

describe('⛔⛔ 2. O FILTRO COMPLETO — dia · semana · mês · 📅 datas', () => {
  it('⭐ os 4 chips existem na tela', () => {
    // R143 (08/12): o chip é { r: PERÍODO, rotulo } — o rótulo é o da lei ("dia · semana · mês · 📅")
    for (const r of ['dia', 'semana', 'mês', '📅 datas']) {
      expect(TELA, `o chip "${r}"`).toContain(`rotulo: '${r}'`)
    }
  })

  it('⭐⭐ DATAS aceita QUALQUER recorte — inclusive 1 dia só', () => {
    const agora = new Date('2026-10-10T12:00:00Z')
    expect(resolverRecorte(q('de=2026-10-06&ate=2026-10-06'), agora))
      .toMatchObject({ de: '2026-10-06', ate: '2026-10-06', ehMesInteiro: false })
    expect(resolverRecorte(q('de=2026-08-15&ate=2026-10-02'), agora))
      .toMatchObject({ de: '2026-08-15', ate: '2026-10-02', ehMesInteiro: false })
  })

  it('⛔ data invertida ou malformada não passa — cai no mês corrente', () => {
    const agora = new Date('2026-10-10T12:00:00Z')
    expect(resolverRecorte(q('de=2026-10-09&ate=2026-10-01'), agora).mes).toBe('2026-10')
    expect(resolverRecorte(q('de=ontem&ate=hoje'), agora).mes).toBe('2026-10')
    expect(resolverRecorte(q('de=2026-10-01'), agora).mes).toBe('2026-10')
  })

  /**
   * ⛔⛔ DIA e SEMANA SÃO RESOLVIDOS NO SERVIDOR — **um relógio só manda**.
   *
   * Se a tela mandasse `de=<hoje do navegador>`, um aparelho com a hora torta pediria um dia
   * e receberia outro marcado como `hoje`: a célula "hoje" acenderia num dia e o recorte
   * seria de outro. É a régua da casa (*"o cronômetro é da tela, o instante é do servidor"*),
   * e o tablet com hora atrasada já custou um cronômetro parado em 00:00 (08/09).
   */
  it('⛔⛔ a TELA manda o NOME do período, nunca a data que ela calculou', () => {
    const agora = new Date('2026-10-07T15:00:00Z') // quarta
    expect(resolverRecorte(q('periodo=DIA'), agora))
      .toMatchObject({ de: '2026-10-07', ate: '2026-10-07' })
    // ⭐ semana SEG→hoje
    expect(resolverRecorte(q('periodo=SEMANA'), agora))
      .toMatchObject({ de: '2026-10-05', ate: '2026-10-07' })

    const bloco = TELA.slice(TELA.indexOf('function recorteDoChip'), TELA.indexOf('export default'))
    expect(bloco, 'a tela manda o período por NOME').toContain("periodo: p")
    expect(bloco, 'a tela não pode calcular o dia de hoje').not.toContain('hojeBrasil')
    expect(bloco, 'nem derivar data do relógio do aparelho').not.toContain('new Date()')
  })

  /**
   * ⚠️ A ÂNCORA FICA NO PASSADO POR ORDEM DO GUARD DA CASA (`sem-data-fixa-no-futuro`), e
   * ele estava certo em me pegar: aqui o `agora` só alimenta funções PURAS (nada compara
   * com o relógio real), mas **a FORMA importa** — data fixa em posição de relógio é a
   * contagem regressiva que já mordeu 4× neste projeto, e o guard não tem como ler
   * semântica. ⭐ O caso que o teste isola é o mesmo: **02h UTC é o dia ANTERIOR em São
   * Paulo**, e aqui ele atravessa a virada do MÊS, que é a borda mais cara.
   */
  it('⭐ o `hoje` do payload é o do Brasil, batendo com o dono da pergunta', () => {
    const agora = new Date('2026-10-01T02:00:00Z') // 30/09 23h em São Paulo
    expect(hojeBrasil(agora)).toBe('2026-09-30')
    expect(mesCorrente(agora)).toBe('2026-09')
  })
})

describe('⛔⛔⛔ 3. OS VERMELHOS DA TELA (os outros três que o dono nomeou)', () => {
  /**
   * ⭐⭐⭐ R143 (08/12, lei docs/vendas-referencia-v1.html) — os 4 cartões MUDARAM DE LEI: o "chão
   * sólido com número redondo" (Cara v1.2, 10/10) virou a PELE VIVA aprovada pelo dono em 08/12
   * (pente 19:59: *"tá tudo branco, sem vida"*): hero com gradiente, cor por significado, e o
   * VENDEU/CAIU NO BANCO ao CENTAVO (o P-5 cobra 522.387,73 e 565.397,92 na tela). O que
   * atravessa é o princípio: 3 papéis por cartão, número pela régua do cartão, cor por token.
   */
  const cartao = () => {
    const i = TELA.indexOf('function OsQuatroCartoes(')
    expect(i, 'os 4 cartões existem').toBeGreaterThan(-1)
    const resto = TELA.slice(i + 1)
    const j = resto.indexOf('\nfunction ')
    return j === -1 ? resto : resto.slice(0, j)
  }

  it('⛔⛔ cada cartão tem 3 papéis — etiqueta · número · sub — e são 4 cartões', () => {
    const c = cartao()
    for (const papel of ['s.kl', 's.kv', 's.ks']) {
      expect((c.match(new RegExp(`className=\\{\`?\\$?\\{?${papel.replace('.', '\\.')}`, 'g')) ?? []).length, papel).toBe(4)
    }
  })

  it('⛔⛔ pele viva: nunca uma fileira toda branca — hero · verde · ouro · ritmo', () => {
    const c = cartao()
    for (const pele of ['s.hero', 's.verde', 's.ouro', 's.ritmo']) expect(c, pele).toContain(pele)
  })

  it('⛔ o número passa pela régua do cartão (`valorDoCartao`), nunca formatBRL solto', () => {
    expect(TELA).toMatch(/const cent = [^\n]*valorDoCartao\(n\)\?\.cheio/)
    expect(TELA, 'formatBRL traria uma 2ª régua de número').not.toContain('formatBRL(')
  })

  it('⛔ ZERO HEX na tela — cor vem de token ou não vem', () => {
    const hex = TELA.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []
    expect(hex, `cores cravadas: ${hex.join(' ')}`).toHaveLength(0)
  })

  it('⛔⛔ nada de `bg-[var(--x)]/70` — no Tailwind 3 isso sai TRANSPARENTE (05/10)', () => {
    expect(TELA).not.toMatch(/\[var\(--[a-z-]+\)\]\/\d/)
  })

  /**
   * ⛔⛔ *"bloco fds agrupado de volta = vermelho"*. O agrupado era um card `col-span-3` com
   * *"fim de semana D–D · sex+sáb+dom"*, e as colunas 5 e 6 retornavam `null` ("absorvido
   * pelo span"). Uma célula por dia, SEMPRE.
   */
  it('⛔⛔ o bloco agrupado do fim de semana MORREU', () => {
    expect(TELA, 'o card de 3 colunas voltou').not.toContain('col-span-3')
    for (const morta of ['blocoCobreFDS', 'fimDeSemanaAgg', 'absorvido']) {
      expect(TELA, `a peça do bloco agrupado voltou: "${morta}"`).not.toContain(morta)
    }
    /**
     * ⭐ ADAPTADO pela lei v2 (`docs/vendas-referencia-v2.html`, R167, 12/12): a conferência ao centavo traz,
     * VERBATIM da lei, "pix do fim de semana cai na segunda" — a mesma classe de falso vermelho que a nota
     * abaixo (10/10) já mediu com "sex+sáb+dom". O que o card agrupado escrevia era "fim de semana D–D" (com
     * as DATAS) — é ISSO que segue proibido, estruturalmente (dígito ou interpolação logo depois).
     */
    expect(TELA, 'a peça do bloco agrupado voltou: "fim de semana D–D"').not.toMatch(/fim de semana \s*(\d|\{)/)
    /**
     * ⚠️⚠️ CORREÇÃO DE UMA ASSERÇÃO MINHA, MEDIDA EM 10/10: eu tinha proibido a FRASE
     * `"sex+sáb+dom"` e ela deu **falso vermelho contra a tela CERTA**. As duas ocorrências
     * vivas são a **EXPLICAÇÃO HONESTA** do bloco — o `title` da célula *"no bloco"* e a
     * linha do ⓘ (*"o cartão liquidou sex+sáb+dom junto"*) —, **não o card agrupado**.
     * ⛔ Proibir a frase me obrigaria a **apagar a explicação** pra o guard ficar verde, o
     * que trocaria um bloco mentiroso por um buraco mudo.
     *
     * ⭐ O que morde o vermelho do dono (*"bloco fds agrupado de volta"*) é ESTRUTURAL e
     * está nos dois testes deste bloco: `col-span-3` proibido, 31 células no mês, e as 3
     * células do fim de semana **distintas, cada uma com o seu número**.
     */
  })

  /**
   * ⛔⛔ *"~ em dia com import = vermelho"*. Quem decide o `~` é a LIB (`estimado`), e a tela
   * só o desenha — se ela derivasse, nasceria a 2ª régua da fonte, e ela erraria no 1º caso
   * de borda.
   */
  it('⛔⛔ o `~` da célula sai do campo `estimado` da lib, nunca de régua da tela', () => {
    // v1.1 (08/12 21:24): o balão mora no componente das barras — o `~` sai dos campos da LIB
    //    (`estimado` e, desde a emenda, `rateioDoBloco`), nunca de régua da tela
    const barras = semComentarios(ler('components/vendas/barras-do-periodo.tsx'))
    // ⛔ v1.3 LEI DO FATO: o dia do extrato é dinheiro conciliado (fato) — o ~ só na parte de BLOCO rateada
    expect(barras).toContain("b.rateioDoBloco != null ? ' ~' : ''")
    expect(barras, 'o estimado do extrato não acende ~ no balão').not.toMatch(/b\.estimado/)
    expect(TELA, 'a tela entrega as barras ao componente').toContain('<BarrasDoPeriodo dias={d.dias}')
    expect(TELA, 'a tela não pode decidir a fonte por conta própria').not.toMatch(/fonte\s*===\s*'PDV'\s*\?\s*''/)
  })

  it('⛔ a tela NÃO calcula dinheiro — ela desenha o payload', () => {
    const corpo = TELA.slice(TELA.indexOf('export default'))
    expect(corpo, 'a tela voltou a somar venda').not.toMatch(/reduce\([^)]*(total|valor)/)
    expect(usosDe(TELA, 'montarDias'), 'a régua mora na lib').toBe(0)
  })

  /**
   * ⛔⛔ A DIETA DE 10/10: explicação vai pro ⓘ `<details>`, **nunca `title`** — tooltip não
   * existe no celular, e é lá que o dono opera (a cicatriz de 30/08). O que PODE ir pro
   * `title` é o que REPETE um número já visível (os centavos).
   */
  it('⛔⛔ a explicação da fonte abre por TOQUE, não por hover', () => {
    const i = TELA.indexOf('function LinhaDaFonte')
    expect(i, 'a linha da fonte existe').toBeGreaterThan(-1)
    const bloco = TELA.slice(i, TELA.indexOf('\nfunction ', i + 1))
    expect(bloco).toContain('<details')
    expect(bloco).toContain('<summary')
    expect(bloco, 'o rótulo do ⓘ').toContain('de onde vem o número')
  })

  /** ⚠️ os copy bugs que o dono nomeou, mortos um por um */
  it('⛔ os textos quebrados morreram', () => {
    for (const morta of ['dias/blocos', 'fim(ns) de semana', 'desde 01/08', 'Perfil fim de semana']) {
      expect(TELA, `copy bug de volta: "${morta}"`).not.toContain(morta)
    }
  })

  it('⭐ o dia que PEDE IMPORT leva pra central — a porta tem maçaneta', () => {
    expect(TELA).toContain('importar ⚠')
    expect(TELA).toContain('estoque/vendas?aba=processados#dia-')
  })

  /** ⭐ REGRA 12: uma composição, dois viewports — o CSS escolhe, não o JS */
  it('⭐ uma composição só: os cartões empilham no celular pelo grid', () => {
    // R143 (08/12): o grid mora no CSS da tela (vendas.module.css) — 4 → 2 → 1 coluna
    const css = ler('app/(dashboard)/empresas/[id]/vendas/vendas.module.css')
    expect(css).toMatch(/\.kgrid \{ display: grid; grid-template-columns: 1\.5fr 1fr 1fr 1fr/)
    expect(css).toMatch(/max-width: 1100px\)[\s\S]*\.kgrid \{ grid-template-columns: 1fr 1fr; \}/)
    expect(css).toMatch(/max-width: 560px\)[\s\S]*\.kgrid \{ grid-template-columns: 1fr; \}/)
    const blocos = (TELA.match(/sm:hidden|hidden sm:/g) ?? []).length
    expect(blocos, 'bloco só-celular = 2ª composição pra manter').toBe(0)
  })
})

/**
 * ⛔⛔⛔ A FAIXA "VENDIDO × RECEBIDO" NA TELA (10/10/2026) — os 3 vermelhos do dono.
 *
 * ⚠️ Estrutural e assumido como tal (o projeto roda em `environment: node`, sem jsdom): o que
 * é COMPORTAMENTO está executado em `lib/vendas/__tests__/recebido.test.ts` e o ENCAIXE com o
 * motor em `__tests__/vendas/vendeu-e-a-mesma-coisa-nas-duas-telas.test.ts`. O que estas
 * asserções travam é a TELA — e sem elas o motor estaria em prod e inalcançável, que é a
 * "porta sem maçaneta" que esta casa já pagou onze vezes.
 */
describe('⛔⛔⛔ a faixa VENDIDO × RECEBIDO', () => {
  const faixa = () => {
    const i = TELA.indexOf('function FaixaRecebido')
    expect(i, 'o componente da faixa existe').toBeGreaterThan(-1)
    const resto = TELA.slice(i + 1)
    const j = resto.indexOf('\nfunction ')
    return j === -1 ? resto : resto.slice(0, j)
  }

  it('⭐ a faixa é RENDERIZADA — na lei v1 (R143) ela é a linha do cabeçalho do calendário', () => {
    const i = TELA.indexOf('function Calendario(')
    expect(i, 'o calendário existe').toBeGreaterThan(-1)
    expect(TELA.slice(i, TELA.indexOf('\nfunction ', i + 1)), 'a faixa no cabeçalho do calendário').toContain('<FaixaRecebido')
    const ordem = TELA.slice(TELA.indexOf('<OsQuatroCartoes'))
    expect(ordem.indexOf('<Calendario'), 'o calendário vem logo depois dos cartões').toBeGreaterThan(-1)
  })

  /**
   * ⛔⛔ O VERMELHO DO DONO: *"vendido somado por fora = vermelho"*. ⭐ E a trava mais forte é
   * de ASSINATURA: `montarFaixa` recebe `vendido` e **não recebe `dias`** — somar na faixa é
   * impossível, não proibido (REGRA 5).
   */
  it('⛔⛔ o vendido vem do CARTÃO — a faixa não soma dia nenhum', () => {
    const c = faixa()
    /**
     * ⚠️⚠️ ESTA ASSERÇÃO VEIO **VERDE** NA 1ª VERSÃO (REGRA 11), e a lição é a de sempre: eu
     * proibia a FORMA que imaginei (`.reduce(... total)` e `d.dias`) e repus o defeito com
     * outra (`f.porMeio.reduce(...)`). ***Guard que proíbe uma forma aprova a próxima.***
     *
     * ⭐ O que morde é exigir a PROCEDÊNCIA do número exibido: o `valorDoCartao` do vendido
     * tem que receber **`f.vendido`**, que é o que a rota tirou do cartão. Qualquer soma
     * local — por dia, por meio, por o que for — deixa de casar.
     */
    expect(c, 'o vendido exibido tem que vir do payload, não de uma soma local')
      .toMatch(/valorDoCartao\(f\.vendido\)/)
    expect(c, 'nenhum reduce dentro da faixa').not.toContain('.reduce(')
    // ⭐ e a ROTA tira o número do cartão, nunca de uma 2ª soma
    expect(ROTA, 'o vendido sai do cartão do período')
      .toContain("cartoes.find((c) => c.qual === 'periodo')?.valor")
  })

  /**
   * ⛔⛔ *"decomposição inventada do «a caminho» = vermelho"*. O detector é ESTRUTURAL: nenhum
   * rótulo que reparta o a-caminho pode existir na tela — lista de frases proibidas envelhece
   * no dia em que alguém escrever uma nova.
   */
  it('⛔⛔ a tela NÃO reparte o "a caminho"', () => {
    const c = faixa()
    for (const inventada of ['aCaminhoCartao', 'aCaminhoSemExtrato', 'aCaminhoPix', 'de cartão a receber R$']) {
      expect(c, `decomposição inventada: ${inventada}`).not.toContain(inventada)
    }
    // ⭐ o que existe é a FRASE do servidor, desenhada como veio
    expect(c, 'a frase vem do servidor').toContain('{f.frase}')
  })

  it('⭐ os três números: vendido · já recebido · a caminho', () => {
    const c = faixa()
    expect(c).toContain('vendido')
    expect(c).toContain('já recebido')
    expect(c).toContain('a caminho')
    // ⚠️ e o "recebido a mais" existe pro caso negativo — nunca escondido
    expect(c, 'recebido > vendido aparece normal').toContain('recebido a mais')
  })

  it('⛔ número redondo na frente, centavo no tooltip (a régua de 10/10)', () => {
    const c = faixa()
    expect(usosDe(c, 'valorDoCartao'), 'a régua do número redondo').toBeGreaterThan(0)
    expect(c, 'title com o centavo').toContain('.cheio')
  })

  it('⛔ o percentual sai em pctBR — ponto vira o `47.7%` de 10/10', () => {
    const c = faixa()
    expect(usosDe(c, 'pctBR'), 'o dono único do percentual').toBeGreaterThan(0)
    expect(c, 'a tela voltou a formatar percentual na mão').not.toContain('toFixed(1)')
  })

  it('⛔ a cor vem de TOKEN — os dois temas de graça', () => {
    const c = faixa()
    expect(c, 'o verde do recebido').toContain('--fam-verde-ink')
    expect(c, 'o âmbar do a caminho').toContain('--fam-ambar-ink')
    expect((c.match(/#[0-9a-fA-F]{6}\b/g) ?? []), 'hex cravado na faixa').toHaveLength(0)
  })

  /**
   * ⛔⛔ A HONESTIDADE DO EXTRATO ATRASADO, e ela é NECESSÁRIA hoje: medido em prod, o extrato
   * das contas de venda vai até **09/10** e o recorte do mês vai até 31/10.
   */
  it('⛔⛔ a tela DIZ até quando o extrato alcança', () => {
    const c = faixa()
    expect(c).toContain('f.extratoAte')
    expect(c, 'a frase que explica').toContain('extrato está importado até')
  })

  it('⭐ e o ⓘ é `<details>` (toque), nunca `title` — tooltip não existe no celular', () => {
    const c = faixa()
    expect(c).toContain('<details')
    expect(c).toContain('como eu conto o recebido')
    // ⭐ a explicação do bloco só aparece quando ele de fato atravessa a borda
    expect(c).toContain('f.blocoAtravessaBorda')
  })

  it('⭐ o tipo da faixa DERIVA da lib — a dívida de 01/09 não volta', () => {
    expect(TELA, 'interface escrita à mão sobre payload é promessa, não prova')
      .toContain("import type { FaixaVendidoRecebido } from '@/lib/vendas/recebido'")
  })
})
