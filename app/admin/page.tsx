// /admin (root) — Sprint 1.6.
// Redireciona pra /admin/visao (Sprint Admin 2: a SALA 1 é a porta de entrada) (proxy.ts já força auth gate).

import { redirect } from 'next/navigation'

export default function AdminRoot() {
  redirect('/admin/visao')
}
