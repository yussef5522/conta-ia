// ⛔⛔ CURA DE FERRO — NENHUM SEGREDO CRAVADO NO REPO (Sprint Admin 1, 02/12/2026).
//
// Lei: docs/admin-referencia-v4.html ("CURAS DE FERRO"). O caso: a senha inicial do painel de admin
// morava em `scripts/seed-gerenciador.ts` (e num doc de sprint); a do admin do app, em
// `prisma/seed.ts` — que ainda a IMPRIMIA no console.
//
// ⚠️ Aqui MENÇÃO É o defeito (o contrário dos guards de comportamento): um segredo num
// comentário vaza igual a um segredo numa constante. Por isso o arquivo é lido INTEIRO.
//
// ⭐ As senhas que JÁ vazaram são reconhecidas por sha256 — o guard não pode ser o arquivo que
// guarda o segredo que ele caça.

import { describe, expect, test } from 'vitest'
import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { senhaDoSeed, ehProducao } from '@/lib/admin-auth/senha-do-seed'

const RAIZ = path.resolve(__dirname, '..', '..')

const tracked = execSync('git ls-files --cached --others --exclude-standard', { cwd: RAIZ, encoding: 'utf8' })
  .split('\n').filter(Boolean)

function texto(f: string): string | null {
  const abs = path.join(RAIZ, f)
  try {
    const st = statSync(abs)
    if (!st.isFile() || st.size > 4_000_000) return null
    const buf = readFileSync(abs)
    if (buf.includes(0)) return null // binário
    return buf.toString('utf8')
  } catch {
    return null
  }
}

const EH_TESTE = /(__tests__\/|\.test\.tsx?$|\.spec\.tsx?$|^tests\/)/
const CODIGO = /\.(ts|tsx|js|mjs|cjs|sh)$/

/** Credenciais que já estiveram no repo — sha256 do valor, nunca o valor. */
const VAZADAS_SHA256 = new Set([
  'fceec74844d889f244de61bcfb95d49855a4b2f6aa77f14712adc02a38b93a3c', // senha-seed do gerenciador (até 02/12/2026)
  '70ab965499df4fdfba4df798fe6c7e1cd6397d6f4957d7f819b309ac76f165ab', // senha do admin no prisma/seed.ts (até 02/12/2026)
])

export function achadosDeSegredo(arquivo: string, conteudo: string): string[] {
  const achados: string[] = []
  const linhas = conteudo.split('\n')
  const codigoDeProducao = CODIGO.test(arquivo) && !EH_TESTE.test(arquivo)
  linhas.forEach((l, i) => {
    const onde = `${arquivo}:${i + 1}`
    // 1. chave real do Asaas / Anthropic (formato completo, não o "xxx..." do exemplo)
    if (/\$aact_(prod|hmlg)_[A-Za-z0-9]{16,}/.test(l)) achados.push(`${onde} chave Asaas`)
    if (/sk-ant-[a-z0-9]{3,6}-[A-Za-z0-9_-]{20,}/.test(l)) achados.push(`${onde} chave Anthropic`)
    if (!codigoDeProducao) return
    // 2. literal passado direto pro hash de senha
    if (/\bhash(Sync)?\(\s*['"`][^'"`]+['"`]/.test(l)) achados.push(`${onde} senha literal no hash`)
    // 3. constante de credencial recebendo literal (template com ${} não é literal)
    const m = l.match(/\b[A-Z][A-Z0-9_]*(PASSWORD|SENHA|SECRET|API_KEY|TOKEN)\s*[:=]\s*(['"`])([^'"`]*)\2/)
    // referência a variável (`$X`, `${X}`) não é literal
    if (m && m[3].length >= 6 && !m[3].startsWith('$') && !m[3].includes('${')) achados.push(`${onde} constante de credencial com literal`)
  })
  // 4. as que já vazaram, em qualquer arquivo (código ou doc)
  for (const tok of conteudo.match(/[^\s'"`<>()|,;]{8,48}/g) ?? []) {
    if (VAZADAS_SHA256.has(createHash('sha256').update(tok).digest('hex'))) {
      achados.push(`${arquivo} credencial já vazada (sha256)`)
      break
    }
  }
  return achados
}

describe('nenhum segredo cravado no repo (cura de ferro)', () => {
  test(`varre os ${tracked.length} arquivos versionados — zero achados`, () => {
    const achados: string[] = []
    for (const f of tracked) {
      const c = texto(f)
      if (c !== null) achados.push(...achadosDeSegredo(f, c))
    }
    expect(achados).toEqual([])
  })

  test('o detector MORDE: cada forma do defeito é pega (sem isto o verde acima não vale)', () => {
    expect(achadosDeSegredo('scripts/x.ts', "const SEED_PASSWORD = 'qualquer-coisa-123'")).toHaveLength(1)
    expect(achadosDeSegredo('prisma/seed.ts', "await bcrypt.hash('literal', 12)")).toHaveLength(1)
    // montada por concatenação: o guard não pode conter o formato que ele caça
    expect(achadosDeSegredo('docs/x.md', 'ASAAS_API_KEY=$aact_' + 'hmlg_' + '0'.repeat(24) + 'abcd')).toHaveLength(1)
    // template e campo de erro NÃO são segredo
    expect(achadosDeSegredo('lib/x.ts', 'export const SUIT_URL_TOKEN = `${BASE}/api/auth/token/`')).toEqual([])
    expect(achadosDeSegredo('lib/x.ts', "errors.password = 'Informe sua senha'")).toEqual([])
    expect(achadosDeSegredo('scripts/x.sh', 'WEBHOOK_TOKEN="$TOKEN_ATUAL"')).toEqual([])
    // fixture de teste pode ter senha de mentira
    expect(achadosDeSegredo('__tests__/x.test.ts', "await bcrypt.hash('Senha123!', 10)")).toEqual([])
  })
})

describe('senhaDoSeed — sem env, o seed recusa', () => {
  test('ausente / vazia / curta → recusa com motivo nomeado, sem ecoar valor', () => {
    expect(senhaDoSeed({}, 'X')).toMatchObject({ ok: false, motivo: expect.stringContaining('não definida') })
    expect(senhaDoSeed({ X: '   ' }, 'X')).toMatchObject({ ok: false, motivo: expect.stringContaining('vazia') })
    const curta = senhaDoSeed({ X: 'abc12345' }, 'X')
    expect(curta.ok).toBe(false)
    expect(JSON.stringify(curta)).not.toContain('abc12345')
  })
  test('presente e longa → ok', () => {
    expect(senhaDoSeed({ X: 'uma-senha-bem-longa-42' }, 'X')).toEqual({ ok: true, valor: 'uma-senha-bem-longa-42' })
  })
  test('produção reconhecida por NODE_ENV ou por URL postgres', () => {
    expect(ehProducao({ NODE_ENV: 'production' })).toBe(true)
    expect(ehProducao({ DATABASE_URL: 'postgresql://h/db' })).toBe(true)
    expect(ehProducao({ DATABASE_URL: 'file:./dev.db' })).toBe(false)
  })
})
