// ⭐⭐ SALA 2 — EMPRESAS (Sprint Admin 2, 02/12/2026; lei docs/admin-referencia.html R104, pinos P2–P3).
// A lista-mãe é de EMPRESAS, não de logins. Estado na cara, busca e filtros, ações por linha, e a faixa
// das assinaturas SEM DONA (R111).
import { headers } from 'next/headers'
import { prisma } from '@/lib/db'
import { exigirOwnerNaPagina } from '@/lib/admin/guarda'
import { lerEmpresas, lerSemDona } from '@/lib/admin/salas'
import { Cockpit, s } from '../_salas/ui'
import { ListaDeEmpresas } from './lista'

export const dynamic = 'force-dynamic'

export default async function EmpresasPage() {
  const dono = await exigirOwnerNaPagina()
  if (!dono) return <p style={{ padding: 40 }}>403 — só o OWNER do painel vê as salas. (Esta tentativa ficou no rastro.)</p>
  const [empresas, semDona] = await Promise.all([lerEmpresas(prisma), lerSemDona(prisma)])
  const h = await headers()
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') ?? `https://${(h.get('host') ?? '').replace(/^admin\./, '')}`
  return (
    <Cockpit ativa="Empresas" dono={dono.name}>
      <div className={s.secl}>Sala 2 — Empresas (R104: a lista-mãe é de empresas, não de logins)</div>
      <ListaDeEmpresas
        empresas={JSON.parse(JSON.stringify(empresas))}
        semDona={JSON.parse(JSON.stringify(semDona))}
        todas={empresas.map((e) => ({ id: e.id, nome: e.nome, temAssinatura: !!e.subscriptionId && e.assinaturaDireta }))}
        appUrl={appUrl}
      />
    </Cockpit>
  )
}
