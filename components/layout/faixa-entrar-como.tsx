'use client'
// ⭐⭐ R108 — A FAIXA ROXA do ENTRAR COMO (Sprint Admin 2, 02/12/2026; lei docs/admin-referencia.html).
// Fixa no topo, o tempo todo, enquanto a sessão de socorro existir: quem está vendo, como quem, e quanto
// falta. Chegou a 00:00 → a sessão acabou (o JWT expira junto) e a tela volta pro login. "sair" encerra
// na hora (rastro IMPERSONATE_FIM com a duração real).
import { useEffect, useState } from 'react'
import { formatarContagem } from '@/lib/format/duracao'
import s from './socorro.module.css'

export function FaixaEntrarComo({ alvo, por, ate }: { alvo: string; por: string; ate: number }) {
  const [agora, setAgora] = useState(() => Date.now())
  const [saindo, setSaindo] = useState(false)
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const seg = Math.max(0, Math.floor((ate - agora) / 1000))
  useEffect(() => {
    if (seg === 0) window.location.href = '/login'
  }, [seg])
  async function sair() {
    setSaindo(true)
    await fetch('/api/entrar-como/sair', { method: 'POST' }).catch(() => null)
    window.location.href = '/login'
  }
  return (
    <>
      <div className={s.faixa} data-testid="faixa-entrar-como" role="status">
        <span>👁 VOCÊ ESTÁ VENDO COMO {alvo} · admin {por} · tudo fica gravado</span>
        <span className={s.tempo}>expira em {formatarContagem(seg)}</span>
        <button className={s.sair} onClick={sair} disabled={saindo}>{saindo ? 'saindo…' : 'sair ⏎'}</button>
      </div>
      <div aria-hidden className={s.calco} />
    </>
  )
}
