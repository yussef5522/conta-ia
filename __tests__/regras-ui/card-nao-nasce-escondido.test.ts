// ⛔⛔⛔ PORTA SEM MAÇANETA — O MOTOR SUBIU E A TELA NÃO MUDOU (10/09/2026)
//
// **O dono, depois de um deploy 4/4 verde:** *"a TELA que eu vejo em /conciliacao NÃO
// mudou — continua a mensagem '16 pagamentos nomeiam um fornecedor que tem notas abertas,
// mas nenhuma combinação fecha na soma' com o visual antigo, sem os cards novos
// (checkboxes, conta viva, atalho ⭐, baixa parcial). Já recarreguei com cache limpo."*
//
// **O DIAGNÓSTICO DELE ESTAVA CERTO:** o `EscolherNaMaoCard` estava em prod, funcionando —
// e **inalcançável**. Três coisas escondiam:
//   1. a seção nascia **colapsada** (`useState(false)`) → ele via só a frase;
//   2. dentro dela, cada linha exigia um segundo clique ("escolher na mão");
//   3. o card renderizava **no RODAPÉ da página**, longe de onde ele clicou.
//
// ⭐ **A REGRA QUE FICA:** *componente que o dono precisa VER não pode nascer atrás de um
// booleano que começa `false`.* Motor que só liga por URL secreta ou clique escondido é
// motor que não subiu — e o deploy verde mente sobre isso, porque o teste de rota e o
// smoke não abrem a tela.
//
// ⚠️⚠️ E A 1ª CORREÇÃO FOI LONGE DEMAIS PRO OUTRO LADO: 16 cards ABERTOS, o mesmo
// fornecedor repetido 5× com as mesmas notas. **Colapsar por FORNECEDOR, com o nome e o
// valor no cabeçalho, é o desenho aprovado — e é OUTRA COISA:** ali o trabalho está
// visível e nomeado, e o clique abre o que ele escolheu. O que este guard proíbe é a
// seção que **esconde a existência** do trabalho atrás de uma frase.
//
// ⚠️ ESTE GUARD É ESTRUTURAL E ASSUMIDO COMO TAL: o projeto roda em `environment: node`,
// sem jsdom, então não dá pra renderizar e clicar. Ele lê a FONTE. Por isso tem
// **auto-teste do detector** (REGRA 11): sem ele, passaria verde por cegueira — que é
// exatamente como três guards desta casa já nasceram mentindo.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const raiz = process.cwd()

/**
 * ⚠️ O QUE A TELA MOSTRA ≠ O QUE O ARQUIVO DIZ: comentário citando a frase antiga (como
 * este arquivo faz o tempo todo) não é texto na tela. A checagem roda sobre o código
 * SEM comentários, senão o guard morderia a própria documentação do defeito.
 */
export function semComentarios(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')
}

/** os estados que NASCEM fechados — `const [x, setX] = useState(false)` */
export function estadosQueNascemFalse(src: string): string[] {
  return [...src.matchAll(/const\s*\[\s*(\w+)\s*,\s*\w+\s*\]\s*=\s*useState(?:<[^>]*>)?\(\s*false\s*\)/g)]
    .map((m) => m[1])
}

/** ⚠️ acha o fim de `(` … `)` contando parênteses a partir de um índice de abertura */
function fimDoParenteses(src: string, abre: number): number {
  let n = 0
  for (let i = abre; i < src.length; i++) {
    if (src[i] === '(') n++
    else if (src[i] === ')') { n--; if (n === 0) return i }
  }
  return src.length
}

/**
 * ⭐ O DETECTOR: a `tag` está renderizada DENTRO de um gate `{estado && (` ou
 * `{estado ? (` cujo estado nasce `false`? Devolve os estados culpados.
 */
export function gatesQueEscondem(src: string, tag: string): string[] {
  const culpados: string[] = []
  for (const estado of estadosQueNascemFalse(src)) {
    for (const forma of [`{${estado} && (`, `{${estado} ? (`]) {
      let de = src.indexOf(forma)
      while (de !== -1) {
        const abre = src.indexOf('(', de + forma.length - 1)
        const ate = fimDoParenteses(src, abre)
        if (src.slice(abre, ate).includes(tag)) culpados.push(estado)
        de = src.indexOf(forma, de + 1)
      }
    }
  }
  return [...new Set(culpados)]
}

// ⛔ FAXINA FASE 1 (07/12/2026): a tela que este guard vigiava (`/conciliacao/antiga` + a caixa
// de entrada + a fila do "escolher na mão") MORREU — 0 abertura real em 01–07/12. As asserções
// sobre ela saíram junto. FICA: (1) os detectores acima, que 6 guards vivos importam; (2) o
// auto-teste deles; (3) a única asserção que cobrava código VIVO — a rota da caixa carrega a lista.
describe('⛔⛔ a lista da caixa CARREGA a linha do caso aberto (rota viva)', () => {
  it('a rota /api/conciliacao/caixa monta a lista pela porta única (caixa ∪ caso aberto)', () => {
    const rotaCaixa = readFileSync(join(raiz, 'app/api/conciliacao/caixa/route.ts'), 'utf-8')
    expect(rotaCaixa, 'a lista voltou a filtrar só a caixa — as 14 linhas somem')
      .toContain('linhasDaLista(')
  })
})

// ⭐⭐ REGRA 11 — O DETECTOR TEM QUE PEGAR O DEFEITO QUE MOTIVOU O GUARD.
// Sem isto ele passaria verde por cegueira: um regex que não casa nada sempre "aprova".
describe('o detector morde (auto-teste)', () => {
  const DEFEITO_REPOSTO = `
    const [naoFechamAberto, setNaoFechamAberto] = useState(false)
    return (
      <div>
        {naoFechamAberto && (
          <div>
            <EscolherNaMaoCard card={c} onFechar={() => f(null)} />
          </div>
        )}
      </div>
    )
  `
  const CONSERTADO = `
    const [naoFechamAberto, setNaoFechamAberto] = useState(false)
    return (
      <div>
        {cardsVisiveis.map((c) => (<EscolherNaMaoCard key={c.id} card={c} />))}
      </div>
    )
  `

  it('acusa quando o card volta pra trás do colapso', () => {
    expect(gatesQueEscondem(DEFEITO_REPOSTO, '<EscolherNaMaoCard')).toEqual(['naoFechamAberto'])
  })

  it('não acusa quando o card está na lista, com o mesmo estado vivo ao lado', () => {
    expect(gatesQueEscondem(CONSERTADO, '<EscolherNaMaoCard')).toEqual([])
  })

  it('não morde comentário que CITA a frase antiga (é documentação, não tela)', () => {
    expect(semComentarios('// diz "nomeiam um fornecedor"\nconst a = 1')).not.toContain('nomeiam')
    expect(semComentarios('const url = "https://x"')).toContain('https://x')
  })

  it('acha o estado que nasce fechado mesmo com tipo explícito', () => {
    expect(estadosQueNascemFalse('const [a, setA] = useState<boolean>(false)')).toEqual(['a'])
  })
})
