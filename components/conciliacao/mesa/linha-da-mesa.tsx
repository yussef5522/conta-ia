'use client'

/**
 * ⭐⭐ R82 — UMA LINHA DA MESA: "O BANCO DIZ" | OK no meio | "O SISTEMA RESPONDE"
 * (lei `docs/conciliacao-referencia.html`). A resposta mostra as EVIDÊNCIAS em selos; quando
 * precisa somar contas, o find & match abre ALI com o saldo faltante até zerar; a categoria
 * (R85) mostra as frequentes do tipo primeiro + busca; destino desconhecido (R70) responde inline;
 * transferência (R81) é pareador inline, nunca link.
 * ⛔ R87: TODO gesto sai por `corpoDoGesto` → `/api/conciliacao/resolver` (a porta do botão velho).
 */
import { useMemo, useState, type ReactNode } from 'react'
import { PELE, ACABAMENTO, VIDA, seloDoBanco, brilhoDoBanco } from '@/lib/conciliacao/pele-da-mesa'
import { fmt, fmtR, somaFecha, buscarAbertas, porqueZero, opcoesDaCategoria, PESO_DA_CONFIANCA, tipoDoOk, ACAO_TRANSFERENCIA, ETIQUETAS, modoDaResposta, type ModoDaResposta } from '@/lib/conciliacao/regua-da-mesa'
import type { QuasePalpite } from '@/lib/conciliacao/quase-palpite'
import { corpoDoGesto, type EscolhasDoGesto } from '@/lib/conciliacao/prontos'
import { MOTIVOS_DA_DIFERENCA, type MotivoDaDiferenca } from '@/lib/conciliacao/regua-da-diferenca'
import { quadroDaDiferenca, type Quadro } from '@/lib/conciliacao/quadro-da-diferenca'
import { podeDisparar } from '@/lib/conciliacao/categoria-antes-do-gesto'
import { secoesDoMenu, type CategoriaDoMenu } from '@/lib/conciliacao/categorias-do-gesto'
import { perguntaAntesDeQuitar, type FaturaPraQuitar } from '@/lib/credit-card-pj/faturas-pra-quitar'
import type { AcaoDoBalcao } from '@/lib/conciliacao/caixa-de-entrada'
import type { PalpiteDaLinha } from '@/lib/conciliacao/palpite-da-linha'
import type { ParSugerido } from '@/lib/transfers/pareador-de-lei'
import type { ContaAberta } from '@/lib/conciliacao/mesa-extras'
import type { OpcaoDeContrato, OpcaoDeAporte } from '@/lib/conciliacao/sub-portas'

export interface LinhaDaCaixaDTO {
  id: string; tipo: string; valor: number; data: string; descricao: string; conta: string | null
  sentido: 'SAIDA' | 'ENTRADA'; estacao: string; palpite: PalpiteDaLinha | null; categoriaDaConta: string | null
  caso: { tipo: string } | null; avisoCategoriaSemVinculo?: string | null; categoryId?: string | null
}
export interface ApoioDaMesa {
  empresaId: string
  categorias: CategoriaDoMenu[]
  frequentes: { EXPENSE: string[]; INCOME: string[] }
  abertas: ContaAberta[]
  cartoes: { id: string; nome: string; faturas: FaturaPraQuitar[] }[]
  contratos: OpcaoDeContrato[]
  investimentos: OpcaoDeAporte[]
  linhasPorId: Map<string, LinhaDaCaixaDTO>
  /** ⭐ R99 — os quase-palpites POR NOME de cada linha (oferta; o clique abre a busca com o quadro) */
  quase: Record<string, QuasePalpite[]>
}
/** o que a mesa manda executar — o container faz o POST e cuida do desfazer */
export type Execucao =
  | { tipo: 'GESTO'; corpo: Record<string, unknown>; rotulo: string }
  | { tipo: 'PAR'; debitoId: string; creditoId: string; confianca: number; rotulo: string }
  | { tipo: 'DESTINO'; txId: string; conta?: { nome: string; banco: string }; rotulo: string }

type Alternativa = 'CASAR' | 'CATEGORIA' | 'AVULSA' | 'TRANSFERENCIA' | 'PARCELA' | 'FATURA' | 'APORTE' | 'ESTORNO' | 'IGNORAR'
const ALTERNATIVAS: Record<'SAIDA' | 'ENTRADA', { k: Alternativa; rotulo: string }[]> = {
  SAIDA: [
    { k: 'CASAR', rotulo: 'casar com conta a pagar' }, { k: 'CATEGORIA', rotulo: 'é despesa: categoria' },
    { k: 'AVULSA', rotulo: 'despesa avulsa — não tem nota' }, { k: 'TRANSFERENCIA', rotulo: 'transferência minha' },
    { k: 'PARCELA', rotulo: 'parcela de empréstimo' }, { k: 'FATURA', rotulo: 'pagamento de fatura' },
    { k: 'APORTE', rotulo: 'aporte em investimento' }, { k: 'IGNORAR', rotulo: 'ignorar' },
  ],
  ENTRADA: [
    { k: 'CASAR', rotulo: 'casar com conta a receber' }, { k: 'CATEGORIA', rotulo: 'receita: categoria' },
    { k: 'ESTORNO', rotulo: 'estorno' }, { k: 'TRANSFERENCIA', rotulo: 'transferência minha' }, { k: 'IGNORAR', rotulo: 'ignorar' },
  ],
}
export const alternativasDoSentido = (s: 'SAIDA' | 'ENTRADA') => ALTERNATIVAS[s]

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const diaBR = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—')

function Selo({ t, tom }: { t: string; tom?: 'amb' | 'rox' | 'ros' }) {
  const c = tom === 'amb' ? ACABAMENTO.evAmb : tom === 'rox' ? ACABAMENTO.evRox : tom === 'ros' ? ACABAMENTO.evRos : ACABAMENTO.ev
  return <span className="rounded-full px-[10px] py-[3px] text-[10.5px] font-extrabold" style={{ background: c.bg, color: c.cor }}>{t}</span>
}

/** ⭐ v3 CLAREZA — a ETIQUETA DE MODO: o TIPO da resposta num golpe (a cor é da lei) */
export function EtiquetaDeModo({ modo }: { modo: ModoDaResposta }) {
  const e = ETIQUETAS[modo]
  const c = VIDA.modo[e.tom]
  return <span className="mb-[6px] inline-flex items-center rounded-[7px] px-[10px] py-[4px] font-extrabold tracking-[.09em]" style={{ fontSize: VIDA.px.etiqueta, background: c.fundo, boxShadow: c.sombra, color: ACABAMENTO.branco }} data-modo={modo}>{e.texto}</span>
}

/** ⭐ v3 VIDA — o chip do banco: gradiente + sheen + glow da cor dele */
export function ChipDoBanco({ conta }: { conta: string | null }) {
  return (
    <span className="relative inline-flex items-center overflow-hidden rounded-[6px] px-[9px] font-extrabold tracking-[.05em]" style={{ height: VIDA.px.chip, fontSize: VIDA.px.chipTexto, background: seloDoBanco(conta), boxShadow: brilhoDoBanco(conta), color: ACABAMENTO.branco }} data-chip-banco>
      {(conta ?? 'conta').toUpperCase()}
      <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: VIDA.sheen }} />
    </span>
  )
}

/** ⭐ v3 CLAREZA — NÚMERO CONTRA NÚMERO: o dinheiro que a resposta vai escrever, espelhando o banco */
function Dinheiro({ v }: { v: number | null }) {
  if (v == null) return null
  return <div className="ml-auto whitespace-nowrap font-extrabold tabular-nums tracking-[-.01em]" style={{ fontSize: VIDA.px.dinheiro }} data-dinheiro>R$ {fmt(Math.abs(v))}</div>
}

/** ⭐ v3 CLAREZA — as portas viram CAIXAS BRANCAS tituladas dentro do papel */
function Porta({ titulo, tom, id, children }: { titulo: ReactNode; tom: 'ver' | 'amb' | 'rox'; id: string; children?: ReactNode }) {
  return (
    <div className="mt-[9px] rounded-[12px] border px-[13px] py-[10px]" style={{ background: VIDA.porta.fundo, borderColor: PELE.papelb, boxShadow: VIDA.porta.sombra }} data-porta={id}>
      <div className="text-[10.5px] font-extrabold tracking-[.09em]" style={{ color: VIDA.tituloDaPorta[tom] }}>{titulo}</div>
      {children}
    </div>
  )
}

export function LinhaDaMesa({ l, apoio, par, desconhecido, ativa, palco, ocupado, erro, pedeCategoria, onExecutar, onFocar, trocaPedida }: {
  l: LinhaDaCaixaDTO
  apoio: ApoioDaMesa
  par: ParSugerido | null
  desconhecido: boolean
  ativa: boolean
  palco?: boolean
  ocupado: boolean
  erro: string | null
  pedeCategoria: boolean
  onExecutar: (e: Execucao, linha: LinhaDaCaixaDTO, categoriaAnterior: string | null) => void
  onFocar: () => void
  /** a tecla 1–9 que o container recebeu pra esta linha */
  trocaPedida: number | null
}) {
  const [alt, setAlt] = useState<Alternativa | null>(null)
  const [menu, setMenu] = useState(false)
  const [categoria, setCategoria] = useState<string | null>(null)
  const [buscaCat, setBuscaCat] = useState('')
  const [busca, setBusca] = useState('')
  const [marcadas, setMarcadas] = useState<string[]>([])
  const [motivo, setMotivo] = useState<MotivoDaDiferenca | null>(null)
  const [livre, setLivre] = useState('')
  const [atrasoOk, setAtrasoOk] = useState(false)
  const [alvoEscolhido, setAlvoEscolhido] = useState<string>('')
  const [pagaOk, setPagaOk] = useState(false)
  const [parEscolhido, setParEscolhido] = useState<string>('')
  const [contaNova, setContaNova] = useState({ nome: '', banco: '' })
  const [destinoAberto, setDestinoAberto] = useState<'CADASTRAR' | null>(null)

  // ⭐ a tecla 1–9 do container troca a resposta desta linha
  const [ultimaTroca, setUltimaTroca] = useState<number | null>(null)
  if (trocaPedida !== ultimaTroca) {
    setUltimaTroca(trocaPedida)
    const op = trocaPedida != null ? alternativasDoSentido(l.sentido)[trocaPedida - 1] : undefined
    if (op) { setAlt(op.k); setMenu(false) }
  }

  const valor = Math.abs(l.valor)
  const sinal = l.sentido === 'SAIDA' ? -valor : valor
  const tipoCat = l.sentido === 'SAIDA' ? 'EXPENSE' : 'INCOME'
  const validas = useMemo(() => secoesDoMenu(apoio.categorias, l.sentido).flatMap((s) => s.itens), [apoio.categorias, l.sentido])
  const freq = opcoesDaCategoria(validas, apoio.frequentes[tipoCat])
  const p = alt ? null : l.palpite

  // ── ⭐ R88 — o QUADRO da diferença: UMA régua pro palpite e pra busca manual (P13) ──
  const qp: Quadro | null = useMemo(() => {
    const d = p?.alvoDetalhe
    if (!d || typeof d.valor !== 'number') return null
    return quadroDaDiferenca({ caminho: 'palpite', valorDaLinha: valor, valorDaConta: d.valor, dataDaLinha: l.data, vencimentoDaConta: d.vencimento ?? null, motivo, livre, atrasoOk })
  }, [p?.alvoDetalhe, valor, l.data, motivo, livre, atrasoOk])
  // ⚠️ RECUSA (acima do teto) segue como no botão velho: o OK vai e o servidor diz porquê
  const quadroRespondido = !qp || qp.respondido || (qp.vd.degrau === 'RECUSA' && !qp.perguntaAtraso)

  const faturaDoPalpite = p?.acao === 'PGTO_CARTAO'
    ? apoio.cartoes.find((k) => k.id === p.alvo.cardId)?.faturas.find((f) => f.invoiceMonth === p.alvo.invoiceMonth)
    : undefined
  const pergunta = p?.acao === 'PGTO_CARTAO' ? perguntaAntesDeQuitar(valor, faturaDoPalpite) : { tipo: 'DIRETO' as const }

  const escolhas = (extra: Partial<EscolhasDoGesto> = {}): EscolhasDoGesto => ({
    categoryId: categoria,
    diferenca: qp?.escolhas.diferenca ? { ...qp.escolhas.diferenca, livre } : null,
    distanciaAceita: qp?.escolhas.distanciaAceita ?? null,
    ...extra,
  })

  // ── ⭐ R88 — a busca manual com UMA conta marcada ganha o MESMO quadro ──
  const contaUnica = marcadas.length === 1 ? apoio.abertas.find((a) => a.id === marcadas[0]) : undefined
  const qm: Quadro | null = alt === 'CASAR' && contaUnica
    ? quadroDaDiferenca({ caminho: 'busca-manual', valorDaLinha: valor, valorDaConta: contaUnica.valor, dataDaLinha: l.data, vencimentoDaConta: contaUnica.vencimento, motivo, livre, atrasoOk })
    : null

  // ── o que o OK faz AGORA (null = falta resposta) ──
  const execucao: Execucao | null = (() => {
    if (!alt && par) {
      const outro = apoio.linhasPorId.get(par.debitoId === l.id ? par.creditoId : par.debitoId)
      return { tipo: 'PAR', debitoId: par.debitoId, creditoId: par.creditoId, confianca: par.confianca, rotulo: `transferência casada com ${outro?.conta ?? 'a outra conta'}` }
    }
    if (p) {
      const temCategoria = !!categoria || typeof p.alvo.categoryId === 'string' || ((p.acao === 'CASAR_PAGAR' || p.acao === 'CASAR_RECEBER') && !!l.categoriaDaConta && !pedeCategoria)
      if (!podeDisparar(p.acao, temCategoria) || !quadroRespondido) return null
      if (pedeCategoria && !categoria) return null
      if (pergunta.tipo === 'JA_PAGA' && !pagaOk) return null
      if (pergunta.tipo !== 'DIRETO' && pergunta.excesso > 0 && !(motivo && (motivo !== 'OUTRO' || livre.trim().length > 1))) return null
      const alvo = pergunta.tipo !== 'DIRETO' && pergunta.excesso > 0 && motivo
        ? { ...p.alvo, diferencaAceita: pergunta.excesso, motivoDaDiferenca: motivo, ...(motivo === 'OUTRO' ? { motivoLivre: livre } : {}) }
        : p.alvo
      return { tipo: 'GESTO', corpo: corpoDoGesto(apoio.empresaId, l.id, p.acao, alvo, pergunta.tipo === 'DIRETO' ? escolhas() : { categoryId: categoria }), rotulo: p.titulo }
    }
    const g = (acao: AcaoDoBalcao, alvo: Record<string, unknown>, rotulo: string, e: Partial<EscolhasDoGesto> = {}): Execucao =>
      ({ tipo: 'GESTO', corpo: corpoDoGesto(apoio.empresaId, l.id, acao, alvo, escolhas({ diferenca: null, distanciaAceita: null, ...e })), rotulo })
    const nomeCat = validas.find((c) => c.id === categoria)?.name ?? ''
    switch (alt) {
      case 'CASAR': {
        const acao = l.sentido === 'SAIDA' ? 'CASAR_PAGAR' : 'CASAR_RECEBER'
        // ⭐ uma conta: o quadro decide (diferença declarada + atraso declarado) — nunca mais zera
        if (qm) return qm.respondido ? g(acao, { contaIds: marcadas }, `casada com 1 conta`, { diferenca: qm.escolhas.diferenca ? { ...qm.escolhas.diferenca, livre } : null, distanciaAceita: qm.escolhas.distanciaAceita }) : null
        const s = somaFecha(marcadas.map((id) => apoio.abertas.find((a) => a.id === id)?.valor ?? 0), valor)
        if (!marcadas.length || !s.fecha) return null
        return g(acao, { contaIds: marcadas }, `casada com ${marcadas.length} conta${marcadas.length > 1 ? 's' : ''}`)
      }
      case 'CATEGORIA': {
        if (!categoria) return null
        const cat = validas.find((c) => c.id === categoria)
        const venda = l.sentido === 'ENTRADA' && cat?.dreGroup === 'RECEITA_BRUTA'
        return g(venda ? 'RECEBIMENTO_VENDA' : 'CATEGORIA', {}, nomeCat)
      }
      case 'AVULSA': return categoria ? g('AVULSA_CONFIRMADA', {}, `avulsa · ${nomeCat}`) : null
      case 'ESTORNO': return categoria ? g('ESTORNO', alvoEscolhido ? { estornoDeTxId: alvoEscolhido } : {}, `estorno · ${nomeCat}`) : null
      case 'IGNORAR': return g('IGNORAR', {}, 'ignorada')
      case 'PARCELA': {
        const c = apoio.contratos.find((x) => x.id === alvoEscolhido)
        return c ? g('PARCELA_EMPRESTIMO', { loanId: c.id, installmentNumber: c.parcela }, `parcela ${c.parcela} · ${c.nome}`) : null
      }
      case 'APORTE': {
        const c = apoio.investimentos.find((x) => x.id === alvoEscolhido)
        return c ? g('APORTE_INVESTIMENTO', { contractId: c.id }, `aporte · ${c.nome}`) : null
      }
      case 'FATURA': {
        const [cardId, invoiceMonth] = alvoEscolhido.split('|')
        const f = apoio.cartoes.find((k) => k.id === cardId)?.faturas.find((x) => x.invoiceMonth === invoiceMonth)
        if (!cardId || !invoiceMonth) return null
        const q = perguntaAntesDeQuitar(valor, f)
        if (q.tipo === 'JA_PAGA' && !pagaOk) return null
        if (q.tipo !== 'DIRETO' && q.excesso > 0) {
          if (!motivo || (motivo === 'OUTRO' && livre.trim().length < 2)) return null
          return g('PGTO_CARTAO', { cardId, invoiceMonth, diferencaAceita: q.excesso, motivoDaDiferenca: motivo, ...(motivo === 'OUTRO' ? { motivoLivre: livre } : {}) }, `fatura ${invoiceMonth}`)
        }
        return g('PGTO_CARTAO', { cardId, invoiceMonth }, `fatura ${invoiceMonth}`)
      }
      case 'TRANSFERENCIA': {
        const outro = apoio.linhasPorId.get(parEscolhido)
        if (!outro) return null
        const [d, c] = l.sentido === 'SAIDA' ? [l.id, outro.id] : [outro.id, l.id]
        return { tipo: 'PAR', debitoId: d, creditoId: c, confianca: 0.85, rotulo: `transferência casada com ${outro.conta ?? 'a outra conta'}` }
      }
      default: return null
    }
  })()

  const conf = p ? PESO_DA_CONFIANCA[p.confianca] : null
  const ok = alt ? (execucao ? 'go' : 'off') : tipoDoOk({ par: !!par, resposta: p?.titulo ?? null, conf: execucao ? conf : 0 })
  const okTxt = ok === 'rox' ? '⇄' : 'OK'

  // ── os candidatos do pareador inline (R81): outra conta, valor igual, sentido oposto, D±3 ──
  const candidatosDoPar = useMemo(() => {
    if (alt !== 'TRANSFERENCIA') return []
    const dia = Date.parse(`${l.data}T00:00:00Z`)
    return [...apoio.linhasPorId.values()].filter((o) => o.id !== l.id && o.conta !== l.conta && o.sentido !== l.sentido
      && Math.abs(Math.abs(o.valor) - valor) <= 0.015 && Math.abs(Date.parse(`${o.data}T00:00:00Z`) - dia) <= 3 * 86_400_000)
  }, [alt, apoio.linhasPorId, l, valor])

  const achadas = useMemo(() => buscarAbertas(apoio.abertas.filter((a) => a.tipo === (l.sentido === 'SAIDA' ? 'PAGAR' : 'RECEBER')), busca), [apoio.abertas, busca, l.sentido])
  const somaMarcadas = somaFecha(marcadas.map((id) => apoio.abertas.find((a) => a.id === id)?.valor ?? 0), valor)

  const seletorDeCategoria = (
    <div className="mt-2" data-seletor-categoria>
      <div className="flex flex-wrap gap-[5px]">
        {freq.frequentes.map((c, i) => (
          <button key={c.id} type="button" onClick={() => setCategoria(c.id)} className="rounded-full px-[9px] py-[3px] text-[10.5px] font-extrabold"
            style={categoria === c.id ? { background: PELE.ok, color: ACABAMENTO.okGoTinta } : { background: i === 0 ? ACABAMENTO.ev.bg : ACABAMENTO.evAmb.bg, color: i === 0 ? ACABAMENTO.ev.cor : ACABAMENTO.evAmb.cor }}>
            {c.name}{i === 0 ? ' · frequente' : ''}
          </button>
        ))}
      </div>
      <input value={buscaCat} onChange={(e) => setBuscaCat(e.target.value)} placeholder="buscar categoria…" data-busca-categoria
        className="mt-2 h-8 w-full rounded-[10px] border px-3 text-[12.5px]" style={{ background: PELE.banco, borderColor: PELE.papelb, color: PELE.ink }} />
      {buscaCat.trim() && (
        <div className="mt-1 flex max-h-[150px] flex-wrap gap-[5px] overflow-y-auto">
          {validas.filter((c) => c.name.toLowerCase().includes(buscaCat.toLowerCase())).map((c) => (
            <button key={c.id} type="button" onClick={() => { setCategoria(c.id); setBuscaCat('') }} className="rounded-full px-[9px] py-[3px] text-[10.5px] font-bold"
              style={{ background: categoria === c.id ? PELE.ok : PELE.banco, color: categoria === c.id ? ACABAMENTO.okGoTinta : PELE.ink2, boxShadow: PELE.shc }}>{c.name}</button>
          ))}
        </div>
      )}
      {categoria && <div className="mt-1 text-[11px]" style={{ color: ACABAMENTO.pos }}>✓ {validas.find((c) => c.id === categoria)?.name}</div>}
    </div>
  )

  /** ⭐ R88 — o quadro (palpite e busca manual desenham ESTE) */
  const quadroUI = (q: Quadro) => (q.perguntaDiferenca || q.perguntaAtraso || q.vd.degrau === 'RECUSA') ? (
    <div className="mt-2 text-[11.5px]" style={{ color: ACABAMENTO.evAmb.cor }} data-quadro-diferenca={q.caminho}>
      {(q.perguntaDiferenca || q.vd.degrau === 'RECUSA') && <div>{q.vd.frase}</div>}
      {q.perguntaDiferenca && (
        <div className="mt-1 flex flex-wrap gap-1">{MOTIVOS_DA_DIFERENCA.map((m) => (
          <button key={m.chave} type="button" onClick={() => setMotivo(m.chave)} className="rounded-full px-2 py-[2px] text-[10.5px] font-bold" data-motivo={m.chave}
            style={{ background: motivo === m.chave ? PELE.ok : PELE.banco, color: motivo === m.chave ? ACABAMENTO.okGoTinta : PELE.ink2 }}>{m.rotulo}</button>
        ))}</div>
      )}
      {q.perguntaDiferenca && motivo === 'OUTRO' && <input value={livre} onChange={(e) => setLivre(e.target.value)} className="mt-1 h-7 w-full rounded-[8px] px-2" style={{ background: PELE.banco, color: PELE.ink }} placeholder="o que é a diferença?" />}
      {q.porqueDoSinal && <div className="mt-1 font-bold" style={{ color: PELE.ros2 }} data-sinal-recusa>{q.porqueDoSinal}</div>}
      {q.destino?.dre && <div className="mt-1" data-destino-financeiro><Selo t={`${fmt(q.destino.valor)} → despesa financeira`} tom="amb" /></div>}
      {q.perguntaAtraso && q.vdata && (
        <label className="mt-2 flex items-center gap-2 font-bold"><input type="checkbox" checked={atrasoOk} onChange={(e) => setAtrasoOk(e.target.checked)} data-atraso /> {q.vdata.frase}</label>
      )}
    </div>
  ) : null

  const perguntaDaFatura = (q: ReturnType<typeof perguntaAntesDeQuitar>) => q.tipo === 'DIRETO' ? null : (
    <div className="mt-2 rounded-[10px] p-2 text-[11.5px]" style={{ background: ACABAMENTO.evAmb.bg, color: ACABAMENTO.evAmb.cor }} data-pergunta-fatura>
      {q.tipo === 'JA_PAGA' && (
        <label className="flex items-start gap-2 font-bold"><input type="checkbox" checked={pagaOk} onChange={(e) => setPagaOk(e.target.checked)} />
          Esta fatura JÁ ESTÁ PAGA — é mesmo outro pagamento dela?</label>
      )}
      {q.excesso > 0 && (
        <div className="mt-1">Paga {brl(q.excesso)} a mais do que falta ({brl(q.falta)}) — o que é?
          <div className="mt-1 flex flex-wrap gap-1">{MOTIVOS_DA_DIFERENCA.map((m) => (
            <button key={m.chave} type="button" onClick={() => setMotivo(m.chave)} className="rounded-full px-2 py-[2px] text-[10.5px] font-bold"
              style={{ background: motivo === m.chave ? PELE.ok : PELE.banco, color: motivo === m.chave ? ACABAMENTO.okGoTinta : PELE.ink2 }}>{m.rotulo}</button>
          ))}</div>
          {motivo === 'OUTRO' && <input value={livre} onChange={(e) => setLivre(e.target.value)} className="mt-1 h-7 w-full rounded-[8px] px-2" style={{ background: PELE.banco, color: PELE.ink }} placeholder="o que é a diferença?" />}
        </div>
      )}
    </div>
  )

  // ── ⭐ R99 — as contas do MESMO sentido (a porta "é conta a pagar/receber") e os quase-palpites por nome ──
  const tipoDaConta = l.sentido === 'SAIDA' ? 'PAGAR' : 'RECEBER'
  const abertasDoSentido = apoio.abertas.filter((a) => a.tipo === tipoDaConta)
  const quase = (apoio.quase[l.id] ?? []).map((q) => ({ q, c: apoio.abertas.find((a) => a.id === q.contaId) })).filter((x): x is { q: QuasePalpite; c: ContaAberta } => !!x.c)
  const portaDaConta = l.sentido === 'SAIDA' ? 'É CONTA A PAGAR →' : 'É CONTA A RECEBER →'
  const portaDireta = l.sentido === 'SAIDA' ? 'OU DESPESA DIRETA:' : 'OU RECEITA DIRETA:'
  const abrirBusca = (ids: string[] = []) => { setAlt('CASAR'); setMarcadas(ids); setBusca(''); setMenu(false); setCategoria(null) }
  const placeholderDaBusca = `/ buscar nas ${abertasDoSentido.length} abertas — nome · valor · vencimento · nº da nota`
  const comoVence = (iso: string | null) => (iso && iso.slice(0, 10) < l.data.slice(0, 10) ? `venceu ${diaBR(iso)}` : `vence ${diaBR(iso)}`)

  /** ⭐ v3 — a porta das categorias (frequentes primeiro): no palpite, o clique troca pra CATEGORIA */
  const portaDasCategorias = (trocar: boolean) => (
    <Porta titulo={portaDireta} tom="amb" id="categoria">
      {trocar ? (
        <div className="mt-[6px] flex flex-wrap gap-[5px]">
          {freq.frequentes.map((c, i) => (
            <button key={c.id} type="button" onClick={() => { setAlt('CATEGORIA'); setCategoria(c.id) }} className="rounded-full px-[10px] py-[3px] text-[10.5px] font-extrabold"
              style={{ background: i === 0 ? ACABAMENTO.ev.bg : ACABAMENTO.evAmb.bg, color: i === 0 ? ACABAMENTO.ev.cor : ACABAMENTO.evAmb.cor }}>{c.name}{i === 0 ? ' · frequente' : ''}</button>
          ))}
          <button type="button" onClick={() => { setAlt('CATEGORIA'); setCategoria(null) }} className="rounded-full px-[10px] py-[3px] text-[10.5px] font-extrabold" style={{ background: ACABAMENTO.evAmb.bg, color: ACABAMENTO.evAmb.cor }}>buscar categoria…</button>
        </div>
      ) : seletorDeCategoria}
    </Porta>
  )

  const respostaDoSistema = (() => {
    if (!alt && par) {
      const outroId = par.debitoId === l.id ? par.creditoId : par.debitoId
      const outro = apoio.linhasPorId.get(outroId)
      return (
        <>
          <div className="flex items-baseline gap-3"><div className="font-extrabold tracking-[-.01em]" style={{ fontSize: VIDA.px.alvo }}>É o par — {outro?.conta ?? 'outra conta tua'}</div><Dinheiro v={outro ? outro.valor : valor} /></div>
          <div className="mt-[3px]" style={{ fontSize: VIDA.px.sub, color: PELE.ink2 }}>{outro?.descricao ?? ''} · {outro ? fmtR(outro.sentido === 'SAIDA' ? -Math.abs(outro.valor) : Math.abs(outro.valor)) : ''} · {diaBR(outro?.data ?? null)}</div>
          <div className="mt-2 flex flex-wrap gap-[5px]">{par.evidencias.map((e) => <Selo key={e} t={e} />)}{par.retroativo && <Selo t={par.retroativo} tom="amb" />}</div>
        </>
      )
    }
    if (!alt && desconhecido && !p) {
      const ros = { background: ACABAMENTO.evRos.bg, color: ACABAMENTO.evRos.cor }
      return (
        <div data-destino-desconhecido>
          <div className="flex items-baseline gap-3"><div className="font-extrabold tracking-[-.01em]" style={{ fontSize: VIDA.px.alvo, color: ACABAMENTO.evRos.cor }}>QUE CONTA É ESSA?</div><Dinheiro v={valor} /></div>
          <div className="mt-[3px]" style={{ fontSize: VIDA.px.sub, color: PELE.ink2 }}>{l.sentido === 'SAIDA' ? 'saída pra uma conta tua sem entrada em conta cadastrada' : 'entrada sem par em conta cadastrada'}</div>
          <div className="mt-2 flex flex-wrap gap-[5px]">
            {/* ⭐ R99 — a entrada sem par ganha a primeira porta, no feminino */}
            {l.sentido === 'ENTRADA' && <button type="button" onClick={() => abrirBusca()} data-busca-contas className="rounded-full px-[10px] py-[3px] text-[10.5px] font-extrabold" style={{ background: ACABAMENTO.ev.bg, color: ACABAMENTO.ev.cor }}>é conta a receber → buscar nas abertas</button>}
            <button type="button" onClick={() => setDestinoAberto('CADASTRAR')} className="rounded-full px-[10px] py-[3px] text-[10.5px] font-extrabold" style={ros}>cadastrar a conta…</button>
            <button type="button" onClick={() => onExecutar({ tipo: 'DESTINO', txId: l.id, rotulo: 'transferência minha — aguardando o par' }, l, null)} className="rounded-full px-[10px] py-[3px] text-[10.5px] font-extrabold" style={ros}>é transferência minha</button>
            <button type="button" onClick={() => setMenu(true)} className="rounded-full px-[10px] py-[3px] text-[10.5px] font-extrabold" style={ros}>outra resposta…</button>
          </div>
          {destinoAberto === 'CADASTRAR' && (
            <div className="mt-2 flex flex-wrap gap-2">
              <input value={contaNova.nome} onChange={(e) => setContaNova({ ...contaNova, nome: e.target.value })} placeholder="nome da conta" className="h-8 min-w-0 flex-1 rounded-[10px] px-3 text-[12.5px]" style={{ background: PELE.banco, color: PELE.ink, boxShadow: PELE.shc }} />
              <input value={contaNova.banco} onChange={(e) => setContaNova({ ...contaNova, banco: e.target.value })} placeholder="banco" className="h-8 min-w-0 flex-1 rounded-[10px] px-3 text-[12.5px]" style={{ background: PELE.banco, color: PELE.ink, boxShadow: PELE.shc }} />
              <button type="button" disabled={contaNova.nome.trim().length < 2} onClick={() => onExecutar({ tipo: 'DESTINO', txId: l.id, conta: contaNova, rotulo: `conta ${contaNova.nome.trim()} · transferência minha` }, l, null)}
                className="rounded-[10px] px-3 text-[12px] font-bold disabled:opacity-50" style={{ background: PELE.rox2, color: ACABAMENTO.branco }}>cadastrar e marcar como minha</button>
            </div>
          )}
        </div>
      )
    }
    if (p) {
      const casar = p.acao === 'CASAR_PAGAR' || p.acao === 'CASAR_RECEBER'
      return (
        <>
          <div className="flex items-baseline gap-3"><div className="min-w-0 font-extrabold tracking-[-.01em]" style={{ fontSize: VIDA.px.alvo }}>{p.titulo}</div><Dinheiro v={p.alvoDetalhe?.valor ?? valor} /></div>
          <div className="mt-[3px]" style={{ fontSize: VIDA.px.sub, color: PELE.ink2 }}>
            {p.alvoDetalhe ? `${p.alvoDetalhe.fornecedor ?? p.alvoDetalhe.descricao} · ${comoVence(p.alvoDetalhe.vencimento)}` : p.detalhe}
          </div>
          <div className="mt-2 flex flex-wrap gap-[5px]">
            <Selo t={p.diferenca.startsWith('✓') ? 'valor exato ✓' : p.diferenca} tom={p.diferenca.startsWith('✓') ? undefined : 'amb'} />
            <Selo t={`${p.familia.replace(/^[^A-Za-zÀ-ú]+/, '').toLowerCase()} · ${conf}%`} tom={p.confianca === 'ALTA' ? undefined : 'amb'} />
            {p.alvoDetalhe?.descricao && p.detalhe && <Selo t={p.detalhe.slice(0, 60)} tom="rox" />}
            {casar && l.categoriaDaConta && <Selo t={`herda da conta: ${l.categoriaDaConta}`} />}
          </div>
          {qp && quadroUI(qp)}
          {p.acao === 'PGTO_CARTAO' && perguntaDaFatura(pergunta)}
          {(pedeCategoria || (casar && !l.categoriaDaConta) || (!casar && !podeDisparar(p.acao, !!categoria || typeof p.alvo.categoryId === 'string'))) && (
            <div className="mt-2 text-[12px]" style={{ color: ACABAMENTO.evAmb.cor }}>a conta não tem categoria — diga qual é (ela fica gravada na conta):{seletorDeCategoria}</div>
          )}
          {casar && (
            <>
              <Porta id="nao-e-essa" tom="rox" titulo={<>NÃO É ESSA? → <button type="button" onClick={() => abrirBusca()} className="font-extrabold tracking-normal" style={{ color: VIDA.tituloDaPorta.rox }} data-busca-contas>buscar nas {abertasDoSentido.length} abertas</button></>} />
              {portaDasCategorias(true)}
            </>
          )}
        </>
      )
    }
    if (!alt) {
      // ⭐⭐ R99 — SAÍDA SEM PALPITE OFERECE AS DUAS PORTAS: contas primeiro, categoria depois
      return (
        <div data-sem-palpite>
          <div className="flex items-baseline gap-3"><div className="font-extrabold tracking-[-.01em]" style={{ fontSize: VIDA.px.alvo }}>O que é isto?</div><Dinheiro v={valor} /></div>
          <div className="mt-[3px]" style={{ fontSize: VIDA.px.sub, color: PELE.ink2 }}>{l.avisoCategoriaSemVinculo ?? 'sem palpite — o automático falhou; as duas portas na mesa'}</div>
          <Porta titulo={portaDaConta} tom="ver" id="contas">
            {quase.map(({ q, c }) => (
              <button key={q.contaId} type="button" onClick={() => abrirBusca([c.id])} className="flex w-full items-center gap-[10px] px-[2px] py-[6px] text-left text-[12.5px]" data-quase={q.contaId}>
                <span className="h-[17px] w-[17px] flex-none rounded-[5px] border-2" style={{ borderColor: ACABAMENTO.cbBorda }} />
                <b className="min-w-0 tabular-nums">{c.fornecedor ?? c.descricao} · {fmt(c.valor)} · {comoVence(c.vencimento)}{c.nota ? ` · NF ${Number(c.nota).toLocaleString('pt-BR')} ✓` : c.origem === 'NF' ? ' · NF ✓' : ''}</b>
                <span className="ml-auto text-right text-[11px] font-extrabold" style={{ color: VIDA.porque }}>{q.porque}</span>
              </button>
            ))}
            {quase.length === 0 && <div className="py-[4px] text-[12px]" style={{ color: PELE.ink2 }} data-quase-zero>nenhuma aberta com este nome — busque por valor, vencimento ou nº da nota</div>}
            <input readOnly onFocus={() => abrirBusca()} onClick={() => abrirBusca()} placeholder={placeholderDaBusca} data-busca-contas
              className="mt-[6px] h-8 w-full cursor-text rounded-[10px] border px-3 text-[12px]" style={{ background: PELE.banco, borderColor: PELE.papelb, color: PELE.ink3 }} />
          </Porta>
          {portaDasCategorias(false)}
        </div>
      )
    }
    return null
  })()

  // ⚠️ sem alternativa escolhida e sem palpite, a categoria escolhida no seletor vira CATEGORIA
  const execucaoFinal: Execucao | null = execucao ?? (!alt && !p && !par && categoria
    ? { tipo: 'GESTO', corpo: corpoDoGesto(apoio.empresaId, l.id, (l.sentido === 'ENTRADA' && validas.find((c) => c.id === categoria)?.dreGroup === 'RECEITA_BRUTA') ? 'RECEBIMENTO_VENDA' : 'CATEGORIA', {}, { categoryId: categoria }), rotulo: validas.find((c) => c.id === categoria)?.name ?? 'categoria' }
    : null)
  const okFinal = execucaoFinal && ok === 'off' ? 'go' : execucaoFinal ? ok : 'off'

  const painelDaAlternativa = alt && (
    <div className="mt-1" data-alternativa={alt}>
      <div className="flex items-center gap-2 text-[11px] font-extrabold" style={{ color: PELE.ink3 }}>
        {alternativasDoSentido(l.sentido).find((a) => a.k === alt)?.rotulo.toUpperCase()}
        <button type="button" onClick={() => { setAlt(null); setMarcadas([]); setAlvoEscolhido('') }} className="ml-auto font-bold" style={{ color: ACABAMENTO.evRox.cor }}>{l.palpite ? '↩ voltar ao palpite' : par ? '↩ voltar ao par' : '↩ voltar às duas portas'}</button>
      </div>
      {alt === 'CASAR' && (
        <Porta titulo={l.palpite ? 'NÃO É ESSA? →' : portaDaConta} tom={l.palpite ? 'rox' : 'ver'} id="busca">
        <div className="mt-2" data-find-match>
          <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={placeholderDaBusca} data-busca-abertas
            className="mb-2 h-8 w-full rounded-[10px] border px-3 text-[12px]" style={{ background: PELE.banco, borderColor: PELE.papelb, color: PELE.ink }} />
          <div className="max-h-[220px] overflow-y-auto">
            {achadas.map((a) => {
              const on = marcadas.includes(a.id)
              return (
                <button key={a.id} type="button" onClick={() => setMarcadas(on ? marcadas.filter((x) => x !== a.id) : [...marcadas, a.id])} className="flex w-full items-center gap-[10px] px-[2px] py-[6px] text-left text-[12.5px]" data-aberta={a.id}>
                  <span className="flex h-[17px] w-[17px] flex-none items-center justify-center rounded-[5px] border-2 text-[11px] font-black" style={on ? { background: PELE.ok, borderColor: PELE.ok, color: ACABAMENTO.branco } : { borderColor: ACABAMENTO.cbBorda }}>{on ? '✓' : ''}</span>
                  <span className="min-w-0 flex-1">{a.fornecedor ?? a.descricao} <span style={{ color: PELE.ink3 }}>· {comoVence(a.vencimento)} · {a.origem === 'NF' ? `nascida da NF${a.nota ? ` ${Number(a.nota).toLocaleString('pt-BR')}` : ''} ✓` : 'manual'}</span></span>
                  <b className="tabular-nums">{fmt(a.valor)}</b>
                </button>
              )
            })}
            {achadas.length === 0 && (
              <div className="py-2 text-[12px]" style={{ color: PELE.ink2 }} data-busca-zero>{porqueZero(busca, apoio.abertas.length)}
                <button type="button" onClick={() => setAlt('AVULSA')} className="ml-1 font-bold" style={{ color: ACABAMENTO.evRox.cor }}>criar conta avulsa →</button></div>
            )}
          </div>
          <div className="mt-[6px] flex items-baseline gap-2 border-t pt-2 text-[12.5px] font-extrabold" style={{ borderColor: PELE.papelb }} data-soma>
            {somaMarcadas.fecha ? <span style={{ color: ACABAMENTO.pos }}>soma fecha o valor ✓</span> : <span style={{ color: ACABAMENTO.evAmb.cor }}>falta {fmt(somaMarcadas.falta)}</span>}
            <b className="ml-auto tabular-nums">{fmt(somaMarcadas.soma)} de {fmt(valor)}</b>
          </div>
          {qm && quadroUI(qm)}
        </div>
        </Porta>
      )}
      {(alt === 'CATEGORIA' || alt === 'AVULSA' || alt === 'ESTORNO') && seletorDeCategoria}
      {alt === 'ESTORNO' && (
        <select value={alvoEscolhido} onChange={(e) => setAlvoEscolhido(e.target.value)} className="mt-2 h-8 w-full rounded-[10px] px-2 text-[12px]" style={{ background: PELE.banco, color: PELE.ink }}>
          <option value="">sem par no extrato (só categoriza)</option>
          {[...apoio.linhasPorId.values()].filter((o) => o.sentido === 'SAIDA' && Math.abs(Math.abs(o.valor) - valor) <= 0.015).map((o) => <option key={o.id} value={o.id}>{diaBR(o.data)} · {o.descricao} · {fmt(Math.abs(o.valor))}</option>)}
        </select>
      )}
      {alt === 'PARCELA' && (
        <div className="mt-2 flex flex-col gap-[4px]" data-sub-porta="emprestimo"><span className="text-[11px] font-bold" style={{ color: PELE.ink3 }}>qual parcela esta linha paga?</span>{apoio.contratos.map((c) => <button key={c.id} type="button" onClick={() => setAlvoEscolhido(c.id)} data-contrato={c.id} className="flex items-baseline gap-2 rounded-[10px] px-[10px] py-[6px] text-left text-[12px] font-extrabold" style={alvoEscolhido === c.id ? { background: PELE.ok, color: ACABAMENTO.okGoTinta } : { background: ACABAMENTO.ev.bg, color: ACABAMENTO.ev.cor }}>{c.nome}<span className="text-[11px] font-semibold opacity-80">{c.detalhe}</span></button>)}
          {apoio.contratos.length === 0 && <span className="text-[11.5px]" style={{ color: PELE.ink2 }}>nenhum contrato com parcela aberta</span>}</div>
      )}
      {alt === 'APORTE' && (
        <div className="mt-2 flex flex-col gap-[4px]" data-sub-porta="investimento"><span className="text-[11px] font-bold" style={{ color: PELE.ink3 }}>em qual contrato este dinheiro entrou?</span>{apoio.investimentos.map((c) => <button key={c.id} type="button" onClick={() => setAlvoEscolhido(c.id)} data-investimento={c.id} className="flex items-baseline gap-2 rounded-[10px] px-[10px] py-[6px] text-left text-[12px] font-extrabold" style={alvoEscolhido === c.id ? { background: PELE.ok, color: ACABAMENTO.okGoTinta } : { background: ACABAMENTO.ev.bg, color: ACABAMENTO.ev.cor }}>{c.nome}<span className="text-[11px] font-semibold opacity-80" data-acumulado>{c.detalhe}</span></button>)}
          {apoio.investimentos.length === 0 && <span className="text-[11.5px]" style={{ color: PELE.ink2 }}>nenhum contrato de investimento ativo</span>}</div>
      )}
      {alt === 'FATURA' && (
        <>
          <div className="mt-2 flex flex-wrap gap-[5px]">{apoio.cartoes.flatMap((k) => k.faturas.map((f) => ({ k, f }))).map(({ k, f }) => {
            const id = `${k.id}|${f.invoiceMonth}`
            return <button key={id} type="button" onClick={() => { setAlvoEscolhido(id); setPagaOk(false); setMotivo(null) }} className="rounded-full px-[9px] py-[3px] text-[10.5px] font-extrabold" style={alvoEscolhido === id ? { background: PELE.ok, color: ACABAMENTO.okGoTinta } : { background: ACABAMENTO.ev.bg, color: ACABAMENTO.ev.cor }}>{k.nome} · {f.invoiceMonth} · {fmt(f.net)}{f.jaPaga ? ' · paga' : ''}</button>
          })}</div>
          {alvoEscolhido && perguntaDaFatura(perguntaAntesDeQuitar(valor, apoio.cartoes.find((k) => k.id === alvoEscolhido.split('|')[0])?.faturas.find((x) => x.invoiceMonth === alvoEscolhido.split('|')[1])))}
        </>
      )}
      {alt === 'TRANSFERENCIA' && (
        <div className="mt-2" data-pareador={ACAO_TRANSFERENCIA.abre}>
          {candidatosDoPar.map((o) => (
            <button key={o.id} type="button" onClick={() => setParEscolhido(o.id)} className="flex w-full items-center gap-2 px-[2px] py-[6px] text-left text-[12.5px]">
              <span className="flex h-[17px] w-[17px] items-center justify-center rounded-[5px] border-2 text-[11px] font-black" style={parEscolhido === o.id ? { background: PELE.rox, borderColor: PELE.rox, color: ACABAMENTO.branco } : { borderColor: ACABAMENTO.cbBorda }}>{parEscolhido === o.id ? '✓' : ''}</span>
              <span className="flex-1">{o.conta} · {diaBR(o.data)} · {o.descricao}</span><b className="tabular-nums">{fmtR(o.sentido === 'SAIDA' ? -Math.abs(o.valor) : Math.abs(o.valor))}</b>
            </button>
          ))}
          {candidatosDoPar.length === 0 && <div className="text-[11.5px]" style={{ color: PELE.ink2 }}>Nenhuma linha de outra conta tua com o mesmo valor em D±3. Se o outro lado ainda não chegou, quando chegar (OFX, PDF ou lançamento) o pareador acha sozinho.</div>}
        </div>
      )}
    </div>
  )

  // ⭐ v3 CLAREZA — o MODO da resposta (a etiqueta colorida que abre o cartão)
  const modo = modoDaResposta({
    par: !!par, alt,
    acao: p?.acao ?? null, familia: p?.familia ?? null,
    contas: alt === 'CASAR' ? marcadas.length : Array.isArray(p?.alvo.contaIds) ? (p!.alvo.contaIds as unknown[]).length : 1,
    ligaLinha: alt === 'ESTORNO' ? !!alvoEscolhido : typeof p?.alvo.estornoDeTxId === 'string',
  })

  const largo = palco ? 'md' : 'min-[1100px]'
  const grade = palco ? 'grid-cols-1 md:grid-cols-[1fr_92px_1fr]' : 'grid-cols-1 min-[1100px]:grid-cols-[1fr_92px_1fr]'
  const farol = palco ? 'h-16 w-16 md:h-[84px] md:w-[84px] md:text-[18px]' : 'h-16 w-16 min-[1100px]:h-[66px] min-[1100px]:w-[66px]'
  return (
    <div className={`grid ${grade} items-stretch gap-[14px]`} data-linha-mesa={l.id} data-ok={okFinal} data-modo-da-linha={modo} onClick={onFocar}
      style={ativa ? { outline: `2px solid ${PELE.rox}`, outlineOffset: 4, borderRadius: 18 } : undefined}>
      {/* O BANCO DIZ — o cartão flutua e CENTRA o conteúdo quando sobra altura */}
      <div className="flex min-w-0 flex-col justify-center rounded-[16px] px-4 py-[13px]" style={{ background: VIDA.bancoFundo, boxShadow: VIDA.cartaoSombra, color: PELE.ink, padding: palco ? '20px 22px' : undefined }} data-lado="banco">
        <div className="flex items-center gap-2 text-[11px] font-extrabold tracking-[.07em]" style={{ color: PELE.ink2 }}>
          <ChipDoBanco conta={l.conta} />
          <span>{diaBR(l.data)} · {l.sentido === 'SAIDA' ? 'SAÍDA' : 'ENTRADA'}</span>
        </div>
        <div className="mt-[5px] break-words font-extrabold" style={{ fontSize: VIDA.px.descricaoDoBanco }}>{l.descricao || '(sem descrição)'}</div>
        <div className={`mt-[3px] font-extrabold tabular-nums tracking-[-.02em] ${palco ? 'text-[24px] md:text-[30px]' : 'text-[24px] min-[1100px]:text-[26px]'}`} style={{ color: l.sentido === 'SAIDA' ? PELE.ros2 : ACABAMENTO.pos }} data-valor-banco>{fmtR(sinal)}</div>
      </div>
      {/* O OK NO MEIO — o FAROL, com o FEIXE que liga os dois livros */}
      <div className={`relative flex flex-row items-center justify-center gap-[7px] ${largo}:flex-col`}>
        <span aria-hidden className={`pointer-events-none absolute -left-[14px] -right-[14px] top-1/2 hidden h-[3px] -translate-y-[14px] rounded-full ${largo}:block`} style={{ background: VIDA.feixe }} data-feixe />
        <button type="button" disabled={!execucaoFinal || ocupado} data-ok-botao
          onClick={(e) => { e.stopPropagation(); if (execucaoFinal) onExecutar(execucaoFinal, l, categoriaAnteriorDa(l)) }}
          className={`relative z-[1] rounded-full border-0 text-[15px] font-black tracking-[.02em] disabled:cursor-not-allowed ${farol}`}
          style={okFinal === 'rox' ? { background: ACABAMENTO.okRox, color: ACABAMENTO.okRoxTinta, boxShadow: ACABAMENTO.okRoxSombra }
            : okFinal === 'go' ? { background: ACABAMENTO.okGo, color: ACABAMENTO.okGoTinta, boxShadow: ACABAMENTO.okGoSombra }
              : { background: PELE.linha, color: PELE.tinta3 }}>
          {ocupado ? '…' : okTxt}{!ocupado && okFinal !== 'rox' && <><br /><span className="text-[11px]">⏎</span></>}
        </button>
        <span className="relative z-[1] font-extrabold tracking-[.04em]" style={{ fontSize: VIDA.px.legenda, color: VIDA.mk }}>{okFinal === 'rox' ? 'casar par' : !p && !alt && !par ? 'responder' : alt === 'CASAR' ? 'soma fecha' : 'confirmar'}</span>
      </div>
      {/* A RESPOSTA — a etiqueta de MODO abre o cartão (o rótulo repetido morreu, R-clareza) */}
      <div className="min-w-0 rounded-[16px] border px-4 py-[13px]" style={{ background: VIDA.papelFundo, borderColor: PELE.papelb, boxShadow: VIDA.cartaoSombra, color: PELE.ink, padding: palco ? '20px 22px' : undefined }} data-lado="sistema">
        <EtiquetaDeModo modo={modo} />
        {respostaDoSistema}
        {painelDaAlternativa}
        <div className="relative">
          <button type="button" onClick={(e) => { e.stopPropagation(); setMenu(!menu) }} className="mt-[10px] text-[12.5px] font-extrabold" style={{ color: ACABAMENTO.evRox.cor }} data-trocar>trocar resposta · 1–9 ⌄</button>
          {menu && (
            <div className="mt-1 flex flex-col gap-[2px] rounded-[12px] p-2" style={{ background: PELE.banco, boxShadow: PELE.shc }} data-menu-trocar>
              {alternativasDoSentido(l.sentido).map((a, i) => (
                <button key={a.k} type="button" onClick={() => { setAlt(a.k); setMenu(false); setCategoria(null) }} className="flex items-center gap-2 rounded-[8px] px-2 py-1 text-left text-[12px] font-semibold" style={{ color: PELE.ink }}>
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-[6px] text-[10.5px] font-extrabold" style={{ background: ACABAMENTO.evRox.bg, color: ACABAMENTO.evRox.cor }}>{i + 1}</span>{a.rotulo}
                </button>
              ))}
            </div>
          )}
        </div>
        {erro && <div className="mt-2 text-[12px] font-semibold" style={{ color: PELE.ros2 }} data-erro-da-linha>{erro}</div>}
      </div>
    </div>
  )
}

/** a categoria que a linha tinha ANTES do gesto (o "U" devolve a ela) */
function categoriaAnteriorDa(l: LinhaDaCaixaDTO): string | null { return l.categoryId ?? null }
