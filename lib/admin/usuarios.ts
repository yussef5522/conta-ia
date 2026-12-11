// ⭐⭐ R162 — TODO LOGIN TEM CASA NA SALA 2 (Sprint Admin v4, 11/12/2026; lei docs/admin-referencia-v4.html #s2u).
// TODOS os usuários da plataforma, com e sem empresa: busca nome/e-mail, paginação NO SERVIDOR (50), os 4
// contadores da tela antiga (empresas · cupons · imports OFX · agendamentos) num `_count` agregado (uma
// consulta — nunca N+1) e as pills de topo com os números REAIS do banco.
import type { Prisma } from '@prisma/client'
import type { Db } from './rastro'

export const POR_PAGINA = 50

export interface PillsDeUsuarios {
  total: number
  semEmpresa: number
  comAssinaturaSemEmpresa: number
  comEmpresa: number
}

export interface LinhaDeUsuario {
  id: string
  nome: string
  email: string
  empresas: number
  cupons: number
  ofx: number
  agendamentos: number
  cadastradoEm: string // ISO
  trocaDeSenhaPendente: boolean
  temAssinatura: boolean
}

export interface PaginaDeUsuarios {
  pills: PillsDeUsuarios
  linhas: LinhaDeUsuario[]
  encontrados: number
  pagina: number
  paginas: number
  busca: string
}

export function whereDaBusca(q: string): Prisma.UserWhereInput {
  const t = q.trim()
  if (!t) return {}
  // SQLite (teste) não aceita `mode`; Postgres (prod) sim — o `contains` do Postgres é sensível a caixa sem ele
  const ci = process.env.DATABASE_URL?.startsWith('file:') ? {} : { mode: 'insensitive' as const }
  return { OR: [{ name: { contains: t, ...ci } }, { email: { contains: t, ...ci } }] }
}

export async function lerPills(db: Db): Promise<PillsDeUsuarios> {
  const semVinculo: Prisma.UserWhereInput = { companies: { none: {} } }
  const [total, semEmpresa, comAssinaturaSemEmpresa] = await Promise.all([
    db.user.count(),
    db.user.count({ where: semVinculo }),
    db.user.count({ where: { ...semVinculo, subscription: { isNot: null } } }),
  ])
  return { total, semEmpresa, comAssinaturaSemEmpresa, comEmpresa: total - semEmpresa }
}

export async function lerUsuarios(db: Db, e: { q?: string; pagina?: number } = {}): Promise<PaginaDeUsuarios> {
  const busca = (e.q ?? '').trim().slice(0, 200)
  const where = whereDaBusca(busca)
  const [pills, encontrados] = await Promise.all([lerPills(db), db.user.count({ where })])
  const paginas = Math.max(1, Math.ceil(encontrados / POR_PAGINA))
  const pagina = Math.min(Math.max(1, Math.floor(e.pagina ?? 1)), paginas)
  const us = await db.user.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    skip: (pagina - 1) * POR_PAGINA,
    take: POR_PAGINA,
    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true,
      mustChangePassword: true,
      subscription: { select: { id: true } },
      _count: { select: { companies: true, couponRedemptions: true, ofxImports: true, recurringSchedules: true } },
    },
  })
  return {
    pills,
    encontrados,
    pagina,
    paginas,
    busca,
    linhas: us.map((u) => ({
      id: u.id,
      nome: u.name,
      email: u.email,
      empresas: u._count.companies,
      cupons: u._count.couponRedemptions,
      ofx: u._count.ofxImports,
      agendamentos: u._count.recurringSchedules,
      cadastradoEm: u.createdAt.toISOString(),
      trocaDeSenhaPendente: u.mustChangePassword,
      temAssinatura: !!u.subscription,
    })),
  }
}

/** "mai/26" — o mês/ano do cadastro, no fuso do Brasil */
export function mesAnoDoCadastro(iso: string): string {
  const d = new Date(iso)
  const mes = d.toLocaleDateString('pt-BR', { month: 'short', timeZone: 'America/Sao_Paulo' }).replace('.', '')
  const ano = d.toLocaleDateString('pt-BR', { year: '2-digit', timeZone: 'America/Sao_Paulo' })
  return `${mes}/${ano}`
}
