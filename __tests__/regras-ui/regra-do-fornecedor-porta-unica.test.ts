/**
 * ⛔⛔ R157③ — A REGRA POR FORNECEDOR É PORTA ÚNICA DE CRIAÇÃO (10/12/2026).
 *
 * "Lembrar para as próximas" só vale se TODA conta a pagar que nasce com fornecedor e sem categoria passa por
 * `categoriaPelaRegra`. *"N caminhos, 1 esquecido"* — o guard:
 *   1. VARRE lib/ e app/: todo arquivo que cria Transaction e fala em PAYABLE tem que estar DECLARADO aqui
 *      (um criador novo, sem declaração, fica vermelho);
 *   2. cada criador COM fornecedor USA `await categoriaPelaRegra(` — lido SEM comentário (menção ≠ uso).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const RAIZ = join(__dirname, '..', '..')
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([^:])\/\/.*$/gm, '$1')
const ler = (p: string) => semComentario(readFileSync(join(RAIZ, p), 'utf8'))

/** os criadores de conta a pagar COM fornecedor possível — todos chamam a regra */
const USAM_A_REGRA = [
  'lib/contas-ap-ar/create.ts', // nova avulsa · ponte do estoque (NF e entrada manual) · restaurar da lixeira
  'lib/recurrence/generator.ts',
  'app/api/contas-a-pagar/[id]/duplicar/route.ts',
  'app/api/empresas/[id]/contas-pagar/import/[batchId]/confirm/route.ts',
  'app/api/empresas/[id]/contas-pagar/import/[batchId]/resolve-row/route.ts',
]
/** os que criam transaction e citam PAYABLE, mas NÃO nascem conta a pagar com fornecedor — com o porquê */
const ISENTOS: Record<string, string> = {
  'lib/contas-pagar/folha.ts': 'folha: funcionário (employeeId), nunca fornecedor; categoria obrigatória',
  'lib/reconciliation/import-orchestrator.ts': 'extrato: nasce EFFECTED',
  'app/api/contas-bancarias/[id]/importar-ofx/route.ts': 'extrato: nasce EFFECTED',
}

function varrer(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(join(RAIZ, dir))) {
    if (n === 'node_modules' || n === '__tests__' || n.startsWith('.')) continue
    const p = join(dir, n)
    const st = statSync(join(RAIZ, p))
    if (st.isDirectory()) varrer(p, out)
    else if (/\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n)) out.push(relative(RAIZ, join(RAIZ, p)))
  }
  return out
}

describe('⛔⛔ R157③ — toda criação de conta a pagar passa pela regra por fornecedor', () => {
  it('nenhum criador de Transaction que fala em PAYABLE fica sem declaração', () => {
    const criadores = [...varrer('lib'), ...varrer('app')].filter((p) => {
      const s = ler(p)
      return /\.transaction\.(create|createMany|upsert)\(/.test(s) && /PAYABLE/.test(s)
    })
    const naoDeclarados = criadores.filter((p) => !USAM_A_REGRA.includes(p) && !(p in ISENTOS))
    expect(naoDeclarados).toEqual([])
    // a lista não tem linha morta
    for (const p of [...USAM_A_REGRA, ...Object.keys(ISENTOS)]) expect(criadores, p).toContain(p)
  })

  it('cada criador com fornecedor USA `await categoriaPelaRegra(` (sem comentário)', () => {
    for (const p of USAM_A_REGRA) expect(ler(p), p).toMatch(/await categoriaPelaRegra\(/)
  })

  it('a regra só nasce pelo GESTO: `regraDoFornecedor.create` mora SÓ em `lembrarRegra`', () => {
    const quemCria = [...varrer('lib'), ...varrer('app')].filter((p) => /regraDoFornecedor\.create\(/.test(ler(p)))
    expect(quemCria).toEqual(['lib/contas-pagar/regra-do-fornecedor.ts'])
    const lib = ler('lib/contas-pagar/regra-do-fornecedor.ts')
    const corpo = lib.slice(lib.indexOf('export async function lembrarRegra'), lib.indexOf('export async function desfazerRegra'))
    expect(corpo).toMatch(/regraDoFornecedor\.create\(/)
    expect(lib.replace(corpo, '')).not.toMatch(/regraDoFornecedor\.create\(/)
  })
})

describe('⛔⛔ R159 — o MEIO pela mesma porta (lei docs/cap-referencia-v1-7.html)', () => {
  it('cada criador com fornecedor USA `await meioPelaRegra(` (o meio da regra + o rastro), e a folha leva o meio do lote', () => {
    for (const p of USAM_A_REGRA) expect(ler(p), p).toMatch(/meioPelaRegra\(/)
    expect(ler('lib/contas-pagar/folha.ts')).toContain('meioPlanejado: ehMeio(input.meio) ? input.meio : null')
  })

  it('quem ESCREVE `meioPlanejado` é só: os criadores (nascimento), a folha, e o GESTO (`dar-meio.ts`) — nenhum backfill', () => {
    const ESCREVEM = new Set([...USAM_A_REGRA, 'lib/contas-pagar/folha.ts', 'lib/contas-pagar/dar-meio.ts', 'lib/contas-pagar/meio.ts'])
    const LEEM: Record<string, string> = {
      'lib/contas-pagar/regra-do-fornecedor.ts': 'leitura: varrer, sugestão, outras sem meio',
      'lib/contas-pagar/lista-da-lei.ts': 'leitura: o tipo da linha',
      'lib/contas-pagar/como-vamos-pagar.ts': 'leitura: a faixa',
      'lib/validations/contas-ap-ar.ts': 'o schema do POST da avulsa (vai pela porta do create)',
      'app/(dashboard)/contas-a-pagar/nova/page.tsx': 'corpo do POST (vai pela porta do create)',
      'lib/contas-pagar/porta-rapida.ts': 'R161: repassa o meio DECLARADO ao `criarContaEm` (nascimento pela porta do create)',
      'lib/contas-pagar/porta-leituras.ts': 'R161 ②: leitura (o meio mais usado do favorecido vira SUGESTÃO; nada grava)',
      'app/api/contas-a-pagar/route.ts': 'R161: o corpo do POST vai pela porta rápida → create',
      'lib/contas-pagar/porta-form.ts': 'R161: monta o corpo do POST da avulsa (vai pela porta do create)',
      'app/(dashboard)/empresas/[id]/contas-pagar/import/import-excel-client.tsx': 'nada (o tipo vem como meio)',
      'lib/stock/conference.ts': 'R184 (13/12): leitura (o meio da regra do fornecedor vira SUGESTÃO na porta do pagamento; nada grava)',
      'lib/stock/ponte-contas-pagar.ts': 'R184 (13/12): repassa o meio DECLARADO na nota (stock_nfe_classificacao) ao `createContaPendente` (nascimento pela porta do create)',
    }
    const citam = [...varrer('lib'), ...varrer('app'), ...varrer('components')].filter((p) => /meioPlanejado/.test(ler(p)))
    const fora = citam.filter((p) => !ESCREVEM.has(p) && !(p in LEEM))
    expect(fora).toEqual([])
    // o gesto é a ÚNICA escrita fora do nascimento: update de meio só em dar-meio
    const updates = [...varrer('lib'), ...varrer('app')].filter((p) => /\.(update|updateMany)\(\{[^)]*data: \{ meioPlanejado/.test(ler(p)))
    expect(updates).toEqual(['lib/contas-pagar/dar-meio.ts'])
  })

  it('a regra de MEIO também só nasce no gesto: `lembrarRegra` exige categoria OU meio e mescla com a viva', () => {
    const lib = ler('lib/contas-pagar/regra-do-fornecedor.ts')
    expect(lib).toContain("if (!input.categoryId && !input.meio) throw new RegraError")
    expect(lib).toContain('const meio = input.meio ?? (ehMeio(viva?.meio) ? viva.meio : null)')
  })
})
