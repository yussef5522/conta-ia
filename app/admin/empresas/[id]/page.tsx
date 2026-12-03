// ⭐⭐ SALA 3 — A FICHA DA EMPRESA (Sprint Admin 2, 02/12/2026; lei docs/admin-referencia.html R107 · R108 · R109).
// O coração do suporte: assinatura (contrato guardado) + ações, usuários + socorro, e a linha do tempo
// lida do rastro real. Funciona no telefone (a grade empilha).
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/db'
import { exigirOwnerNaPagina } from '@/lib/admin/guarda'
import { lerFicha } from '@/lib/admin/ficha'
import { Cockpit, s } from '../../_salas/ui'
import { FichaDaEmpresa } from './ficha-cliente'

export const dynamic = 'force-dynamic'

export default async function FichaPage({ params }: { params: Promise<{ id: string }> }) {
  const dono = await exigirOwnerNaPagina()
  if (!dono) return <p style={{ padding: 40 }}>403 — só o OWNER do painel vê as salas. (Tentativa registrada no rastro.)</p>
  const { id } = await params
  const ficha = await lerFicha(prisma, id)
  if (!ficha) notFound()
  return (
    <Cockpit ativa="Empresas" dono={dono.name}>
      <div className={s.secl}>Sala 3 — a ficha da empresa (tudo se resolve aqui — R107 · R108)</div>
      <FichaDaEmpresa ficha={JSON.parse(JSON.stringify(ficha))} />
    </Cockpit>
  )
}
