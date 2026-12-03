// ⭐ R108 — QUEM decide se a faixa roxa aparece (Sprint Admin 2, 02/12/2026). O layout do dashboard
// desenha `<FaixaEntrarComo {...faixa}/>` sempre que isto não for null; a prova executa ESTA função
// (REGRA 3 — nunca grep no layout). Token com `imp` = sessão de socorro = faixa, sem exceção.
import type { TokenPayload } from '@/lib/auth'

export function faixaDaSessao(p: TokenPayload): { alvo: string; por: string; ate: number } | null {
  if (!p.imp) return null
  return { alvo: p.name, por: p.imp.por, ate: p.imp.ate }
}
