// Seed idempotente do Gerenciador inicial — Sprint 1.6.
//
// Uso (prod, 1 vez após migration):
//   cd /opt/conta-ia
//   read -s GERENCIADOR_SEED_PASSWORD && export GERENCIADOR_SEED_PASSWORD
//   npx tsx scripts/seed-gerenciador.ts
//
// Idempotente: se gerenciador@caixaos.com.br já existe, faz "skip".
// NÃO imprime a senha em hipótese alguma.
//
// ⛔⛔ CURA DE FERRO (Sprint Admin 1, 02/12/2026 — lei docs/admin-referencia-v4.html):
// a senha inicial VIVIA CRAVADA neste arquivo (e num doc de sprint) — qualquer um com o repo
// tinha a senha do painel de admin. Agora ela vem SÓ da env `GERENCIADOR_SEED_PASSWORD`, e
// sem ela o seed RECUSA rodar (nenhum default: *default que resolve é default que esconde*).
// ⚠️ O valor antigo segue no HISTÓRICO do git — a senha do gerenciador em prod deve ser
// trocada pelo dono (o seed é skip quando o gerenciador já existe; ele não a troca).
// Guard: __tests__/seguranca/sem-segredo-no-codigo.test.ts.

import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'
import { senhaDoSeed } from '../lib/admin-auth/senha-do-seed'

const SEED_EMAIL = 'gerenciador@caixaos.com.br'
const SEED_NAME = 'Yussef Musa'
const SEED_ROLE = 'OWNER'

async function main() {
  const senha = senhaDoSeed(process.env, 'GERENCIADOR_SEED_PASSWORD')
  if (!senha.ok) {
    console.error(`[seed-gerenciador] RECUSADO: ${senha.motivo}`)
    process.exitCode = 1
    return
  }
  const prisma = new PrismaClient()
  try {
    const existing = await prisma.gerenciador.findUnique({
      where: { email: SEED_EMAIL },
    })

    if (existing) {
      console.log(
        `[seed-gerenciador] Já existe → skip. id=${existing.id} email=${existing.email} role=${existing.role} active=${existing.active}`,
      )
      return
    }

    const passwordHash = await bcrypt.hash(senha.valor, 12)
    const created = await prisma.gerenciador.create({
      data: {
        email: SEED_EMAIL,
        passwordHash,
        name: SEED_NAME,
        role: SEED_ROLE,
        active: true,
      },
    })
    console.log(
      `[seed-gerenciador] Gerenciador criado. id=${created.id} email=${created.email} role=${created.role}`,
    )
    console.log(
      '[seed-gerenciador] Senha inicial = a da env GERENCIADOR_SEED_PASSWORD (nunca impressa). Troque após o primeiro login.',
    )
  } catch (err) {
    console.error(
      '[seed-gerenciador] ERRO:',
      err instanceof Error ? err.message : err,
    )
    process.exitCode = 1
  } finally {
    await prisma.$disconnect()
  }
}

void main()
