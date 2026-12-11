// ⛔⛔ CURA DE FERRO — SENHA DE SEED NUNCA MORA NO CÓDIGO (Sprint Admin 1, 02/12/2026).
//
// Lei: docs/admin-referencia-v4.html ("CURAS DE FERRO": senha-seed do gerenciador FORA do código).
//
// O CASO: `scripts/seed-gerenciador.ts` tinha a senha inicial do painel de admin cravada numa
// constante — e um doc de sprint a repetia. Quem lesse o repo entrava no painel da plataforma.
// O mesmo padrão morava em `prisma/seed.ts` (o admin do app).
//
// ⭐ A REGRA VIRA UMA FUNÇÃO (porta única): todo seed que cria credencial pede a senha AQUI.
// Sem env → RECUSA, com o motivo nomeado. Não existe default — *default que resolve é default
// que esconde* — e a senha nunca é ecoada (nem no motivo).

export const SENHA_SEED_MIN = 12

export type SenhaDoSeed =
  | { ok: true; valor: string }
  | { ok: false; motivo: string }

export function senhaDoSeed(
  env: Record<string, string | undefined>,
  nomeDaVariavel: string,
): SenhaDoSeed {
  const bruto = env[nomeDaVariavel]
  // ⚠️ ausência ≠ vazio ≠ curta: os três recusam, cada um com o seu nome.
  if (bruto === undefined) {
    return { ok: false, motivo: `${nomeDaVariavel} não definida — exporte-a (read -s) antes de rodar o seed` }
  }
  const valor = bruto.trim()
  if (valor.length === 0) {
    return { ok: false, motivo: `${nomeDaVariavel} está vazia` }
  }
  if (valor.length < SENHA_SEED_MIN) {
    return { ok: false, motivo: `${nomeDaVariavel} tem menos de ${SENHA_SEED_MIN} caracteres` }
  }
  return { ok: true, valor }
}

/** Seed de DESENVOLVIMENTO (dados fictícios) nunca roda em produção. */
export function ehProducao(env: Record<string, string | undefined>): boolean {
  if (env.NODE_ENV === 'production') return true
  const url = env.DATABASE_URL ?? ''
  return url.startsWith('postgres')
}
