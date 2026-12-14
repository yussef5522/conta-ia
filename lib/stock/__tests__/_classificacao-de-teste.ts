// ⭐ R184 + R177 ⑥ (lei docs/recebimentos-referencia-v3.html) — nos testes, a nota que vira conta a pagar
// precisa da CATEGORIA escolhida, como a pessoa escolhe no Escolhedor. Este helper cria UMA categoria de
// despesa real da empresa de teste e devolve a escolha. ⛔ Não afrouxa nada: o teste que quer provar a
// trava (sem categoria → recusa) simplesmente não passa a classificação.
import type { PrismaClient } from '@prisma/client'

export async function classificacaoDeTeste(db: PrismaClient, companyId: string, nome = 'Matéria-Prima - Alimentos') {
  const existente = await db.category.findFirst({ where: { companyId, name: nome }, select: { id: true } })
  const cat = existente ?? await db.category.create({ data: { companyId, name: nome, type: 'EXPENSE' }, select: { id: true } })
  return { categoryId: cat.id, fonteCategoria: 'ESCOLHA' as const }
}
