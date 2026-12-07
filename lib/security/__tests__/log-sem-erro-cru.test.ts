// ⛔ TRAVA (07/12) — nenhum console.* de código de SERVIDOR recebe a variável de um
// `catch` crua. Erro de banco carrega a connection string (endereço+usuário+senha); o
// único caminho do erro pro log é `mensagemSegura(e)` (lib/security/erro-seguro.ts).
// Guard ESTRUTURAL (AST do TypeScript) sobre o USO — nunca grep por proximidade. Lê o
// código sem comentário (o AST ignora comentário por construção).
// Inofensivos de propósito: `e.name`, `e.code`, `e instanceof X`, `nomeDoErro(e)`.
// Fora: arquivos 'use client' e error.tsx (rodam no navegador, que não tem segredo do banco).
import { describe, it, expect } from 'vitest'
import ts from 'typescript'
import fs from 'node:fs'
import path from 'node:path'

const RAIZ = path.resolve(__dirname, '../../..')
const RESIDENTES = ['scripts/cron-judge.ts', 'scripts/suit-sync.ts'] // processos que gravam log em prod

function arquivosDeServidor(): string[] {
  const out: string[] = []
  const anda = (dir: string) => {
    for (const d of fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true })) {
      const rel = path.join(dir, d.name)
      if (d.isDirectory()) { if (d.name !== '__tests__' && d.name !== 'node_modules') anda(rel); continue }
      if (!/\.(ts|tsx)$/.test(d.name) || /\.(test|spec)\./.test(d.name) || d.name === 'error.tsx') continue
      out.push(rel)
    }
  }
  anda('lib'); anda('app')
  return [...out, ...RESIDENTES]
}

export function errosCrusNoLog(rel: string, src: string): string[] {
  if (/^\s*['"]use client['"]/.test(src)) return []
  const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, rel.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const achados: string[] = []
  const inofensivo = (id: ts.Node) => {
    let n = id
    while (ts.isParenthesizedExpression(n.parent) || ts.isAsExpression(n.parent) || ts.isNonNullExpression(n.parent)) n = n.parent
    const p = n.parent
    if (ts.isPropertyAccessExpression(p) && p.expression === n && ['name', 'code'].includes(p.name.text)) return true
    if (ts.isBinaryExpression(p) && p.left === n && p.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword) return true
    if (ts.isCallExpression(p) && ts.isIdentifier(p.expression) && ['nomeDoErro', 'mensagemSegura'].includes(p.expression.text)) return true
    return false
  }
  const nomesDoCatch = (n: ts.Node) => {
    const out: string[] = []
    for (let p: ts.Node | undefined = n.parent; p; p = p.parent) {
      if (ts.isCatchClause(p) && p.variableDeclaration && ts.isIdentifier(p.variableDeclaration.name)) out.push(p.variableDeclaration.name.text)
      if ((ts.isArrowFunction(p) || ts.isFunctionExpression(p)) && ts.isCallExpression(p.parent) && ts.isPropertyAccessExpression(p.parent.expression)
        && p.parent.expression.name.text === 'catch' && p.parameters[0] && ts.isIdentifier(p.parameters[0].name)) out.push(p.parameters[0].name.text)
    }
    return out
  }
  const visita = (n: ts.Node) => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ts.isIdentifier(n.expression.expression)
      && n.expression.expression.text === 'console' && ['error', 'warn', 'log', 'info'].includes(n.expression.name.text)) {
      const nomes = nomesDoCatch(n)
      const busca = (x: ts.Node) => {
        if (ts.isIdentifier(x) && nomes.includes(x.text)
          && !(ts.isPropertyAccessExpression(x.parent) && x.parent.name === x)
          && !(ts.isPropertyAssignment(x.parent) && x.parent.name === x)
          && !inofensivo(x)) {
          achados.push(`${rel}:${sf.getLineAndCharacterOfPosition(x.getStart(sf)).line + 1}`)
        }
        ts.forEachChild(x, busca)
      }
      n.arguments.forEach(busca)
    }
    ts.forEachChild(n, visita)
  }
  visita(sf)
  return achados
}

describe('log sem erro cru — a variável do catch só chega ao log por mensagemSegura', () => {
  it('o detector PEGA as formas do defeito (e, e.message, String(e), template, objeto, .catch)', () => {
    const torto = `
      try { x() } catch (e) { console.error('a', e) }
      try { x() } catch (err) { console.error(\`b \${(err as Error).message}\`) }
      try { x() } catch (e) { console.warn('c', String(e)) }
      try { x() } catch (e) { console.error('d', { id: 1, erro: e }) }
      p.catch((e) => console.error('e', e?.message))`
    expect(errosCrusNoLog('torto.ts', torto)).toHaveLength(5)
  })
  it('e deixa passar o seguro (mensagemSegura, .name, .code, instanceof, nomeDoErro)', () => {
    const ok = `
      try { x() } catch (e) { console.error('a', mensagemSegura(e)) }
      try { x() } catch (e) { console.error('b', (e as Error)?.name, e instanceof Error ? e.name : 'erro') }
      try { x() } catch (e) { console.error('c', nomeDoErro(e), e.code) }`
    expect(errosCrusNoLog('ok.ts', ok)).toEqual([])
  })
  it('o código de servidor do repo: ZERO erro cru no log', () => {
    const achados = arquivosDeServidor().flatMap((rel) => errosCrusNoLog(rel, fs.readFileSync(path.join(RAIZ, rel), 'utf8')))
    expect(achados).toEqual([])
  })
})
