/**
 * ⭐ R84 — A PELE PRÓPRIA DA MESA (liberação do dono, 29/11: "não precisa seguir o modelo das
 * outras telas"). ÚNICA tela fora dos tokens da casa — e por isso os valores moram AQUI, copiados
 * do `:root` de `docs/conciliacao-referencia.html` (o guard compara valor por valor).
 * ⛔ Nenhum hex fora deste arquivo: `app/` e `components/` seguem sem cor cravada.
 */
export const PELE = {
  mesa: '#0D1424', mesa2: '#111A30', tinta: '#E8ECF6', tinta2: '#93A0BC', tinta3: '#5E6B8C',
  linha: '#1E2A47', banco: '#FFFFFF', papel: '#FBF6EC', papelb: '#EFE5D2',
  ink: '#101728', ink2: '#5A6578', ink3: '#8D96A8',
  ok: '#10B981', ok2: '#059669', okglow: 'rgba(16,185,129,.35)',
  rox: '#8B5CF6', rox2: '#7C3AED', amb: '#F59E0B', ros: '#F43F5E', ros2: '#E11D48',
  sh: '0 2px 6px rgba(0,0,0,.25),0 14px 34px rgba(0,0,0,.35)',
  shc: '0 1px 2px rgba(10,15,30,.06),0 8px 22px rgba(10,15,30,.10)',
} as const

/** os acabamentos do arquivo-lei (gradientes e selos), também por valor */
export const ACABAMENTO = {
  fundoDaMesa: `radial-gradient(1200px 500px at 70% -10%,rgba(139,92,246,.10),transparent 60%),radial-gradient(900px 400px at 10% 110%,rgba(16,185,129,.07),transparent 60%),linear-gradient(180deg,${PELE.mesa2},${PELE.mesa})`,
  fundoDoTurbo: `radial-gradient(1000px 420px at 50% -20%,rgba(16,185,129,.12),transparent 60%),linear-gradient(180deg,#0F1830,${PELE.mesa})`,
  okGo: 'linear-gradient(135deg,#34D399,#059669)', okGoTinta: '#04110B', okGoSombra: '0 0 0 6px rgba(16,185,129,.12),0 10px 26px rgba(16,185,129,.35)',
  okRox: 'linear-gradient(135deg,#A78BFA,#7C3AED)', okRoxTinta: '#160B2E', okRoxSombra: '0 0 0 6px rgba(139,92,246,.14),0 10px 26px rgba(139,92,246,.35)',
  barraFeitas: 'linear-gradient(90deg,#10B981,#059669)',
  btnLote: 'linear-gradient(135deg,#10B981,#059669)', btnLoteSombra: '0 8px 24px rgba(16,185,129,.35)',
  btnTurboFundo: 'rgba(139,92,246,.14)', btnTurboTinta: '#C4B5FD',
  ev: { bg: '#E7F6EF', cor: '#047857' }, evAmb: { bg: '#FDF1DC', cor: '#92610A' }, evRox: { bg: '#F1EAFE', cor: '#6D28D9' }, evRos: { bg: '#FDE7EC', cor: '#BE123C' },
  pos: '#047857', faixaFundo: 'rgba(16,185,129,.12)', faixaTinta: '#6EE7B7', vidro: 'rgba(255,255,255,.07)', vidro2: 'rgba(255,255,255,.05)',
  branco: '#fff', cbBorda: '#CBD5E1',
  banco_: {
    banrisul: 'linear-gradient(135deg,#0E2A66,#2E6BE0)', sicredi: 'linear-gradient(135deg,#0A3D2C,#1E8F63)',
    stone: 'linear-gradient(135deg,#1F2937,#4B5563)', caixa: 'linear-gradient(135deg,#3C4654,#7A8699)',
  },
} as const

/** o selo do banco pelo NOME da conta (o que o dono reconhece de longe) */
export function seloDoBanco(nome: string | null): string {
  const n = (nome ?? '').toLowerCase()
  if (n.includes('banrisul')) return ACABAMENTO.banco_.banrisul
  if (n.includes('sicredi')) return ACABAMENTO.banco_.sicredi
  if (n.includes('stone')) return ACABAMENTO.banco_.stone
  return ACABAMENTO.banco_.caixa
}
