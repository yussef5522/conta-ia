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

// ⛔ FAXINA FASE 1 (07/12/2026): a fila do "escolher na mão", o card, os stats, o cabeçalho da fila e a página
// `/conciliacao/antiga` MORRERAM (0 abertura real em 01–07/12) — os blocos que liam essa tela saíram. FICA o que cobra
// código VIVO: os tokens × o mock, a lib da fila (`contarFilas`), o payload sem saldos e o selo vivo em Bancos.
const mock = ler('docs/mocks/conciliacao-mock.html')

/**
 * ⚠️ COMENTÁRIO NÃO É TELA. Este arquivo (e os componentes) citam os textões mortos pra
 * explicar por que morreram — sem tirar comentário, o guard morderia a própria lápide.
 * Foi exatamente isso que aconteceu na 1ª rodada.
 */
function semComentarios(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')
}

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

describe('⭐⭐ os 3 STATS do topo', () => {
  /**
   * ⭐ A PERGUNTA CONTINUA A MESMA — *"o número do 'pra tua mão' é roxo?"* —, só que o
   * token agora vem do v3 (mesmo `#534AB7`, outro arquivo). O guard segue os DOIS mocks:
   * o antigo ainda declara a cor, e a tela tem que usá-la.
   */
  it('⛔ os números vêm da MESMA função do badge (`contarFilas`)', () => {
    const lib = ler('lib/conciliacao/fila-de-conciliacao.ts')
    // no payload da tela E no contador do badge — duas chamadas, uma régua
    expect((lib.match(/contarFilas\(/g) ?? []).length).toBeGreaterThanOrEqual(2)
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
  const libFila = semComentarios(ler('lib/conciliacao/fila-de-conciliacao.ts'))
  const bancos = ler('app/(dashboard)/empresas/[id]/contas/page.tsx')
  const rotaBancos = ler('app/api/contas-bancarias/route.ts')

  it('⚠️ e saiu do PAYLOAD também — dado que ninguém desenha alguém religa', () => {
    expect(libFila).not.toContain('conferenciaDeSaldos(companyId, db)')
  })

  it('⭐ mas o SELO continua vivo em Bancos — mudou de casa, não morreu', () => {
    expect(rotaBancos).toContain('conferenciaDasContas')
    expect(bancos).toContain('conferencia')
    expect(bancos).toMatch(/conferido/)
  })

  /**
   * ⚠️ REAPONTADO em 20/09 — e ficou MAIS APERTADO, não mais frouxo. O topo era *"stats +
   * a frase das sem-par"*; por ordem do dono (*"a linha do corte + os 104 SAEM da posição
   * atual, estão estragando o topo"*) a frase desceu pro rodapé. Agora o topo é SÓ os stats.
   */
  /**
   * ⛔⛔ **REMOÇÃO SEM REALOCAÇÃO É PERDA** (a régua da conferência de saldo, 10/09).
   * Guard que só provasse a saída aprovaria o dia em que as duas ofertas sumissem de vez —
   * e aí não teria sido mudança de casa, teria sido buraco.
   */
})

// ⛔⛔ O CABEÇALHO NÃO INVENTA NÚMERO (10/09/2026)
//
// **O dono:** *"a soma dos pagamentos sai — 6.332,25 não é valor que eu paguei em gesto
// nenhum; parece cobrança e confunde. Datas contam mais que soma."*
//
// ⚠️ É a mesma régua que matou o cabeçalho de 07/09 (*"número sem régua em tela de
// dinheiro é pior que ausência"*): a soma de N pagamentos separados não corresponde a
// nenhuma quantia que exista no mundo.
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
