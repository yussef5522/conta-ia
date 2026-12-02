// ⛔⛔⛔ ROTA MORTA NÃO VOLTA PRO MENU (faxina de 15/09/2026)
//
// **A régua do dono:** *"o que era DA TELA morre; o que é DO DOMÍNIO fica. E rota morta
// que renasce em menu = vermelho."*
//
// ⛔ **O DEFEITO QUE ISTO FECHA:** a tela dos Pendentes morreu em 15/09 (virou a CAIXA DE
// ENTRADA), o `pendentes-client.tsx` foi deletado — **e o item de menu continuou lá, com
// badge âmbar**, apontando pra uma rota que só redireciona. Menu que leva a uma tela que
// não existe mais é a "porta sem maçaneta" ao contrário: a maçaneta sem a porta.
//
// ⭐ **E O GUARD PROVA OS DOIS LADOS** (a disciplina da mudança de casa, 10/09): o item
// **não pode voltar**, e o **redirect tem que continuar vivo** — link velho em e-mail ou
// no histórico do navegador não pode virar 404.

import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const raiz = process.cwd()
const SIDEBARS = [
  'components/sidebar/global-sidebar.tsx',
  'components/layout/dashboard-shell.tsx',
]

/**
 * ⭐ AS ROTAS APOSENTADAS — quem morrer daqui pra frente entra nesta lista.
 * `redirect` = a rota fica viva só como cortesia; nenhum menu pode apontar pra ela.
 */
const ROTAS_APOSENTADAS = [
  { href: '/pendentes', rotulo: 'Pendentes', virou: 'a CAIXA DE ENTRADA (/conciliacao)', redirect: 'app/(dashboard)/pendentes/page.tsx' },
] as const

/**
 * ⭐ o detector: procura o `href` num `SidebarItem` — **fora de comentário**, senão ele
 * morderia a própria documentação do defeito (a lição do `card-nao-nasce-escondido`).
 */
export function semComentario(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

export function menuApontaPara(src: string, href: string): boolean {
  const limpo = semComentario(src)
  // `href={`/pendentes${qs}`}` · href="/pendentes" · href={'/pendentes'}
  return new RegExp(`href=[{"']\\s*\`?['"]?${href}(?![\\w-])`).test(limpo)
}

describe('⛔ nenhum menu aponta pra tela que morreu', () => {
  for (const r of ROTAS_APOSENTADAS) {
    it(`⭐ "${r.rotulo}" não voltou pro menu — virou ${r.virou}`, () => {
      for (const arq of SIDEBARS) {
        const caminho = join(raiz, arq)
        if (!existsSync(caminho)) continue
        const src = readFileSync(caminho, 'utf-8')
        expect(
          menuApontaPara(src, r.href),
          `${arq} voltou a oferecer "${r.rotulo}" — a tela morreu, o item não pode renascer`,
        ).toBe(false)
      }
    })

    /**
     * ⛔ A OUTRA METADE. Guard que só provasse a remoção aprovaria o dia em que alguém
     * apagasse o redirect junto — e aí todo link velho viraria 404.
     */
    it(`⭐ mas a rota ${r.href} CONTINUA viva como redirect (cortesia, não lixo)`, () => {
      const p = join(raiz, r.redirect)
      expect(existsSync(p), `o redirect de ${r.href} foi apagado — link velho virou 404`).toBe(true)
      const src = readFileSync(p, 'utf-8')
      expect(src, 'a página legada deixou de redirecionar').toMatch(/redirect\(/)
      expect(src, 'faltou dizer que é rota legada — o próximo vai achar que é lixo').toMatch(/ROTA LEGADA/i)
    })
  }
})

describe('⛔ o que morreu não deixou arquivo pra alguém remontar', () => {
  const APAGADOS = [
    'app/(dashboard)/empresas/[id]/pendentes/pendentes-client.tsx',
    'components/pendentes/VincularTransferenciaModal.tsx',
    'components/pendentes/SugestaoDeVinculoBanner.tsx',
    'lib/pendentes/row-actions.ts',
    'app/api/conciliacao/sugestoes-pendentes/route.ts',
    'app/api/transferencias/candidatas/[id]/route.ts',
  ]

  for (const f of APAGADOS) {
    it(`⭐ ${f.split('/').pop()} continua fora`, () => {
      expect(existsSync(join(raiz, f)), `${f} voltou — era tela morta`).toBe(false)
    })
  }
})

/**
 * ⚠️⚠️ AS CAPACIDADES GUARDADAS FORAM SOLTAS EM 02/12 — decisão do dono (*"vamos fazer como tu
 * recomendou"*, 02/12 14h57). De 15/09 a 02/12 este bloco exigia que elas EXISTISSEM (*"remoção
 * sem realocação é perda"*). A régua não afrouxou, mudou de lado: agora exige as DUAS metades —
 * **o arquivo fora E a função realocada** (ficha na memória, números num teste do motor vivo).
 * Apagar sem ficha seria perda; ficha sem apagar seria o arquivo morto voltando a pesar.
 */
describe('⚠️ capacidade solta só sai FICHADA — o arquivo fora, a função guardada', () => {
  const MEMORIA = 'docs/memoria/infra-deploy.md'
  const SOLTAS: { arquivo: string; ondeFicou: string; marca: RegExp }[] = [
    { arquivo: 'components/pendentes/AprenderEAplicarModal.tsx', ondeFicou: MEMORIA, marca: /#### FICHA 1 — "aplicar em N parecidas na mesa"/ },
    { arquivo: 'lib/pendentes/detect-outliers.ts', ondeFicou: MEMORIA, marca: /TED no meio de 117 PIX[\s\S]*mínimo 5 itens[\s\S]*≥ 60%/ },
    { arquivo: 'components/pendentes/VendorSuggestionBanner.tsx', ondeFicou: MEMORIA, marca: /#### FICHA 2 — "sugestão de fornecedor na mesa"/ },
    { arquivo: 'components/pendentes/AutoCategorizePreviewModal.tsx', ondeFicou: MEMORIA, marca: /AutoCategorizePreviewModal\*\* \(auto-categorizar tudo com prévia\)/ },
    { arquivo: 'components/pendentes/SourceBadge.tsx', ondeFicou: 'components/transacoes/ai-source-badge.tsx', marca: /./ },
    { arquivo: 'components/avisos/bloco-do-setor.tsx', ondeFicou: '__tests__/regras-ui/avisos-so-no-sininho.test.ts', marca: /só o sininho chama a rota de avisos/ },
    { arquivo: 'lib/vendas/resumo-periodo.ts', ondeFicou: 'lib/vendas/__tests__/agosto-real-no-v4.test.ts', marca: /toBe\(222828\.42\)/ },
  ]

  for (const c of SOLTAS) {
    it(`⭐ ${c.arquivo.split('/').pop()} saiu — e a função mora em ${c.ondeFicou.split('/').pop()}`, () => {
      expect(existsSync(join(raiz, c.arquivo)), `${c.arquivo} voltou — foi solto em 02/12`).toBe(false)
      const p = join(raiz, c.ondeFicou)
      expect(existsSync(p), `a realocação de ${c.arquivo} sumiu (${c.ondeFicou}) — remoção sem realocação é perda`).toBe(true)
      expect(readFileSync(p, 'utf-8'), `a ficha de ${c.arquivo} não diz mais o que ela fazia`).toMatch(c.marca)
    })
  }
})

// ⭐⭐ REGRA 11 — o detector tem que pegar o defeito que motivou o guard.
describe('o detector morde (auto-teste)', () => {
  const COM_ITEM = 'href={`/pendentes${empresaQs}`}'
  const COM_ASPAS = '<SidebarItem href="/pendentes" label="Pendentes" />'
  const SO_COMENTARIO = '// o item href={`/pendentes`} morreu em 15/09'
  const OUTRA_ROTA = 'href={`/pendentes-de-estoque`}'

  it('acusa o item de volta (template literal)', () => {
    expect(menuApontaPara(COM_ITEM, '/pendentes')).toBe(true)
  })
  it('acusa o item de volta (aspas)', () => {
    expect(menuApontaPara(COM_ASPAS, '/pendentes')).toBe(true)
  })
  it('NÃO acusa a documentação do defeito', () => {
    expect(menuApontaPara(SO_COMENTARIO, '/pendentes')).toBe(false)
  })
  it('NÃO acusa rota de nome parecido', () => {
    expect(menuApontaPara(OUTRA_ROTA, '/pendentes')).toBe(false)
  })
})
