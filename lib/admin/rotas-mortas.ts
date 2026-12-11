// ⛔ AS TELAS DO GERENCIADOR ANTIGO QUE MORRERAM (mini de 08/12/2026 — dispensa do prazo pelo dono, 22:29).
// UMA porta pros redirects permanentes: o proxy pergunta aqui ANTES do rewrite do host do admin, então o
// atalho `/cupons` do host (que vira `/admin/cupons` no rewrite) e o endereço inteiro caem no MESMO destino.
// ⚠️ Só vale no HOST DO ADMIN: o app do cliente tem `/dashboard` e `/clientes` PRÓPRIOS (medido no nginx).
// ⭐ R162③ (Admin v4, 11/12/2026): `/admin/clientes` MORREU — a exceção fichada no mini de 08/12 acabou: todo
// login (com e sem empresa), a busca por nome/e-mail e a exclusão LGPD moram na Sala 2 (#s2u). R95: nada se perdeu.
const MORTAS: ReadonlyArray<{ prefixo: string; destino: string }> = [
  { prefixo: '/admin/dashboard', destino: '/admin/visao' },
  { prefixo: '/admin/cupons', destino: '/admin/sala-de-cupons' },
  { prefixo: '/admin/clientes', destino: '/admin/empresas' },
]

/** destino do redirect permanente de uma rota morta do admin, ou null se a rota não morreu */
export function destinoDaRotaMorta(pathname: string): string | null {
  for (const m of MORTAS) {
    if (pathname === m.prefixo || pathname.startsWith(`${m.prefixo}/`)) return m.destino
  }
  return null
}
