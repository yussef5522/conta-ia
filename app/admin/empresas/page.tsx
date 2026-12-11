// ⭐⭐ SALA 2 — EMPRESAS (Sprint Admin 2, 02/12/2026; lei docs/admin-referencia-v5.html R104, pinos P2–P3).
// A lista-mãe é de EMPRESAS, não de logins. Estado na cara, busca e filtros, ações por linha, e a faixa
// das assinaturas SEM DONA (R111).
// ⭐⭐ R162 (Admin v4, 11/12/2026): abaixo das empresas, a seção USUÁRIOS (#s2u) — TODOS os logins, busca e
// paginação no servidor (?uq= &up=). O OPERADOR entra aqui SÓ pra ela (socorro); empresas e machado são do OWNER.
import { headers } from 'next/headers'
import { prisma } from '@/lib/db'
import { exigirGerenciadorNaPagina } from '@/lib/admin/guarda'
import { lerEmpresas, lerSemDona } from '@/lib/admin/salas'
import { Cockpit, s } from '../_salas/ui'
import { lerUsuarios } from '@/lib/admin/usuarios'
import { ListaDeEmpresas } from './lista'
import { SecaoDeUsuarios } from './usuarios'

export const dynamic = 'force-dynamic'

export default async function EmpresasPage({ searchParams }: { searchParams: Promise<{ uq?: string; up?: string }> }) {
  const g = await exigirGerenciadorNaPagina()
  if (!g) return <p style={{ padding: 40 }}>403 — só gerenciadores ativos veem as salas. (Esta tentativa ficou no rastro.)</p>
  const sp = await searchParams
  const ehOwner = g.papel === 'OWNER'
  const [empresas, semDona, usuarios] = await Promise.all([
    ehOwner ? lerEmpresas(prisma) : Promise.resolve([]),
    ehOwner ? lerSemDona(prisma) : Promise.resolve([]),
    lerUsuarios(prisma, { q: sp.uq ?? '', pagina: Number(sp.up ?? '1') || 1 }),
  ])
  const h = await headers()
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') ?? `https://${(h.get('host') ?? '').replace(/^admin\./, '')}`
  return (
    <Cockpit ativa="Empresas" dono={g.name} papel={g.papel}>
      {ehOwner && (
        <>
          <div className={s.secl}>Sala 2 — Empresas</div>
          <ListaDeEmpresas
            empresas={JSON.parse(JSON.stringify(empresas))}
            semDona={JSON.parse(JSON.stringify(semDona))}
            todas={empresas.map((e) => ({ id: e.id, nome: e.nome, temAssinatura: !!e.subscriptionId && e.assinaturaDireta }))}
            appUrl={appUrl}
          />
        </>
      )}
      <SecaoDeUsuarios dados={usuarios} ehOwner={ehOwner} />
    </Cockpit>
  )
}
