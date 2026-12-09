// ⛔ AS TELAS DO GERENCIADOR ANTIGO QUE MORRERAM (mini de 08/12/2026 — dispensa do prazo pelo dono, 22:29).
// UMA porta pros redirects permanentes: o proxy pergunta aqui ANTES do rewrite do host do admin, então o
// atalho `/cupons` do host (que vira `/admin/cupons` no rewrite) e o endereço inteiro caem no MESMO destino.
// ⚠️ Só vale no HOST DO ADMIN: o app do cliente tem `/dashboard` e `/clientes` PRÓPRIOS (medido no nginx).
// ⚠️ `/admin/clientes` NÃO está aqui de propósito: é a única casa de "achar usuário por email" (7 dos 10
// usuários de prod não têm empresa — a Sala 2 não os alcança) e de "excluir usuário (cascata LGPD)" —
// regra de ouro do mini: função sem casa no admin novo não morre.

const MORTAS: ReadonlyArray<{ prefixo: string; destino: string }> = [
  { prefixo: '/admin/dashboard', destino: '/admin/visao' },
  { prefixo: '/admin/cupons', destino: '/admin/sala-de-cupons' },
]

/** destino do redirect permanente de uma rota morta do admin, ou null se a rota não morreu */
export function destinoDaRotaMorta(pathname: string): string | null {
  for (const m of MORTAS) {
    if (pathname === m.prefixo || pathname.startsWith(`${m.prefixo}/`)) return m.destino
  }
  return null
}
