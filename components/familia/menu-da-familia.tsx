'use client'

/**
 * ⭐ R204 ② — O MENU ⋯ DA FAMÍLIA: UMA peça para Recebimentos e Contas a Pagar (a moldura `.menu` + fechar no
 * clique fora e no Esc). Os itens são de cada tela; a moldura e o comportamento moram aqui.
 */
import { forwardRef, useEffect, type ReactNode } from 'react'

export const MenuDaFamilia = forwardRef<HTMLDivElement, { onFechar: () => void; children: ReactNode; testid?: string; /** o clique no menu não sobe pra linha (Contas a Pagar: a linha abre/fecha no clique) */ pararClique?: boolean }>(
  function MenuDaFamilia({ onFechar, children, testid, pararClique }, ref) {
    useEffect(() => {
      const fora = (e: MouseEvent) => { if (ref && 'current' in ref && ref.current && !ref.current.contains(e.target as Node)) onFechar() }
      const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar() }
      document.addEventListener('mousedown', fora); document.addEventListener('keydown', esc)
      return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc) }
    }, [onFechar, ref])
    return <div className="menu" role="menu" ref={ref} data-testid={testid} onClick={pararClique ? (e) => e.stopPropagation() : undefined}>{children}</div>
  },
)
