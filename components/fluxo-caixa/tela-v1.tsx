'use client'

/**
 * ⭐⭐ FLUXO DE CAIXA v1 — A TELA (28/11/2026, lei `docs/fluxo-referencia.html`, R67–R75) + o RADAR DE TUDO
 * (08/12/2026, lei `docs/fluxo-referencia-v1-2.html`, R147–R149).
 * Ordem: os 5 cartões (ENTROU verde · SAIU rosa · FALTOU · SALDO HOJE escuro · A PAGAR hero violeta) · chips
 * das contas na régua do saldo (R73/R149) · FORA DA CONTA (R74) · O RADAR · 14 DIAS (R147) · AS SEMANAS (R147⑤)
 * · A CURVA + SE NADA ENTRAR (R148) · a faixa dos mantidos e avisos · o dia a dia (R68) · seis meses (R73) ·
 * saídas/entradas por categoria · a fila viva (R70/R71/R75). "As próximas 4 semanas" morreu: o radar a substitui.
 * ⛔ VETOS VIVOS: R72 (faixa da folga) e a previsão de receita — a pontilhada é ARITMÉTICA (R148②), sem venda.
 * Container S24 (sem max-w próprio); celular com o dinheiro inteiro (S18); tema escuro pelos tokens.
 */
import { useState, type ReactNode } from 'react'
import { Card, Info, SH } from '@/components/emprestimos/visual'
import { CurvaDoCaixa, DiaADia, SeisMeses } from './graficos'
import { FilaViva, type CategoriaDoEscolhedor, type Resolver } from './fila-viva'
import { HeroAPagar, CartaoDoRadar, AsSemanas, FaixaDosMantidos, textoDoEntra } from './radar'
import { PALETA_FLUXO } from '@/lib/fluxo-caixa/paleta'
import { fmt, fmtK, fmtR, type ItemDaFila } from '@/lib/fluxo-caixa/regua-da-tela'
import type { RadarDeTudo, AvisosDoRadar, EntraDoDia } from '@/lib/fluxo-caixa/radar-de-tudo'
import type { BaixaDoRastro } from '@/lib/fluxo-caixa/baixa'
import { buildTransacoesURLParams } from '@/lib/transacoes/url-filters'

export interface LancamentoDaTela { id: string; data: string; conta: string; descricao: string; valor: number }
export interface GrupoDaTela { rotulo: string; total: number; n: number; sintetico: boolean; lancamentos: LancamentoDaTela[] }
export interface DadosDaTela {
  mes: string; hoje: string; emAndamento: boolean; contaId: string | null
  contas: Array<{ id: string; nome: string; saldo: number }>
  investimentos: Array<{ id: string; nome: string; saldo: number }>
  entrou: number; saiu: number; resultado: number; nEntradas: number; nSaidas: number
  venda: number; dividaAMenos: number; saldoHoje: number; nContasDoSaldo: number
  curva: Array<{ dia: string; saldo: number }>; fundo: { dia: string; saldo: number } | null
  dias: Array<{ dia: string; entrou: number; saiu: number; lancamentos: LancamentoDaTela[] }>
  foraDaConta: { texto: string; renovacao: { total: number; pares: number }; transferencias: { n: number; total: number }; renovacoesDoMes: Array<{ dia: string; entrou: number; saiu: number; diferenca: number; conta: string }> }
  informativas: GrupoDaTela[]; totalInformativo: number
  serie: Array<{ mes: string; entrou: number; saiu: number; resultado: number; completo: boolean; motivo: string | null }>
  saidas: GrupoDaTela[]; entradas: GrupoDaTela[]
  radar: RadarDeTudo; avisos: AvisosDoRadar; entra: EntraDoDia[] | null
  baixas: { lista: BaixaDoRastro[]; comProvaUnica: number }
  fila: ItemDaFila[]
  categorias: CategoriaDoEscolhedor[]
}

const MESNOME = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const rotuloMes = (m: string) => `${MESNOME[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const sinal = (n: number) => `${n < 0 ? '−' : ''}${fmt(Math.abs(n))}`
const CAT_SEM = 'A CLASSIFICAR'

/** PELE v1.1 — os cartões na MESMA régua (mesma altura, número 26px, sub de UMA linha só dado). SAIU e FALTOU com
 * pele rosa (FALTOU com fio rose no topo), SALDO escuro com borda clara (separa do band); o hero mora em `./radar` */
const VARIANTE = {
  verde: { bg: 'var(--flx-verde)', borda: '1px solid var(--flx-verde-borda)', kl: 'var(--emp-ink3)', kv: 'var(--flx-verde-kv)', ks: 'var(--flx-verde-ks)', sh: 'var(--flx-sh)' },
  rosa: { bg: 'var(--flx-rosa)', borda: '1px solid var(--flx-rosa-borda)', kl: 'var(--emp-ink3)', kv: 'var(--flx-rosa-kv)', ks: 'var(--flx-rosa-ks)', sh: 'var(--flx-sh)' },
  fio: { bg: 'var(--flx-rosa)', borda: '1px solid var(--flx-rosa-borda)', kl: 'var(--emp-ink3)', kv: 'var(--flx-rosa-kv)', ks: 'var(--flx-rosa-ks)', sh: 'inset 0 3px 0 var(--flx-fio),var(--flx-sh)' },
  escuro: { bg: 'var(--flx-escuro)', borda: '1px solid var(--flx-escuro-borda)', kl: 'var(--flx-escuro-kl)', kv: 'var(--flx-escuro-kv)', ks: 'var(--flx-escuro-ks)', sh: 'var(--flx-sh)' },
} as const

function Kpi({ t, k, v, s, info, kv }: { t: keyof typeof VARIANTE; k: string; v: string; s?: ReactNode; info?: ReactNode; kv?: string }) {
  const x = VARIANTE[t]
  return (
    <div className="relative flex min-h-[118px] min-w-0 flex-col justify-between overflow-hidden rounded-[18px] px-3.5 py-4 md:px-[18px]" style={{ background: x.bg, border: x.borda, boxShadow: x.sh }} data-card={t}>
      <div className="flex items-center gap-1.5 text-[9.5px] font-extrabold tracking-[.08em]" style={{ color: x.kl }}>{k}{info}</div>
      {/* S18 — o número inteiro, nunca "…": a fonte encolhe, o valor não */}
      <div className="num mt-1 whitespace-nowrap text-[18px] font-extrabold tracking-[-0.02em] sm:text-[22px] xl:text-[26px]" style={{ color: kv ?? x.kv }} data-kpi={k}>{v}</div>
      {/* sub de UMA linha, só dado (a explicação mora no ⓘ) */}
      <div className="num mt-[5px] flex min-h-[16px] items-center gap-1.5 overflow-hidden whitespace-nowrap text-[10.5px] font-bold md:text-[11px]" style={{ color: x.ks }} data-sub>{s}</div>
    </div>
  )
}

function Lancamentos({ ls }: { ls: readonly LancamentoDaTela[] }) {
  return (
    <div className="px-2.5 pb-2.5 pl-[22px]">
      {ls.slice().sort((a, b) => a.data.localeCompare(b.data)).map((l) => (
        <div key={l.id} className="flex items-baseline gap-2.5 py-1 text-[12.5px]" style={{ color: 'var(--emp-ink2)' }}>
          <span className="whitespace-nowrap">{ddmm(l.data)} · {l.conta}</span>
          <span className="min-w-0 truncate">{l.descricao}</span>
          {/* a prova (S19): o pagamento no extrato — é ver, não resolver */}
          <a href={`/transacoes?${buildTransacoesURLParams({ q: l.descricao })}`} className="whitespace-nowrap text-[11.5px] font-bold" style={{ color: 'var(--emp-ind)' }} aria-label="ver no extrato">extrato</a>
          <b className="num ml-auto whitespace-nowrap" style={{ color: 'var(--emp-ink)' }}>{sinal(l.valor)}</b>
        </div>
      ))}
    </div>
  )
}

function Ranking({ grupos, cor, destaque }: { grupos: readonly GrupoDaTela[]; cor: 'ind' | 'ver'; destaque?: string }) {
  const [aberto, setAberto] = useState<string | null>(null)
  const max = Math.max(1, ...grupos.map((g) => g.total))
  return (
    <div className="flex flex-col gap-1.5">
      {grupos.map((g) => {
        const cls = g.rotulo === CAT_SEM
        const open = aberto === g.rotulo
        return (
          <div key={g.rotulo} data-categoria={g.rotulo}>
            <button type="button" onClick={() => setAberto(open ? null : g.rotulo)}
              className="grid w-full grid-cols-[1fr_90px_auto] items-center gap-3 rounded-[12px] px-2.5 py-[7px] text-left sm:grid-cols-[1fr_120px_140px]"
              style={{ background: cls ? 'linear-gradient(90deg,var(--emp-ambbg),transparent 75%)' : destaque === g.rotulo ? 'var(--emp-suave)' : 'transparent' }}>
              <span className="min-w-0 text-[13.5px] font-bold" style={{ color: 'var(--emp-ink)' }}>{g.rotulo}
                <span className="block text-[11.5px] font-normal" style={{ color: 'var(--emp-ink3)' }}>{g.n} lançamento{g.n === 1 ? '' : 's'} ⌄</span></span>
              <span className="h-2.5 overflow-hidden rounded-full" style={{ background: 'var(--emp-trilho)' }}>
                <i className="block h-full rounded-full" style={{ width: `${Math.round((g.total / max) * 100)}%`, background: cls ? PALETA_FLUXO.barraAmb : cor === 'ver' ? PALETA_FLUXO.barraVerde : PALETA_FLUXO.barra }} />
              </span>
              <span className="num whitespace-nowrap text-right text-[13.5px] font-extrabold" style={{ color: 'var(--emp-ink)' }}>{fmt(g.total)}{cls ? <a href="#fila" className="ml-1.5 text-[12.5px] font-bold" style={{ color: 'var(--emp-ind)' }} onClick={(e) => e.stopPropagation()}>fila ⌄</a> : null}</span>
            </button>
            {open && <Lancamentos ls={g.lancamentos} />}
          </div>
        )
      })}
    </div>
  )
}

export function TelaDoFluxoV1({ d, empresaId, onMudou, mesesOpcoes, onMes, onConta, onExportar, resolver }: {
  d: DadosDaTela
  empresaId: string
  /** R150 — relê a tela depois de uma baixa (a linha some sozinha) */
  onMudou: () => void
  mesesOpcoes: readonly string[]
  onMes: (m: string) => void
  onConta: (id: string | null) => void
  onExportar: () => void
  resolver: Resolver
}) {
  const [diaAberto, setDiaAberto] = useState<string | null>(null)
  const [foraAberto, setForaAberto] = useState(false)
  const [radarAberto, setRadarAberto] = useState<string | null>(null)
  // R150④ — o painel VENCIDO nasce ABERTO (vencido verdadeiro nunca se esconde); fecha no "fechar ×"
  const [vencidoAberto, setVencidoAberto] = useState(true)
  const baixando = { empresaId, hoje: d.hoje, onMudou }
  const faltou = d.resultado < 0
  const doDia = d.dias.find((x) => x.dia === diaAberto)
  const nCats = d.saidas.length
  const corDoSaldo = (v: number) => (v < 0 ? 'var(--emp-ros)' : 'var(--emp-ver)')
  const MES = (MESNOME[Number(d.mes.slice(5, 7)) - 1] ?? '').slice(0, 3).toUpperCase()
  // R148② — a pontilhada só existe no mês corrente e na visão da empresa inteira (o compromisso não é de uma conta)
  const comFuturo = d.emAndamento && !d.contaId
  const futuro = comFuturo ? { pontos: d.radar.seNadaEntrar.pontos, marcos: d.radar.seNadaEntrar.marcos } : undefined
  const entra = textoDoEntra(d.entra)
  const abrirVencido = () => { setVencidoAberto(true); document.getElementById('radar')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  const chip = (ativo: boolean) => ativo
    ? { background: PALETA_FLUXO.primario, color: PALETA_FLUXO.branco, boxShadow: SH }
    : { background: 'var(--emp-card)', color: 'var(--emp-ink2)', boxShadow: SH }
  const naBand = { background: 'var(--flx-band-pill)', border: '1px solid var(--flx-band-pill-borda)', color: 'var(--flx-band-titulo)' }

  return (
    // ⛔ S24 — a largura da área útil: nenhum max-w próprio; o respiro lateral é o do shell
    // PELE v1.1 — o fundo vivo: wash --sky* na tela inteira (sangra até a borda da área útil, sem max-w — S24) e o
    // BAND índigo --band-* atrás do título; os 5 cartões flutuam metade dentro dele
    <div data-tela="fluxo-caixa" className="relative -mx-4 -mb-6 -mt-6 min-h-full px-4 pb-10 pt-6 lg:-mx-6 lg:-mb-8 lg:-mt-8 lg:px-6 lg:pt-8" style={{ color: 'var(--emp-ink)', background: 'var(--flx-sky)' }}>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[188px] sm:h-[168px]" style={{ background: 'var(--flx-band)' }} data-band />
      <header className="relative mb-4 mt-1 flex flex-wrap items-center gap-3" data-cabecalho>
        <h2 className="m-0 text-[22px] font-bold tracking-[-0.02em] md:text-[26px]" style={{ color: 'var(--flx-band-titulo)' }}>Fluxo de caixa</h2>
        <Info titulo="Fluxo de caixa"><p>Dinheiro que entrou e saiu das contas — não é o DRE. Conta só dinheiro de verdade.</p></Info>
        {d.emAndamento && <span className="rounded-full px-3 py-1 text-[11.5px] font-extrabold" style={naBand} data-badge>{MESNOME[Number(d.mes.slice(5, 7)) - 1]} em andamento · até {ddmm(d.hoje)}</span>}
        <div className="ml-auto flex gap-2.5">
          <select value={d.mes} onChange={(e) => onMes(e.target.value)} className="h-9 rounded-[12px] px-3 text-[13.5px] font-bold" style={naBand} aria-label="mês">
            {mesesOpcoes.map((m) => <option key={m} value={m} style={{ color: 'var(--emp-ink)', background: 'var(--emp-card)' }}>{rotuloMes(m)}</option>)}
          </select>
          <button type="button" onClick={onExportar} className="h-9 rounded-[12px] px-4 text-[13.5px] font-bold" style={naBand}>CSV</button>
        </div>
      </header>

      <div className="relative mb-3 grid grid-cols-2 items-stretch gap-2.5 md:gap-3 xl:grid-cols-[1fr_1fr_1fr_1.15fr_1.35fr]" data-hero>
        <Kpi t="verde" k={`ENTROU · ${MES}`} v={fmtR(d.entrou)}
          info={<Info titulo="Dinheiro real"><p>Entrou e Saiu contam só dinheiro de verdade: a renovação de limite do banco e as transferências entre as tuas contas ficam fora, declaradas na linha “fora da conta”.</p><p>Cada número abre a lista que o prova.</p></Info>}
          s={<><span className="truncate">{d.nEntradas} lançamentos · venda {fmtK(d.venda)}</span> · <a href="#entradas" style={{ color: 'inherit' }}>ver →</a></>} />
        <Kpi t="rosa" k={`SAIU · ${MES}`} v={fmtR(d.saiu)}
          s={<><span className="truncate">{d.nSaidas} lançamentos · {nCats} categorias</span> · <a href="#saidas" style={{ color: 'inherit' }}>ver →</a></>} />
        <Kpi t={faltou ? 'fio' : 'verde'} k={faltou ? 'FALTOU NO MÊS' : 'SOBROU NO MÊS'} v={`${faltou ? '−' : ''}${fmt(Math.abs(d.resultado))}`}
          s={d.dividaAMenos > 0 ? <><span data-amortizacao>amortização {fmtK(d.dividaAMenos)}</span>
            <Info titulo="Faltou ou sobrou"><p>Entrou menos saiu, no mês.</p><p>A amortização é a parte de capital das parcelas de empréstimo pagas no mês: saiu do caixa, mas é dívida a menos.</p></Info></> : undefined}
          info={d.dividaAMenos > 0 ? undefined : <Info titulo="Faltou ou sobrou"><p>Entrou menos saiu, no mês.</p></Info>} />
        <Kpi t="escuro" k={`SALDO HOJE · ${d.nContasDoSaldo} CONTA${d.nContasDoSaldo === 1 ? '' : 'S'}`} v={`${d.saldoHoje < 0 ? '−' : ''}${fmt(Math.abs(d.saldoHoje))}`}
          kv={d.saldoHoje < 0 ? undefined : 'var(--flx-verde-borda)'}
          info={<Info titulo="Saldo hoje"><p>A soma das contas de caixa — bancos e cofre. Os chips das contas somam exatamente este número.</p><p>Investimento (CDB) fica à parte, num chip próprio, fora da soma.</p></Info>}
          s={<><span className="truncate">{d.fundo ? <>fundo do mês {sinal(Math.round(d.fundo.saldo)).replace(/,00$/, '')} · dia {d.fundo.dia.slice(8, 10)}</> : null}{d.investimentos.length > 0 && <>{d.fundo ? ' · ' : ''}CDB à parte</>}</span></>} />
        <HeroAPagar radar={d.radar} onVencido={abrirVencido} />
      </div>

      {/* R73 — cada conta é uma lente: o chip filtra a tela inteira */}
      <div className="relative mb-3.5 flex flex-wrap gap-2" data-contas>
        <button type="button" onClick={() => onConta(null)} className="rounded-[12px] px-[13px] py-[7px] text-[12.5px] font-bold" style={chip(!d.contaId)}>todas as contas</button>
        {d.contas.map((c) => (
          <button key={c.id} type="button" onClick={() => onConta(c.id)} className="flex items-baseline gap-2 rounded-[12px] px-[13px] py-[7px] text-[12.5px]" style={chip(d.contaId === c.id)}>
            {c.nome} <b className="num" style={{ color: d.contaId === c.id ? PALETA_FLUXO.branco : corDoSaldo(c.saldo) }}>{sinal(c.saldo)}</b>
          </button>
        ))}
        {/* ⭐ R149 — INVESTMENT: chip próprio, FORA da soma (os chips acima somam o SALDO HOJE ao centavo) */}
        {d.investimentos.map((c) => (
          <button key={c.id} type="button" onClick={() => onConta(c.id)} className="flex items-baseline gap-2 rounded-[12px] border-[1.5px] border-dashed px-[13px] py-[6px] text-[12.5px]" data-investimento
            style={{ ...chip(d.contaId === c.id), borderColor: 'var(--emp-line)' }}>
            {c.nome} · bolso <b className="num" style={{ color: d.contaId === c.id ? PALETA_FLUXO.branco : 'var(--emp-ink2)' }}>{sinal(c.saldo)}</b>
          </button>
        ))}
      </div>

      {/* R74 — UMA linha muda de números; a explicação mora no ⓘ */}
      <div id="fora-da-conta" className="mb-3.5 rounded-[16px] px-[17px] py-[13px]" style={{ background: 'var(--emp-card)', boxShadow: SH }} data-fora-da-conta>
        <div className="flex flex-wrap items-baseline gap-3 text-[13px]">
          <span className="whitespace-nowrap rounded-full px-2.5 py-[3px] text-[10.5px] font-extrabold tracking-[.08em]" style={{ background: 'var(--emp-verbg)', color: 'var(--emp-ver)' }}>FORA DA CONTA</span>
          <span className="num" data-fora-texto>{d.foraDaConta.texto}</span>
          <button type="button" onClick={() => setForaAberto(!foraAberto)} className="whitespace-nowrap text-[13px] font-bold" style={{ color: 'var(--emp-ind)' }}>ver {foraAberto ? '⌃' : '→'}</button>
          <Info titulo="Renovação de limite"><p>Quando a Conta Única vira o ciclo, o banco “liquida” a operação velha e “abre” a nova no mesmo dia — parece mais de um milhão andando, mas é a mesma dívida trocando de contrato.</p><p>Só a diferença entre os dois valores é dinheiro novo (ou juro embutido) — ela entra na fila pra ganhar nome, seguindo a regra da Conta Única: só juros e tarifa são despesa.</p><p>As transferências entre as tuas contas também ficam fora: é o mesmo dinheiro mudando de bolso.</p></Info>
        </div>
        {foraAberto && (
          <div className="mt-2.5 text-[12.5px]" style={{ color: 'var(--emp-ink2)' }}>
            {d.foraDaConta.renovacoesDoMes.map((r) => (
              <div key={r.dia + r.conta} className="flex flex-wrap gap-2.5 py-1">{ddmm(r.dia)} · {r.conta} · renovação: entrou <b className="num" style={{ color: 'var(--emp-ink)' }}>{fmt(r.entrou)}</b> · saiu <b className="num" style={{ color: 'var(--emp-ink)' }}>{fmt(r.saiu)}</b> · diferença <b className="num" style={{ color: 'var(--emp-amb)' }}>{sinal(r.diferenca)}</b> na fila</div>
            ))}
            <div className="py-1">transferências entre contas próprias: {d.foraDaConta.transferencias.n} lançamentos · <b className="num" style={{ color: 'var(--emp-ink)' }}>{fmt(d.foraDaConta.transferencias.total)}</b></div>
            {d.informativas.map((g) => <div key={g.rotulo} className="py-1">{g.rotulo} · informativo: <b className="num" style={{ color: 'var(--emp-ink)' }}>{fmt(g.total)}</b></div>)}
          </div>
        )}
      </div>

      <CartaoDoRadar radar={d.radar} aberto={radarAberto} onAbrir={setRadarAberto} vencidoAberto={vencidoAberto} onVencido={setVencidoAberto} baixas={d.baixas.lista} baixando={baixando} />
      <AsSemanas radar={d.radar} />

      <Card id="curva" titulo={futuro ? 'A curva do caixa + se nada entrar' : 'A curva do caixa'} sub={d.contaId ? '1 conta' : `${d.nContasDoSaldo} contas`}
        dir={futuro && entra ? <span className="num text-[11px] font-extrabold" style={{ color: 'var(--emp-ink)' }} data-entra>ENTRA ~ média 8 semanas: {entra} ~</span> : undefined}
        info={<Info titulo="A curva do caixa"><p>O saldo somado das contas, dia a dia. O ponto mais fundo do mês e o hoje ficam marcados — é o mapa de quando o caixa aperta.</p>{futuro && <><p>A pontilhada é o saldo de hoje menos os compromissos do radar, dia a dia, sem contar nenhuma venda: o pior caso contratado. O vencido fica fora.</p><p>O “entra ~” é a média de venda de cada dia da semana nas últimas 8 semanas — estimativa.</p></>}</Info>}>
        <div className="hidden sm:block"><CurvaDoCaixa pontos={d.curva} fundo={d.fundo} futuro={futuro} /></div>
        <div className="sm:hidden"><CurvaDoCaixa pontos={d.curva} fundo={d.fundo} futuro={futuro} mini /></div>
        {futuro && (
          <div className="num mt-3.5 flex flex-wrap gap-2" data-se-nada>
            <span className="inline-flex items-center gap-2 rounded-[12px] px-[13px] py-[9px] text-[11.5px] font-extrabold" style={{ background: 'var(--emp-suave)' }}>passado = fato (linha cheia)</span>
            <span className="inline-flex items-center gap-2 rounded-[12px] px-[13px] py-[9px] text-[11.5px] font-extrabold" style={{ background: 'var(--flx-venc-bg)', color: 'var(--flx-venc)' }}>
              pontilhada = saldo de hoje − compromissos ~ · {futuro.marcos.map((m) => `${m.dia.slice(8, 10)}/${m.dia.slice(5, 7)} ${sinal(Math.round(m.saldo)).replace(/,00$/, '')} ~`).join(' · ')}
            </span>
            {d.radar.vencido.total > 0 && <button type="button" onClick={abrirVencido} className="inline-flex items-center gap-2 rounded-[12px] px-[13px] py-[9px] text-[11.5px] font-extrabold" style={{ background: 'var(--emp-suave)' }}>vencido {fmt(d.radar.vencido.total)} fora da curva</button>}
          </div>
        )}
      </Card>

      <FaixaDosMantidos avisos={d.avisos} onExportar={onExportar} baixando={baixando} />

      <Card id="dia-a-dia" titulo="O dia a dia" info={<Info titulo="O dia a dia"><p>Entrou × saiu, por dia. Clique num dia pra abrir os lançamentos.</p></Info>}>
        <DiaADia dias={d.dias} aberto={diaAberto} onAbrir={setDiaAberto} />
        <div className="mt-2 flex flex-wrap gap-[18px] text-[13px]" style={{ color: 'var(--emp-ink2)' }}>
          <span className="flex items-center gap-2"><span className="h-3.5 w-3.5 rounded-[5px]" style={{ background: 'var(--flx-in)' }} />entrou</span>
          <span className="flex items-center gap-2"><span className="h-3.5 w-3.5 rounded-[5px]" style={{ background: 'var(--flx-out)' }} />saiu</span>
        </div>
        {doDia && (
          <div className="mt-2.5 rounded-[12px]" style={{ background: 'var(--emp-suave)' }} data-dia-aberto={doDia.dia}>
            <div className="flex flex-wrap gap-3 px-2.5 pt-2.5 text-[13px] font-bold">dia {ddmm(doDia.dia)} · entrou <span className="num" style={{ color: 'var(--flx-in)' }}>{fmt(doDia.entrou)}</span> · saiu <span className="num" style={{ color: 'var(--flx-out)' }}>{fmt(doDia.saiu)}</span>
              <button type="button" onClick={() => setDiaAberto(null)} className="ml-auto text-[12.5px]" style={{ color: 'var(--emp-ind)' }}>fechar ⌃</button></div>
            <Lancamentos ls={doDia.lancamentos} />
          </div>
        )}
      </Card>

      <Card id="seis-meses" titulo="Seis meses — entrou × saiu" info={<Info titulo="Seis meses"><p>O mesmo motor da tela, mês a mês. Clique num mês pra abrir.</p></Info>}>
        <SeisMeses serie={d.serie} mesAtual={d.mes} onMes={onMes} />
      </Card>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_1fr]">
        <div id="saidas"><Card titulo="Saídas por categoria" sub={`${nCats} categorias`} info={<Info titulo="Saídas por categoria"><p>Nada agrupado em “outros”. Clique numa categoria pra abrir cada pagamento.</p></Info>}>
          <Ranking grupos={d.saidas} cor="ind" />
        </Card></div>
        <div id="entradas"><Card titulo="Entradas por categoria" sub={`${d.entradas.length} categorias`} info={<Info titulo="Entradas por categoria"><p>De onde o dinheiro vem.</p>{d.totalInformativo > 0 && <p>O informativo não soma no Entrou.</p>}</Info>}>
          <Ranking grupos={d.entradas} cor="ver" />
          {d.totalInformativo > 0 && (
            <div className="mt-3 flex flex-wrap items-baseline gap-3 rounded-[12px] px-3.5 py-2.5 text-[13px]" style={{ background: 'var(--emp-suave)' }}>
              <span className="rounded-full px-2.5 py-[3px] text-[10.5px] font-extrabold tracking-[.08em]" style={{ background: 'var(--emp-t-ind)', color: 'var(--emp-ind)' }}>INFORMATIVO</span>
              <span>{d.informativas.map((g) => g.rotulo).join(' · ')}: <b className="num">{fmt(d.totalInformativo)}</b></span>
            </div>
          )}
        </Card></div>
      </div>

      <div id="fila"><Card titulo="A classificar — fila com palpite">
        <FilaViva itens={d.fila} categorias={d.categorias} resolver={resolver} />
      </Card></div>
    </div>
  )
}
