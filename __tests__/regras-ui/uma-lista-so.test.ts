/**
 * ⭐⭐⭐ UMA LISTA SÓ — O GUARD DE PÁGINA (23/09/2026).
 *
 * **A ordem do dono:** *"UM contêiner de lista; nenhuma decisão renderizada fora dele;
 * nenhuma linha em 2 lugares; Σ dos filtros == total da caixa."*
 *
 * ⛔ É o irmão do guard de 20/09, que rodava contra a PÁGINA MONTADA porque *"guard que
 * roda contra as rotas separadas aprova exatamente o que o dono vê e eu não"*. Lá o par
 * aparecia em duas superfícies; aqui era a mesma PERGUNTA em duas listas.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { passaNoFiltro, contadoresDaLista, linhasDaLista, type LinhaDaLista } from '@/lib/conciliacao/lista-unica'
import { estadoDoSeletorDoLote } from '@/lib/conciliacao/categoria-antes-do-gesto'

const ler = (p: string) => readFileSync(join(process.cwd(), p), 'utf-8')
// ⛔ FAXINA FASE 1 (07/12/2026): a página `/conciliacao/antiga`, a caixa de entrada, o lote sugerido e o card do
// "escolher na mão" MORRERAM (0 abertura real em 01–07/12) — os blocos que liam a tela saíram. FICA o que cobra a
// régua pura (`lista-unica`, `categoria-antes-do-gesto`), a rota VIVA `/api/conciliacao/caixa` e o mock versionado.
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')


describe('⛔⛔⛔ O BECO — toda exigência aponta pra um controle QUE ABRE', () => {

  /**
   * **O que o dono viveu:** o lote exigia categoria (*"Vincular 6 · diga a categoria
   * primeiro"*) e o seletor da esquerda dizia ***"⚙ categoria vem do gesto"*** — *"não é
   * comigo"*. ⛔ ***Botão exigindo resposta + nenhum lugar pra responder = beco.***
   */
  it('⛔⛔ o LOTE nunca é ESTRUTURAL — ele é CASAR, e casar HERDA', () => {
    expect(estadoDoSeletorDoLote(6, 6).modo, 'o lote voltou a dizer "vem do gesto"').toBe('PEDE')
    expect(estadoDoSeletorDoLote(6, 6).texto).toContain('as 6 notas sem categoria')
    // ⭐ e com todas classificadas ele DIZ, não pede
    expect(estadoDoSeletorDoLote(0, 6)).toEqual({ modo: 'HERDA', texto: 'herda das contas' })
    // ⭐ parcial: o número tem que ser o que FALTA, não o total
    expect(estadoDoSeletorDoLote(2, 6).texto).toContain('2 de 6')
    expect(estadoDoSeletorDoLote(2, 6).gravaEm).toBe(2)
  })

  it('⛔⛔ e o DEEP-LINK sobrevive: `?abrir=` entra na LISTA', () => {
    /**
     * ⛔ Com as seções mortas, o `?abrir=` continuava sendo lido e alimentava um bloco que
     * não existe mais: a linha apontada não entrava em lugar nenhum. ***Porta pintada na
     * parede*** (13/09) de volta, por dentro.
     */
    const rota = semComentario(ler('app/api/conciliacao/caixa/route.ts'))
    expect(rota, 'a rota da lista parou de aceitar o deep-link')
      .toContain('cardsDeEscolha({ empresaId, abrir, conta }')
  })
})

describe('⛔ O MOCK v3 acompanha — ele é a RÉGUA versionada', () => {
  const MOCK = ler('docs/mocks/conciliacao-caixa-mock-v3.html')

  it('⛔ as seções morreram no mock também', () => {
    /**
     * ⚠️ *"Divergência do mock = defeito"* (10/09). Se o mock ainda desenhasse as seções,
     * o guard de tokens aprovaria o dia em que alguém as ressuscitasse na tela.
     */
    expect(MOCK, 'a seção PRA TUA MÃO voltou ao mock').not.toContain('PRA TUA MÃO — O PAGAMENTO EXISTE')
    expect(MOCK).not.toContain('PRONTOS PRA CONFIRMAR')
  })

  it('⭐ e os filtros da lista única estão lá', () => {
    expect(MOCK).toContain('class="filtros"')
    expect(MOCK).toContain('⭐ prontos')
    expect(MOCK).toContain('🖐 na mão')
    // ⭐ e a marca da linha que entra só pelo caso
    expect(MOCK).toContain('já classificada')
  })
})

describe('⛔⛔ NENHUMA LINHA EM DOIS LUGARES, e Σ dos filtros == a lista', () => {
  const lista: LinhaDaLista[] = [
    { id: 'a', soPeloCaso: false, caso: { tipo: 'PALPITE', hospeda: true } },
    { id: 'b', soPeloCaso: false, caso: { tipo: 'LOTE', hospeda: true } },
    { id: 'c', soPeloCaso: true, caso: { tipo: 'ESCOLHA', hospeda: true } },
    { id: 'd', soPeloCaso: false, caso: { tipo: 'ESCOLHA', hospeda: false, ancora: '#c' } },
    { id: 'e', soPeloCaso: false, caso: null },
  ]

  it('⛔ nenhuma linha passa em dois filtros', () => {
    for (const l of lista) {
      const em = (['PRONTOS', 'MAO'] as const).filter((f) => passaNoFiltro(l, f))
      expect(em.length, `a linha ${l.id} está em ${em.length} baldes`).toBeLessThanOrEqual(1)
    }
  })

  it('⭐⭐ Σ(prontos + mão) nunca passa do total, e TUDO mostra a lista inteira', () => {
    const c = contadoresDaLista(lista)
    expect(c.prontos + c.mao).toBeLessThanOrEqual(c.tudo)
    expect(c.tudo).toBe(lista.length)
  })

  it('⛔⛔ a ROTA devolve a lista larga — não o filtro `estacao === CAIXA`', () => {
    /**
     * ⛔⛔ ESTE É O DEFEITO MAIS CARO DO SPRINT: voltar a filtrar só a caixa faz as **14
     * linhas já categorizadas** sumirem junto com as seções — R$ 2.120,81 · 2.275,05 ·
     * 3.510,78 … de trabalho real. *Categoria não quita conta* (07/09).
     *
     * ⚠️ E a 1ª versão deste guard veio VERDE com o defeito reposto: ela fazia
     * `toContain('linhasDaLista(')` e a **menção** sobreviveu à reposição. *"Menção, não
     * uso"* — o que morde é o filtro velho ter MORRIDO e a resposta sair da lista larga.
     */
    const rota = semComentario(ler('app/api/conciliacao/caixa/route.ts'))
    expect(rota, 'a lista voltou a filtrar só a caixa — as 14 linhas somem')
      .not.toMatch(/linhas:\s*linhas\.filter\(\(l\) => l\.estacao === 'CAIXA'\)/)
    expect(rota, 'a resposta parou de sair da lista larga').toMatch(/linhas:\s*paraTela,/)
    // ⭐ e `paraTela` tem que NASCER da régua pura, não de um filtro escrito na rota
    expect(rota).toMatch(/const daLista = new Set\(linhasDaLista\(/)
  })

  it('⛔⛔ e a lista NÃO perde a linha já categorizada que tem caso aberto', () => {
    // ⚠️ é o caso medido em prod: 14 cards com a linha em ARQUIVO
    const r = linhasDaLista(
      [{ id: 'x' }], new Set<string>(),
      new Map([['x', { tipo: 'ESCOLHA' as const, hospeda: true }]]),
    )
    expect(r, 'a linha do card de escolha sumiu da lista').toHaveLength(1)
    expect(r[0].soPeloCaso).toBe(true)
  })

})
