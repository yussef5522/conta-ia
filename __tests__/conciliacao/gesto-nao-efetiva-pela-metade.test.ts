// ⛔⛔⛔ OS DOIS GESTOS QUE EFETIVAVAM PELA METADE (18/09/2026)
//
// **O dono, navegando em prod:**
//  1. *"marquei uma saída como Distribuição de Lucros e ela só gravou a categoria: NÃO
//     abriu a ponte que mandava a retirada pro meu perfil PF. **Não quero meia-ponte
//     gravada.**"*
//  2. *"clico «parcela de empréstimo» e o seletor abre SEM NENHUM empréstimo — e a empresa
//     TEM contratos ativos."*
//
// ⭐ **AS DUAS INVESTIGAÇÕES DERAM RESULTADO DIFERENTE DA HIPÓTESE:**
//
// **(1) A ponte NÃO foi guardada na faxina de 15/09.** `WithdrawalPanel` está VIVO (o
// `xero-row` e a tela do sócio usam); os 4 arquivos com selo `CAPACIDADE GUARDADA` são
// outros. O que houve foi mais silencioso: **a caixa nasceu sem o convite**, porque o
// "convite pós-categorização" morava no Pendentes — e o Pendentes morreu como TELA.
//
// **(2) O seletor de empréstimo NÃO era dado.** O log do nginx prova que o payload chegou
// no navegador dele: `GET /api/empresas/…/emprestimos → 200 · 8024 bytes`, 23:37:06. A
// causa era **CSS**: o cartão ≍ é `overflow-hidden` e o menu era `absolute` dentro dele —
// **o painel era recortado pela borda do cartão**. *Menu que abre fora da vista é
// indistinguível de menu vazio.*

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { conviteDaPonte, ehRetirada, tipoSugerido } from '@/lib/conciliacao/convite-da-ponte'

const fonte = (arq: string) =>
  readFileSync(join(process.cwd(), arq), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/^\s*\/\/.*$/gm, '')


// ═══════════════════════════════════════════════════════════════════════════════
describe('⭐⭐ 1. RETIRADA OFERECE A PONTE — meia-ponte não se grava em silêncio', () => {
  const DISTRIB = { id: 'c1', name: 'Distribuição de Lucros', dreGroup: 'DISTRIBUICAO_LUCROS' }
  const DESPESA = { id: 'd1', name: 'Matéria-Prima - Alimentos', dreGroup: 'CUSTO_PRODUTO_VENDIDO' }

  it('⭐ categorizar como retirada devolve o convite do passo 2', () => {
    const c = conviteDaPonte(DISTRIB)
    expect(c).not.toBeNull()
    expect(c!.oferecer).toBe(true)
    expect(c!.titulo).toMatch(/perfil PF/i)
  })

  it('⛔ despesa comum NÃO oferece ponte — só retirada abre a porta pro PF', () => {
    expect(conviteDaPonte(DESPESA)).toBeNull()
    expect(conviteDaPonte(null)).toBeNull()
  })

  it('⛔⛔ quem decide é o dreGroup, NUNCA o nome', () => {
    // categoria com "lucro" no nome, mas de despesa administrativa
    expect(ehRetirada({ id: 'x', name: 'Seguro de lucros cessantes', dreGroup: 'DESPESAS_ADMINISTRATIVAS' })).toBe(false)
    // e a de retirada com nome que não diz "lucro" continua sendo retirada
    expect(ehRetirada({ id: 'y', name: 'INSS sobre Pró-labore', dreGroup: 'DISTRIBUICAO_LUCROS' })).toBe(true)
  })

  it('⭐ o convite DIZ onde o gesto continua existindo se o dono pular', () => {
    expect(conviteDaPonte(DISTRIB)!.ondeReabrir).toBe('/retiradas-pendentes')
  })

  it('⭐ o tipo é SUGESTÃO (o painel confirma) e o ambíguo não chuta', () => {
    expect(tipoSugerido({ id: 'a', name: 'Distribuição de Lucros', dreGroup: 'DISTRIBUICAO_LUCROS' })).toBe('DISTRIBUICAO')
    expect(tipoSugerido({ id: 'b', name: 'Pró-labore Sócios', dreGroup: 'DISTRIBUICAO_LUCROS' })).toBe('PRO_LABORE')
    // ⛔ "Pró-labore e Distribuição" diz as DUAS coisas → o dono escolhe
    expect(tipoSugerido({ id: 'c', name: 'Pró-labore e Distribuição', dreGroup: 'DISTRIBUICAO_LUCROS' })).toBeNull()
  })

  /**
   * ⚠️⚠️ REAPONTADO EM 30/09 **COM O MOTIVO, E ELE FICOU MAIS FORTE.** A régua não mudou —
   * *a tela OFERECE a ponte depois de gravar a retirada* —; mudou **quem decide**.
   *
   * ⛔ Antes a tela derivava o convite (`categorias.find(...)` + `conviteDaPonte(cat)`), o
   * que amarrava uma CONSEQUÊNCIA DE DINHEIRO a duas coisas frágeis: a lista de categorias
   * ter carregado (`cargas.categorias` pode dizer FALHOU e a tela segue) e o `dreGroup`
   * estar no payload. Faltando qualquer uma, **o convite nunca abria e a retirada ficava
   * meia-ponte em silêncio** — foi exatamente o que aconteceu com a linha da COOPERATIVA.
   *
   * ⭐ Agora quem sabe é quem GRAVOU, e por isso o guard **proíbe** a tela de voltar a
   * derivar: a asserção nova cobre a antiga e mais um defeito que ela não via.
   */
  // ⚠️ faxina fase 1 (07/12): as asserções sobre a caixa-de-entrada.tsx (tela antiga, morta) saíram;
  // fica a do SERVIDOR — o choke-point que decide a ponte continua vivo e cobrado.
  it('⭐⭐ o convite vem do SERVIDOR, não derivado na tela', () => {
    // ⛔ quem decide é o choke-point, envolvendo o switch dos 12 gestos
    const resolver = fonte('lib/conciliacao/resolver-linha.ts')
    expect(resolver, 'a decisão da ponte saiu do servidor').toMatch(/tipo:\s*'PONTE_PJ_PF'/)
  })
})

// ═══════════════════════════════════════════════════════════════════════════════
describe('⭐ DONO ÚNICO — seletor e painel de empréstimos leem a MESMA fonte', () => {
  it('⛔ e a tela de Empréstimos lê a mesma — se divergirem, uma lista contrato que a outra não', () => {
    const carteira = fonte('app/(dashboard)/empresas/[id]/emprestimos/page.tsx')
    expect(carteira).toMatch(/\/api\/empresas\/\$\{[a-zA-Z]+\}\/emprestimos/)
  })
})

describe('⭐⭐ RETIRADAS tem UM LUGAR VISÍVEL (19/09)', () => {
  it('⛔ a tela existia desde 08/08 e NÃO estava no menu — a maçaneta que faltava', () => {
    const menu = fonte('components/sidebar/global-sidebar.tsx')
    expect(menu, 'o item Retiradas sumiu do menu — a tela volta a ser inalcançável')
      .toMatch(/label="Retiradas"/)
    expect(menu).toMatch(/\/empresas\/\$\{empresaAtiva\}\/retiradas/)
  })

  it('⭐ e a tela mostra as CONCLUÍDAS, não só as pendentes', () => {
    const pag = fonte('app/(dashboard)/empresas/[id]/retiradas/page.tsx')
    expect(pag, 'a seção das concluídas sumiu — "deu certo?" fica sem resposta')
      .toMatch(/<RetiradasConcluidas/)
  })

  it('⭐ cada concluída linka pra ponte, que mostra AS DUAS pontas', () => {
    const c = fonte('components/withdrawals/RetiradasConcluidas.tsx')
    expect(c).toMatch(/\/pontes\/\$\{p\.id\}/)
    expect(c).toMatch(/conferir as 2 pontas/)
  })

  it('⛔ e ali erro NÃO vira "nenhuma ponte"', () => {
    const c = fonte('components/withdrawals/RetiradasConcluidas.tsx')
    expect(c).toMatch(/não<\/b> quer dizer que não existam/)
  })
})
