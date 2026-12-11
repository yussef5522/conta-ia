// ⭐⭐ ARQUIVO DE REFERÊNCIA = LEI — as salas 1–3 contra docs/admin-referencia-v5.html (Sprint Admin 2, 02/12/2026).
// O guard ABRE a lei: título exato, PINOS 15/15 executados, tokens POR VALOR contra a pele das salas, o nav
// das salas RENDERIZADO, a faixa roxa RENDERIZADA, os cabeçalhos do host admin, o checklist R95 (as 9
// funções do Gerenciador, cada uma com endereço que EXISTE) e "nenhum link pro admin no app comum".

import { describe, expect, test } from 'vitest'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { renderToStaticMarkup } from 'react-dom/server'
import { Cockpit } from '@/app/admin/_salas/ui'
import { FaixaEntrarComo } from '@/components/layout/faixa-entrar-como'

const R = process.cwd()
const LEI = readFileSync(join(R, 'docs/admin-referencia-v5.html'), 'utf8')
const CSS = readFileSync(join(R, 'app/admin/_salas/salas.module.css'), 'utf8')
const CSS_SOCORRO = readFileSync(join(R, 'components/layout/socorro.module.css'), 'utf8')

const semComentarioCss = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '')
const norm = (v: string) => v.replace(/\s+/g, '').toLowerCase()

/** declaração `prop` do 1º bloco cujo seletor é EXATAMENTE `sel` (estrutural, nunca janela de distância) */
function declaracao(css: string, sel: string, prop: string): string | null {
  for (const m of semComentarioCss(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const seletores = m[1].split(',').map((x) => x.trim())
    if (!seletores.includes(sel)) continue
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':')
      if (i > 0 && d.slice(0, i).trim() === prop) return norm(d.slice(i + 1))
    }
  }
  return null
}

describe('a lei existe e é a aprovada', () => {
  test('título EXATO e PINOS OK — 31/31 (executados, não lidos) · v5 aprovada 11/12 19:30 (R164 + R165)', () => {
    expect(LEI.match(/<title>([^<]*)<\/title>/)?.[1]).toBe('PAINEL DE ADMIN (plataforma) — referência v5 APROVADA')
    const script = LEI.split('<script>').pop()!.split('</script>')[0]
    const saida: string[] = []
    vm.runInNewContext(script, { console: { log: (x: string) => saida.push(String(x)) } })
    expect(saida.join('\n')).toMatch(/PINOS OK — 31\/31$/)
  })
})

describe('a pele das salas é a da lei (tokens por VALOR)', () => {
  test('todo token do :root da lei existe com o MESMO valor em .raiz das salas', () => {
    const root = LEI.match(/:root\{([\s\S]*?)\}/)![1]
    const tokens = [...root.matchAll(/(--[a-z0-9]+):([^;]+);/g)].map((m) => [m[1], norm(m[2])] as const)
    expect(tokens.length).toBe(18) // bg card ink ink2 ink3 line · ind indbg rox roxbg · amb ambbg ver verbg · ros rosbg cock · sh
    const faltando = tokens.filter(([k, v]) => declaracao(CSS, '.raiz', k) !== v).map(([k]) => k)
    expect(faltando).toEqual([])
  })

  test.each<[string, string, string]>([
    ['.cock', '.cock', 'background'],
    ['.kpi.mrr', '.mrr', 'background'],
    ['.kpi.ina', '.ina', 'background'],
    ['.assin', '.assin', 'background'],
    ['.cracha', '.cracha', 'background'],
    ['.p-ver', '.pVer', 'background'],
    ['.p-amb', '.pAmb', 'background'],
    ['.abt.ver', '.abt.ver', 'background'],
  ])('lei %s ≡ salas %s (%s)', (daLei, nosso, prop) => {
    const lei = declaracao(LEI, daLei, prop)
    expect(lei).not.toBeNull()
    expect(declaracao(CSS, nosso, prop)).toBe(lei)
  })

  test('a faixa roxa do app usa o gradiente do .cracha da lei', () => {
    expect(declaracao(CSS_SOCORRO, '.faixa', 'background')).toBe(declaracao(LEI, '.cracha', 'background'))
  })
})

describe('o que se DESENHA', () => {
  test('nav do cockpit = as 7 salas da lei, na ordem; as que ainda não nasceram dizem o sprint', () => {
    const daLei = [...LEI.match(/<nav>([\s\S]*?)<\/nav>/)![1].matchAll(/<span[^>]*>([^<]+)<\/span>/g)].map((m) => m[1])
    const html = renderToStaticMarkup(<Cockpit ativa="Visão" dono="dono">{null}</Cockpit>)
    const nav = html.match(/<nav[^>]*>([\s\S]*?)<\/nav>/)![1]
    const nossos = [...nav.matchAll(/<(?:a|span)[^>]*>([^<]+)/g)].map((m) => m[1])
    expect(nossos).toEqual(daLei)
    expect(html).toContain('GERENCIADOR')
    expect(html).toContain('admin.caixaos.com.br')
  })

  test('faixa roxa: "VOCÊ ESTÁ VENDO COMO <nome>", "expira em MM:SS" e sair', () => {
    const html = renderToStaticMarkup(<FaixaEntrarComo alvo="tiele" por="yussef" ate={Date.now() + 27 * 60_000 + 40_000} />)
    expect(html).toMatch(/VOCÊ ESTÁ VENDO COMO tiele/)
    expect(html).toMatch(/expira em (27:40|27:39)/)
    expect(html).toMatch(/sair/)
  })
})

describe('4.2 — cabeçalhos de segurança SÓ no host admin', () => {
  test('HSTS · CSP · X-Frame-Options · nosniff, com escopo por host', async () => {
    type Regra = { has?: Array<{ type: string; value: string }>; headers: Array<{ key: string; value: string }> }
    const cfg = (await import('../../next.config.mjs')).default as unknown as { headers: () => Promise<Regra[]> }
    const regras = await cfg.headers()
    const r = regras.find((x) => x.has?.some((h) => h.type === 'host'))!
    const host = new RegExp(`^${r.has![0].value}$`)
    expect(host.test('admin.caixaos.com.br')).toBe(true)
    expect(host.test('app.caixaos.com.br')).toBe(false)
    expect(host.test('caixaos.com.br')).toBe(false)
    const h = Object.fromEntries(r.headers.map((x) => [x.key, x.value]))
    expect(h['Strict-Transport-Security']).toMatch(/max-age=\d{7,}/)
    expect(h['Content-Security-Policy']).toMatch(/frame-ancestors 'none'/)
    expect(h['Content-Security-Policy']).toMatch(/default-src 'self'/)
    expect(h['X-Frame-Options']).toBe('DENY')
    expect(h['X-Content-Type-Options']).toBe('nosniff')
  })
})

describe('4.1 — R95: as 9 funções do Gerenciador atravessam VIVAS (endereço novo no relatório)', () => {
  const R95: Record<string, string[]> = {
    'login próprio no host admin': ['app/api/admin/login/route.ts', 'app/admin/login/page.tsx'],
    're-auth em ação sensível': ['lib/admin-clientes/re-auth.ts', 'app/api/admin/salas/usuarios/[id]/socorro/route.ts', 'app/api/admin/salas/empresas/[id]/excluir/route.ts'],
    'rate-limit 5/15min': ['lib/admin-auth/rate-limit.ts'],
    'cupons CRUD/pausar/retomar': ['app/admin/sala-de-cupons/page.tsx', 'app/api/admin/salas/cupons/route.ts', 'app/api/admin/salas/cupons/[id]/editar/route.ts', 'app/api/admin/salas/cupons/[id]/status/route.ts'],
    'reset de senha': ['app/api/admin/salas/usuarios/[id]/socorro/route.ts', 'app/admin/empresas/usuarios.tsx'],
    'trocar email': ['app/api/admin/salas/usuarios/[id]/socorro/route.ts', 'app/admin/empresas/usuarios.tsx'],
    'excluir (OWNER)': ['app/api/admin/salas/empresas/[id]/excluir/route.ts', 'app/api/admin/salas/usuarios/[id]/exclusao/route.ts', 'lib/admin/exclusao-lgpd/porta.ts'],
    'health do Asaas': ['app/api/admin/asaas/health/route.ts', 'app/admin/_salas/saude.tsx'],
    'dashboard de contagens': ['app/admin/visao/page.tsx'],
  }
  test('toda função da lei tem endereço, e todo endereço existe', () => {
    const script = LEI.split('<script>').pop()!
    const lista = JSON.parse(script.match(/const GERENCIADOR_HOJE = (\[[^\]]*\]);/)![1].replace(/'/g, '"')) as string[]
    expect(lista).toHaveLength(9)
    expect(Object.keys(R95).sort()).toEqual([...lista].sort())
    const mortos = Object.values(R95).flat().filter((f) => !existsSync(join(R, f)))
    expect(mortos).toEqual([])
  })
})

describe('4.3 — a rota some do mundo comum', () => {
  test('nenhum link pro admin no app normal (código sem comentário)', () => {
    const arquivos: string[] = []
    const andar = (d: string) => {
      for (const n of readdirSync(join(R, d))) {
        const p = join(d, n)
        if (statSync(join(R, p)).isDirectory()) {
          if (p === 'app/admin' || p === 'app/api') continue
          andar(p)
        } else if (/\.tsx?$/.test(n)) arquivos.push(p)
      }
    }
    andar('app')
    andar('components')
    const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
    const comLink = arquivos.filter((f) => /admin\.caixaos|href=\{?["'`]\/admin|router\.push\(["'`]\/admin/.test(semComentario(readFileSync(join(R, f), 'utf8'))))
    expect(comLink).toEqual([])
  })
})
