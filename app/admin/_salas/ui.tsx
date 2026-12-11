// ⭐ peças comuns das salas (Sprint Admin 2) — o mastro do cockpit, o ⓘ da régua e os formatadores.
import Link from 'next/link'
import s from './salas.module.css'
import type { EstadoDaEmpresa } from '@/lib/admin/salas'

export { s }

const SALAS: Array<{ href: string | null; rotulo: string; breve?: string }> = [
  { href: '/admin/visao', rotulo: 'Visão' },
  { href: '/admin/empresas', rotulo: 'Empresas' },
  { href: '/admin/cobranca', rotulo: 'Cobrança' },
  { href: '/admin/catalogo', rotulo: 'Catálogo' },
  { href: '/admin/sala-de-cupons', rotulo: 'Cupons' },
  { href: null, rotulo: 'Rastro', breve: 'sprint 4' },
  { href: '/admin/visao#saude', rotulo: 'Saúde' },
]

export function Cockpit({ ativa, dono, papel = 'OWNER', children }: { ativa: 'Visão' | 'Empresas' | 'Cobrança' | 'Catálogo' | 'Cupons'; dono: string; papel?: 'OWNER' | 'OPERADOR'; children: React.ReactNode }) {
  return (
    <div className={s.raiz}>
      <div className={s.cock}>
        <span className={s.logo}>CAIXAOS</span>
        <span className={s.cr}>GERENCIADOR</span>
        <span className={s.host}>admin.caixaos.com.br</span>
        <nav className={s.nav} aria-label="salas do admin">
          {SALAS.map((x) =>
            x.href ? (
              <Link key={x.rotulo} href={x.href} className={x.rotulo === ativa ? s.on : undefined}>{x.rotulo}</Link>
            ) : (
              <span key={x.rotulo} className={s.breve} title={`chega no ${x.breve}`}>{x.rotulo}<small>{x.breve}</small></span>
            ),
          )}
        </nav>
        <span className={s.who}>
          {/* R162③ (11/12): a tela antiga de usuários morreu — todo login mora na Sala 2 (#s2u) */}
          logado: <b>{dono} · {papel}</b> · <Link href="/admin/empresas#s2u" className={s.velho}>Usuários</Link>
        </span>
      </div>
      <div className={s.inner}>{children}</div>
    </div>
  )
}

/** o ⓘ: a régua do número, legível no toque (details/summary — sem hover) */
export function Info({ regua }: { regua: string }) {
  return (
    <details className={s.info}>
      <summary aria-label="como este número é calculado">ⓘ</summary>
      <span className={s.regua}>{regua}</span>
    </details>
  )
}

export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const TZ = { timeZone: 'America/Sao_Paulo' } as const
export const dia = (d: Date | string) => new Date(d).toLocaleDateString('pt-BR', { ...TZ, day: '2-digit', month: '2-digit', year: '2-digit' })
export const diaHora = (d: Date | string) =>
  new Date(d).toLocaleString('pt-BR', { ...TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export function relativo(d: Date | string | null, agora: Date = new Date()): string {
  if (!d) return '—'
  const hoje = new Date(agora).toLocaleDateString('pt-BR', TZ)
  const ontem = new Date(agora.getTime() - 86_400_000).toLocaleDateString('pt-BR', TZ)
  const x = new Date(d).toLocaleDateString('pt-BR', TZ)
  if (x === hoje) return 'hoje'
  if (x === ontem) return 'ontem'
  return dia(d)
}

export const NOME_DO_PLANO: Record<string, string> = { inicio: 'Início', controle: 'Controle', inteligencia: 'Inteligência', performance: 'Performance' }

export function PilulaDoEstado({ estado, trialEndsAt }: { estado: EstadoDaEmpresa; trialEndsAt: Date | string | null }) {
  const m: Record<EstadoDaEmpresa, [string, string]> = {
    GRANTED: [s.pVer, 'GRANTED · cortesia'],
    PAGANTE: [s.pInd, 'PAGANTE'],
    INADIMPLENTE: [s.pRos, 'INADIMPLENTE'],
    TRIAL: [s.pInd, trialEndsAt ? `TRIAL até ${dia(trialEndsAt)}` : 'TRIAL'],
    TRIAL_VENCIDO: [s.pAmb, trialEndsAt ? `TRIAL VENCIDO ${dia(trialEndsAt)}` : 'TRIAL VENCIDO'],
    CANCELADA: [s.pGry, 'CANCELADA'],
    SUSPENSA: [s.pRos, 'SUSPENSA · só-leitura'],
    SEM_ASSINATURA: [s.pGry, 'SEM ASSINATURA'],
  }
  const [cls, txt] = m[estado]
  return <span className={`${s.pill} ${cls}`}>{txt}</span>
}
