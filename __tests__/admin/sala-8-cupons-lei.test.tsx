// ⭐⭐ SALA 8 — CUPONS contra a lei v3 (Sprint Admin v3, 08/12/2026; docs/admin-referencia.html R141).
// P-1 o checklist R95 da tela velha, item a item, LIDO DA LEI (TELA_VELHA_CUPONS: lista 5 · criar 8 · ações 3 ·
// detalhe 2) + o que ela não tinha (duração · plano · editar · expirado calculado · confirmação inline), cada item
// conferido no HTML RENDERIZADO da sala, no estado em que aparece.
// P-8 os links: o menu das salas abre a Sala 8; o atalho do Catálogo morreu; nenhuma entrada aponta pra rota velha
// (que segue viva até o mini de quinta).
import { describe, expect, test, vi } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { destinoDaRotaMorta } from '@/lib/admin/rotas-mortas'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh() {}, push() {} }) }))
import { SalaCupons, type EstadoInicial } from '@/app/admin/sala-de-cupons/sala-cupons'
import { Cockpit } from '@/app/admin/_salas/ui'
import type { SalaDeCupons, CupomNaSala } from '@/lib/coupons/sala'

const R = process.cwd()
const LEI = readFileSync(join(R, 'docs/admin-referencia.html'), 'utf8')
const lista = (nome: string, campo: string): string[] => {
  const bloco = LEI.split('<script>').pop()!.match(new RegExp(`const ${nome} = \\{([\\s\\S]*?)\\};`))![1]
  return JSON.parse(bloco.match(new RegExp(`${campo}:(\\[[^\\]]*\\])`))![1].replace(/'/g, '"'))
}
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
const texto = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ')

const cupom = (o: Partial<CupomNaSala>): CupomNaSala => ({
  id: 'c1', code: 'FUNDADOR100', description: '100% off vitalício para os 100 primeiros fundadores do CAIXAOS', type: 'PERCENTAGE',
  valor: '100%', value: 100, freeMonths: null, duracao: 'PRA_SEMPRE', duracaoMeses: null, rotuloDuracao: 'pra sempre',
  planoCodigo: null, plano: 'todos', uso: '0/100', currentUses: 0, maxUses: 100, maxUsesPerUser: 1, validUntil: null,
  validFrom: '2026-05-19T00:00:00.000Z', status: 'ACTIVE', statusGravado: 'ACTIVE', criadoEm: '2026-05-19T00:00:00.000Z', resgates: [], efeitos: [], ...o,
})
const SALA: SalaDeCupons = {
  cupons: [
    cupom({}),
    cupom({
      id: 'c2', code: 'NURA100', description: null, uso: '1/∞', currentUses: 1, maxUses: null, validUntil: '2027-05-01T02:59:59.000Z',
      resgates: [{ quando: '20/05/26 18:22', email: 'n***@gmail.com', snapshot: 'NURA100 · 100%', ip: '189.···', usuarioSumiu: false }],
      efeitos: [{ assinatura: 'GRANTED · sem desconto do cupom', origemOk: false, fatura: null }],
    }),
    cupom({ id: 'c3', code: 'VELHO10', status: 'EXPIRED', statusGravado: 'ACTIVE', validUntil: '2026-01-01T02:59:59.000Z' }),
  ],
  porStatus: { TODOS: 3, ACTIVE: 2, PAUSED: 0, EXPIRED: 1, EXHAUSTED: 0, DEACTIVATED: 0 },
  porTipo: { TODOS: 3, PERCENTAGE: 3, FIXED_AMOUNT: 0, FREE_MONTHS: 0 },
  planos: [{ codigo: 'inicio', nome: 'Início' }, { codigo: 'controle', nome: 'Controle' }],
}
const render = (inicial: EstadoInicial = {}) => renderToStaticMarkup(<SalaCupons sala={SALA} inicial={inicial} />)

describe('a lei v3', () => {
  test('TELA_VELHA_CUPONS da lei tem lista 5 · criar 8 · ações 3 · detalhe 2 · não tinha 4', () => {
    expect([lista('TELA_VELHA_CUPONS', 'lista').length, lista('TELA_VELHA_CUPONS', 'criar').length, lista('TELA_VELHA_CUPONS', 'acoes').length, lista('TELA_VELHA_CUPONS', 'detalhe').length, lista('TELA_VELHA_CUPONS', 'naoTinha').length]).toEqual([5, 8, 3, 2, 4])
  })
})

describe('P-1 · R95: tudo da tela velha atravessa (item a item, no HTML renderizado)', () => {
  const fechada = render()
  const criando = render({ criando: true })
  const detalhe = render({ aberto: 'c2' })
  const editando = render({ aberto: 'c1', editando: 'c1' })
  const confirmando = render({ aberto: 'c1', confirmando: 'c1' })
  const CHECK: Record<string, () => boolean> = {
    // lista (5)
    'busca por código': () => /aria-label="buscar código"/.test(fechada),
    'filtro de status': () => ['todos · 3', 'ativos · 2', 'pausados · 0', 'expirados · 1', 'esgotados · 0', 'desativados · 0'].every((x) => texto(fechada).includes(x)),
    'filtro de tipo': () => ['% · 3', 'R$ fixo · 0', 'meses grátis · 0'].every((x) => texto(fechada).includes(x)),
    contador: () => texto(fechada).includes('todos · 3'),
    'colunas Código·Descrição·Tipo·Valor·Uso·Validade·Status': () => ['CÓDIGO', 'DESCRIÇÃO', 'TIPO · VALOR', 'USO', 'VALIDADE', 'STATUS'].every((x) => fechada.includes(`<span>${x}</span>`)),
    // criar (8)
    'código imutável 4–20 maiúsculas': () => /id="c-code"[^>]*maxLength="20"/.test(criando) && texto(criando).includes('Imutável depois de criar'),
    'descrição 500': () => /id="c-desc"[^>]*maxLength="500"/.test(criando),
    'tipos % · R$ fixo · meses grátis': () => ['TIPO', '%', 'R$ fixo', 'meses grátis'].every((x) => texto(criando).includes(x)),
    'valor/meses': () => /id="c-valor"/.test(criando) && texto(criando).includes('VALOR (%)'),
    'válido até (vazio = sem prazo)': () => /id="c-ate"[^>]*type="date"/.test(criando) && texto(criando).includes('Vazio = sem prazo'),
    'limite total': () => /id="c-lim"/.test(criando) && texto(criando).includes('LIMITE'),
    'por usuário (padrão 1)': () => /id="c-pu"[^>]*value="1"/.test(criando),
    prévia: () => /data-testid="cupom-previa"[^>]*>CÓDIGO → 0% pra sempre · todos os planos · sem prazo</.test(criando),
    // ações (3)
    pausar: () => texto(fechada).includes('pausar'),
    reativar: () => render({}).length > 0 && texto(renderToStaticMarkup(<SalaCupons sala={{ ...SALA, cupons: [cupom({ status: 'PAUSED', statusGravado: 'PAUSED' })] }} />)).includes('reativar'),
    'desativar lógico (resgates preservados)': () => texto(confirmando).includes('desativar? resgates ficam') && texto(confirmando).includes('sim, desativar'),
    // detalhe (2)
    cartões: () => ['100%', 'pra sempre', 'todos', '1/∞', '30/04/27', 'ATIVO'].every((x) => texto(detalhe).includes(x)),
    'resgates últimos 50 com snapshot e IP': () => texto(detalhe).includes('RESGATES · 1') && texto(detalhe).includes('n***@gmail.com · NURA100 · 100% · IP 189.···'),
  }
  test('cada item da lei tem checagem, e toda checagem passa', () => {
    const daLei = [...lista('TELA_VELHA_CUPONS', 'lista'), ...lista('TELA_VELHA_CUPONS', 'criar'), ...lista('TELA_VELHA_CUPONS', 'acoes'), ...lista('TELA_VELHA_CUPONS', 'detalhe')]
    expect(daLei.length).toBe(18)
    expect(Object.keys(CHECK).sort()).toEqual([...daLei].sort())
    const falhas = daLei.filter((k) => !CHECK[k]())
    expect(falhas).toEqual([])
  })

  const NOVOS: Record<string, () => boolean> = {
    'editar (PATCH sem botão)': () => texto(fechada).includes('editar ⌄') && /data-testid="cupom-editar"/.test(editando) && texto(editando).includes('salvar'),
    'duração do desconto': () => texto(criando).includes('DURAÇÃO DO DESCONTO') && ['1º ciclo', 'N meses', 'pra sempre'].every((x) => texto(criando).includes(x)) && fechada.includes('<span>DURAÇÃO</span>'),
    'vínculo com plano': () => /id="c-plano"/.test(criando) && criando.includes('<option value="controle">Controle</option>') && fechada.includes('<span>PLANO</span>'),
    'EXPIRED calculado (filtro furado)': () => /data-testid="cupom-VELHO10"[\s\S]*?data-testid="cupom-status"[^>]*>EXPIRADO</.test(fechada)
      && !/data-testid="cupom-VELHO10"/.test(render({ fStatus: 'ACTIVE' })) && /data-testid="cupom-VELHO10"/.test(render({ fStatus: 'EXPIRED' })),
  }
  test('o que a velha NÃO tinha nasce (lido da lei: naoTinha)', () => {
    expect(Object.keys(NOVOS).sort()).toEqual(lista('TELA_VELHA_CUPONS', 'naoTinha').sort())
    expect(Object.entries(NOVOS).filter(([, f]) => !f()).map(([k]) => k)).toEqual([])
  })
  test('confirmação INLINE: o confirm() nativo não existe na sala (uso, código sem comentário)', () => {
    const fonte = semComentario(readFileSync(join(R, 'app/admin/sala-de-cupons/sala-cupons.tsx'), 'utf8'))
    expect(fonte).not.toMatch(/\b(window\.)?confirm\s*\(/)
    expect(/data-testid="confirmar-desativar"/.test(confirmando)).toBe(true)
    expect(/data-testid="confirmar-desativar"/.test(detalhe)).toBe(false) // só aparece depois do 1º clique
  })
})

describe('P-8 · os links: as entradas do velho fecham', () => {
  test('o menu das salas: "Cupons" abre a Sala 8', () => {
    const html = renderToStaticMarkup(<Cockpit ativa="Cupons" dono="dono">{null}</Cockpit>)
    expect(html).toMatch(/<a[^>]*href="\/admin\/sala-de-cupons"[^>]*>Cupons<\/a>/)
    expect(html).not.toMatch(/href="\/admin\/cupons"/)
  })
  test('nenhuma entrada (fora da própria rota velha) aponta pra /admin/cupons — o atalho do Catálogo morreu', () => {
    const arquivos = [
      'app/admin/catalogo/page.tsx', 'app/admin/_salas/ui.tsx', 'app/admin/components/admin-sidebar.tsx', 'app/admin/visao/page.tsx',
      'app/admin/empresas/page.tsx', 'app/admin/empresas/lista.tsx', 'app/admin/empresas/[id]/ficha-cliente.tsx', 'app/admin/cobranca/page.tsx',
      'app/admin/cobranca/central.tsx', 'app/admin/sala-de-cupons/sala-cupons.tsx', 'app/admin/clientes/page.tsx',
      'app/admin/clientes/[userId]/page.tsx',
    ]
    const comLink = arquivos.filter((f) => /['"`]\/admin\/cupons(['"`/?#])/.test(semComentario(readFileSync(join(R, f), 'utf8'))))
    expect(comLink).toEqual([])
    expect(semComentario(readFileSync(join(R, 'app/admin/catalogo/page.tsx'), 'utf8'))).not.toMatch(/Cupons do Gerenciador/)
  })
  // mini 08/12 (dono dispensou o prazo de quinta): a tela velha MORREU — o pino agora cobra a morte + o destino
  test('a rota velha morreu (git rm) e o endereço dela cai na Sala 8', () => {
    expect(existsSync(join(R, 'app/admin/cupons'))).toBe(false)
    expect(existsSync(join(R, 'app/api/admin/coupons'))).toBe(false)
    for (const p of ['/admin/cupons', '/admin/cupons/novo', '/admin/cupons/cmpd1m77m00004wq4q28vx0pp']) {
      expect(destinoDaRotaMorta(p)).toBe('/admin/sala-de-cupons')
    }
  })
})
