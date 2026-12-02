// ⭐⭐ A ESCADA APROVADA — o ÚNICO lugar do repo com preço de plano (Sprint Admin 1, 02/12/2026).
//
// Lei: docs/admin-referencia.html — R105 (preço é DADO com vigência) + pinos P4/P5:
//   INÍCIO 49 · CONTROLE 99 · INTELIGÊNCIA 199 · PERFORMANCE 399 (âncoras do dono: 99 e 399)
//   anual = mensal × 10 (2 meses grátis): 490 · 990 · 1.990 · 3.990
//   empresas 1 · 3 · 10 · ilimitado        IA não · não · sim · sim
//
// ⛔ Depois de semeado, o preço muda pelo CATÁLOGO (versão nova com validFrom), nunca editando
// este arquivo de novo: a escada daqui é a 1ª versão, e o seed é IDEMPOTENTE pela chave
// (codigo, validFrom) — rodar de novo não cria nem altera nada.
// Guard: __tests__/planos/catalogo-fonte-unica.test.ts (nenhum preço de plano fora deste arquivo).

import type { PrismaClient } from '@prisma/client'

/** Início de vigência da 1ª versão: 01/12/2026 00:00 no Brasil (UTC−3). */
export const VIGENCIA_DA_ESCADA_V1 = new Date('2026-12-01T03:00:00.000Z')

/** Desconto anual padrão da lei: 2 meses grátis → anual = mensal × MESES_PAGOS_NO_ANO. */
export const MESES_PAGOS_NO_ANO = 10

export const ESCADA_APROVADA = [
  { codigo: 'inicio', nome: 'Início', precoMensal: 49, limiteEmpresas: 1, temIA: false },
  { codigo: 'controle', nome: 'Controle', precoMensal: 99, limiteEmpresas: 3, temIA: false },
  { codigo: 'inteligencia', nome: 'Inteligência', precoMensal: 199, limiteEmpresas: 10, temIA: true },
  // limiteEmpresas null = ILIMITADO (declarado, nunca 0)
  { codigo: 'performance', nome: 'Performance', precoMensal: 399, limiteEmpresas: null, temIA: true },
] as const

export interface ResultadoSemeadura {
  criados: string[]
  jaExistiam: string[]
}

export async function semearCatalogoDePlanos(db: PrismaClient): Promise<ResultadoSemeadura> {
  const out: ResultadoSemeadura = { criados: [], jaExistiam: [] }
  for (const p of ESCADA_APROVADA) {
    const existe = await db.planoCatalogo.findUnique({
      where: { codigo_validFrom: { codigo: p.codigo, validFrom: VIGENCIA_DA_ESCADA_V1 } },
      select: { id: true },
    })
    if (existe) {
      out.jaExistiam.push(p.codigo)
      continue
    }
    await db.planoCatalogo.create({
      data: {
        codigo: p.codigo,
        nome: p.nome,
        precoMensal: p.precoMensal,
        precoAnual: p.precoMensal * MESES_PAGOS_NO_ANO,
        limiteEmpresas: p.limiteEmpresas,
        temIA: p.temIA,
        validFrom: VIGENCIA_DA_ESCADA_V1,
        ativo: true,
      },
    })
    out.criados.push(p.codigo)
  }
  return out
}
