// ⭐⭐ R239 ① ③ (v4 · parte 3, 24/12/2026) — A SUGESTÃO QUE A LINHA MOSTRA, e o porquê em até 2 fatos.
//
// O motor é o que existe (`rankear` / rota `…/que-produto`: código de barras → nome → histórico do fornecedor) — esta
// função só decide se a 1ª sugestão é FORTE o bastante pra aparecer na linha. ⛔ Nunca mapeia: "usar ↵" é o clique.
//
// A RÉGUA FOI MEDIDA (B2, prod só-leitura, 24/12): 272 itens novos de verdade em 90 dias (o motor reconstruído com o que
// sabia NAQUELE momento — o mapa que a própria escolha criou fica fora). O motor cru acerta 109, erra 137, cala 26 — e a
// 1ª sugestão só por "o fornecedor já entrega" acerta 3 de 113. Mostrando só quando a 1ª tem CÓDIGO DE BARRAS ou NOME
// parecido: acerta 106 · erra 27 · cala 139 (a linha mostra o botão de hoje). Sugestão fraca não aparece.
//
// PURO: sem banco (a tela importa daqui).
import type { Sugestao } from './que-produto'

/** A 1ª sugestão do motor, se ela é forte (código de barras ou nome parecido); senão null — e a linha mostra o botão de hoje. */
export function sugestaoQueAparece(sugestoes: readonly Sugestao[]): Sugestao | null {
  const top = sugestoes[0]
  return top && (top.motivos.includes('EAN') || top.motivos.includes('NOME')) ? top : null
}

/** o nome curto do fornecedor pra frase "X já entrega" (a 1ª palavra que diz alguma coisa) */
export function fornecedorCurto(nome: string): string {
  const ws = nome.trim().split(/\s+/).filter(Boolean)
  const w = ws.find((x) => x.replace(/[^\p{L}\p{N}]/gu, '').length >= 3) ?? ws[0] ?? ''
  return w.length > 18 ? `${w.slice(0, 17)}…` : w
}

/** R239 ① — o porquê em até 2 fatos, na ordem da força: código de barras · nome · fornecedor */
export function fatosDaSugestao(s: Pick<Sugestao, 'motivos'>, fornecedor: string): string[] {
  const out: string[] = []
  if (s.motivos.includes('EAN')) out.push('mesmo código de barras')
  if (s.motivos.includes('NOME')) out.push('nome parecido')
  if (s.motivos.includes('FORNECEDOR')) out.push(`${fornecedorCurto(fornecedor)} já entrega`)
  if (s.motivos.includes('BUSCA') && out.length < 2) out.push('achado na busca')
  return out.slice(0, 2)
}
