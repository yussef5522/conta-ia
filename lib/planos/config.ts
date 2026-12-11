// Sprint Landing Page (30/05/2026) — o TEXTO de venda dos planos CAIXAOS.
//
// ⛔⛔ SEM PREÇO, SEM LIMITE, SEM IA AQUI (Sprint Admin 1, 02/12/2026 — lei docs/admin-referencia-v5.html
// R105: "as 3 tabelas de preço conflitantes do código MORREM"). Este arquivo tinha 29,99/89,99/
// 149,99/349,99 cravados; `lib/subscription/access.ts` repetia os limites num switch; o CLAUDE.md
// dizia outra escada. Agora:
//   · NÚMERO (preço mensal/anual, limite de empresas, IA, vigência) → tabela `plano_catalogo`,
//     lida por lib/planos/catalogo.ts; a escada aprovada nasce em prisma/seeds/catalogo-planos.ts.
//   · TEXTO (público, tagline, features) → aqui. Juntos em lib/planos/vitrine.ts (`montarVitrine`).
// Guard: __tests__/planos/catalogo-fonte-unica.test.ts.

export type PlanoId = 'inicio' | 'controle' | 'inteligencia' | 'performance'

/** Ordem da escada (do menor pro maior). */
export const ORDEM_DOS_PLANOS: readonly PlanoId[] = ['inicio', 'controle', 'inteligencia', 'performance']

export function ehPlanoId(x: string): x is PlanoId {
  return (ORDEM_DOS_PLANOS as readonly string[]).includes(x)
}

export interface CopyDoPlano {
  publico: string
  /** Card destacado como MAIS POPULAR — só 1 por vez. */
  destaque: boolean
  /** Descrição curta (1 linha) que vai no card. */
  tagline: string
  /** Features INCREMENTAIS sobre o plano anterior (a linha de "quantas empresas" vem do catálogo). */
  featuresIncrementais: string[]
}

export const COPY_DOS_PLANOS: Record<PlanoId, CopyDoPlano> = {
  inicio: {
    publico: 'Autônomo · MEI',
    destaque: false,
    tagline: 'O essencial pra começar a enxergar seu caixa.',
    featuresIncrementais: [
      'Contas a pagar e receber',
      'Import Excel e CSV',
      'Relatórios básicos',
      'Importação inteligente',
    ],
  },
  controle: {
    publico: 'Pequeno negócio',
    destaque: false,
    tagline: 'Pra quem precisa de números profissionais.',
    featuresIncrementais: [
      'Relatórios avançados (DRE, Fluxo de Caixa)',
      'Export PDF profissional',
      'Conciliação bancária',
    ],
  },
  inteligencia: {
    publico: 'Empresa em crescimento',
    destaque: true,
    tagline: 'Sua contadora com IA, 24/7.',
    featuresIncrementais: [
      'IA: insights automáticos do seu caixa',
      'Análise de Variação (waterfall)',
      'Comparativo com heatmap por categoria',
      'Drill-down de transações',
      'Categorização automática por IA',
    ],
  },
  performance: {
    publico: 'Multi-negócio',
    destaque: false,
    tagline: 'Pra holdings e grupos com múltiplos CNPJs.',
    featuresIncrementais: [
      'Consolidado multi-empresa',
      'Suporte prioritário',
      'API e white-label (em breve)',
    ],
  },
}
