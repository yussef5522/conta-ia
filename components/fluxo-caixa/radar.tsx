'use client'

/**
 * ⭐⭐⭐ R147/R148 — O RADAR DE TUDO QUE VEM, na geometria da lei (`docs/fluxo-referencia-v1-2.html`).
 * O radar de 14 dias (VENCIDO rose listrado SEMPRE à esquerda, barras empilhadas por fonte, total em cima,
 * clique abre o dia embaixo), as semanas até +8 (★ na semana da bomba, os 3 maiores em chips) e a faixa
 * dos mantidos com os avisos de estado. ⛔ Zero prosa: a explicação mora no ⓘ. Cor só por token --flx-*.
 * ⛔ R148: "~" em toda parcela pós-fixada; o tooltip é o padrão v1.4 das Vendas (nome do dia · valor).
 */
import { useState } from 'react'
import { Info, SH } from '@/components/emprestimos/visual'
import { textoDoBalao, ladoDoBalao } from '@/components/vendas/barras-do-periodo'
import { fmt, fmtK } from '@/lib/fluxo-caixa/regua-da-tela'
import { FONTES, type Fonte, type ItemDoRadar, type RadarDeTudo, type AvisosDoRadar } from '@/lib/fluxo-caixa/radar-de-tudo'
import type { BaixaDoRastro } from '@/lib/fluxo-caixa/baixa'
import { PainelVencido, ListaDeBaixas, InfoDaRolagem, baixasDoMes } from './painel-vencido'

/** R150 — o que as portas da baixa precisam: a empresa, o dia do Brasil e o "relê a tela" */
export interface Baixando { empresaId: string; hoje: string; onMudou: () => void }

export const COR_DA_FONTE: Record<Fonte, { cor: string; bg: string; ink: string; rotulo: string }> = {
  conta: { cor: 'var(--flx-conta)', bg: 'var(--flx-conta-bg)', ink: 'var(--flx-conta-ink)', rotulo: 'contas' },
  emprestimo: { cor: 'var(--flx-emp)', bg: 'var(--flx-emp-bg)', ink: 'var(--flx-emp)', rotulo: 'empréstimo' },
  cartao: { cor: 'var(--flx-cartao)', bg: 'var(--flx-cartao-bg)', ink: 'var(--flx-cartao-ink)', rotulo: 'cartão' },
  consorcio: { cor: 'var(--flx-cons)', bg: 'var(--flx-cons-bg)', ink: 'var(--flx-cons)', rotulo: 'consórcio/cap.' },
}
const DOW3 = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const dowDe = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay()
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
/** o total em cima da barra: inteiro pt-BR (28.589,57 → "28.590") */
const inteiro = (n: number) => Math.round(n).toLocaleString('pt-BR')
export const mesCurto = (ym: string) => MES3[Number(ym.slice(5, 7)) - 1]
export const VENCIDO = 'VENCIDO'

function Titulo({ cor, texto, info, dir }: { cor: string; texto: string; info?: React.ReactNode; dir?: React.ReactNode }) {
  return (
    <div className="mb-1.5 flex flex-wrap items-center gap-[9px]">
      <span className="inline-block h-2 w-2 flex-none rounded-full" style={{ background: cor }} />
      <span className="text-[10px] font-extrabold tracking-[.08em]" style={{ color: 'var(--emp-ink3)' }}>{texto}</span>
      {info}
      {dir && <><span className="flex-1" />{dir}</>}
    </div>
  )
}

const Amo = ({ children }: { children: React.ReactNode }) => (
  <span className="whitespace-nowrap rounded-full px-[7px] py-[2px] text-[9px] font-extrabold" style={{ background: 'var(--emp-neutro)', color: 'var(--emp-ink3)' }}>{children}</span>
)

/** o cartão-hero da lei: A PAGAR até o fim do mês, com a pill do vencido e o mês seguinte */
export function HeroAPagar({ radar, onVencido }: { radar: RadarDeTudo; onVencido: () => void }) {
  return (
    <div className="relative col-span-2 flex min-h-[118px] min-w-0 flex-col justify-between overflow-hidden rounded-[18px] px-[18px] py-4 text-white xl:col-span-1" style={{ background: 'var(--flx-hero)', boxShadow: 'var(--flx-hero-sh)' }} data-hero-apagar data-card="hero">
      <div className="text-[9.5px] font-extrabold tracking-[.08em]" style={{ color: 'var(--flx-hero-kl)' }}>A PAGAR · ATÉ {ddmm(radar.esteMes.ate)}</div>
      <div className="num mt-1 whitespace-nowrap text-[24px] font-extrabold tracking-[-0.02em] sm:text-[30px]" data-kpi="A PAGAR">R$ {fmt(radar.esteMes.total)}</div>
      <div className="num mt-[5px] truncate whitespace-nowrap text-[11px] font-bold" style={{ color: 'var(--flx-hero-ks)' }} data-sub>
        {/* R150④ — a pill só existe enquanto há vencido de verdade: baixou tudo, ela some sozinha */}
        {radar.vencido.total > 0 && (
          <button type="button" onClick={onVencido} className="inline-block rounded-full px-2.5 py-[3px] text-[10.5px] font-extrabold" style={{ background: 'rgba(255,255,255,.18)', color: 'var(--flx-hero-pill)' }} data-pill-vencido>vencido · {fmt(radar.vencido.total)}</button>
        )}
        {radar.vencido.total > 0 && ' · '}{mesCurto(radar.proximoMes.mes)} {fmt(radar.proximoMes.total)}
      </div>
    </div>
  )
}

/** uma linha do dia aberto: badge da fonte · quem · valor (· "~" quando estimado) */
function LinhaDoItem({ i, comData }: { i: ItemDoRadar; comData?: boolean }) {
  const f = COR_DA_FONTE[i.fonte]
  return (
    <div className="flex items-center gap-2.5 border-b py-[7px] text-[12.5px] font-bold last:border-0" style={{ borderColor: 'var(--emp-line)' }} data-item-fonte={i.fonte}>
      <span className="flex-none rounded-full px-[9px] py-[3px] text-[9.5px] font-extrabold" style={{ background: f.bg, color: f.ink }}>{f.rotulo}</span>
      <span className="min-w-0 truncate">{comData ? `${ddmm(i.vence)} · ` : ''}{i.href ? <a href={i.href} style={{ color: 'inherit' }}>{i.quem}</a> : i.quem}</span>
      <b className="num ml-auto inline-flex items-baseline gap-1.5 whitespace-nowrap">{i.rolagens?.length ? <InfoDaRolagem rolagens={i.rolagens} /> : null}{fmt(i.valor)}{i.estimado && <> <Amo>~ pós-fixado</Amo></>}</b>
    </div>
  )
}

/** o painel do dia aberto: contas do dia viram UMA linha (abre o Contas a Pagar); o resto, linha a linha */
function DiaAberto({ titulo, total, itens, vencido, onFechar }: { titulo: string; total: number; itens: readonly ItemDoRadar[]; vencido: boolean; onFechar: () => void }) {
  const [verContas, setVerContas] = useState(false)
  const contas = itens.filter((i) => i.fonte === 'conta')
  const outras = itens.filter((i) => i.fonte !== 'conta')
  const totalContas = Math.round(contas.reduce((s, i) => s + i.valor * 100, 0)) / 100
  type Linha = { k: 'item'; i: ItemDoRadar; v: number } | { k: 'contas'; v: number }
  const linhas: Linha[] = [...outras.map((i) => ({ k: 'item' as const, i, v: i.valor })), ...(contas.length ? [{ k: 'contas' as const, v: totalContas }] : [])]
    .sort((a, b) => b.v - a.v)
  const f = COR_DA_FONTE.conta
  return (
    <div className="num mt-4 rounded-[14px] border-[1.5px] px-[15px] py-3" style={{ borderColor: 'var(--flx-dia-borda)', background: 'var(--flx-dia-aberto)' }} data-dia-aberto-radar={titulo}>
      <div className="mb-1 flex items-baseline gap-[9px]">
        <span className="text-[10px] font-extrabold tracking-[.08em]" style={{ color: vencido ? 'var(--flx-venc)' : 'var(--flx-conta-ink)' }}>{titulo} · R$ {fmt(total)}</span>
        <span className="flex-1" />
        <button type="button" onClick={onFechar} className="whitespace-nowrap text-[10.5px] font-extrabold" style={{ color: 'var(--flx-emp)' }}>fechar ×</button>
      </div>
      {linhas.length === 0 && <div className="py-2 text-[12.5px] font-bold" style={{ color: 'var(--emp-ink3)' }}>—</div>}
      {linhas.map((l) => l.k === 'item' ? <LinhaDoItem key={l.i.id} i={l.i} comData={vencido} /> : (
        <div key="contas">
          <div className="flex items-center gap-2.5 border-b py-[7px] text-[12.5px] font-bold" style={{ borderColor: 'var(--emp-line)' }} data-item-fonte="conta">
            <span className="flex-none rounded-full px-[9px] py-[3px] text-[9.5px] font-extrabold" style={{ background: f.bg, color: f.ink }}>contas · {contas.length}</span>
            <button type="button" onClick={() => setVerContas(!verContas)} className="min-w-0 truncate text-left">{contas.length} conta{contas.length === 1 ? '' : 's'} {verContas ? '⌃' : '⌄'}</button>
            <a href="/contas-a-pagar" className="whitespace-nowrap text-[11.5px] font-extrabold" style={{ color: 'var(--flx-conta)' }}>abrir no Contas a Pagar →</a>
            <b className="num ml-auto whitespace-nowrap">{fmt(totalContas)}</b>
          </div>
          {verContas && <div className="pl-4">{[...contas].sort((a, b) => b.valor - a.valor).map((i) => <LinhaDoItem key={i.id} i={i} comData={vencido} />)}</div>}
        </div>
      ))}
    </div>
  )
}

/** R147②③ — o radar: VENCIDO + 14 dias, altura ∝ valor (base zero), pilha por fonte, total em cima */
export function RadarDe14Dias({ radar, aberto, onAbrir, vencidoAberto, onVencido, baixando }: {
  radar: RadarDeTudo; aberto: string | null; onAbrir: (dia: string | null) => void
  vencidoAberto: boolean; onVencido: (aberto: boolean) => void; baixando: Baixando
}) {
  const [hov, setHov] = useState<string | null>(null)
  // R150④ — a coluna rose só existe enquanto há vencido de verdade (zerou → some sozinha)
  const temVencido = radar.vencido.total > 0.005
  const colunas = [
    ...(temVencido ? [{ chave: VENCIDO, rotulo: 'VENCIDO', total: radar.vencido.total, porFonte: radar.vencido.porFonte, itens: radar.vencido.itens, dow: -1 }] : []),
    ...radar.dias.map((d) => ({ chave: d.dia, rotulo: `${DOW3[dowDe(d.dia)]} ${d.dia.slice(8, 10)}`, total: d.total, porFonte: d.porFonte, itens: d.itens, dow: dowDe(d.dia) })),
  ]
  // altura ∝ valor, base zero; o mais alto ocupa 72% (o total cabe em cima)
  const teto = Math.max(1, ...colunas.map((c) => c.total)) / 0.72
  const doAberto = colunas.find((c) => c.chave === aberto && c.chave !== VENCIDO)
  const tituloAberto = doAberto ? `${DOW3[doAberto.dow].toUpperCase()} ${ddmm(doAberto.chave)}` : ''
  return (
    <div data-radar>
      <div className="overflow-x-auto">
        <div className="num flex h-[150px] min-w-[600px] items-end gap-[7px] px-0.5 pb-[18px] pt-5" onMouseLeave={() => setHov(null)}>
          {colunas.map((c, idx) => {
            const h = (c.total / teto) * 100
            let base = 0
            const segs = c.chave === VENCIDO
              ? (c.total > 0 ? [{ k: 'v', bottom: 0, height: h, bg: 'var(--flx-venc-listra)' }] : [])
              : FONTES.filter((f) => c.porFonte[f] > 0).map((f) => {
                const alt = (c.porFonte[f] / teto) * 100
                const s = { k: f, bottom: base, height: alt, bg: COR_DA_FONTE[f].cor }
                base += alt
                return s
              })
            const sel = c.chave === VENCIDO ? vencidoAberto : aberto === c.chave
            const estimado = c.itens.some((i) => i.estimado)
            const balao = c.chave === VENCIDO ? `vencido · R$ ${fmt(c.total)}` : textoDoBalao({ diaDaSemana: c.dow, noGrafico: c.total, rateioDoBloco: null }, fmt)
            const lado = ladoDoBalao(idx, colunas.length, h)
            return (
              <button key={c.chave} type="button" className="relative h-full min-w-0 flex-1 cursor-pointer" onClick={() => (c.chave === VENCIDO ? onVencido(!sel) : onAbrir(sel ? null : c.chave))} onMouseEnter={() => setHov(c.chave)}
                aria-label={`${c.rotulo} · R$ ${fmt(c.total)}`} data-coluna={c.chave}>
                {sel && <span className="pointer-events-none absolute -inset-x-[3px] -bottom-[18px] -top-1.5 rounded-[10px] border-[1.5px] border-dashed" style={{ borderColor: 'var(--flx-dia-borda)' }} />}
                {segs.map((s, k) => (
                  <span key={s.k} className="absolute inset-x-0" style={{ bottom: `${s.bottom}%`, height: `${s.height}%`, background: s.bg, borderRadius: k === segs.length - 1 ? '7px 7px 0 0' : 0 }} />
                ))}
                {c.total > 0 && (
                  <i className="absolute -inset-x-4 text-center text-[9px] font-extrabold not-italic" style={{ bottom: `${h + 2}%`, color: c.chave === VENCIDO ? 'var(--flx-venc)' : 'var(--emp-ink2)' }}>{inteiro(c.total)}{estimado ? ' ~' : ''}{sel ? ' ▾' : ''}</i>
                )}
                <u className="absolute -bottom-4 -inset-x-3.5 whitespace-nowrap text-center text-[8px] font-extrabold no-underline" style={{ color: c.chave === VENCIDO ? 'var(--flx-venc)' : 'var(--emp-ink3)' }}>{c.rotulo}</u>
                {hov === c.chave && c.total > 0 && balao && (
                  <span className="pointer-events-none absolute z-10 whitespace-nowrap rounded-[9px] px-2.5 py-1.5 text-[11px] font-extrabold" data-balao
                    style={{
                      background: 'var(--emp-ink)', color: 'var(--emp-card)', boxShadow: SH,
                      ...(lado.vertical === 'baixo' ? { top: `${100 - h + 4}%` } : { bottom: `${h + 12}%` }),
                      ...(lado.horizontal === 'esquerda' ? { left: 0 } : lado.horizontal === 'direita' ? { right: 0 } : { left: '50%', transform: 'translateX(-50%)' }),
                    }}>{balao}{estimado ? ' ~' : ''}</span>
                )}
              </button>
            )
          })}
        </div>
      </div>
      {temVencido && vencidoAberto && (
        <PainelVencido itens={radar.vencido.itens} total={radar.vencido.total} empresaId={baixando.empresaId} hoje={baixando.hoje} onFechar={() => onVencido(false)} onMudou={baixando.onMudou} />
      )}
      {doAberto && <DiaAberto key={doAberto.chave} titulo={tituloAberto} total={doAberto.total} itens={doAberto.itens} vencido={false} onFechar={() => onAbrir(null)} />}
    </div>
  )
}

export function CartaoDoRadar({ radar, aberto, onAbrir, vencidoAberto, onVencido, baixas, baixando }: {
  radar: RadarDeTudo; aberto: string | null; onAbrir: (dia: string | null) => void
  vencidoAberto: boolean; onVencido: (aberto: boolean) => void; baixas: readonly BaixaDoRastro[]; baixando: Baixando
}) {
  const [verBaixas, setVerBaixas] = useState(false)
  // R151⑥ — o chip conta baixas + rolagens do MÊS; a lista também traz as vivas de antes (desfazíveis)
  const nVivas = baixas.filter((b) => !b.desfeitaEm).length
  const nBaixas = baixasDoMes(baixas, radar.hoje).length
  return (
    <section id="radar" className="mb-3 rounded-[18px] px-[17px] py-[15px]" style={{ background: 'var(--emp-card)', boxShadow: 'var(--flx-sh)' }}>
      <Titulo cor="var(--flx-conta)" texto="O RADAR · 14 DIAS"
        info={<Info titulo="O radar de tudo que vem"><p>Tudo que tem pra pagar, por dia: contas a pagar, parcelas de empréstimo, faturas de cartão e consórcio/capitalização. O vencido em aberto fica sempre à esquerda.</p><p>Fatura futura é piso: só as parcelas já conhecidas — compra nova ainda não entrou. Parcela pós-fixada leva “~”: o valor é estimado.</p><p>Nada daqui vira lançamento: é leitura das telas donas.</p></Info>}
        dir={
          <div className="num flex flex-wrap gap-[7px]" data-legenda>
            {FONTES.map((f) => (
              <span key={f} className="inline-flex items-center gap-[7px] rounded-full px-3 py-1.5 text-[10.5px] font-extrabold" style={{ background: 'var(--emp-suave)' }}>
                <i className="h-[9px] w-[9px] flex-none rounded-[3px]" style={{ background: COR_DA_FONTE[f].cor }} />{COR_DA_FONTE[f].rotulo} · {fmt(radar.esteMes.porFonte[f])}
              </span>
            ))}
            {radar.vencido.total > 0.005 && (
              <button type="button" onClick={() => onVencido(!vencidoAberto)} className="inline-flex items-center gap-[7px] rounded-full px-3 py-1.5 text-[10.5px] font-extrabold" style={{ background: 'var(--flx-venc-bg)', color: 'var(--flx-venc)' }} data-legenda-vencido>
                <i className="h-[9px] w-[9px] flex-none rounded-[3px]" style={{ background: 'var(--flx-venc)' }} />vencido · {fmt(radar.vencido.total)}
              </button>
            )}
            {nVivas > 0 && (
              <button type="button" onClick={() => setVerBaixas(!verBaixas)} className="inline-flex items-center gap-[7px] rounded-full border px-3 py-1.5 text-[10.5px] font-extrabold" style={{ background: 'var(--flx-pago-bg)', color: 'var(--flx-pago-ink)', borderColor: 'var(--flx-pago-borda)' }} data-chip-baixas>
                baixas · {nBaixas} ✓
              </button>
            )}
          </div>
        } />
      <RadarDe14Dias radar={radar} aberto={aberto} onAbrir={onAbrir} vencidoAberto={vencidoAberto} onVencido={onVencido} baixando={baixando} />
      {verBaixas && nVivas > 0 && <ListaDeBaixas baixas={baixas} empresaId={baixando.empresaId} hoje={baixando.hoje} onMudou={baixando.onMudou} />}
    </section>
  )
}

/** R147⑤ — as semanas até +8: mini-barra, ★ e barra rose na bomba, os 3 maiores como chips */
export function AsSemanas({ radar }: { radar: RadarDeTudo }) {
  const max = Math.max(1, ...radar.semanas.map((s) => s.total))
  const ultima = radar.semanas.at(-1)?.ate ?? radar.hoje
  return (
    <section id="semanas" className="mb-3 rounded-[18px] px-[17px] py-[15px]" style={{ background: 'var(--emp-card)', boxShadow: 'var(--flx-sh)' }}>
      <Titulo cor="var(--flx-emp)" texto={`AS SEMANAS · ATÉ ${ddmm(ultima)}`}
        info={<Info titulo="As semanas"><p>A soma de cada semana, de segunda a domingo, das mesmas 4 fontes do radar. A ★ marca a semana do maior compromisso isolado.</p><p>Os chips são os 3 maiores de cada semana. “~” = parcela pós-fixada, valor estimado.</p></Info>}
        dir={<span className="num text-[10px] font-extrabold tracking-[.08em]" style={{ color: 'var(--emp-ink)' }} data-meses>{mesCurto(radar.esteMes.mes).toUpperCase()} {fmt(radar.esteMes.total)} · {mesCurto(radar.proximoMes.mes).toUpperCase()} {fmt(radar.proximoMes.total)}</span>} />
      {radar.semanas.map((s) => (
        <div key={s.de} className="num flex flex-wrap items-center gap-2.5 border-b px-1.5 py-[9px] text-[12.5px] last:border-0 sm:flex-nowrap" style={{ borderColor: 'var(--emp-line)' }} data-semana={s.rotulo} data-estrela={s.estrela || undefined}>
          <span className="w-[92px] flex-none font-extrabold">{s.rotulo}{s.estrela ? ' ★' : ''}</span>
          <span className="h-[11px] min-w-[80px] flex-1 overflow-hidden rounded-full" style={{ background: 'var(--emp-trilho)' }}>
            <i className="block h-full rounded-full" style={{ width: `${(s.total / max) * 100}%`, background: s.estrela ? 'var(--flx-sem-bomba)' : 'var(--flx-sem)' }} />
          </span>
          <span className="w-[92px] flex-none text-right font-extrabold" style={{ color: s.estrela ? 'var(--flx-venc)' : undefined }}>{fmt(s.total)}</span>
          <span className="flex basis-full flex-wrap gap-[5px] sm:basis-auto sm:flex-[1.4]">
            {s.maiores.map((m, k) => (
              <span key={m.id} className="whitespace-nowrap rounded-full px-[9px] py-1 text-[9.5px] font-extrabold"
                style={s.estrela && k === 0 ? { background: 'var(--flx-venc-bg)', color: 'var(--flx-venc)' } : { background: 'var(--emp-suave)', color: 'var(--emp-ink2)' }}>
                {m.curto} {fmt(m.valor)}{m.estimado ? ' ~' : ''}
              </span>
            ))}
          </span>
        </div>
      ))}
    </section>
  )
}

/** a faixa dos mantidos (navegação pra o que segue abaixo) + os avisos de estado da empresa */
export function FaixaDosMantidos({ avisos, onExportar, baixando }: { avisos: AvisosDoRadar; onExportar: () => void; baixando: Baixando }) {
  const [verResto, setVerResto] = useState(false)
  const chip = 'whitespace-nowrap rounded-full border-[1.5px] px-3 py-[7px] text-[10.5px] font-extrabold'
  const est = 'num inline-flex items-center gap-2 rounded-[12px] px-[13px] py-[9px] text-[11.5px] font-extrabold'
  return (
    <div className="mb-3 rounded-[18px] px-[17px] py-[15px]" style={{ background: 'var(--emp-card)', boxShadow: 'var(--flx-sh)' }} data-mantidos>
    <div className="flex flex-wrap items-center gap-2">
      {[['o dia a dia →', '#dia-a-dia'], ['a curva ✓', '#curva'], ['seis meses →', '#seis-meses'], ['categorias →', '#saidas'], ['a classificar →', '#fila'], ['fora da conta ✓', '#fora-da-conta']].map(([t, h]) => (
        <a key={h} href={h} className={chip} style={{ borderColor: 'var(--emp-line)', color: 'var(--emp-ink)', background: 'var(--emp-card)' }}>{t}</a>
      ))}
      <button type="button" onClick={onExportar} className={chip} style={{ borderColor: 'var(--emp-line)', color: 'var(--emp-ink)', background: 'var(--emp-card)' }}>CSV</button>
      <span className="flex-1" />
      {/* R150 — o resto parado entra na MESMA régua: abre as linhas com as 2 portas */}
      {avisos.restoDeCartaoVencido != null && <button type="button" onClick={() => setVerResto(!verResto)} className={est} style={{ background: 'var(--flx-venc-bg)', color: 'var(--flx-venc)' }} data-aviso="cartao">cartão: resto vencido {fmt(avisos.restoDeCartaoVencido)} ⚠ {verResto ? '⌃' : '⌄'}</button>}
      {avisos.extratoAte && <a href="/imports" className={est} style={{ background: 'var(--emp-ambbg)', color: 'var(--flx-cartao-ink)' }} data-aviso="extrato">extrato até {ddmm(avisos.extratoAte)} — importar ⚠</a>}
    </div>
    {verResto && avisos.resto.length > 0 && (
      <PainelVencido titulo="RESTO VENCIDO" itens={avisos.resto} total={avisos.restoDeCartaoVencido ?? 0} empresaId={baixando.empresaId} hoje={baixando.hoje} onFechar={() => setVerResto(false)} onMudou={baixando.onMudou} />
    )}
    </div>
  )
}

/** o "entra ~" do cabeçalho da curva: o dia da semana que menos e o que mais vende — sempre "~" */
export function textoDoEntra(entra: ReadonlyArray<{ dow: number; media: number }> | null): string | null {
  if (!entra || entra.length === 0) return null
  const ord = [...entra].sort((a, b) => a.media - b.media)
  const lo = ord[0], hi = ord[ord.length - 1]
  const um = (x: { dow: number; media: number }) => `${DOW3[x.dow]} ${fmtK(x.media)}`
  return lo.dow === hi.dow ? um(lo) : `${um(lo)} · ${um(hi)}`
}
