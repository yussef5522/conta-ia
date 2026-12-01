// ⛔⛔ O DEPLOY NÃO VIVE NA SESSÃO SSH (01/12/2026) — lido SEM comentário (o arquivo que documenta
// a regra não pode ser o que a absolve).
//
// O CASO: a conexão caiu ("Broken pipe") no meio do build do 8253418e. A prova de COMPORTAMENTO foi
// feita no servidor (util-linux 2.39): ssh morto aos 6s → o corpo seguiu em sessão nova e o log
// fechou com EXIT=7; do jeito antigo (na sessão, com terminal) o corpo morreu junto, sem EXIT.
// `setsid` não existe no macOS, então aqui a trava é estrutural: o relançamento desacoplado tem de
// acontecer ANTES de qualquer trabalho (prisma, migration, build, troca de symlink).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const src = readFileSync(join(process.cwd(), 'scripts/deploy.sh'), 'utf-8').replace(/^\s*#.*$/gm, '')
const pos = (s: string) => { const i = src.indexOf(s); expect(i, s).toBeGreaterThan(-1); return i }

describe('deploy.sh se relança desacoplado da sessão antes de qualquer trabalho', () => {
  it('setsid + stdin de /dev/null + log com EXIT=, e sai do terminal ANTES do build', () => {
    const relanca = pos('DEPLOY_DESACOPLADO=1 setsid -f bash -c')
    const linha = src.slice(relanca, src.indexOf('\n', relanca))
    expect(linha).toContain('echo "EXIT=$?"')
    expect(linha).toContain('> "$DLOG" 2>&1 < /dev/null')
    // o filho desacoplado não se relança de novo (senão vira laço de processos)
    expect(pos('[[ "${DEPLOY_DESACOPLADO:-}" != "1" ]]')).toBeLessThan(relanca)
    const sai = src.indexOf('exit 0', relanca)
    expect(sai).toBeGreaterThan(relanca)
    for (const trabalho of ['npx prisma generate', 'bash scripts/gate-migrations.sh', 'npm run build', 'mv -Tf .next.novo .next']) {
      expect(sai, trabalho).toBeLessThan(pos(trabalho))
    }
  })

  it('o log do build mora em /var/log (prova), não em /tmp', () => {
    expect(src).toContain('DEPLOY_LOG_DIR="${DEPLOY_LOG_DIR:-/var/log/conta-ia}"')
    expect(src).toContain('LOG="$DEPLOY_LOG_DIR/build-${STAMP}.log"')
    expect(src).not.toMatch(/LOG="\/tmp\//)
  })
})
