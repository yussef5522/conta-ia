/**
 * ⭐⭐⭐ OS 3 AJUSTES DA HOME DE PRODUÇÃO (04/10/2026) — guard estrutural.
 *
 * **Ordem do dono, ao pé da letra:**
 * 1. *"o bloco inline MORRE — avisos SÓ no sininho do topo. Home limpa: título → cartões →
 *    listas. Componente guardado; **nada de aviso inline em tela nenhuma sem o dono pedir**."*
 * 2. *"cada concluída mostra 'pedido 120 · fez 148' (as palavras SEMPRE visíveis — **nunca dois
 *    números soltos pra adivinhar**). A PÍLULA DE % SAI DA LISTA (ela confundia: parecia
 *    fez÷pedido e não é)."*
 * 3. *"o fiscal continua, mas no lugar certo: (a) na PÁGINA DA ORDEM; (b) no SININHO quando vira
 *    padrão ou caso impossível; na LISTA, o único resto visual: um PONTINHO vermelho — sem
 *    número, sem pílula."*
 *
 * ⚠️ Assumido como ESTRUTURAL (o projeto roda em `environment: node`, sem jsdom): ele trava a
 * FORMA que o dono reprovou ao olhar a tela.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync, readdirSync, statSync } from 'fs'
import { join } from 'path'

const RAIZ = process.cwd()
// ⚠️ (lei v9, 13/11) as listas do painel mudaram de arquivo (components/estoque/listas-do-painel.tsx, pra serem renderizadas em teste): o painel é lido com elas — mesmo texto, dois arquivos
const ler = (p: string) => readFileSync(join(RAIZ, p), 'utf8') + (p === HOME ? '\n' + readFileSync(join(RAIZ, 'components/estoque/listas-do-painel.tsx'), 'utf8') : '')
const semComentario = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')

const HOME = 'app/(dashboard)/empresas/[id]/estoque/producao/page.tsx'
const BLOCO = 'components/avisos/bloco-do-setor.tsx' // solto em 02/12 — só pra provar que não volta
const SININHO = 'components/avisos/sininho.tsx'
const ORDEM = 'app/(dashboard)/empresas/[id]/estoque/producao/[ordemId]/page.tsx'

// ─────────────────── 1. avisos SÓ no sininho ───────────────────

describe('⛔⛔ 1. nenhum aviso INLINE em tela nenhuma — só o sininho', () => {
  it('⛔⛔ a home de produção não monta o bloco de avisos', () => {
    const h = semComentario(ler(HOME))
    expect(h, 'o bloco inline saiu da home por decisão do dono').not.toMatch(/<BlocoDeAvisos/)
    expect(h, 'e o import morto também').not.toMatch(/bloco-do-setor/)
  })

  /**
   * ⛔⛔ **A VARREDURA É DO APP INTEIRO, não só da home.** O pedido é *"nada de aviso inline em
   * tela nenhuma sem o dono pedir"* — e o jeito de isso voltar não é alguém reeditar a home, é
   * alguém pôr o bloco numa tela NOVA "porque já estava pronto".
   */
  it('⛔⛔ NENHUMA tela do app monta `<BlocoDeAvisos`', () => {
    const ofensores: string[] = []
    const varrer = (dir: string) => {
      for (const n of readdirSync(join(RAIZ, dir))) {
        const rel = `${dir}/${n}`
        if (n === 'node_modules' || n === '.next') continue
        if (statSync(join(RAIZ, rel)).isDirectory()) { varrer(rel); continue }
        if (!/\.tsx?$/.test(n)) continue
        if (semComentario(readFileSync(join(RAIZ, rel), 'utf8')).includes('<BlocoDeAvisos')) ofensores.push(rel)
      }
    }
    varrer('app')
    varrer('components')
    expect(ofensores, `aviso inline voltou em: ${ofensores.join(', ')}`).toEqual([])
  })

  /**
   * ⭐ **A FUNÇÃO NÃO SE PERDEU — e o guard prova os DOIS lados.** Guard que só verifica a
   * remoção aprovaria o dia em que os avisos sumissem de todo lugar, e aí não seria mudança de
   * casa, seria perda (a disciplina da conferência de saldo que mudou de casa em 10/09).
   */
  /**
   * ⚠️ REAPONTADO EM 14/10: o topo virou UMA barra (`.topo` + `.menu-m`), então *"nas duas
   * barras"* deixou de existir como pergunta — quem garante os dois viewports é o shell
   * renderizar a barra única sem gate, e isso é travado em `central-de-avisos-na-tela`. Aqui o
   * que importa segue igual: **a função não se perdeu quando o bloco inline morreu**.
   */
  it('⭐⭐ e o sininho CONTINUA mostrando os avisos (a barra é uma, e é global)', () => {
    expect(ler('components/layout/top-bar.tsx')).toMatch(/<Sininho\s*\/>/)
    expect(ler('components/layout/dashboard-shell.tsx'), 'o shell renderiza a barra').toMatch(/<TopBar\b/)
    const sino = ler('components/avisos/sininho.tsx')
    expect(sino, 'agrupado por setor').toMatch(/ROTULO_DO_SETOR/)
    expect(sino, 'com contador').toMatch(/naoLidos > 0 &&/)
    expect(sino, 'e o "o que fazer"').toMatch(/O que fazer:/)
  })

  /**
   * ⛔⛔ A REGRA SEM APONTAR ARQUIVO (02/12): o bloco guardado foi SOLTO na faxina, e a decisão
   * de 04/10 não pode depender de um nome de componente — um bloco novo com OUTRO nome passaria
   * pelo `<BlocoDeAvisos` acima. O que é estrutural: **a única tela que chama a rota de avisos é
   * o sininho.** Qualquer outra superfície que liste avisos tem que buscar o dado — e cai aqui.
   */
  it('⛔⛔ só o sininho chama a rota de avisos (nenhuma outra tela lista aviso)', () => {
    const ofensores: string[] = []
    const varrer = (dir: string) => {
      for (const n of readdirSync(join(RAIZ, dir))) {
        const rel = `${dir}/${n}`
        if (n === 'node_modules' || n === '.next' || rel === 'app/api') continue
        if (statSync(join(RAIZ, rel)).isDirectory()) { varrer(rel); continue }
        if (!/\.tsx?$/.test(n) || rel === SININHO) continue
        if (/\/api\/empresas\/\$\{[^}]+\}\/avisos\b/.test(semComentario(readFileSync(join(RAIZ, rel), 'utf8')))) ofensores.push(rel)
      }
    }
    varrer('app')
    varrer('components')
    expect(ofensores, `outra superfície busca avisos: ${ofensores.join(', ')}`).toEqual([])
  })

  /** ⛔ o bloco inline foi SOLTO em 02/12 (função fichada; o sininho é a superfície) */
  it('⛔ o bloco inline não existe mais', () => {
    expect(existsSync(join(RAIZ, BLOCO)), 'o bloco solto voltou — avisos são só no sininho').toBe(false)
  })
})

// ─────────────────── 2. dois números, com as palavras ───────────────────

describe('⛔⛔ 2. "pedido N · fez M" — as PALAVRAS sempre visíveis', () => {
  const lista = () => {
    const h = ler(HOME)
    return h.slice(h.indexOf('function ListaConcluidas'))
  }

  /** ⚠️⚠️ REAPONTADO pela lei v9 M7 (13/11, docs/producao-referencia.html) — a CARA mudou por ordem do dono; a régua de fundo segue. */
  it('⭐⭐ as duas palavras aparecem na linha da concluída', () => {
    // v9: a régua é a CABECINHA da grade ("FEZ / PED.") — e no celular cada número leva o rótulo (data-r)
    const l = semComentario(lista())
    expect(l, 'a cabecinha diz qual é qual').toMatch(/<span className="r">FEZ \/ PED\.<\/span>/)
    expect(l, 'e no celular o número carrega o rótulo').toMatch(/data-r="fez \/ ped\."/)
    expect(ler(HOME), 'o CSS desenha o rótulo no celular').toMatch(/\[data-r\]::before\{content:attr\(data-r\)/)
  })

  /**
   * ⛔⛔ A SETA SAIU: `120 → 148` são *"dois números soltos pra adivinhar"* — exatamente o que
   * o dono proibiu. A seta não diz qual é qual.
   */
  it('⛔⛔ nenhuma seta no lugar das palavras', () => {
    expect(semComentario(lista()), 'a seta voltou a substituir as palavras').not.toMatch(/<ArrowRight/)
  })

  /** ⚠️ ordem antiga sem pedido mostra SÓ o "fez" — inventar pedido seria o "pedido 0" de 04/10 */
  /**
   * ⚠️ REAPONTADO em 05/10 (visual v4): o gate deixou de ser `pf?.pedido != null` e passou a ser
   * o **`pedidoTxt` do `fmtPedido`** — que é `null` quando não há pedido. A régua é a mesma
   * (*"o pedido é condicional, o fez é sempre"*); o que mudou é que a decisão de **como o
   * pedido aparece** saiu do JSX e ganhou dono na lib.
   */
  /** ⚠️⚠️ REAPONTADO pela lei v9 M7 (13/11, docs/producao-referencia.html) — a CARA mudou por ordem do dono; a régua de fundo segue. */
  it('⭐ o "pedido" é condicional; o "fez" é sempre', () => {
    const l = semComentario(lista())
    const cel = l.slice(l.indexOf('data-r="fez / ped."'), l.indexOf('{pil &&'))
    expect(cel, 'o "fez" é sempre, e o pedido vive dentro do gate de existência').toMatch(/\{fmtQtd\(c\.qtdGerada\)\}\{pedidoTxt && <i> \/ \{pedidoTxt\}<\/i>\}/)
    /** ⛔⛔ e o número do pedido vem da LIB, nunca de um `Math.round` na tela */
    expect(l, 'o arredondamento tem dono').toMatch(/fmtPedido\(pf\?\.pedido, un\)/)
    expect(/Math\.round\(pf\?\.pedido|Math\.round\(pedido/.test(l), 'round na tela é a 2ª régua').toBe(false)
  })

  /**
   * ⚠️⚠️ **INVERTIDO em 05/10 com o motivo escrito — e a distinção é o ponto.** A pílula
   * VOLTOU por ordem do dono, **com SOBRENOME**: *"N% do pedido"*. ⛔ O que continua morto é a
   * `PilulaEf`, que mostrava a **eficiência congelada contra a FICHA** (a régua do P8) sem
   * dizer de que percentual se tratava — e era essa ambiguidade que confundia (*"parecia
   * fez÷pedido e não é"*). A pílula nova responde outra pergunta, com régua própria na lib.
   */
  it('⛔⛔ a pílula da FICHA (P8) continua fora da home; a do PEDIDO volta com sobrenome', () => {
    const h = semComentario(ler(HOME))
    expect(h, 'a pílula de eficiência da ficha não volta pra lista').not.toMatch(/PilulaEf/)
    expect(h, 'nem a régua dela — a home não julga rendimento contra a ficha').not.toMatch(/faixaDoSelo/)
    /** ⭐ e a nova DIZ o que mede, dentro dela mesma */
    expect(h, 'a pílula vem da lib, com o sobrenome por extenso').toMatch(/pilulaDoPedido\(c\.qtdGerada, pf\?\.pedido, un\)/)
    expect(semComentario(ler('lib/stock/producao/pedido-na-tela.ts'))).toMatch(/\$\{pct\}% do pedido/)
    /** ⛔⛔ e os degraus NÃO são digitados na tela (número de faixa em JSX é a 2ª régua) */
    const l = h.slice(h.indexOf('function ListaConcluidas'))
    expect(/>= 90|<= 110|< 70|> 130/.test(l), 'a régua mora na lib').toBe(false)
  })

  /**
   * ⭐ **E A RÉGUA NÃO MORREU NEM VIROU CÓPIA** — ela segue servindo a tela "Por dia"
   * (relatório, onde o percentual tem a coluna do pedido ao lado) e o juiz P8.
   */
  it('⭐⭐ `faixaDoSelo` continua viva onde ela tem régua visível', () => {
    // ⭐ (13/11) a tela "Por dia" morreu (lei R1) — a régua segue no texto da linha e no aviso de padrão
    expect(ler('lib/stock/producao/pedido-na-tela.ts')).toMatch(/faixaDoSelo/)
    expect(ler('lib/avisos/produtores/producao.ts')).toMatch(/faixaDoSelo/)
    expect(ler('lib/stock/producao/producao-invariants.ts')).toMatch(/DESVIO_ALERTA|eficienciaDaOrdem|faixaDoSelo/)
  })
})

// ─────────────────── 3. o fiscal, nos 3 lugares ───────────────────

describe('⛔⛔ 3. o fiscal no lugar certo — ordem · sininho · pontinho', () => {
  it('⭐⭐ (a) a PÁGINA DA ORDEM mostra a frase de balcão, da LIB', () => {
    const o = ler(ORDEM)
    expect(o).toMatch(/fraseDoFiscal\(/)
    expect(o, 'só desenha quando há material pra fiscalizar').toMatch(/eficiencia\.fiscal\.permitido != null/)
    const lib = ler('lib/stock/producao/eficiencia-da-ordem.ts')
    expect(lib, 'a frase que o dono ditou').toMatch(/pelo material separado, a receita permite ~/)
    expect(lib).toMatch(/foram declaradas/)
  })

  /**
   * ⚠️⚠️ APERTADO depois da prova em prod, **que achou uma enxurrada**: a 1ª versão emitia
   * **90 avisos** (um por ordem impossível da janela de 60 dias). O dono pediu *"padrão **ou**
   * caso impossível"* — e são as duas formas que o guard passou a exigir, com a supressão de
   * *"uma causa, um alarme"* no meio.
   */
  it('⭐⭐ (b) o SININHO ganha o aviso do caso impossível, com link pra ordem', () => {
    const prod = ler('lib/avisos/produtores/producao.ts')
    expect(prod).toMatch(/FISCAL_DECLARADO/)
    expect(prod, 'o aviso leva DIRETO pra ordem').toMatch(/estoque\/producao\/\$\{ultimo\.ordemId\}/)
    expect(prod, 'e nomeia quem declarou').toMatch(/\$\{quem\} declarou/)
    expect(prod).toMatch(/fiscalDoDeclaradoNoSininho\(companyId, r, db\)/)
  })

  /**
   * ⛔⛔ **UMA CAUSA, UM ALARME.** Ficha com o lote na unidade errada tem aviso PRÓPRIO (a fila
   * de conversão); ali o `permitido` não mede lançamento, mede a ficha quebrada. Sem a
   * supressão o sininho acusava o mesmo defeito duas vezes e mandava o dono conferir a mão da
   * cozinha.
   */
  it('⛔⛔ (b) ficha com lote torto NÃO vira aviso de fiscal', () => {
    const prod = semComentario(ler('lib/avisos/produtores/producao.ts'))
    const fn = prod.slice(prod.indexOf('async function fiscalDoDeclaradoNoSininho'))
    expect(fn, 'a mesma supressão que o padrão de rendimento usa').toMatch(/fichasComLoteTorto\(companyId, db\)/)
    expect(fn).toMatch(/loteTorto\.has\(f\.fichaId\)\) continue/)
  })

  /** ⛔ repetiu na MESMA receita = PADRÃO = **UM** aviso (90 avisos é enxurrada, não central) */
  it('⛔⛔ (b) repetição na mesma receita vira UM aviso de padrão', () => {
    const prod = semComentario(ler('lib/avisos/produtores/producao.ts'))
    const fn = prod.slice(prod.indexOf('async function fiscalDoDeclaradoNoSininho'))
    expect(fn, 'agrupa por receita antes de gravar').toMatch(/porFicha\.set\(f\.fichaId/)
    expect(fn, 'caso isolado continua sendo um aviso da ORDEM').toMatch(/ord\.length === 1/)
    expect(fn, 'o padrão é da FICHA, e o alvo diz isso').toMatch(/alvo: `ficha:\$\{fichaId\}`/)
    expect(fn, 'e ele diz quantos lotes').toMatch(/\$\{ord\.length\} lotes/)
  })

  /**
   * ⛔⛔ (c) O PONTINHO É **SINAL, NÃO VEREDITO: sem número.** Pôr o número aqui recriaria o que
   * a pílula antiga fazia de errado — um percentual sem a régua ao lado.
   *
   * ⚠️ REAPONTADO em 05/10: ele **mudou de casa** — saiu do fim da linha e foi pro **canto do
   * logo da receita**, por ordem do dono. Ficou mais forte: o sinal passou a ficar colado no
   * que ele acusa, e o guard agora exige também o **anel da superfície** (sem ele, coral sobre
   * o fundo rosa do logo vira mancha e o sinal que existe pra ser visto some).
   */
  /** ⚠️⚠️ REAPONTADO pela lei v9 M7 (13/11, docs/producao-referencia.html) — a CARA mudou por ordem do dono; a régua de fundo segue. */
  it('⛔⛔ (c) o pontinho do fiscal mora COLADO NO NOME do lote — e sem número', () => {
    // v9: a linha não tem logo (lei M7.a); o sinal continua colado no que acusa, com nome e sem número
    const l = semComentario(ler(HOME).slice(ler(HOME).indexOf('function ListaConcluidas')))
    const ponto = l.slice(l.indexOf('{c.fiscalImpossivel && <span'), l.indexOf("{nomePorOrdem.get(c.ordemId) ?? '—'}"))
    expect(ponto, 'o sinal existe e vem antes do nome').toMatch(/className="pp-fiscal"/)
    expect(ponto, 'com nome pra leitor de tela').toMatch(/aria-label="o declarado não cabe no material separado/)
    expect(ponto, 'o pontinho não imprime número nenhum').not.toMatch(/\{Math\.round|fmtQtd|%/)
    expect(ler(HOME), 'é um círculo coral, a cor do alarme').toMatch(/\.pp-fiscal\{[^}]*border-radius:50%;background:var\(--fam-coral-mid\)/)
  })

  /**
   * ⛔⛔ **A TELA NÃO DIVIDE NADA.** O booleano vem do servidor: se a tela derivasse, seria a 2ª
   * régua do fiscal e discordaria do sininho e da página da ordem no 1º ajuste de teto — a
   * doença dos 7 detectores de par.
   */
  it('⛔⛔ a tela recebe o BOOLEANO do servidor, nunca calcula o fiscal', () => {
    const h = semComentario(ler(HOME))
    expect(h, 'nenhuma divisão de fiscal na tela').not.toMatch(/permitido|pctFisico|TETO_FISICO/)
    const rota = semComentario(ler('app/api/empresas/[id]/estoque/producao/ordens/route.ts'))
    expect(rota).toMatch(/fiscalDeOrdens\(/)
    /**
     * ⚠️⚠️ **ESTE GUARD QUEBROU COM A TELA CERTA em 09/10, e foi REAPONTADO, não afrouxado.**
     * Ele ancorava no LITERAL `fiscal.get(c.ordemId)?.impossivel ?? false` — e o item 4a do dono
     * (*"uma causa, um alarme no pontinho"*) trocou a leitura crua pela régua `pontinhoVale`,
     * que SUPRIME o impossível cuja ficha já está na fila de conversão. *Grep não distingue
     * "refatorei" de "quebrei"* — é a razão de existir da REGRA 3.
     * ⭐ A pergunta não mudou (*só o booleano viaja*) e ficou MAIS FORTE: além de exigir que a
     * rota passe pela régua, ela proíbe a leitura CRUA de volta — que é o que o guard irmão
     * (`pontinho-uma-causa-um-alarme`) já cobra do outro lado.
     */
    expect(rota, 'o booleano sai da régua única da supressão').toMatch(/pontinhoVale\(/)
    expect(rota, 'e não da leitura crua do impossível').not.toMatch(/fiscalImpossivel:\s*fiscal\.get\([^)]*\)\?\.impossivel/)
    expect(rota, 'e o número NÃO viaja (senão alguém o desenha e a pílula volta)').not.toMatch(/permitido:/)
  })

  /**
   * ⛔⛔ ZERO N+1: a home é tela de todo dia, e `for (…) await` nela é o defeito de 28/09
   * (4.909 ms · 1.786 consultas).
   */
  it('⛔⛔ o fiscal da lista lê em LOTE, nunca uma consulta por ordem', () => {
    const f = semComentario(ler('lib/stock/producao/fiscal-dos-lotes.ts'))
    expect(f, 'consumo em lote').toMatch(/consumidoPorOrdem\(/)
    expect(f, 'ordens em lote').toMatch(/id: \{ in: ids \}/)
    expect(f, 'nenhuma chamada por ordem dentro do laço').not.toMatch(/for \([^)]*\) \{[\s\S]{0,400}?await (db|consumoDaOrdem|consumidoPorItem)\./)
    const ordens = semComentario(ler('lib/stock/producao/ordens.ts'))
    expect(ordens, 'o leitor em lote usa o MESMO filtro do leitor por ordem').toMatch(
      /receiptId: \{ in: ordemIds \}, tipo: TIPO_CONSUMO/,
    )
  })
})
