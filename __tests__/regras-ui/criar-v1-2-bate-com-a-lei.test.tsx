/**
 * ⛔⛔⛔ R161 — CRIAR CONTA v1.2 "A PORTA RÁPIDA" BATE COM A LEI (`docs/criar-referencia-v1-2.html`, aprovada 10/12 23:35).
 *
 * ARQUIVO DE REFERÊNCIA = LEI: este guard ABRE o HTML.
 *   1. a lei é a aprovada (título exato + md5) e os 13 pinos dela passam (vm);
 *   2. a PELE v1.2 por VALOR: cada token do gabarito (valor rei 28px, anel do foco, card 20px + sombra, prazo ativo,
 *      botão com brilho, ponto de cor por meio) está no bloco R161 do globals.css;
 *   3. a tela RENDERIZADA (renderToStaticMarkup — o que o dono vê, não o fonte) tem os rótulos da lei e ZERO prosa
 *      banida fora do ⓘ (as 3 do dossiê + as 4 da pele);
 *   4. ① o CONTRATO do fornecedor: a chave que a tela lê é a que a leitura devolve (o bug de 7 meses: `fornecedores`
 *      × `items`) — e a lista vem dos ATIVOS sem paginar;
 *   5. ⑦ erro com NOME de campo; ⑧ criar-e-lançar-outra limpa e mantém a empresa; ⑫ o prazo calcula;
 *   6. R95 — os mantidos do rodapé do gabarito atravessam (uso lido SEM comentário, nunca menção).
 */
import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import vm from 'node:vm'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  vencimentoPeloPrazo, estadoInicial, limparParaOutra, faltasDoServidor, faltasLocais, montarCorpo, NOMES_DOS_CAMPOS,
} from '@/lib/contas-pagar/porta-form'
import { blocosDaNota } from '@/components/contas-pagar/lei/ListaDaLei'
import { linhaDaLei, type LinhaFonte } from '@/lib/contas-pagar/lista-da-lei'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push() {}, replace() {}, refresh() {} }),
  useSearchParams: () => new URLSearchParams('empresaId=cmq17yapb00gnrndlh33sctbo'),
}))

const RAIZ = join(__dirname, '..', '..')
const LEI = readFileSync(join(RAIZ, 'docs/criar-referencia-v1-2.html'), 'utf8')
const STYLE = LEI.slice(LEI.indexOf('<style>'), LEI.indexOf('</style>'))
const CORPO = LEI.slice(LEI.indexOf('<body>'), LEI.lastIndexOf('<script>'))
const PINOS = [...LEI.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).at(-1)!
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
const ler = (p: string) => semComentario(readFileSync(join(RAIZ, p), 'utf8'))
const GLOBALS = readFileSync(join(RAIZ, 'app/globals.css'), 'utf8')
const BLOCO_R161 = GLOBALS.slice(GLOBALS.indexOf('R161 — CRIAR CONTA v1.2'))
const compacto = (s: string) => s.replace(/\s+/g, '')
const PAGINA = 'app/(dashboard)/contas-a-pagar/nova/page.tsx'

/** o valor de uma declaração do gabarito: regra(`.in.hero`) → `font-size` */
function doGabarito(seletor: string, prop: string): string {
  const i = STYLE.indexOf(`${seletor}{`)
  expect(i, `o gabarito tem ${seletor}`).toBeGreaterThan(-1)
  const corpo = STYLE.slice(i + seletor.length + 1, STYLE.indexOf('}', i))
  const m = corpo.match(new RegExp(`(?:^|;)${prop}:([^;]+)`))
  expect(m, `${seletor} tem ${prop}`).toBeTruthy()
  return m![1]!.trim()
}

async function renderizar(): Promise<string> {
  const { default: Pagina } = await import('@/app/(dashboard)/contas-a-pagar/nova/page')
  return renderToStaticMarkup(<Pagina />)
}
/** o texto que o dono vê, SEM o conteúdo dos ⓘ (o ⓘ é o lugar da explicação) */
const foraDoInfo = (html: string) => html.replace(/<span class="cc-inf"[^>]*>ⓘ<\/span>/g, '')
const texto = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ')

describe('⛔ 1 — a lei é a APROVADA e os pinos passam', () => {
  it('título exato · md5 · PINOS OK — 13/13', () => {
    expect(LEI).toContain('<title>CRIAR CONTA (a porta rápida) — referência v1.2 APROVADA</title>')
    expect(createHash('md5').update(LEI).digest('hex')).toBe('1b97923f94c365b4047209a192f35717')
    const saida: string[] = []
    vm.runInNewContext(PINOS, { console: { log: (x: unknown) => saida.push(String(x)) } })
    expect(saida.at(-1)).toBe('PINOS OK — 13/13')
  })
})

describe('⛔ 2 — PELE v1.2 por VALOR (gabarito → globals.css § R161)', () => {
  it.each([
    ['.in.hero', 'font-size'], ['.in.hero', 'letter-spacing'], ['.in', 'border-radius'], ['.in', 'padding'],
    ['.card', 'border-radius'], ['.card', 'padding'], ['.pm', 'padding'], ['.pz', 'padding'], ['.btn', 'padding'],
  ])('%s { %s } do gabarito está na pele', (sel, prop) => {
    expect(compacto(BLOCO_R161)).toContain(compacto(`${prop}: ${doGabarito(sel, prop)}`))
  })
  it.each([
    ['.in.foco', 'border-color'], ['.in.foco', 'box-shadow'], ['.in.hero', 'border-color'], ['.in.hero', 'background'],
    ['.card', 'box-shadow'], ['.pz.on', 'background'], ['.pz.on', 'box-shadow'], ['.btn.pri', 'background'], ['.btn.pri', 'box-shadow'],
    ['.japag', 'background'], ['.parecida', 'background'], ['.nota', 'background'],
    ['.pm .db', 'background'], ['.pm .dp', 'background'], ['.pm .dd', 'background'], ['.pm .dc', 'background'],
  ])('o VALOR de %s { %s } é um token da pele', (sel, prop) => {
    expect(compacto(BLOCO_R161)).toContain(compacto(doGabarito(sel, prop)))
  })
  it('meio ativo = fundo CHEIO da cor do meio; 1 coluna no celular; movimento só com prefers-reduced-motion', () => {
    for (const [m, cor] of [['boleto', '#1D4ED8'], ['pix', '#0F766E'], ['dinheiro', '#0E9F6E'], ['cartao', '#6D28D9']]) {
      expect(compacto(BLOCO_R161)).toContain(compacto(`.cc-pm.cc-on.cc-m-${m} { background: ${cor}`))
    }
    expect(BLOCO_R161).toMatch(/@media \(max-width: 760px\)[\s\S]*?\.cc-fgrid[\s\S]*?grid-template-columns: 1fr \}/)
    expect(BLOCO_R161).toContain('@media (prefers-reduced-motion: no-preference)')
  })
})

describe('⛔ 3 — a tela RENDERIZADA fala a lei e não tem prosa', () => {
  it('os rótulos do gabarito aparecem na tela', async () => {
    const t = texto(await renderizar())
    for (const r of [
      'Nova conta a pagar', 'arrasta a nota aqui · ou buscar no computador', 'fica grudada na conta', 'PDF · JPG · PNG',
      'Descrição', 'Valor (R$)', 'Data da nota', 'Prazo → vencimento', 'à vista', '28dd', '30dd', 'outra data',
      'Fornecedor · vínculo', 'Categoria · vínculo', 'Nº da nota', 'Como vamos pagar', 'boleto', 'pix', 'dinheiro', 'cartão',
      'Conta de saída prevista', 'decidir depois ⌄', 'Observações · máx. 1000', 'DIVIDIR EM LINHAS DE CATEGORIA', '+ linha',
      'JÁ PAGUEI ESTA CONTA', 'repete todo mês', 'parcelada em N×', 'criar e lançar outra', '⌘⏎', 'criar e ir pra mesa', 'cancelar', '← voltar',
    ]) expect(t, r).toContain(r)
    const html = await renderizar()
    expect(html).toContain('placeholder="ex: 48213"')
    // e cada rótulo do gabarito que a tela usa existe NO gabarito (a tela não inventa vocabulário)
    for (const r of ['arrasta a nota aqui · ou buscar no computador', 'DIVIDIR EM LINHAS DE CATEGORIA', 'JÁ PAGUEI ESTA CONTA', 'criar e lançar outra', 'criar e ir pra mesa', 'decidir depois ⌄', 'é outra (parcela) ✓', 'abrir a existente →', 'dinheiro ✓ · automático do cofre', 'Σ das linhas = valor · ao centavo ✓', '1 clique · história real', 'DO COSTUME · 1 CLIQUE PREENCHE']) {
      expect(CORPO, r).toContain(r)
      expect(ler(PAGINA), r).toContain(r)
    }
  })

  it('ZERO prosa banida fora do ⓘ (as 3 do dossiê + as 4 da pele), nem em placeholder', async () => {
    const html = foraDoInfo(await renderizar())
    const ctx: Record<string, unknown> = { console: { log() {} } }
    vm.createContext(ctx); vm.runInContext(PINOS, ctx)
    const banidas = [...vm.runInContext('R161.prosaBanida', ctx) as string[], ...vm.runInContext('PELE12.prosaCacada', ctx) as string[]]
    expect(banidas).toHaveLength(7)
    const alvo = html.toLowerCase()
    for (const b of banidas) {
      const frase = b.replace(/\s*\(placeholder\)$/, '').toLowerCase()
      expect(alvo, b).not.toContain(frase)
    }
    expect(alvo).not.toMatch(/placeholder="[^"]*opcional/)
    // o ⓘ existe (a explicação mora nele) — remover tudo não é a cura
    expect((await renderizar()).match(/class="cc-inf"/g)?.length ?? 0).toBeGreaterThanOrEqual(4)
  })
})

describe('⛔ 4 — ① o CONTRATO do fornecedor (o bug de 7 meses não volta)', () => {
  it('a tela lê `itens`/`total` da leitura `parte=fornecedores`, e a leitura devolve exatamente essas chaves (dos ATIVOS, sem paginar)', () => {
    const pag = ler(PAGINA)
    const i = pag.indexOf('parte=fornecedores')
    const trecho = pag.slice(i, pag.indexOf('.catch', i))
    expect(trecho).toContain('d?.itens')
    expect(trecho).toContain('setFornecedores(d.itens)')
    expect(trecho).toContain('setTotalFornecedores(d.total)')
    expect(pag).not.toMatch(/data\?\.fornecedores/)
    const lib = ler('lib/contas-pagar/porta-leituras.ts')
    const corpo = lib.slice(lib.indexOf('export async function fornecedoresAtivos'), lib.indexOf('export interface AtalhoDoCostume'))
    expect(corpo).toContain('where: { companyId, isActive: true }')
    expect(corpo).not.toMatch(/\btake:|\bskip:/)
    expect(corpo).toMatch(/return \{ itens: .*, total: rs\.length \}/)
    expect(ler('app/api/empresas/[id]/contas-pagar/porta/route.ts')).toContain("if (parte === 'fornecedores') return NextResponse.json(await fornecedoresAtivos(prisma, companyId))")
  })
})

describe('⛔ 5 — ⑦ ⑧ ⑫ as peças puras da tela', () => {
  it('⑫ 10/12/2026 + 28dd = 07/01/2027 · à vista = a data · 30dd vira o ano', () => {
    expect(vencimentoPeloPrazo('2026-12-10', 28)).toBe('2027-01-07')
    expect(vencimentoPeloPrazo('2026-12-10', 0)).toBe('2026-12-10')
    expect(vencimentoPeloPrazo('2026-12-10', 30)).toBe('2027-01-09')
  })
  it('⑦ o erro do servidor vira NOME de campo (nunca "Dados inválidos" seco); a falta local também', () => {
    expect(faltasDoServidor({ dueDate: 'Required', categoriaOuFornecedor: 'x' }, 'Dados inválidos')).toEqual(['vencimento', 'categoria OU fornecedor'])
    expect(faltasDoServidor({}, 'O caixa não tem esse dinheiro')).toEqual(['O caixa não tem esse dinheiro'])
    const e = estadoInicial('emp', '2026-12-10')
    // ⭐⭐ R177 (lei `docs/mesa-emenda-referencia-v4.html`) — a categoria NASCE NA ORIGEM: "categoria OU fornecedor" morreu;
    // fornecedor sem regra não basta, a regra que preenche basta (o servidor grava com rastro)
    expect(faltasLocais(e)).toEqual(['descrição', 'valor', 'vencimento', 'categoria'])
    expect(faltasLocais({ ...e, descricao: 'x', valor: '1', vencimento: '2026-12-10', supplierId: 's' })).toEqual(['categoria'])
    expect(faltasLocais({ ...e, descricao: 'x', valor: '1', vencimento: '2026-12-10', supplierId: 's' }, { regraPreencheCategoria: true })).toEqual([])
    expect(faltasLocais({ ...e, jaPaguei: true, descricao: 'x', valor: '1', vencimento: '2026-12-10', categoryId: 'c' })).toEqual(['conta de saída'])
    for (const k of ['description', 'amount', 'dueDate', 'categoriaOuFornecedor', 'linhas', 'jaPaguei', 'anexo']) expect(NOMES_DOS_CAMPOS[k], k).toBeTruthy()
  })
  it('⑧ criar e lançar outra: tudo limpo, SÓ a empresa fica', () => {
    const cheio = { ...estadoInicial('emp-1', '2026-12-10'), descricao: 'frete', valor: '80', supplierId: 's', categoryId: 'c', numeroNota: '1', jaPaguei: true, contaDeSaidaId: 'b', modo: 'rateio' as const }
    expect(limparParaOutra(cheio, '2026-12-11')).toEqual(estadoInicial('emp-1', '2026-12-11'))
  })
  it('o corpo: a prevista NÃO vai quando já pagou; rateio leva as linhas e nenhuma categoria de topo', () => {
    const e = { ...estadoInicial('emp', '2026-12-10'), descricao: ' BOX ', valor: '5.975,71', vencimento: '2027-01-07', categoryId: 'c0', contaPrevistaId: 'p', jaPaguei: true, contaDeSaidaId: 'cofre', pagaEm: '2026-12-10' }
    const b = montarCorpo(e)
    expect([b.description, b.amount, b.contaPrevistaId, b.jaPaguei]).toEqual(['BOX', 5975.71, null, { paymentDate: '2026-12-10', bankAccountId: 'cofre' }])
    const r = montarCorpo({ ...e, jaPaguei: false, modo: 'rateio', linhas: [{ categoryId: 'a', descricao: '', valor: '3.000,00' }, { categoryId: 'b', descricao: 'x', valor: '2.975,71' }] })
    expect(r.categoryId).toBeNull()
    expect(r.modo).toEqual({ tipo: 'rateio', linhas: [{ categoryId: 'a', descricao: null, valor: 3000 }, { categoryId: 'b', descricao: 'x', valor: 2975.71 }] })
  })
})

describe('⛔ 5b — a MESA: irmãs agrupadas, nota, parcela, prevista', () => {
  const row = (id: string, g: string | null, extra: Partial<LinhaFonte> = {}) => ({ id, grupoDaNota: g, description: 'BOX', amount: 1, dueDate: '2027-01-14T00:00:00.000Z', paymentDate: null, status: 'PENDING', category: null, supplier: null, employee: null, bankAccount: null, ...extra })
  it('⑬ as irmãs viram UM bloco na posição da 1ª; irmã sozinha no lote é linha comum', () => {
    const b = blocosDaNota([row('a', null), row('b', 'n1'), row('c', null), row('d', 'n1'), row('e', 'n2')])
    expect(b.map((x) => x.irmas.map((i) => i.id).join('+'))).toEqual(['a', 'b+d', 'c', 'e'])
  })
  it('⑥ ⑪ ⑤ ④ chips de nota (📎 abre) e parcela; a PREVISTA na coluna da conta de saída da ABERTA (sem ✓, sem "⚠ sem banco")', () => {
    const l = linhaDaLei(row('x', null, { numeroNota: '48213', notaAnexo: { href: '/api/contas-a-pagar/x/anexo/a' }, installmentNumber: 2, installmentTotal: 3, contaPrevista: { id: 'p', name: 'stone' } }) as LinhaFonte, new Date('2026-12-10T15:00:00Z'))
    expect(l.chips.filter((c) => c.tipo === 'NOTA' || c.tipo === 'PARCELA')).toEqual([
      { tipo: 'NOTA', texto: '📎 nº 48213', href: '/api/contas-a-pagar/x/anexo/a' }, { tipo: 'PARCELA', texto: '2/3' },
    ])
    expect([l.contaDeSaida, l.avisosSemBanco]).toEqual([{ tipo: 'prevista', nome: 'stone' }, 0])
    const paga = linhaDaLei(row('y', null, { paymentDate: '2026-12-10T00:00:00.000Z', status: 'RECONCILED', contaPrevista: { id: 'p', name: 'stone' } }) as LinhaFonte, new Date('2026-12-10T15:00:00Z'))
    expect(paga.contaDeSaida).toEqual({ tipo: 'sem-banco' })
  })
})

describe('⛔ 6 — R95: os MANTIDOS do rodapé do gabarito atravessam', () => {
  it('o rodapé da lei lista os 8 e cada um tem USO no código (lido sem comentário)', () => {
    const mantidos = [...CORPO.slice(CORPO.indexOf('MANTIDOS (R95)')).matchAll(/<span class="mi[^"]*">([^<]+)<\/span>/g)].map((m) => m[1])
    expect(mantidos).toHaveLength(8)
    const pag = ler(PAGINA)
    const create = ler('lib/contas-ap-ar/create.ts')
    const rota = ler('app/api/contas-a-pagar/route.ts')
    // empresa * quando > 1
    expect(pag).toContain('{empresas.length > 1 && (')
    expect(pag).toContain('empresa * ⌄')
    // validações do servidor (Zod no POST + travas do create)
    expect(rota).toContain('contaAPagarCreateSchema.parse(body)')
    // ⭐ R177 — PAYABLE comum: a CATEGORIA (depois da regra) é a trava; o vínculo só vale pras exceções TIPADAS
    expect(create).toContain('if ((!ehPagar || input.semCategoriaPorLei) && !temVinculo(input))')
    expect(create).toContain('exigirCategoriaNaOrigem({ categoryId: categoriaEfetiva.categoryId, descricao: input.description, semCategoriaPorLei: input.semCategoriaPorLei })')
    // categoria cria inline · só EXPENSE
    expect(pag).toContain('onCreate={criarCategoria}')
    expect(pag).toContain("createCategoryForPJ(empresaId, name, 'EXPENSE')")
    expect(pag).toContain("data.categorias.filter((c: Category) => c.type === 'EXPENSE')")
    // auditoria CREATE (dentro da transação da criação)
    expect(create).toMatch(/await logAudit\(ctx, \{\s*action: 'CREATE',\s*entityType: ehPagar \? 'AccountPayable' : 'AccountReceivable'/)
    // toast com a criada
    expect(pag).toContain("toast({ title: 'Conta a pagar criada', description: resumo })")
    // trava CURADA: categoria OU fornecedor (o banco saiu) — hoje só pras exceções tipadas do R177 · a prevista GRAVA
    expect(create).toContain("if (input.lifecycle === 'PAYABLE') return !!input.categoryId || !!input.supplierId")
    expect(create).toContain('contaPrevistaId: ehPagar ? input.contaPrevistaId ?? null : null')
  })
})
