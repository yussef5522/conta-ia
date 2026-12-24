'use client'

// ⭐⭐ A FILA DAS NOTAS SEM VENCIMENTO — o F5 virando TELA (13/09/2026).
//
// **O dono:** *"lista das notas SEM_CONTA em Recebimentos — fornecedor · nº · total · data
// de entrada — cada uma abre no recibo pro gesto. É meu roteiro pra zerar as 21."*
//
// ⛔⛔ E ela é a metade que faltava do card: o card já dizia *"N notas sem data"* desde
// 04/09 e levava pra uma tela que **não listava nenhuma** — o dono via o número e não
// tinha por onde começar. É a "porta sem maçaneta" do outro lado, a 6ª volta da família.
//
// ⚠️ FRONTEIRA DE PAPEL: definir vencimento cria obrigação financeira → `stock.manage`.
// A operadora não vê a fila (e a rota por trás recusa, que é a trava de verdade).

import { useEffect, useState } from 'react'
import { CalendarClock, ChevronRight } from 'lucide-react'
import { usePermissoes } from '@/lib/hooks/use-permissoes'
import { hojeBrasil } from '@/lib/periodo/mes-corrente'

interface Nota {
  nfeId: string; nNF: string | null; fornecedor: string | null
  total: number; entrouEm: string; conferenceId: string | null
  /** ⭐ 24/09 — null = precisa COMBINAR a data (F5) · com data = só falta MANDAR (F3) */
  dVenc: string | null
  suggestionIds: string[]
}

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dia = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/')

export function ListaNotasSemVencimento({ empresaId }: { empresaId: string }) {
  const { pode, carregando } = usePermissoes(empresaId)
  const [notas, setNotas] = useState<Nota[] | null>(null)
  const [erro, setErro] = useState(false)
  /** ⭐ 24/09 — o gesto do F3: mandar o boleto que já tem data pro financeiro */
  const [enviando, setEnviando] = useState<string | null>(null)
  const [erroEnvio, setErroEnvio] = useState<string | null>(null)

  /**
   * ⭐⭐ REGRA 4 — vai pelo MESMO `POST /estoque/contas-a-pagar` que a conferência usa.
   * Uma segunda porta de criação de conta a pagar é o que o `@@unique` do
   * `stock_payable_link` existe pra recusar.
   */
  async function mandar(n: Nota) {
    setEnviando(n.nfeId); setErroEnvio(null)
    try {
      const r = await fetch(`/api/empresas/${empresaId}/estoque/contas-a-pagar`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ suggestionIds: n.suggestionIds, cadastrarFornecedores: true }),
      })
      const j = await r.json().catch(() => null)
      if (!r.ok) { setErroEnvio(j?.erro ?? 'Não consegui mandar pro contas a pagar.'); return }
      // ⭐ some da fila na hora — e o número do card acompanha, porque os dois leem a mesma
      // pergunta. Recarregar a lista inteira seria mais lento e diria a mesma coisa.
      setNotas((atual) => (atual ?? []).filter((x) => x.nfeId !== n.nfeId))
    } catch {
      setErroEnvio('Falha de rede.')
    } finally { setEnviando(null) }
  }

  useEffect(() => {
    let vivo = true
    fetch(`/api/empresas/${empresaId}/estoque/notas-sem-vencimento`)
      .then(async (r) => ({ ok: r.ok, j: await r.json().catch(() => null) }))
      .then(({ ok, j }) => { if (!vivo) return; if (!ok) { setErro(true); return } setNotas(j?.notas ?? []) })
      .catch(() => { if (vivo) setErro(true) })
    return () => { vivo = false }
  }, [empresaId])

  if (carregando || !pode('stock.manage')) return null

  // ⛔ ERRO NUNCA VIRA VAZIO: "nenhuma nota sem vencimento" é uma afirmação, e quando a
  // carga falha o sistema NÃO SABE. Foi assim que a tela da equipe disse "ninguém
  // cadastrado" com 17 pessoas no banco (09/09).
  if (erro) {
    return (
      <div className="card ffoot" style={{ padding: '12px 16px' }}>
        <span className="pill p-amb" title="A ausência aqui não é prova de que não existem.">Não consegui carregar as notas sem vencimento.</span>
      </div>
    )
  }
  if (!notas || notas.length === 0) return null // ⭐ fila zerada = zero tela

  /**
   * ⭐⭐⭐ 24/09 — OS DOIS TRABALHOS, SEPARADOS, porque os GESTOS são diferentes.
   *
   * ⛔⛔ Esta tela nasceu em 13/09 pro **F5** (sem data) com a lição escrita no topo do
   * arquivo — e **o F3 ficou sem tela**: a parcela conferida COM data e nunca enviada não
   * aparecia em lugar nenhum. O boleto do IVAN (R$ 326,50) venceu em 14/09 e passou **10
   * dias** com o F3 gritando no e-mail e **nada na tela**. É literalmente o episódio de
   * 30/08 que o comentário deste arquivo cita como lição aprendida.
   *
   * ⚠️ Juntar os dois num contador só daria um número que não corresponde a nenhum gesto —
   * o erro que o card já cometeu em 04/09.
   */
  const semData = notas.filter((n) => !n.dVenc)
  const comData = notas.filter((n) => !!n.dVenc)
  const total = notas.reduce((s, n) => s + n.total, 0)
  // ⭐ v4 · parte 2 (D5) — "venceu" pelo dia do BRASIL (às 21h de São Paulo o ISO do UTC já diz amanhã)
  const hojeISO = hojeBrasil()

  // ⭐ v4 · parte 2 (R235 ⑥, 24/12) — na pele da família (a fila de Recebimentos): mesmas frases, mesmos gestos, mesmas rotas
  const linha: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px', padding: '9px 16px', borderTop: '1px solid var(--rcb-line)' }
  const titulo: React.CSSProperties = { padding: '10px 16px 4px', borderTop: '1px solid var(--rcb-line)' }
  return (
    <div id="sem-vencimento" className="card num" data-sem-vencimento style={{ padding: 0, overflow: 'hidden' }}>
      <div className="ffoot" style={{ gap: 8, flexWrap: 'wrap', padding: '12px 16px' }}>
        <CalendarClock size={15} strokeWidth={1.9} style={{ color: 'var(--rcb-amb)' }} />
        <b>
          {notas.length} {notas.length === 1 ? 'boleto não foi' : 'boletos não foram'} pro contas a pagar
        </b>
        <span>{brl(total)}</span>
        {/* ⚠️ a frase diz o EFEITO, não o estado: "sem data" sozinho não explica por que
            isso é urgente. O que dói é o dinheiro fora do fluxo de caixa. */}
        <span className="muted">· elas não viraram conta a pagar e não aparecem no fluxo de caixa</span>
      </div>

      {/*
        ⭐ O GRUPO DO F3 — conferido, COM data, e é **um clique**: a data já é conhecida,
        então não há o que perguntar. O gesto vai pelo MESMO `POST /estoque/contas-a-pagar`
        que a conferência usa (REGRA 4 — nenhuma segunda porta de criação de conta).
      */}
      {comData.length > 0 && (
        <div>
          <p className="kl" style={{ ...titulo, color: 'var(--rcb-amb)' }}>já tem vencimento — só falta mandar</p>
          {comData.map((n) => {
            const vencido = !!n.dVenc && n.dVenc.slice(0, 10) < hojeISO
            return (
              <div key={n.nfeId} style={linha}>
                <b style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.fornecedor ?? 'fornecedor não identificado'}</b>
                <span className="muted">NF {n.nNF ?? '—'}</span>
                <span style={{ color: vencido ? 'var(--rcb-ros)' : 'var(--rcb-ink3)', fontWeight: 600 }}>{vencido ? 'venceu' : 'vence'} {dia(n.dVenc!)}</span>
                <b>{brl(n.total)}</b>
                <button type="button" className="btn amb sm" onClick={() => void mandar(n)} disabled={enviando === n.nfeId}>
                  {enviando === n.nfeId ? 'mandando…' : 'mandar pro contas a pagar'}
                </button>
              </div>
            )
          })}
        </div>
      )}

      {semData.length > 0 && (
      <div>
        <p className="kl" style={{ ...titulo, color: 'var(--rcb-amb)' }}>sem data — combine com o fornecedor</p>
        {semData.map((n) => {
          const conteudo = (
            <>
              <b style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.fornecedor ?? 'fornecedor não identificado'}</b>
              <span className="muted">NF {n.nNF ?? '—'}</span>
              <span className="muted">entrou {dia(n.entrouEm)}</span>
              <b>{brl(n.total)}</b>
            </>
          )
          // ⚠️ nota sem conferência não tem recibo pra abrir — em vez de um link morto
          // (que é pior que nenhum), a linha aparece cinza dizendo o porquê
          return n.conferenceId ? (
            <a key={n.nfeId} href={`/empresas/${empresaId}/estoque/recibos/${n.conferenceId}`} style={linha}>
              {conteudo}
              <ChevronRight size={14} style={{ color: 'var(--rcb-amb)' }} />
            </a>
          ) : (
            <div key={n.nfeId} style={{ ...linha, opacity: 0.6 }}>
              {conteudo}
              <span className="muted">confira a nota primeiro</span>
            </div>
          )
        })}
      </div>
      )}
      {erroEnvio && (
        <p style={{ ...linha, color: 'var(--rcb-ros)' }} role="alert">{erroEnvio}</p>
      )}
    </div>
  )
}
