// ⛔⛔⛔ O MOCK É A RÉGUA — DIVERGÊNCIA DO MOCK É DEFEITO (10/09/2026)
//
// **O dono:** *"basta de descrição em palavras: o arquivo do mock está em
// `docs/mocks/conciliacao-mock.html` — ABRE ELE e copia o visual EXATAMENTE. Ele é a
// régua; divergência do mock = defeito. (…) Se tua versão 'melhorou' algo do mock,
// desfaz — igual primeiro, melhoria só com meu pedido depois."*
//
// ⭐ POR ISSO O MOCK ENTROU NO REPO: enquanto ele vivia numa pasta de downloads, "igual ao
// mock" era memória minha. Versionado, ele é **dado**, e este teste LÊ o arquivo e compara
// com o que a tela usa. Cor ajustada "no olho" fica vermelha apontando o valor certo.
//
// ⚠️ ESTRUTURAL E ASSUMIDO COMO TAL: sem jsdom não dá pra renderizar e medir pixel. O que
// dá — e é o que morde — é provar que **os valores que a tela usa são os do arquivo**.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { MOCK, LINHA_ENTRE_NOTAS, HOVER_NOTA } from '@/components/conciliacao/mock-tokens'

const raiz = process.cwd()
const ler = (p: string) => readFileSync(join(raiz, p), 'utf-8')

const mock = ler('docs/mocks/conciliacao-mock.html')
const fila = ler('components/conciliacao/fila-escolher-na-mao.tsx')
const card = ler('components/conciliacao/escolher-na-mao-card.tsx')
const stats = ler('components/conciliacao/stats-do-mock.tsx')
const pagina = ler('app/(dashboard)/conciliacao/antiga/page.tsx')
const tela = fila + card + stats

/**
 * ⚠️ COMENTÁRIO NÃO É TELA. Este arquivo (e os componentes) citam os textões mortos pra
 * explicar por que morreram — sem tirar comentário, o guard morderia a própria lápide.
 * Foi exatamente isso que aconteceu na 1ª rodada.
 */
function semComentarios(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')
}
const filaRender = semComentarios(fila)
const paginaRender = semComentarios(pagina)

/** ⭐ as variáveis do `:root{}` do mock, do jeito que estão escritas lá */
export function tokensDoMock(html: string): Record<string, string> {
  const bloco = /:root\s*\{([\s\S]*?)\}/.exec(html)?.[1] ?? ''
  const out: Record<string, string> = {}
  for (const m of bloco.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim()
  return out
}

/** ⭐ o valor de UMA propriedade dentro de UM seletor do mock */
export function regraDoMock(html: string, seletor: string, prop: string): string | null {
  const i = html.indexOf(seletor + '{')
  if (i === -1) return null
  const corpo = html.slice(i + seletor.length + 1, html.indexOf('}', i))
  const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`).exec(corpo)
  return m ? m[1].trim() : null
}

describe('⛔⛔ as CORES da tela são as do arquivo do mock', () => {
  const t = tokensDoMock(mock)

  it('o arquivo do mock está no repo e tem o :root', () => {
    expect(Object.keys(t).length).toBeGreaterThan(10)
  })

  const pares: [string, string][] = [
    ['bg', MOCK.bg], ['card', MOCK.card], ['ink', MOCK.ink], ['sub', MOCK.sub],
    ['line', MOCK.line], ['roxo', MOCK.roxo], ['roxo-fraco', MOCK.roxoFraco],
    ['verde', MOCK.verde], ['verde-fraco', MOCK.verdeFraco],
    ['ambar', MOCK.ambar], ['ambar-fraco', MOCK.ambarFraco],
    ['coral', MOCK.coral], ['coral-fraco', MOCK.coralFraco],
    ['slate', MOCK.slate], ['slate-fraco', MOCK.slateFraco],
    ['frio', MOCK.frio], ['quente', MOCK.quente],
  ]
  for (const [nome, usado] of pares) {
    it(`--${nome} bate ao caractere`, () => {
      expect(usado.toLowerCase()).toBe(t[nome].toLowerCase())
    })
  }

  it('as duas cores fora do :root (borda entre notas e hover) também', () => {
    expect(regraDoMock(mock, 'label.nota', 'border-top')).toContain(LINHA_ENTRE_NOTAS)
    expect(regraDoMock(mock, 'label.nota:hover', 'background')).toBe(HOVER_NOTA)
  })
})

describe('⛔⛔ as MEDIDAS da tela são as do arquivo do mock', () => {
  // cada linha: [seletor, propriedade, onde a tela tem que carregar o valor]
  const medidas: [string, string, string][] = [
    /**
     * ⚠️ O RAIO DO CARD DO FORNECEDOR saiu desta lista em 16/09: o **mock v3** redesenhou
     * o cabeçalho (avatar + pílula de estado, raio 18) e passou a governá-lo. O guard
     * novo (`caixa-bate-com-o-mock-v3`) lê o arquivo novo. ⛔ O INTERIOR do card — as
     * caixinhas de nota, o rodapé sticky — continua governado por ESTE mock, que é o
     * único que o desenha.
     */
    ['.card-h', 'gap', 'gap-[10px]'],
    ['.card-h', 'padding', 'py-[14px]'],
    ['.linha-banco', 'padding', 'py-[12px]'],
    ['.instr', 'padding', 'pt-[10px]'],
    ['.grupo-t', 'padding', 'pb-[4px]'],
    ['label.nota', 'padding', 'py-[10px]'],
    ['.ajuste', 'padding', 'px-[12px]'],
    ['.rodape', 'padding', 'py-[12px]'],
    ['.btn', 'padding', 'px-[18px]'],
    ['.card', 'margin-bottom', 'mb-[12px]'],
    ['.card-h .nome', 'font-size', 'text-[15px]'],
    ['label.nota', 'gap', 'gap-[12px]'],
    ['label.nota', 'font-size', 'text-[14px]'],
    ['label.nota input', 'width', "width: '19px'"],
    ['label.nota .desc small', 'font-size', 'text-[12px]'],
    ['.linha-banco', 'font-size', 'text-[13.5px]'],
    ['.linha-banco b', 'font-size', 'text-[15px]'],
    ['.instr', 'font-size', 'text-[13px]'],
    ['.grupo-t', 'font-size', 'text-[11.5px]'],
    ['.secao-t', 'font-size', 'text-[13px]'],
    ['.dica', 'font-size', 'text-[12.5px]'],
    ['.ajuste', 'font-size', 'text-[13px]'],
    ['.ajuste', 'border-radius', 'rounded-[10px]'],
    ['.conta', 'font-size', 'text-[13.5px]'],
    ['.btn', 'border-radius', 'rounded-[12px]'],
    ['.btn', 'font-size', 'text-[14.5px]'],
    // ── os 3 stats do topo ──
    ['.stats', 'gap', 'gap-[10px]'],
    ['.stats', 'margin-bottom', 'mb-[18px]'],
    /**
     * ⚠️⚠️ AS MEDIDAS DO `.stat` SAÍRAM DESTA LISTA EM 16/09 — e não por afrouxamento: o
     * **mock v3** (`conciliacao-caixa-mock-v3.html`) REDESENHOU os 3 stats como
     * CARDS-FILTRO (raio 18, número 24px, hover que levanta, ativo com borda roxa). Quem
     * governa esses números agora é `caixa-bate-com-o-mock-v3.test.ts`, que lê o arquivo
     * NOVO. Manter a régua velha aqui deixaria dois mocks mandando no mesmo componente —
     * e o vermelho apareceria com a tela CERTA.
     *
     * ⭐ O que continua aqui é o que o v3 NÃO mexeu: a grade de 3 colunas e o gap.
     */
    ['.stat .v', 'margin-top', 'mt-[2px]'],
  ]
  for (const [seletor, prop, naTela] of medidas) {
    it(`${seletor} { ${prop} } → a tela usa ${naTela}`, () => {
      const doMock = regraDoMock(mock, seletor, prop)
      expect(doMock, `${seletor}{${prop}} sumiu do mock`).not.toBeNull()
      // o valor do mock aparece dentro do que a tela escreve (ex.: 16px em rounded-[16px])
      // ⚠️ padding do mock é shorthand ("14px 16px"): o número que a tela usa tem que ser
      // UM dos que o mock escreve — não "parecido", literalmente um deles.
      const numerosDoMock = (doMock!.match(/[\d.]+/g) ?? [])
      const numeroDaTela = (naTela.match(/[\d.]+/g) ?? []).pop()!
      expect(numerosDoMock, `${seletor}{${prop}} = ${doMock}`).toContain(numeroDaTela)
      expect(tela).toContain(naTela)
    })
  }

  it('⭐ o rodapé tem borda de 2px em cima, como no mock', () => {
    expect(regraDoMock(mock, '.rodape', 'border-top')).toContain('2px')
    expect(card).toContain('borderTop: `2px solid ${MOCK.line}`')
  })

  it('⭐ o botão primário NASCE opaco em 35% e sem pointer-events', () => {
    expect(regraDoMock(mock, '.btn-p', 'opacity')).toBe('.35')
    expect(regraDoMock(mock, '.btn-p', 'pointer-events')).toBe('none')
    expect(card).toContain('0.35')
    expect(card).toContain('pointerEvents')
  })

  /**
   * ⚠️⚠️ REAPONTADO EM 16/09 — A AFORDÂNCIA MUDOU DE FORMA, NÃO SUMIU.
   *
   * O mock antigo indicava "isto abre" com a **seta ▶ girando**; o **v3** troca por texto
   * — *"abrir o caso →"* / *"fechar o caso"*. ⭐ E isso é **mais forte, não mais fraco**:
   * a seta exigia interpretar um glifo, o texto DIZ o que vai acontecer (a régua do
   * rótulo que diz o efeito) e o `aria-expanded` continua carregando o estado pro leitor
   * de tela. **Guard que exigisse o ▶ ficaria vermelho com a tela certa.**
   */
  it('⭐ o card do fornecedor DIZ que abre — e carrega o estado', () => {
    expect(fila, 'a afordância de abrir sumiu do card').toContain('abrir o caso')
    expect(fila, 'o estado aberto/fechado deixou de ser dito').toContain('fechar o caso')
    expect(fila, 'o estado sumiu do leitor de tela').toContain('aria-expanded')
  })

  it('⭐ a nota sugerida tem o fundo roxo-fraco', () => {
    expect(regraDoMock(mock, 'label.nota.sugerida', 'background')).toBe('var(--roxo-fraco)')
    expect(card).toContain('MOCK.roxoFraco')
  })
})

describe('⭐⭐ os 3 STATS do topo', () => {
  it('a grade é de 3 colunas, como no mock', () => {
    expect(regraDoMock(mock, '.stats', 'grid-template-columns')).toBe('repeat(3,1fr)')
    expect(stats).toContain('grid-cols-3')
  })

  /**
   * ⭐ A PERGUNTA CONTINUA A MESMA — *"o número do 'pra tua mão' é roxo?"* —, só que o
   * token agora vem do v3 (mesmo `#534AB7`, outro arquivo). O guard segue os DOIS mocks:
   * o antigo ainda declara a cor, e a tela tem que usá-la.
   */
  it('o número do "pra tua mão" é ROXO (`.stat.acao .v`)', () => {
    expect(regraDoMock(mock, '.stat.acao .v', 'color')).toBe('var(--roxo)')
    expect(stats, 'o roxo do "pra tua mão" sumiu do stat').toMatch(/V3\.roxo/)
  })

  it('os três rótulos são as três filas da tela', () => {
    for (const r of ['Prontos pra confirmar', 'Pra tua mão', 'Sem pagamento']) {
      expect(stats).toContain(r)
    }
  })

  it('⛔ a dupla contagem só entra quando > 0 — anomalia não é móvel fixo', () => {
    expect(stats).toContain('filas.duplaContagem > 0 &&')
  })

  it('⛔ os números vêm da MESMA função do badge (`contarFilas`)', () => {
    const lib = ler('lib/conciliacao/fila-de-conciliacao.ts')
    // no payload da tela E no contador do badge — duas chamadas, uma régua
    expect((lib.match(/contarFilas\(/g) ?? []).length).toBeGreaterThanOrEqual(2)
  })
})

describe('⛔⛔ os TEXTÕES morreram — tela não é manual', () => {
  it('o parágrafo "Passo 2 de 2…" saiu da tela (virou ⓘ)', () => {
    // ⚠️ o texto vive no `title` do ⓘ; o que não pode é ele RENDERIZAR como parágrafo
    // ⚠️ a doutrina NÃO se perdeu — ela mudou de lugar. O teste separa os dois:
    // antes do `title={` (o que RENDERIZA) não pode ter; depois dele, tem que ter.
    const [renderizado, dentroDoTooltip] = paginaRender.split('title={')
    expect(renderizado, 'a aula voltou a renderizar como parágrafo').not.toContain('Importou o extrato →')
    expect(dentroDoTooltip, 'a doutrina sumiu junto com o parágrafo').toContain('Importou o extrato →')
    expect(pagina).toContain('ⓘ')
  })

  it('o parágrafo de instrução da seção "Pra tua mão" morreu inteiro', () => {
    expect(filaRender).not.toContain('esperando você dizer quais notas')
    expect(filaRender).not.toContain('Marque as notas')
    expect(filaRender).not.toContain('costuma ser')
  })

  it('⭐ mas o TÍTULO da seção fica — é ele que nomeia o trabalho', () => {
    expect(mock).toContain('Pra tua mão — o pagamento existe, você diz o que ele pagou')
    expect(fila).toContain('Pra tua mão — o pagamento existe, você diz o que ele pagou')
  })
})

// ⛔⛔⛔ A CONFERÊNCIA DE SALDO TEM UMA CASA SÓ (10/09/2026)
//
// **O dono:** *"conferência de saldo tem casa própria: o card da conta em BANCOS, que já
// mostra isso. Repetir na Conciliação é informação duplicada — e duplicado diverge, em
// tela como em código. A Conciliação cuida de VÍNCULOS; saldo é assunto de Bancos."*
//
// ⭐ O TESTE PROVA OS DOIS LADOS: saiu da Conciliação **e continua em Bancos**. Guard que
// só verifica a remoção aprovaria o dia em que a conferência sumisse de todo lugar — e aí
// não seria mudança de casa, seria perda.
describe('⛔⛔ conferência de saldo: fora da Conciliação, viva em Bancos', () => {
  const cabecalho = semComentarios(ler('components/conciliacao/cabecalho-da-fila.tsx'))
  const libFila = semComentarios(ler('lib/conciliacao/fila-de-conciliacao.ts'))
  const bancos = ler('app/(dashboard)/empresas/[id]/contas/page.tsx')
  const rotaBancos = ler('app/api/contas-bancarias/route.ts')

  it('o cabeçalho da Conciliação não desenha conta nenhuma', () => {
    for (const marca of ['saldos.contas', 'semExtrato', 'BATE', 'DIVERGE', 'EXPLICADO', 'Selo']) {
      expect(cabecalho, `"${marca}" voltou pro cabeçalho da Conciliação`).not.toContain(marca)
    }
  })

  it('⚠️ e saiu do PAYLOAD também — dado que ninguém desenha alguém religa', () => {
    expect(libFila).not.toContain('conferenciaDeSaldos(companyId, db)')
    expect(paginaRender).not.toContain('saldos={')
  })

  it('⭐ mas o SELO continua vivo em Bancos — mudou de casa, não morreu', () => {
    expect(rotaBancos).toContain('conferenciaDasContas')
    expect(bancos).toContain('conferencia')
    expect(bancos).toMatch(/conferido/)
  })

  it('a linha das contas sem par virou UMA frase', () => {
    expect(cabecalho).toContain('em aberto sem par')
    expect(cabecalho).toContain('Ver no Contas a Pagar')
    // ⛔ a quebra em três e o gesto do cofre moram no Contas a Pagar agora
    expect(cabecalho).not.toContain('naoVenceram >')
    expect(cabecalho).not.toContain('registrar saída do cofre')
  })

  /**
   * ⚠️ REAPONTADO em 20/09 — e ficou MAIS APERTADO, não mais frouxo. O topo era *"stats +
   * a frase das sem-par"*; por ordem do dono (*"a linha do corte + os 104 SAEM da posição
   * atual, estão estragando o topo"*) a frase desceu pro rodapé. Agora o topo é SÓ os stats.
   */
  it('⛔ NADA entre os stats e os cards — o critério da dobra do celular', () => {
    const corpo = cabecalho.slice(
      cabecalho.indexOf('export function CabecalhoDaFila'),
      cabecalho.indexOf('export function RodapeDaTela'),
    )
    const tags = [...corpo.matchAll(/<([A-Z][A-Za-z]*)/g)].map((m) => m[1])
    expect(tags, 'voltou a ter coisa entre os stats e os cards').toEqual(['StatsDoMock'])
  })

  /**
   * ⛔⛔ **REMOÇÃO SEM REALOCAÇÃO É PERDA** (a régua da conferência de saldo, 10/09).
   * Guard que só provasse a saída aprovaria o dia em que as duas ofertas sumissem de vez —
   * e aí não teria sido mudança de casa, teria sido buraco.
   */
  it('⭐ e as DUAS funções continuam alcançáveis — o rodapé e o card 💤', () => {
    const rodape = cabecalho.slice(cabecalho.indexOf('export function RodapeDaTela'))
    expect(rodape, 'o gesto de mudar o corte morreu junto com a linha do topo').toContain('mudar')
    expect(rodape, 'o caminho pros "sem par" morreu').toContain('Ver no Contas a Pagar')
    expect(paginaRender, 'a página parou de desenhar o rodapé — as duas ofertas sumiriam')
      .toContain('<RodapeDaTela')
    /**
     * ⭐ A OUTRA PORTA: o número do card 💤 VIRA link pro Contas a Pagar.
     *
     * ⚠️⚠️ REGRA 11 REPROVOU A 1ª VERSÃO DISTO — ela pedia `toContain('hrefSemPagamento')`,
     * e eu repus o defeito (tirei o `href` do card) com a **declaração da prop intacta**:
     * verde. É a "menção, não uso" pela terceira vez nesta casa (o `acaoValePraSentido`
     * de 15/09, o `respostaDeErroDoEstoque` de 16/09). O que morde é o **USO no card**.
     */
    const stats = semComentarios(ler('components/conciliacao/stats-do-mock.tsx'))
    const cardDormindo = stats.slice(stats.indexOf('💤 Sem pagamento'))
    expect(cardDormindo.slice(0, 400), 'o card 💤 voltou a ser um número que não clica')
      .toContain('href={hrefSemPagamento}')
    expect(stats, 'o card com href tem que ser Link de verdade, não onClick fingindo')
      .toContain("(href ? Link : 'button')")
  })
})

// ⛔⛔ O CABEÇALHO NÃO INVENTA NÚMERO (10/09/2026)
//
// **O dono:** *"a soma dos pagamentos sai — 6.332,25 não é valor que eu paguei em gesto
// nenhum; parece cobrança e confunde. Datas contam mais que soma."*
//
// ⚠️ É a mesma régua que matou o cabeçalho de 07/09 (*"número sem régua em tela de
// dinheiro é pior que ausência"*): a soma de N pagamentos separados não corresponde a
// nenhuma quantia que exista no mundo.
describe('⛔⛔ o cabeçalho do card não soma pagamentos', () => {
  it('com N pagamentos mostra a CONTAGEM e o PERÍODO, não o total', () => {
    expect(fila).toContain('pagamentos · ${periodo(g)}')
    expect(fila).not.toContain('linhas · ${menos(g.total)}')
  })

  it('⭐ com UM pagamento o valor fica — ali ele É o gesto', () => {
    expect(fila).toContain('menos(g.total)')
  })
})

describe('⛔ os textos que o mock imprime', () => {
  it('o rodapé fala "selecionado …" e "✓ soma crava com o pagamento"', () => {
    expect(mock).toContain('soma crava com o pagamento')
    expect(card).toContain('soma crava com o pagamento')
    expect(card).toContain('selecionado')
  })

  it('os dois botões do rodapé são "não é isso" (ghost) e o primário', () => {
    expect(mock).toContain('não é isso')
    expect(card).toContain('não é isso')
  })

  it('os títulos de grupo são "Vencidas" e "A vencer (…)"', () => {
    expect(mock).toContain('>Vencidas<')
    expect(card).toContain('Vencidas')
    expect(mock).toContain('A vencer (o pagamento pode ter levado junto)')
    expect(card).toContain('A vencer (o pagamento pode ter levado junto)')
  })

  it('⚠️ o menos é o U+2212 do mock, não hífen', () => {
    expect(mock).toContain('− R$')
    expect(card).toContain('`− ${formatBRL(v)}`')
  })
})

// ⭐⭐ REGRA 11 — o extrator tem que ENXERGAR, senão o guard aprova por cegueira.
describe('os extratores mordem (auto-teste)', () => {
  const AMOSTRA = ':root{ --a:#111111; --b-c:#222; }\n.x{border-radius:16px; gap:10px;}'

  it('lê as variáveis do :root', () => {
    expect(tokensDoMock(AMOSTRA)).toEqual({ a: '#111111', 'b-c': '#222' })
  })

  it('lê a propriedade certa dentro do seletor', () => {
    expect(regraDoMock(AMOSTRA, '.x', 'border-radius')).toBe('16px')
    expect(regraDoMock(AMOSTRA, '.x', 'gap')).toBe('10px')
    expect(regraDoMock(AMOSTRA, '.x', 'color')).toBeNull()
    expect(regraDoMock(AMOSTRA, '.nao-existe', 'gap')).toBeNull()
  })

  it('⛔ acusa cor trocada — o defeito que este guard existe pra pegar', () => {
    const t = tokensDoMock(mock)
    expect('#534AB7'.toLowerCase()).toBe(t.roxo.toLowerCase())
    expect('#5340FF'.toLowerCase()).not.toBe(t.roxo.toLowerCase())
  })
})
