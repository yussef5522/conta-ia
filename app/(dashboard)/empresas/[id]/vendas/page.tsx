'use client'

/**
 * ⭐⭐⭐ VENDAS — A TELA VIVA (R142–R146, 08/12/2026).
 * Lei: `docs/vendas-referencia-v1.html` (v1 APROVADA pelo dono 08/12 20:07, pentes 19:59 e 20:05).
 *
 * UM NÚMERO SÓ: tudo o que esta tela desenha sai de `GET /api/empresas/[id]/vendas`, que lê a
 * DONA ÚNICA (`VendaDiaria`) pelas portas de cada órgão (`lib/vendas/tela-de-vendas.ts`). A tela
 * NÃO soma dinheiro — ela desenha o payload.
 *
 * Régua dupla do dono: ZERO prosa (rótulo curto + número; a explicação mora no ⓘ, `title`) e
 * ZERO deserto (sem PDV, o órgão mostra a PORTA "ligar" e o que acende ao ligar).
 * Pele viva: cor POR SIGNIFICADO (índigo venda · verde banco · âmbar prazo · dourado recorde ·
 * rosa taxa/queda) — tokens `--vnd-*` (globals.css), valores = os da lei.
 *
 * R95: os 8 órgãos atuais atravessam (mês até agora · no ritmo fecha em · melhor dia ★ · semana ·
 * vendido/recebido/a caminho · calendário do período [o gráfico dia a dia] · como entrou · dia típico).
 */
import { use, useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { valorDoCartao } from '@/lib/custos-fixos/cartao-de-dono'
import { pctBR } from '@/lib/format/percentual'
import { fetchComTimeout } from '@/lib/http/fetch-com-timeout'
import { mesCorrente, mesVizinho, rotuloDoMes } from '@/lib/periodo/mes-corrente'
import { rotuloDoMeio, MEIOS } from '@/lib/vendas/meio'
import type { TelaDeVendas } from '@/lib/vendas/tela-de-vendas'
import type { DetalheDia } from '@/lib/vendas/detalhe-dia'
import type { FaixaVendidoRecebido } from '@/lib/vendas/recebido'
import s from './vendas.module.css'

type Periodo = 'DIA' | 'SEMANA' | 'MES' | 'DATAS'
type Estado = 'CARREGANDO' | 'OK' | 'FALHOU'
type DiaDoPayload = TelaDeVendas['dias'][number]

const CHIPS: { r: Periodo; rotulo: string }[] = [
  { r: 'DIA', rotulo: 'dia' },
  { r: 'SEMANA', rotulo: 'semana' },
  { r: 'MES', rotulo: 'mês' },
  { r: 'DATAS', rotulo: '📅 datas' },
]

const DOW = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const diaCurto = (iso: string) => `${DOW[new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${ddmm(iso)}`
/** ⭐ o número ao centavo (sem "R$") — a mesma régua do cartão (`valorDoCartao`), lado cheio */
const cent = (n: number | null | undefined) => (n == null ? '—' : (valorDoCartao(n)?.cheio ?? '—').replace(/^R\$\s?/, ''))
/** o número compacto das barras (13,1k) */
const k = (n: number | null | undefined) =>
  n == null ? '' : Math.abs(n) >= 1000 ? `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}k` : Math.round(n).toLocaleString('pt-BR')
const sinal = (p: number | null | undefined) => (p == null ? null : `${p >= 0 ? '↑' : '↓'} ${pctBR(Math.abs(p))}`)
const COR_DO_MEIO: Record<string, string> = {
  PIX: 'linear-gradient(90deg, var(--vnd-pulso), var(--vnd-sobe))',
  CARTAO: 'linear-gradient(90deg, var(--vnd-barra-fds), var(--vnd-venda))',
  DINHEIRO: 'linear-gradient(90deg, var(--vnd-recorde), var(--vnd-prazo))',
  OUTRO: 'linear-gradient(90deg, var(--vnd-tinta3), var(--vnd-tinta2))',
}

/**
 * ⭐ O RECORTE QUE A TELA PEDE — uma função, nunca lógica solta no `useCallback`.
 * ⛔⛔ DIA e SEMANA mandam o **NOME do período**, nunca a data: quem sabe que dia é hoje é o
 * SERVIDOR (*"o cronômetro é da tela, o instante é do servidor"*).
 */
export function recorteDoChip(
  p: Periodo,
  mes: string,
  datas: { de: string; ate: string },
): Record<string, string> {
  if (p === 'MES') return { mes }
  if (p === 'DIA' || p === 'SEMANA') return { periodo: p }
  return datas.de && datas.ate ? { de: datas.de, ate: datas.ate } : {}
}

export default function VendasPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  // ── REGRA 9: todos os hooks no topo ──
  const [mes, setMes] = useState(() => mesCorrente())
  const [periodo, setPeriodo] = useState<Periodo>('MES')
  const [de, setDe] = useState('')
  const [ate, setAte] = useState('')
  const [estado, setEstado] = useState<Estado>('CARREGANDO')
  const [erro, setErro] = useState('')
  const [dados, setDados] = useState<TelaDeVendas | null>(null)
  const [diaAberto, setDiaAberto] = useState<string | null>(null)
  const [ponteAberta, setPonteAberta] = useState(false)

  const carregar = useCallback(async () => {
    setEstado('CARREGANDO')
    // ⚠️ DATAS sem as duas pontas não chama a rota — e a tela DIZ o que falta
    if (periodo === 'DATAS' && (!de || !ate)) { setEstado('OK'); return }
    const q = new URLSearchParams(recorteDoChip(periodo, mes, { de, ate }))
    const r = await fetchComTimeout(`/api/empresas/${id}/vendas?${q}`)
    if (!r.ok) { setErro(r.erro ?? 'erro desconhecido'); setEstado('FALHOU'); return }
    setDados(r.data as TelaDeVendas)
    setEstado('OK')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, mes, periodo, de, ate])

  useEffect(() => { void carregar() }, [carregar])

  const d = dados
  const rotuloDoPeriodo = periodo === 'MES' ? rotuloDoMes(mes) : periodo === 'DIA' ? 'hoje' : periodo === 'SEMANA' ? 'semana' : de && ate ? `${ddmm(de)}–${ddmm(ate)}` : 'datas'

  return (
    <div className={`${s.tela} ${s.num}`} data-testid="tela-vendas">
      {/* ─────────── TOPO: período · HOJE AO VIVO ─────────── */}
      <div className={s.card}>
        <div className={s.top}>
          <h1 className={s.bl} style={{ fontSize: 12, color: 'var(--vnd-tinta)' }}>vendas</h1>
          {CHIPS.map((c) => (
            <button key={c.r} type="button" className={`${s.tchip} ${periodo === c.r ? s.on : ''}`} onClick={() => setPeriodo(c.r)}>{c.rotulo}</button>
          ))}
          {periodo === 'MES' && (
            <span className={s.top} style={{ gap: 4 }}>
              <button type="button" className={s.tchip} aria-label="mês anterior" onClick={() => setMes((m) => mesVizinho(m, -1))}>‹</button>
              <span className={`${s.tchip} ${s.on}`}>{rotuloDoMes(mes)}</span>
              <button type="button" className={s.tchip} aria-label="próximo mês" onClick={() => setMes((m) => mesVizinho(m, 1))}>›</button>
            </span>
          )}
          {periodo === 'DATAS' && (
            <span className={s.top} style={{ gap: 4 }}>
              <input type="date" aria-label="de" className={s.tchip} value={de} onChange={(e) => setDe(e.target.value)} />
              <input type="date" aria-label="até" className={s.tchip} value={ate} onChange={(e) => setAte(e.target.value)} />
            </span>
          )}
          <Info>{'Vendido = o que o PDV registrou no dia (sem PDV: o extrato, com ~). Recebido = o que o extrato já pagou. Caiu no banco = crédito de receita pela data do banco (a régua do fluxo).'}</Info>
          {d && <HojeAoVivo d={d} id={id} />}
        </div>
      </div>

      {estado === 'CARREGANDO' && !d && <div className={s.card} data-testid="carregando"><span className={s.bl}>carregando…</span></div>}
      {estado === 'FALHOU' && <div className={s.card}><span className={s.dn}>{erro}</span> <button type="button" className={s.fact} onClick={() => void carregar()}>tentar de novo</button></div>}
      {periodo === 'DATAS' && (!de || !ate) && <div className={s.card}><span className={s.bl}>escolha de e até</span></div>}

      {d && (
        <>
          <EstadosDaEmpresa d={d} id={id} />
          <OsQuatroCartoes d={d} rotulo={rotuloDoPeriodo} onPonte={() => setPonteAberta((v) => !v)} ponteAberta={ponteAberta} />
          {ponteAberta && <PonteDoBalcao d={d} onFechar={() => setPonteAberta(false)} />}
          <Calendario d={d} rotulo={rotuloDoPeriodo} aberto={diaAberto} onAbrir={(dia) => setDiaAberto((x) => (x === dia ? null : dia))} />
          {diaAberto && <DiaAberto id={id} dia={diaAberto} d={d} onFechar={() => setDiaAberto(null)} onMudou={() => void carregar()} />}
          <div className={s.p3}>
            <ComoEntrou d={d} rotulo={rotuloDoPeriodo} />
            <DiaTipico d={d} />
            <HojePorHora d={d} id={id} />
          </div>
          <div className={`${s.p3} ${s.p3b}`}>
            <TopProdutos d={d} id={id} rotulo={rotuloDoPeriodo} />
            <BancoXPdv d={d} onAbrir={(dia) => setDiaAberto(dia)} />
            <PerfilDeRecebimento d={d} id={id} onMudou={() => void carregar()} />
          </div>
        </>
      )}
    </div>
  )
}

/* ═══════════════ ① HOJE AO VIVO (a régua do ao-vivo da Suit) ═══════════════ */
function HojeAoVivo({ d, id }: { d: TelaDeVendas; id: string }) {
  const v = d.aoVivo
  if (!v) return null
  const comp = v.mesmoDiaPassado
  const pct = comp?.pct == null ? null : v.fonte === 'SUIT' ? comp.pct / 100 : comp.pct
  if (v.fonte === 'EXTRATO') {
    return (
      <div className={s.hoje} data-testid="hoje-ao-vivo">
        <span><span className={s.hl}>HOJE · EXTRATO D+0</span><br /><b>{cent(v.vendido)}</b>{' '}
          {pct != null && <span className={pct >= 0 ? s.up : s.dn}>{sinal(pct)} vs {DOW[new Date(`${comp!.dia}T12:00:00Z`).getUTCDay()]}. passada</span>}</span>
      </div>
    )
  }
  return (
    <div className={s.hoje} data-testid="hoje-ao-vivo">
      <span><span className={s.pulse} /><span className={s.hl}>HOJE · {v.fechado ? 'FECHADO' : `ATÉ ${v.agora}`}</span><br />
        <b>{cent(v.vendido)}</b>{' '}
        {pct != null && <span className={pct >= 0 ? s.up : s.dn}>{sinal(pct)} vs {DOW[new Date(`${comp!.dia}T12:00:00Z`).getUTCDay()]}. passada</span>}
      </span>
      <span><span className={s.hl}>PEDIDOS</span><br /><span className={s.m}>{v.pedidos} · ticket {cent(v.ticket)}</span></span>
      <span><span className={s.hl}>PICO</span><br /><span className={s.m}>{v.pico ? `${v.pico.hora} · ${k(v.pico.valor)}` : '—'}</span></span>
      <span><Link href={`/empresas/${id}/estoque/vendas/suit`}>ao vivo ›</Link><br /><Link href={`/empresas/${id}/estoque/vendas/suit`}>fechar o dia ›</Link></span>
    </div>
  )
}

/* ═══════════════ ⑪ ESTADO NUNCA É BURACO ═══════════════ */
function EstadosDaEmpresa({ d, id }: { d: TelaDeVendas; id: string }) {
  const semPdv = !d.temPdv
  if (!semPdv && !d.extratoAtrasado && d.cobertura.pedemImport === 0) return null
  return (
    <div className={s.card} data-testid="estados">
      <div className={s.top}>
        {semPdv && (
          <span className={s.est} data-testid="porta-pdv">PDV · não ligado — liga e acende: hoje ao vivo · ticket · produtos
            <Link className={s.fact} href={`/empresas/${id}/estoque/vendas`}>ligar →</Link></span>
        )}
        {d.extratoAtrasado && d.extratoAte && (
          <Link className={`${s.est} ${s.estAt}`} data-testid="extrato-atrasado" href={`/empresas/${id}/contas`}>extrato até {ddmm(d.extratoAte)} — importar ⚠</Link>
        )}
        {d.cobertura.pedemImport > 0 && (
          <Link className={`${s.est} ${s.estAt}`} href={`/empresas/${id}/estoque/vendas`}>{d.cobertura.pedemImport} dia(s) · importar ⚠</Link>
        )}
      </div>
    </div>
  )
}

/* ═══════════════ ② OS QUATRO CARTÕES (nunca uma fileira toda branca) ═══════════════ */
function OsQuatroCartoes({ d, rotulo, onPonte, ponteAberta }: { d: TelaDeVendas; rotulo: string; onPonte: () => void; ponteAberta: boolean }) {
  const periodo = d.cartoes.find((c) => c.qual === 'periodo')
  const proj = d.cartoes.find((c) => c.qual === 'projecao')
  const melhor = d.cartoes.find((c) => c.qual === 'melhorDia')
  const pV = d.anterior.pctVendido
  const pC = d.anterior.pctCaiu
  return (
    <div className={s.kgrid} data-testid="os-quatro-cartoes">
      <div className={`${s.k} ${s.hero}`} data-orgao="mes-ate-agora">
        <div className={s.kl}>vendeu · {rotulo}</div>
        <div className={`${s.kv} ${s.big}`} data-testid="vendeu">{periodo?.valor == null ? '—' : `R$ ${cent(periodo.valor)}`}</div>
        <div className={s.ks}>{pV != null && <span className={s.pill}>{sinal(pV)} vs {d.anterior.rotulo}</span>} {d.anterior.vendido != null && <>· {cent(d.anterior.vendido)}</>}{' '}<span title={periodo?.sub}>· {periodo?.sub}</span></div>
      </div>
      <button type="button" className={`${s.k} ${s.verde}`} data-testid="caiu-no-banco" onClick={onPonte} aria-expanded={ponteAberta}>
        <div className={s.kl}>caiu no banco · {rotulo}</div>
        <div className={s.kv}>{cent(d.caiu)}</div>
        <div className={s.ks}>{pC != null && <span className={pC >= 0 ? s.up : s.dn}>{sinal(pC)}</span>} · <span className={s.fact}>do balcão ao banco →</span></div>
      </button>
      <div className={`${s.k} ${s.ouro}`} data-orgao="melhor-dia">
        <div className={s.kl}>melhor dia ★</div>
        <div className={s.kv}>{melhor?.valor == null ? '—' : cent(melhor.valor)}</div>
        <div className={s.ks}>{melhor?.sub}</div>
      </div>
      <div className={`${s.k} ${s.ritmo}`} data-orgao="no-ritmo">
        <div className={s.kl}>no ritmo fecha em</div>
        <div className={s.kv}>{proj?.valor == null ? '—' : `~${cent(proj.valor)}`}</div>
        <div className={s.ks} title={proj?.sub}>{proj?.valor == null ? (d.recorte.ehMesInteiro ? 'mês fechado' : 'só no mês') : 'projeção viva'}</div>
      </div>
    </div>
  )
}

/* ═══════════════ ⑦ A PONTE DO BALCÃO AO BANCO — NO CLIQUE, nunca fixa ═══════════════ */
function PonteDoBalcao({ d, onFechar }: { d: TelaDeVendas; onFechar: () => void }) {
  const cls = (q: string) => (q === 'pdv' ? s.src : q === 'taxas' ? s.taxa : q === 'banco' ? s.ok : q === 'venda' ? s.src : s.prazo)
  return (
    <div className={s.card} data-testid="ponte">
      <div className={s.cab}><span className={s.dot} style={{ background: 'var(--vnd-sobe)' }} /><span className={s.bl}>do balcão ao banco</span>
        <Info>{'PDV = o que o caixa registrou (produtos). Taxas = a diferença até a venda gravada. De antes = crédito do período que era venda anterior; pra depois = venda do período que cai depois. Banco = crédito de receita pela data do banco. Cada degrau é a diferença dos vizinhos: fecha ao centavo.'}</Info>
        <span className={s.mola} /><button type="button" className={s.fact} onClick={onFechar}>fechar ×</button></div>
      <div className={s.ponte}>
        {d.ponte.map((p, i) => (
          <span key={p.qual} style={{ display: 'contents' }}>
            {i > 0 && <span className={s.px}>{p.total ? '=' : p.valor >= 0 ? '+' : '−'}</span>}
            <span className={`${s.pn} ${cls(p.qual)}`} data-degrau={p.qual}>
              <span className={s.pl}>{p.rotulo}</span>
              <b>{p.total ? cent(p.valor) : cent(Math.abs(p.valor))}</b>
            </span>
          </span>
        ))}
      </div>
    </div>
  )
}

/* ═══════════════ ③ O CALENDÁRIO DO PERÍODO — vivo: barras dia a dia (R143 ③) ═══════════════ */
function Calendario({ d, rotulo, aberto, onAbrir }: { d: TelaDeVendas; rotulo: string; aberto: string | null; onAbrir: (dia: string) => void }) {
  const [hov, setHov] = useState<string | null>(null)
  const segurar = useRef<ReturnType<typeof setTimeout> | null>(null)
  const segurou = useRef(false)
  const valorDaBarra = (x: DiaDoPayload) => (x.total ?? 0) + (x.blocoValor ?? 0)
  const max = d.dias.reduce((a, x) => Math.max(a, valorDaBarra(x)), 0)
  const semana = d.cartoes.find((c) => c.qual === 'semana')
  return (
    <div className={s.card} data-orgao="calendario">
      <div className={s.cab}>
        <span className={s.dot} style={{ background: 'var(--vnd-venda)' }} />
        <span className={s.bl}>{rotulo} · dia a dia</span>
        <LinhaDaFonte d={d} />
        <span className={s.mola} />
        <span className={s.bl} data-orgao="semana">semana <b style={{ color: 'var(--vnd-tinta)' }}>{semana?.valor == null ? '—' : cent(semana.valor)}</b>{semana?.delta && <span className={s.up}> {semana.delta}</span>}</span>
        <FaixaRecebido f={d.faixa} />
      </div>
      <div className={s.mbars} onMouseLeave={() => setHov(null)}>
        {d.dias.map((x) => {
          const v = valorDaBarra(x)
          const h = max > 0 ? Math.max(4, (v / max) * 100) : 4
          const fds = x.diaDaSemana === 0 || x.diaDaSemana === 6
          const classe = [s.mb,
            x.hoje ? s.hojeb : x.recorde ? s.best : x.fonte === 'BLOCO' ? s.bloco : x.total == null && x.blocoValor == null ? s.vazio : fds ? s.fds : '',
            hov === x.dia ? s.hov : '', aberto === x.dia ? s.aberto : ''].join(' ')
          const til = x.estimado ? '~' : ''
          const balao = `${diaCurto(x.dia)} · ${x.total != null ? `R$ ${cent(x.total)} ${til}` : x.blocoValor != null ? `bloco R$ ${cent(x.blocoValor)} ~` : x.fonte === 'BLOCO' ? 'no bloco' : x.hoje ? 'vendendo agora' : 'sem dado'}`
          return (
            <button
              key={x.dia}
              type="button"
              className={classe}
              style={{ height: `${x.total == null && x.blocoValor == null ? 4 : h}%` }}
              data-dia={x.dia}
              aria-label={balao}
              onMouseEnter={() => setHov(x.dia)}
              onTouchStart={() => { segurou.current = false; segurar.current = setTimeout(() => { segurou.current = true; setHov(x.dia) }, 380) }}
              onTouchEnd={() => { if (segurar.current) clearTimeout(segurar.current) }}
              onClick={() => { if (segurou.current) { segurou.current = false; return } onAbrir(x.dia) }}
            >
              {hov === x.dia && <span className={s.tip}>{balao}</span>}
              {x.recorde && hov !== x.dia && <i>{k(x.total)} ★</i>}
              {x.pedeImport && <span className={s.alerta} title="importar ⚠">⚠</span>}
              <u>{Number(x.dia.slice(8, 10))}</u>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** a cobertura do período — o ⓘ que diz de onde vem cada número (abre por TOQUE) */
function LinhaDaFonte({ d }: { d: TelaDeVendas }) {
  const c = d.cobertura
  return (
    <details style={{ display: 'inline-block' }}>
      <summary className={s.amo} style={{ cursor: 'pointer', listStyle: 'none' }}>PDV {c.comPdv} · extrato ~{c.peloExtrato}{c.pedemImport > 0 ? ` · importar ⚠ ${c.pedemImport}` : ''}</summary>
      <span className={s.infPop}>de onde vem o número: PDV = o caixa registrou · ~ = o extrato estimou pelo perfil · listras = bloco do sábado/domingo</span>
    </details>
  )
}

/** ⑥ vendido · já recebido · a caminho — o vendido vem do CARTÃO (payload), nunca de uma soma local */
function FaixaRecebido({ f }: { f: FaixaVendidoRecebido }) {
  const v = valorDoCartao(f.vendido)
  return (
    <span className={s.bl} data-orgao="vendido-recebido">
      vendido <b style={{ color: 'var(--vnd-tinta)' }} title={v?.cheio}>{v ? v.cheio.replace(/^R\$\s?/, '') : '—'}</b>
      {' · '}já recebido <b style={{ color: 'var(--fam-verde-ink)' }}>{cent(f.recebido)}</b>
      {f.fracaoRecebida != null && <> · {pctBR(f.fracaoRecebida)}</>}
      {' · '}{f.aCaminho != null && f.aCaminho < 0 ? 'recebido a mais' : 'a caminho'} <b style={{ color: 'var(--fam-ambar-ink)' }}>{f.aCaminho == null ? '—' : cent(Math.abs(f.aCaminho))}</b>
      {f.extratoAte && <span className={s.amo} style={{ marginLeft: 6 }}>extrato está importado até {ddmm(f.extratoAte)}</span>}
      <details className={s.infd} style={{ marginLeft: 6 }}>
        <summary className={s.inf} aria-label="como eu conto o recebido">ⓘ</summary>
        <span className={s.infPop}>{f.frase}{f.blocoAtravessaBorda ? ' · um repasse do sábado/domingo atravessa a borda do recorte' : ''}</span>
      </details>
    </span>
  )
}

/* ═══════════════ ④ COMO ENTROU (o meio da VENDA) ═══════════════ */
function ComoEntrou({ d, rotulo }: { d: TelaDeVendas; rotulo: string }) {
  return (
    <div className={s.card} data-orgao="como-entrou">
      <div className={s.cab}><span className={s.dot} style={{ background: 'var(--vnd-sobe)' }} /><span className={s.bl}>como entrou · {rotulo}</span>
        <Info>{'O meio é da VENDA: a categoria declarada (Receita Pix → PIX) e, no PDV da Suit, o pagamento real. Sem sinal, a regra da conta.'}</Info></div>
      {d.meios.length === 0 ? <span className={s.est}>sem venda no período</span> : (
        <div className={s.meio}>
          {d.meios.map((m) => (
            <div key={m.meio} className={s.m1} data-meio={m.meio}>
              <span className={s.ml}>{rotuloDoMeio(m.meio)}</span>
              <span className={s.tr}><i style={{ width: `${Math.max(0, m.pct * 100)}%`, background: COR_DO_MEIO[m.meio] ?? COR_DO_MEIO.OUTRO }} /></span>
              <span className={s.pc}>{m.rotulo}</span>
              <span className={s.vv}>{cent(m.valor)}</span>
            </div>
          ))}
        </div>
      )}
      <div className={s.top} style={{ marginTop: 12 }}>
        <span className={s.est} style={{ flex: 1 }}>ticket médio<b>{d.ticketDoPeriodo == null ? '—' : cent(d.ticketDoPeriodo)}</b></span>
        <span className={s.est} style={{ flex: 1 }}>pedidos<b>{d.pedidosDoPeriodo == null ? '—' : d.pedidosDoPeriodo.toLocaleString('pt-BR')}</b></span>
      </div>
    </div>
  )
}

/* ═══════════════ ⑤ O DIA TÍPICO (seg→dom) ═══════════════ */
function DiaTipico({ d }: { d: TelaDeVendas }) {
  const t = d.semanaTipica
  return (
    <div className={s.card} data-orgao="dia-tipico">
      <div className={s.cab}><span className={s.dot} style={{ background: 'var(--vnd-tipico)' }} /><span className={s.bl}>o dia típico</span>
        <Info>{'média de cada dia da semana nos dias medidos do período (mínimo 2 amostras); o bloco do extrato não vira média'}</Info></div>
      <div className={s.dt7}>
        {t.barras.map((b) => (
          <div key={b.dow} className={`${s.d7} ${b.fds ? s.on : ''}`} style={{ height: `${Math.max(3, b.fracao * 100)}%` }} title={`${b.rotulo} · ${b.amostras} amostra(s)`}>
            {b.media != null && <i>{k(b.media)}</i>}<u>{b.rotulo}</u>
          </div>
        ))}
      </div>
      <div className={s.est} style={{ marginTop: 10 }}>fim de semana<b>{t.fdsPct == null ? '—' : `${pctBR(t.fdsPct)} do período`}</b></div>
    </div>
  )
}

/* ═══════════════ ⑦b HOJE POR HORA (a régua do ao-vivo) ═══════════════ */
function HojePorHora({ d, id }: { d: TelaDeVendas; id: string }) {
  const v = d.aoVivo
  if (!v || v.fonte !== 'SUIT') {
    return (
      <div className={s.card} data-orgao="hoje-por-hora">
        <div className={s.cab}><span className={s.dot} style={{ background: 'var(--vnd-banco-ink)' }} /><span className={s.bl}>hoje por hora</span></div>
        <span className={s.est}>PDV · não ligado<Link className={s.fact} href={`/empresas/${id}/estoque/vendas`}>ligar →</Link></span>
      </div>
    )
  }
  const max = v.porHora.reduce((a, h) => Math.max(a, h.valor ?? 0), 0)
  return (
    <div className={s.card} data-orgao="hoje-por-hora">
      <div className={s.cab}><span className={s.dot} style={{ background: 'var(--vnd-banco-ink)' }} /><span className={s.bl}>hoje por hora</span><span className={s.mola} />
        <span className={s.bl} style={{ color: 'var(--vnd-tinta)' }}>{v.pico ? `pico ${v.pico.hora} · ${k(v.pico.valor)}` : '—'}</span></div>
      <div className={s.dt7} style={{ height: 106 }}>
        {v.porHora.map((h) => (
          <div key={h.hora} className={`${s.d7} ${h.atual ? s.agora : v.pico && h.hora === v.pico.hora ? s.on : ''}`} style={{ height: `${max > 0 && h.valor ? Math.max(3, (h.valor / max) * 100) : 3}%` }} title={`${h.hora} · ${h.valor == null ? '—' : `R$ ${cent(h.valor)}`}`}>
            {v.pico && h.hora === v.pico.hora && <i>{k(h.valor)}</i>}<u>{h.hora}</u>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ═══════════════ ⑧ TOP PRODUTOS ═══════════════ */
function TopProdutos({ d, id, rotulo }: { d: TelaDeVendas; id: string; rotulo: string }) {
  const max = d.topProdutos[0]?.valor ?? 0
  return (
    <div className={s.card} data-orgao="top-produtos">
      <div className={s.cab}><span className={s.dot} style={{ background: 'var(--vnd-venda)' }} /><span className={s.bl}>top produtos · {rotulo}</span></div>
      {d.topProdutos.length === 0
        ? <span className={s.est}>PDV · não ligado<Link className={s.fact} href={`/empresas/${id}/estoque/vendas`}>ligar →</Link></span>
        : d.topProdutos.map((p, i) => (
          <div key={p.nome} className={s.tp}><span className={s.n}>{i + 1}</span><span className={s.nome} title={p.nome}>{p.nome}</span>
            <span className={s.tr}><i style={{ width: `${max > 0 ? (p.valor / max) * 100 : 0}%` }} /></span><b>{cent(p.valor)}</b></div>
        ))}
      {d.produtosNoPeriodo > 0 && <Link className={s.fact} style={{ display: 'inline-block', padding: '8px 4px 0' }} href={`/empresas/${id}/margem`}>▸ todos ({d.produtosNoPeriodo}) · margem por produto →</Link>}
    </div>
  )
}

/* ═══════════════ ⑨ BANCO × PDV, DIA A DIA ═══════════════ */
function BancoXPdv({ d, onAbrir }: { d: TelaDeVendas; onAbrir: (dia: string) => void }) {
  const SELO: Record<string, { cls: string; txt: (difPct: number | null) => string }> = {
    BATE: { cls: s.bOk, txt: () => 'bate ✓' },
    DIFERE: { cls: s.bAt, txt: (p) => `difere ${p == null ? '' : `${p >= 0 ? '+' : '−'}${pctBR(Math.abs(p))}`}` },
    AGUARDANDO: { cls: s.bAb, txt: () => 'aguardando banco' },
    NO_BLOCO: { cls: s.bAb, txt: () => 'no bloco' },
  }
  return (
    <div className={s.card} data-orgao="banco-x-pdv">
      <div className={s.cab}><span className={s.dot} style={{ background: 'var(--vnd-sobe)' }} /><span className={s.bl}>banco × PDV · dia a dia</span>
        <Info>{'PDV do dia contra o que o extrato atribuiu ao mesmo dia (pelo perfil). Bate = igual ao centavo; difere = a diferença, sem julgar (taxa esperada por meio: fichada).'}</Info></div>
      {d.conferencia.length === 0
        ? <span className={s.est}>PDV · não ligado</span>
        : d.conferencia.slice(0, 8).map((c) => (
          <div key={c.dia} className={s.lrow} data-conferencia={c.dia}>
            <span className={s.d}>{diaCurto(c.dia)}</span>
            <span>PDV {cent(c.pdv)}{c.caiuEm.length > 0 && <> → {c.caiuEm.map((x) => `${x.conta} ${ddmm(x.dia)}`).join(' · ')}</>}</span>
            <span><span className={`${s.badge} ${SELO[c.selo].cls}`}>{SELO[c.selo].txt(c.difPct)}</span></span>
            <button type="button" className={s.fact} style={{ textAlign: 'right' }} onClick={() => onAbrir(c.dia)}>abrir o dia →</button>
          </div>
        ))}
    </div>
  )
}

/* ═══════════════ ⑩ PERFIL DE RECEBIMENTO (R145) + lançar/excluir (⑫) ═══════════════ */
type FormRegra = { regraId?: string; bankAccountId: string; meio: string; diasUteisAtraso: number; recebeSabDom: boolean; vigenteDe: string; vigenteAte: string }

function PerfilDeRecebimento({ d, id, onMudou }: { d: TelaDeVendas; id: string; onMudou: () => void }) {
  const [editando, setEditando] = useState<FormRegra | null>(null)
  const [previa, setPrevia] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [lancar, setLancar] = useState(false)
  const [excluir, setExcluir] = useState(false)

  const abrir = (f: FormRegra) => { setEditando(f); setPrevia(null); setErro('') }
  const pedirPrevia = async () => {
    if (!editando) return
    setOcupado(true); setErro('')
    const r = await fetchComTimeout<{ previa: { frase: string } }>(`/api/empresas/${id}/vendas/perfil`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ acao: 'PREVIA', regra: { ...editando, vigenteAte: editando.vigenteAte || null } }),
    })
    setOcupado(false)
    if (!r.ok) { setErro(r.erro ?? 'falhou'); return }
    setPrevia(r.data!.previa.frase)
  }
  const salvar = async () => {
    if (!editando || !previa) return
    setOcupado(true); setErro('')
    const r = await fetchComTimeout(`/api/empresas/${id}/vendas/perfil`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ acao: 'SALVAR', declaracao: previa, regra: { ...editando, vigenteAte: editando.vigenteAte || null } }),
    })
    setOcupado(false)
    if (!r.ok) { setErro(r.erro ?? 'falhou'); setPrevia(null); return }
    setEditando(null); setPrevia(null); onMudou()
  }

  return (
    <div className={s.card} data-orgao="perfil">
      <div className={s.cab}><span className={s.dot} style={{ background: 'var(--vnd-prazo)' }} /><span className={s.bl}>perfil de recebimento</span>
        <Info>{'Em quantos dias o dinheiro de cada meio cai em cada conta. Salvar mostra antes quantos dias de venda serão recalculados; tudo fica no rastro.'}</Info></div>
      {d.perfil.map((r) => (
        <div key={r.id} className={s.pline} data-regra={r.id}>
          <span style={{ flex: 1 }}>{r.conta} · {r.rotuloMeio}</span>
          <span className={s.tag}>D+{r.diasUteisAtraso}{r.recebeSabDom ? ' · sáb/dom ✓' : ' útil'}</span>
          <span className={s.amo}>desde {ddmm(r.vigenteDe)}{r.vigenteAte ? ` até ${ddmm(r.vigenteAte)}` : ''}</span>
          <button type="button" className={s.fact} onClick={() => abrir({ regraId: r.id, bankAccountId: r.contaId, meio: r.meio, diasUteisAtraso: r.diasUteisAtraso, recebeSabDom: r.recebeSabDom, vigenteDe: r.vigenteDe, vigenteAte: r.vigenteAte ?? '' })}>editar ⌄</button>
          {editando?.regraId === r.id && <FormDaRegra f={editando} d={d} set={(f) => { setEditando(f); setPrevia(null) }} previa={previa} erro={erro} ocupado={ocupado} onPrevia={pedirPrevia} onSalvar={salvar} onCancelar={() => setEditando(null)} />}
        </div>
      ))}
      {editando && !editando.regraId && <FormDaRegra f={editando} d={d} set={(f) => { setEditando(f); setPrevia(null) }} previa={previa} erro={erro} ocupado={ocupado} onPrevia={pedirPrevia} onSalvar={salvar} onCancelar={() => setEditando(null)} />}
      <div className={s.top} style={{ marginTop: 10 }}>
        <button type="button" className={s.tchip} onClick={() => abrir({ bankAccountId: d.contas[0]?.id ?? '', meio: 'PIX', diasUteisAtraso: 1, recebeSabDom: false, vigenteDe: '', vigenteAte: '' })}>+ meio</button>
        <button type="button" className={`${s.tchip} ${lancar ? s.on : ''}`} onClick={() => setLancar((v) => !v)}>lançar venda ⌄</button>
        <button type="button" className={`${s.tchip} ${s.perigo}`} onClick={() => setExcluir((v) => !v)}>excluir lançamento ⌄</button>
      </div>
      {lancar && <LancarVenda id={id} onFeito={() => { setLancar(false); onMudou() }} />}
      {excluir && <ExcluirLancamento d={d} id={id} onFeito={onMudou} />}
    </div>
  )
}

function FormDaRegra({ f, d, set, previa, erro, ocupado, onPrevia, onSalvar, onCancelar }: {
  f: FormRegra; d: TelaDeVendas; set: (f: FormRegra) => void; previa: string | null; erro: string; ocupado: boolean
  onPrevia: () => void; onSalvar: () => void; onCancelar: () => void
}) {
  return (
    <div className={s.form} data-testid="form-regra" style={{ width: '100%' }}>
      <label>conta<select value={f.bankAccountId} onChange={(e) => set({ ...f, bankAccountId: e.target.value })}>{d.contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
      <label>meio<select value={f.meio} onChange={(e) => set({ ...f, meio: e.target.value })}>{MEIOS.map((m) => <option key={m} value={m}>{rotuloDoMeio(m)}</option>)}</select></label>
      <label>D+<input type="number" min={0} max={30} value={f.diasUteisAtraso} onChange={(e) => set({ ...f, diasUteisAtraso: Number(e.target.value) })} /></label>
      <label>sáb/dom<select value={f.recebeSabDom ? 's' : 'n'} onChange={(e) => set({ ...f, recebeSabDom: e.target.value === 's' })}><option value="n">não (útil)</option><option value="s">sim</option></select></label>
      <label>vigente de<input type="date" required value={f.vigenteDe} onChange={(e) => set({ ...f, vigenteDe: e.target.value })} /></label>
      <label>até<input type="date" value={f.vigenteAte} onChange={(e) => set({ ...f, vigenteAte: e.target.value })} /></label>
      {previa && <div className={s.declara} data-testid="declaracao">{previa}<span className={s.mola} /><button type="button" className={s.ok} disabled={ocupado} onClick={onSalvar}>salvar</button></div>}
      {erro && <div className={s.erro}>{erro}</div>}
      <div className={s.top} style={{ gridColumn: '1 / -1' }}>
        <button type="button" className={s.ok} disabled={ocupado || !f.vigenteDe || !f.bankAccountId} onClick={onPrevia}>ver o recálculo</button>
        <button type="button" className={s.fact} onClick={onCancelar}>cancelar</button>
      </div>
    </div>
  )
}

function LancarVenda({ id, onFeito }: { id: string; onFeito: () => void }) {
  const [v, setV] = useState({ dia: '', meio: 'DINHEIRO', valor: '', motivo: '' })
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const enviar = async () => {
    setOcupado(true); setErro('')
    const r = await fetchComTimeout(`/api/empresas/${id}/vendas/manual`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ dia: v.dia, meio: v.meio, valor: Number(v.valor.replace(',', '.')), motivo: v.motivo }),
    })
    setOcupado(false)
    if (!r.ok) { setErro(r.erro ?? 'falhou'); return }
    onFeito()
  }
  return (
    <div className={s.form} data-testid="form-lancar">
      <label>dia<input type="date" value={v.dia} onChange={(e) => setV({ ...v, dia: e.target.value })} /></label>
      <label>meio<select value={v.meio} onChange={(e) => setV({ ...v, meio: e.target.value })}>{MEIOS.map((m) => <option key={m} value={m}>{rotuloDoMeio(m)}</option>)}</select></label>
      <label>valor<input inputMode="decimal" value={v.valor} onChange={(e) => setV({ ...v, valor: e.target.value })} /></label>
      <label>o que foi<input value={v.motivo} maxLength={200} onChange={(e) => setV({ ...v, motivo: e.target.value })} /></label>
      {erro && <div className={s.erro}>{erro}</div>}
      <div className={s.top} style={{ gridColumn: '1 / -1' }}><button type="button" className={s.ok} disabled={ocupado || !v.dia || !v.valor || !v.motivo} onClick={enviar}>lançar</button></div>
    </div>
  )
}

function ExcluirLancamento({ d, id, onFeito }: { d: TelaDeVendas; id: string; onFeito: () => void }) {
  const [confirmando, setConfirmando] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const excluir = async (vid: string) => {
    setErro('')
    const r = await fetchComTimeout(`/api/empresas/${id}/vendas/manual?id=${encodeURIComponent(vid)}`, { method: 'DELETE' })
    if (!r.ok) { setErro(r.erro ?? 'falhou'); return }
    setConfirmando(null); onFeito()
  }
  return (
    <div className={s.form} data-testid="excluir-lancamento">
      {d.manuais.length === 0 && <span style={{ gridColumn: '1 / -1' }}>nenhuma venda à mão</span>}
      {d.manuais.map((m) => (
        <div key={m.id} className={s.pline} style={{ gridColumn: '1 / -1' }}>
          <span style={{ flex: 1 }}>{diaCurto(m.dia)} · {m.rotuloMeio} · {cent(m.valor)}</span>
          <span className={s.amo} title={m.motivo ?? ''}>{m.criadoPor ?? ''}</span>
          {confirmando === m.id
            ? <><button type="button" className={`${s.ok}`} style={{ background: 'var(--vnd-queda)' }} onClick={() => void excluir(m.id)}>excluir de vez</button><button type="button" className={s.fact} onClick={() => setConfirmando(null)}>não</button></>
            : <button type="button" className={`${s.fact} ${s.perigo}`} onClick={() => setConfirmando(m.id)}>excluir</button>}
        </div>
      ))}
      {erro && <div className={s.erro}>{erro}</div>}
    </div>
  )
}

/* ═══════════════ O DIA ABERTO (o detalhe-dia ganha a tela dele) ═══════════════ */
function DiaAberto({ id, dia, d, onFechar, onMudou }: { id: string; dia: string; d: TelaDeVendas; onFechar: () => void; onMudou: () => void }) {
  const [det, setDet] = useState<DetalheDia | null>(null)
  const [erro, setErro] = useState('')
  const x = d.dias.find((y) => y.dia === dia)
  const fimDoBloco = x?.noBloco ? x.noBloco.split('→')[1] : null
  const ini = x?.noBloco ? x.noBloco.split('→')[0] : dia
  useEffect(() => {
    let vivo = true
    setDet(null); setErro('')
    void fetchComTimeout<{ detalhe: DetalheDia }>(`/api/empresas/${id}/vendas/dia?de=${ini}&ate=${fimDoBloco ?? dia}`).then((r) => {
      if (!vivo) return
      if (!r.ok) { setErro(r.erro ?? 'falhou'); return }
      setDet(r.data!.detalhe)
    })
    return () => { vivo = false }
  }, [id, dia, ini, fimDoBloco])
  const excluir = async (vid: string) => {
    const r = await fetchComTimeout(`/api/empresas/${id}/vendas/manual?id=${encodeURIComponent(vid)}`, { method: 'DELETE' })
    if (!r.ok) { setErro(r.erro ?? 'falhou'); return }
    onMudou()
  }
  return (
    <div className={`${s.card} ${s.diaAberto}`} data-testid="dia-aberto">
      <div className={s.cab}><span className={s.dot} style={{ background: 'var(--vnd-venda)' }} /><span className={s.bl}>{diaCurto(dia)}{fimDoBloco ? ` → ${ddmm(fimDoBloco)}` : ''}</span>
        {x?.total != null && <span className={s.tag}>vendido {cent(x.total)}{x.estimado ? ' ~' : ''}</span>}
        {x?.pedeImport && <Link className={`${s.badge} ${s.bAt}`} href={`/empresas/${id}/estoque/vendas?aba=processados#dia-${dia}`}>importar ⚠</Link>}
        <span className={s.mola} /><button type="button" className={s.fact} onClick={onFechar}>fechar ×</button></div>
      {erro && <span className={s.dn}>{erro}</span>}
      {!det && !erro && <span className={s.bl}>carregando…</span>}
      {det && (
        <div className={s.dgrid}>
          <div>
            <div className={s.bl}>PDV</div>
            {det.pdv ? det.pdv.map((p) => <div key={p.meio} className={s.lanc}><span>{rotuloDoMeio(p.meio)}</span><b>{cent(p.valor)}</b></div>)
              : <div className={s.lanc}><span>{x?.unidades != null ? `${x.unidades} un no estoque` : 'sem PDV no dia'}</span></div>}
            {det.manuais.map((m) => (
              <div key={m.id} className={s.lanc}><span>à mão · {rotuloDoMeio(m.meio)}</span><b>{cent(m.valor)}</b>
                <small>{m.motivo} · {m.criadoPor} · <button type="button" className={`${s.fact} ${s.perigo}`} onClick={() => void excluir(m.id)}>excluir</button></small></div>
            ))}
          </div>
          <div>
            <div className={s.bl}>recebido · {cent(det.total)}</div>
            {det.meios.map((m) => (
              <div key={m.meio}>
                <div className={s.lanc}><span>{rotuloDoMeio(m.meio)}</span><b>{cent(m.valor)}</b></div>
                {m.lancamentos.map((l) => (
                  <div key={l.transactionId} className={s.lanc}><span>{l.contaNome} · {ddmm(l.dataEntrada)}</span><b>{cent(l.valor)}</b><small title={l.descricao}>{l.motivo}</small></div>
                ))}
              </div>
            ))}
            {det.aguardando.map((a) => <div key={a.meio + a.contaNome} className={s.lanc}><span>{rotuloDoMeio(a.meio)} · {a.contaNome}</span><span className={s.amo}>chega {ddmm(a.chegaEm)}</span></div>)}
          </div>
        </div>
      )}
    </div>
  )
}

/** ⓘ — a explicação mora AQUI, e abre por TOQUE (`<details>`): tooltip não existe no celular */
function Info({ children }: { children: string }) {
  return (
    <details className={s.infd}>
      <summary className={s.inf} aria-label="o que é isto">ⓘ</summary>
      <span className={s.infPop}>{children}</span>
    </details>
  )
}
