// ⭐⭐ R162 + R164 — A SALA 2 MOSTRA OS CLIENTES DA PLATAFORMA (Sprint Admin v4 → v5, 11/12/2026; lei
// docs/admin-referencia-v5.html #s2u).
// R164①: a lista de topo é só DONO-CLIENTE · ASSINANTE SEM EMPRESA · CADASTRO SOLTO — a EQUIPE de dentro de um cliente
// (o gerente da loja) NUNCA entra no topo (Shopify: staff pertence à loja; 1.000.000 de clientes × 30 de equipe = o
// topo continua 1.000.000). Ela mora na FICHA da empresa.
// R164②: a régua do vínculo lê as DUAS tabelas (lib/admin/vinculo.ts — porta única).
// R164③: STATUS VIVO da assinatura — GRANTED ≠ EXPIRED (contar "existe linha" morreu).
// R164④: a BUSCA acha QUALQUER conta — equipe inclusive; aí a linha diz "equipe · empresa" e aponta → ficha.
// R162 continua: paginação NO SERVIDOR (50), os 4 contadores num `_count` agregado (nunca N+1).
import type { PrismaClient, Prisma } from '@prisma/client'
import type { Db } from './rastro'
import { lerCatalogoVigente } from '@/lib/planos/catalogo'
import { CLIENTE_DA_PLATAFORMA, DONO_DE_EMPRESA, EQUIPE_DE_CLIENTE, SEM_EMPRESA, lerVinculos } from './vinculo'

export const POR_PAGINA = 50

/** status em que a assinatura está VIVA (pill verde); o resto é cinza */
export const STATUS_VIVOS = ['GRANTED', 'ACTIVE', 'TRIAL', 'PAST_DUE'] as const
export const ehStatusVivo = (s: string) => (STATUS_VIVOS as readonly string[]).includes(s)

export interface PillsDeUsuarios {
  contas: number
  donos: number
  assinantesSemEmpresa: number
  assinantesExpirados: number
  cadastrosSoltos: number
  equipe: number
}

export type TipoDeConta = 'DONO' | 'ASSINANTE' | 'SOLTO' | 'EQUIPE'

export interface LinhaDeUsuario {
  id: string
  nome: string
  email: string
  tipo: TipoDeConta
  empresas: number
  /** só pra EQUIPE: a(s) empresa(s) de que ele é membro — a pill "equipe · empresa" e o "ficha →" */
  equipeDe: { companyId: string; nome: string }[]
  assinatura: { status: string; plano: string; viva: boolean } | null
  cupons: number
  ofx: number
  agendamentos: number
  cadastradoEm: string // ISO
  trocaDeSenhaPendente: boolean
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

/** R164①④: sem busca → só clientes da plataforma; com busca → QUALQUER conta */
export function whereDaLista(q: string): Prisma.UserWhereInput {
  return q.trim() ? whereDaBusca(q) : CLIENTE_DA_PLATAFORMA
}

export async function lerPills(db: Db): Promise<PillsDeUsuarios> {
  const temAssinatura: Prisma.UserWhereInput = { subscription: { isNot: null } }
  const [contas, donos, assinantesSemEmpresa, assinantesExpirados, cadastrosSoltos, equipe] = await Promise.all([
    db.user.count(),
    db.user.count({ where: DONO_DE_EMPRESA }),
    db.user.count({ where: { AND: [SEM_EMPRESA, temAssinatura] } }),
    db.user.count({ where: { AND: [SEM_EMPRESA, { subscription: { is: { status: { notIn: [...STATUS_VIVOS] } } } }] } }),
    db.user.count({ where: { AND: [SEM_EMPRESA, { subscription: { is: null } }] } }),
    db.user.count({ where: EQUIPE_DE_CLIENTE }),
  ])
  return { contas, donos, assinantesSemEmpresa, assinantesExpirados, cadastrosSoltos, equipe }
}

export async function lerUsuarios(db: Db, e: { q?: string; pagina?: number } = {}): Promise<PaginaDeUsuarios> {
  const busca = (e.q ?? '').trim().slice(0, 200)
  const where = whereDaLista(busca)
  const [pills, encontrados, catalogo] = await Promise.all([lerPills(db), db.user.count({ where }), lerCatalogoVigente(db as PrismaClient)])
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
      subscription: { select: { status: true, planId: true } },
      _count: { select: { couponRedemptions: true, ofxImports: true, recurringSchedules: true } },
    },
  })
  // os vínculos da PÁGINA (≤ 50 usuários) numa leitura só, pelas DUAS tabelas — nunca N+1
  const vinculos = us.length ? await lerVinculos(db, { userIds: us.map((u) => u.id) }) : []
  const idsEmp = [...new Set(vinculos.map((v) => v.companyId))]
  const nomes = new Map((idsEmp.length ? await db.company.findMany({ where: { id: { in: idsEmp } }, select: { id: true, name: true, tradeName: true } }) : []).map((c) => [c.id, c.tradeName ?? c.name]))
  const nomeDoPlano = new Map(catalogo.map((p) => [p.codigo as string, p.nome]))

  return {
    pills,
    encontrados,
    pagina,
    paginas,
    busca,
    linhas: us.map((u) => {
      const meus = vinculos.filter((v) => v.userId === u.id)
      const dono = meus.some((v) => v.dono)
      const tipo: TipoDeConta = dono ? 'DONO' : meus.length ? 'EQUIPE' : u.subscription ? 'ASSINANTE' : 'SOLTO'
      return {
        id: u.id,
        nome: u.name,
        email: u.email,
        tipo,
        empresas: meus.length,
        equipeDe: tipo === 'EQUIPE' ? meus.map((v) => ({ companyId: v.companyId, nome: nomes.get(v.companyId) ?? '—' })) : [],
        assinatura: u.subscription
          ? { status: u.subscription.status, plano: nomeDoPlano.get(u.subscription.planId) ?? u.subscription.planId, viva: ehStatusVivo(u.subscription.status) }
          : null,
        cupons: u._count.couponRedemptions,
        ofx: u._count.ofxImports,
        agendamentos: u._count.recurringSchedules,
        cadastradoEm: u.createdAt.toISOString(),
        trocaDeSenhaPendente: u.mustChangePassword,
      }
    }),
  }
}

export { mesAnoDoCadastro } from './usuarios-puro'
