/**
 * ⭐ A PALETA DA LEI DO FLUXO v1, POR VALOR (`docs/fluxo-referencia.html`, <style>: .ic-*, .rw .bar,
 * .btn.pri, .chipc.pri). ⛔ A catraca do hex cravado (`zero-hex-cravado`) proíbe cor literal em tela:
 * a tela pinta por AQUI ou pelos tokens `--emp-*` / `--flx-*`. O guard `fluxo-bate-com-a-lei` confere
 * cada gradiente contra o arquivo da lei.
 */
export const PALETA_FLUXO = {
  branco: '#fff',
  primario: 'linear-gradient(135deg,#4F46E5,#7C3AED)',
  icoVer: 'linear-gradient(135deg,#14B8A6,#0F766E)',
  icoRos: 'linear-gradient(135deg,#F43F5E,#BE123C)',
  icoAmb: 'linear-gradient(135deg,#F59E0B,#D97706)',
  icoInd: 'linear-gradient(135deg,#6366F1,#4F46E5)',
  barra: 'linear-gradient(90deg,#4F46E5,#7C3AED)',
  barraVerde: 'linear-gradient(90deg,#1FA471,#0F6A47)',
  barraAmb: 'linear-gradient(90deg,#F59E0B,#D97706)',
} as const
