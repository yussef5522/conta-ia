'use client'

// ⭐⭐ A FILA DE ENVIO VIROU UM CARD — E ZERO BOLETO = ZERO TELA (30/08/2026).
//
// Depois da ponte, o boleto enviado vira conta a pagar do FINANCEIRO. A tela
// `/estoque/contas-a-pagar` virou duplicata: mostrava dívida que já morava lá.
// **DÍVIDA MORA NUM LUGAR SÓ.** Saiu da sidebar; o que sobrou vivo dela — a FILA DE
// ENVIO, que é trabalho do estoque, não dívida — é este card.
//
// ⛔⛔ E ELE NÃO É CONVENIÊNCIA: é o que impede o caso de 30/08. A conferência do dia
// verificou 8 boletos (R$ 21.968,02) que ficaram parados semanas sem chegar ao Contas a
// Pagar — R$ 6.237,26 deles VENCIDOS. O juiz F3 gritava desde sempre, por e-mail, e
// ninguém viu. Um card na tela que o dono abre todo dia vê o que um e-mail noturno não
// consegue mostrar.
//
// ⚠️ O RELÓGIO SÓ EXIBE, NÃO DECIDE: o "já venceu / vence hoje" é rótulo de tela. Nada
// aqui filtra, descarta ou classifica por data — a régua do módulo continua valendo.
//
// ⚠️ FRONTEIRA DE PAPEL: enviar boleto é `stock.manage` (obrigação financeira é decisão
// do dono). A OPERADORA não vê este card. E, diferente da sidebar — onde o menu aparece
// inteiro enquanto carrega, pra não sumir item na cara de quem já está lendo —, aqui a
// espera é o certo: um card que aparece e some parece defeito; aparecer meio segundo
// depois não incomoda ninguém.

import { useEffect, useState } from 'react'
import { Receipt, ChevronRight } from 'lucide-react'
import { usePermissoes } from '@/lib/hooks/use-permissoes'
import { resumoDaFila } from '@/lib/stock/ponte/fila-envio'

interface Pendente { suggestionId: string; valor: number; dVenc: string | null; fornecedorNome: string }

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/**
 * ⭐ v4 · parte 2 (R235 ⑥, 24/12) — `pele="familia"`: o MESMO card (mesma rota, mesma régua, mesmas frases) vestido com a pele
 * da fila de Recebimentos. A barra lateral segue com a pele dela (sem a prop).
 */
export function CardFilaBoletos({ empresaId, pele }: { empresaId: string; pele?: 'familia' }) {
  const { pode, carregando } = usePermissoes(empresaId)
  const [fila, setFila] = useState<Pendente[] | null>(null)

  useEffect(() => {
    let vivo = true
    // ⭐⭐ O BANNER MUDOU DE PERGUNTA (04/09): antes contava "boletos aguardando ENVIO", uma
    // fila que não existe mais — hoje o boleto vira conta a pagar no mesmo gesto da
    // conferência. O que sobrou de trabalho REAL é a nota **sem data**: o dono precisa
    // combinar o vencimento com o fornecedor. Contar as duas coisas juntas dava um número
    // que não correspondia a nada aprovável (30 boletos, dos quais 21 nem podiam ser
    // enviados).
    /**
     * ⭐⭐⭐ 24/09 — O CARD VOLTOU A CONTAR **TUDO QUE FALTA IR PRO FINANCEIRO**, não só
     * as sem data.
     *
     * ⛔⛔ O comentário acima estava certo sobre o fluxo NOVO ("o boleto vira conta no
     * mesmo gesto") e errado sobre o que SOBRA quando esse gesto não acontece: a parcela
     * conferida **com data** e não enviada ficava **fora de TODA tela**. O boleto do IVAN
     * (R$ 326,50, venceu 14/09) passou **10 dias** com o F3 gritando e **nenhum lugar onde
     * clicar**. ***Alarme sem porta é a mesma doença da porta sem maçaneta, do outro lado.***
     *
     * ⚠️ E as duas situações têm GESTOS diferentes, então o card os separa: sem data →
     * *"combine e defina"*; com data → *"só falta mandar"*, que é UM clique.
     */
    fetch(`/api/empresas/${empresaId}/estoque/vencimento`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (vivo) setFila(((j?.semData ?? []) as { suggestionId: string; valor: number; enviada: boolean; dVenc: string | null; supplierNome: string | null }[])
        // ⚠️ a rota já devolve só as PENDENTES (o filtro saiu do cliente em 24/09 — régua
        // repetida por chamador é como as duas listas divergem)
        .map((p) => ({ suggestionId: p.suggestionId, valor: p.valor, dVenc: p.dVenc, fornecedorNome: p.supplierNome ?? '' })) as Pendente[]) })
      .catch(() => { if (vivo) setFila([]) }) // falha macia: sem card, nunca uma tela quebrada
    return () => { vivo = false }
  }, [empresaId])

  if (carregando || !pode('stock.manage')) return null
  if (!fila || fila.length === 0) return null // ⭐ zero boletos = zero tela

  // ⭐ a régua mora em `lib/stock/ponte/fila-envio.ts` (pura, testada contra os 8 boletos
  // reais). O componente só ECOA — assim o que decide o vermelho dá pra provar.
  const r = resumoDaFila(fila, new Date())
  // ⭐ os dois trabalhos, separados: um pede DATA, o outro pede só o ENVIO
  const semData = fila.filter((p) => !p.dVenc)
  const comData = fila.filter((p) => !!p.dVenc)
  const totalComData = comData.reduce((t, p) => t + p.valor, 0)

  if (pele === 'familia') {
    return (
      <a href={`/empresas/${empresaId}/estoque/recebimentos#sem-vencimento`} className="card ffoot num" data-card-fila-boletos style={{ gap: 10, flexWrap: 'wrap', padding: '12px 16px' }}>
        <Receipt size={15} strokeWidth={1.9} style={{ color: 'var(--rcb-amb)' }} />
        {comData.length > 0 && (
          <span><b>{comData.length} {comData.length === 1 ? 'boleto' : 'boletos'} conferido{comData.length === 1 ? '' : 's'} sem ir pro financeiro</b> {brl(totalComData)}
            {r.vencidos > 0 && <span className="pill p-ros" style={{ marginLeft: 8 }}>{r.vencidos} vencido{r.vencidos === 1 ? '' : 's'}</span>}</span>
        )}
        {semData.length > 0 && <span><b>{semData.length} sem data de pagamento</b> {brl(semData.reduce((t, p) => t + p.valor, 0))}</span>}
        <span className="sp" />
        <span className="lk">{comData.length > 0 ? 'mandar pro contas a pagar' : 'definir as datas'}<ChevronRight size={13} /></span>
      </a>
    )
  }

  return (
    <a
      href={`/empresas/${empresaId}/estoque/recebimentos`}
      className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border px-3.5 py-2.5 transition-colors ${
        // ⚠️ NUNCA vermelho: "sem data" não é atraso — não há data pra ter passado. Pintar
        // de vencido seria o alarme falso que ensina o dono a ignorar a faixa.
        'border-amber-200 bg-amber-50 hover:bg-amber-100/70'
      }`}
    >
      <Receipt className="h-4 w-4 shrink-0 text-amber-600" />

      <span className="text-[13px] font-semibold text-amber-800">
        {/*
          ⭐ A FRASE DIZ QUAL É O TRABALHO. Juntar os dois num número só daria uma contagem
          que não corresponde a nenhum gesto — o erro que este card já cometeu em 04/09
          ("30 boletos, dos quais 21 nem podiam ser enviados").
        */}
        {comData.length > 0 && (
          <>
            {comData.length} {comData.length === 1 ? 'boleto' : 'boletos'} conferido{comData.length === 1 ? '' : 's'} sem ir pro financeiro
            <span className="ml-1.5 tabular-nums font-bold">{brl(totalComData)}</span>
            {r.vencidos > 0 && <span className="ml-1.5 font-bold text-rose-700">· {r.vencidos} vencido{r.vencidos === 1 ? '' : 's'}</span>}
          </>
        )}
        {comData.length > 0 && semData.length > 0 && <span className="mx-1.5 text-amber-400">·</span>}
        {semData.length > 0 && (
          <>
            {semData.length} sem data de pagamento
            <span className="ml-1.5 tabular-nums font-bold">{brl(semData.reduce((t, p) => t + p.valor, 0))}</span>
          </>
        )}
      </span>


      <span className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-amber-700">
        {comData.length > 0 ? 'mandar pro contas a pagar' : 'definir as datas'} <ChevronRight className="h-3.5 w-3.5" />
      </span>
    </a>
  )
}
