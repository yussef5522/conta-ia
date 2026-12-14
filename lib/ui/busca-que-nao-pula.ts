/**
 * ⭐⭐ R189 (13/12/2026) — A BUSCA NÃO PULA. A porta única das telas com busca em lista:
 * /contas-a-pagar (R189), /transacoes e /clientes (R189 estendida).
 *
 * A lei: digitar nunca move a rolagem nem tira o foco; a lista filtra ESPERA_DA_BUSCA_MS depois da ÚLTIMA tecla;
 * a URL guarda a busca por `history.replaceState` (o Next sincroniza o `useSearchParams` SEM navegar — ⛔ nunca
 * `router.replace`, que é uma navegação suave + uma ida ao servidor por pausa); Esc e ✕ limpam sem perder o foco.
 */
import { useLayoutEffect, useState, type KeyboardEvent, type MouseEvent, type RefObject } from 'react'

/** a pausa depois da última tecla antes de ler a lista */
export const ESPERA_DA_BUSCA_MS = 250

/** grava os parâmetros na URL sem navegar e sem rolar; nada mudou → não toca no histórico */
export function gravarNaUrl(sp: URLSearchParams): void {
  const qs = sp.toString()
  const alvo = qs ? `?${qs}` : window.location.pathname
  const agora = window.location.search
  if ((qs ? agora === alvo : agora === '')) return
  window.history.replaceState(null, '', alvo)
}

/** Esc no campo da busca: limpa (o foco fica). Vazio → deixa o Esc seguir (fechar/desfocar de quem quiser). */
export function escLimpaBusca(e: KeyboardEvent<HTMLInputElement>, valor: string, limpar: () => void): void {
  if (e.key !== 'Escape' || !valor) return
  e.preventDefault()
  e.stopPropagation() // o atalho global de Esc (desfocar) não pode roubar o foco
  limpar()
}

/** o ✕: `onMouseDown` segura o foco no campo (o botão some ao limpar — o foco cairia no <body>) */
export function seguraFoco(e: MouseEvent<HTMLElement>): void {
  e.preventDefault()
}

/** o ✕: limpa e devolve o foco ao campo vizinho sem rolar */
export function limparEFocar(e: MouseEvent<HTMLElement>, limpar: () => void): void {
  limpar()
  const campo = e.currentTarget.parentElement?.querySelector('input') as HTMLInputElement | null
  campo?.focus({ preventScroll: true })
}

/**
 * A lista NUNCA encolhe enquanto a tela vive: busca/filtro/página com menos linhas deixariam a página mais curta
 * que a rolagem atual, e o navegador cortaria a rolagem (o mesmo pulo, por outro caminho). O piso é a MAIOR altura
 * já desenhada da lista; `zerarCom` (a empresa) recomeça a régua. Devolve o `minHeight` do contêiner da lista.
 */
export function useListaQueNaoEncolhe(ref: RefObject<HTMLElement | null>, zerarCom: unknown): number | undefined {
  const [piso, setPiso] = useState<number | undefined>(undefined)
  const [dono, setDono] = useState(zerarCom)
  if (dono !== zerarCom) { setDono(zerarCom); setPiso(undefined) }
  useLayoutEffect(() => {
    const h = ref.current?.offsetHeight ?? 0
    if (h > (piso ?? 0)) setPiso(h)
  })
  return piso
}
