// ⭐ Semeia a ESCADA APROVADA no catálogo (Sprint Admin 1, 02/12/2026; lei docs/admin-referencia-v4.html R105).
//
// Uso (prod, uma vez, depois da migration 20261202120000_catalogo_de_planos):
//   cd /opt/conta-ia && npx tsx scripts/semear-catalogo-planos.ts
//
// Idempotente pela chave (codigo, validFrom): rodar de novo não cria nem altera nada. Imprime o
// catálogo VIGENTE lido de volta do banco (a prova é a leitura, não o "criei").
// ⛔ Erro sem `err.message` (pode carregar a URI do banco).

import { PrismaClient } from '@prisma/client'
import { semearCatalogoDePlanos } from '../prisma/seeds/catalogo-planos'
import { lerCatalogoVigente } from '../lib/planos/catalogo'

async function main() {
  const db = new PrismaClient()
  try {
    const antes = await db.planoCatalogo.count()
    const r = await semearCatalogoDePlanos(db)
    const depois = await db.planoCatalogo.count()
    console.log(`[catalogo] linhas antes=${antes} depois=${depois} · criados=[${r.criados.join(',')}] · já existiam=[${r.jaExistiam.join(',')}]`)
    for (const p of await lerCatalogoVigente(db)) {
      console.log(`  ${p.codigo.padEnd(13)} mensal ${p.precoMensal} · anual ${p.precoAnual} · empresas ${p.limiteEmpresas ?? '∞'} · IA ${p.temIA ? 'sim' : 'não'} · vigente desde ${p.validFrom.slice(0, 10)}`)
    }
  } catch {
    console.error('[catalogo] FALHOU (detalhe omitido: a exceção pode carregar a URI do banco)')
    process.exitCode = 1
  } finally {
    await db.$disconnect()
  }
}

void main()
