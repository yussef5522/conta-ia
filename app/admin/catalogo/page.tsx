// ⭐⭐ SALA 4 — CATÁLOGO (Sprint Admin 3, 07/12/2026; lei docs/admin-referencia.html R105).
// O preço é DADO: edita aqui, no próprio cartão. Salvar = versão nova com vigência; assinatura existente
// guarda o contratado e não muda. Antes de salvar, o impacto (N assinaturas no plano) fica na cara.
import { prisma } from '@/lib/db'
import { exigirOwnerNaPagina } from '@/lib/admin/guarda'
import { lerCatalogoEditavel, impactoPorPlano, mesesGratisDe } from '@/lib/planos/editar-catalogo'
import { Cockpit, s } from '../_salas/ui'
import { CatalogoEditavel } from './catalogo-editavel'
import { ReguaEditavel } from './regua-editavel'
import { lerReguaVigente } from '@/lib/cobranca/regua-do-dono'
import Link from 'next/link'

export const dynamic = 'force-dynamic'

export default async function CatalogoPage() {
  const dono = await exigirOwnerNaPagina()
  if (!dono) return <p style={{ padding: 40 }}>403 — só o OWNER do painel vê as salas. (Esta tentativa ficou no rastro.)</p>
  const [planos, impacto, historico, regua] = await Promise.all([
    lerCatalogoEditavel(prisma),
    impactoPorPlano(prisma),
    prisma.planoCatalogo.findMany({ orderBy: { validFrom: 'desc' }, select: { codigo: true, precoMensal: true, validFrom: true, ativo: true } }),
    lerReguaVigente(prisma),
  ])
  const hist: Record<string, Array<{ preco: number; desde: string; ativo: boolean }>> = {}
  for (const h of historico) (hist[h.codigo] ??= []).push({ preco: Number(h.precoMensal.toString()), desde: h.validFrom.toISOString(), ativo: h.ativo })
  const meses = planos.length ? mesesGratisDe(planos[0]) : 2
  return (
    <Cockpit ativa="Catálogo" dono={dono.name}>
      <div className={s.secl}>Sala 4 — Catálogo · planos & preços</div>
      <div className={s.card}>
        <CatalogoEditavel planos={planos} impacto={impacto} historico={hist} mesesGratisNoAnual={meses} />
      </div>
      <div className={s.card}>
        <div className={s.kl}>A RÉGUA DA COBRANÇA — dias do retry e da suspensão</div>
        <ReguaEditavel diasRetry={regua.diasRetry} diaSuspensao={regua.diaSuspensao} desde={regua.desde} />
      </div>
      <div className={s.card}>
        <Link href="/admin/cupons" className={s.lnk}>Cupons do Gerenciador →</Link>
      </div>
    </Cockpit>
  )
}
