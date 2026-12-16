/**
 * ⭐ R204 ④ — A PELE DOS DIÁLOGOS da Contas a Pagar (editar · marcar paga · efetivar · pagar em lote · confirmar):
 * neste sprint SÓ a pele muda (tokens, botão e campo da família); layout e campos ficam 1:1 (redesenho = emenda).
 * O diálogo nasce num portal, fora da tela — o `data-tela` no conteúdo é o que traz a pele da família até ele.
 * UMA porta: os 4 diálogos e o ConfirmDialog leem daqui.
 */
export const PELE_DO_DIALOGO = {
  'data-tela': 'contas-a-pagar',
  'data-pele-dialogo': '',
  style: { background: 'var(--rcb-sf)', border: '1px solid var(--rcb-line)', borderRadius: 20, boxShadow: 'var(--rcb-pop)', color: 'var(--rcb-ink)' },
} as const
export const BOTAO_DO_DIALOGO = { cancelar: 'btn ghost', primario: 'btn pri', pagar: 'btn go', perigo: 'btn ros' } as const
