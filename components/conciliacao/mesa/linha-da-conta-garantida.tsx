'use client'

/**
 * ⭐⭐⭐ v7 R117 — A CONTA GARANTIDA NA MESA: os pedaços do dia num cartão só (lei v7 · TELA 1C, linha 4).
 *
 * O BANCO lista os pedaços (AMORTIZACAO / LIQUIDACAO) e a soma Σ; o SISTEMA nomeia a parcela aberta
 * cujo "quanto falta" bate com Σ ao centavo, com os selos da lei (vínculo ao contrato principal ·
 * NUNCA DESPESA FINANCEIRA). Um OK casa os N pedaços pela rota do detalhe do contrato (o container).
 * Soma que não bate: sem palpite, os pedaços seguem JUNTOS com "trocar parcela ⌄" aberto e a saída
 * "tratar um a um" (a escolha manual de sempre, linha por linha).
 */
import { useState } from 'react'
import { PELE, ACABAMENTO, VIDA, GRAMATICA, PONTES } from '@/lib/conciliacao/pele-da-mesa'
import { fmt } from '@/lib/conciliacao/regua-da-mesa'
import { parcelaDosPedacos, descricaoDoGrupo, type GrupoDaContaGarantida } from '@/lib/conciliacao/conta-garantida-na-mesa'
import { alvosDaPonte } from '@/lib/conciliacao/pontes-da-mesa'
import { ChipDoBanco, EtiquetaDeModo, Opcao, Selo, SeloCurto, type ApoioDaMesa, type Execucao } from './linha-da-mesa'

const diaBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

export function LinhaDaContaGarantida({ g, apoio, ativa, ocupado, erro, onExecutar, onFocar, onSeparar }: {
  g: GrupoDaContaGarantida
  apoio: ApoioDaMesa
  ativa: boolean
  ocupado: boolean
  erro: string | null
  onExecutar: (e: Execucao) => void
  onFocar: () => void
  onSeparar: () => void
}) {
  const [escolhido, setEscolhido] = useState<string | null>(() => parcelaDosPedacos(g.soma, apoio.contratos)?.id ?? null)
  const [trocar, setTrocar] = useState(() => !parcelaDosPedacos(g.soma, apoio.contratos))
  const c = apoio.contratos.find((x) => x.id === escolhido) ?? null
  const exato = !!c && c.falta != null && Math.abs(c.falta - g.soma) <= 0.01
  const execucao: Execucao | null = c
    ? { tipo: 'PEDACOS', loanId: c.id, installmentNumber: c.parcela, transactionIds: g.pedacos.map((p) => p.id), rotulo: `${g.pedacos.length} pedaços · parcela ${c.parcela} · ${c.nome}` }
    : null
  const n = g.pedacos.length
  const farol = 'h-16 w-16 min-[1100px]:h-[66px] min-[1100px]:w-[66px]'

  return (
    <div className="grid grid-cols-1 items-stretch gap-[14px] min-[1100px]:grid-cols-[1fr_92px_1fr]" data-conta-garantida={g.chave} data-linha-mesa={g.pedacos[0].id} data-ok={execucao ? 'go' : 'off'} onClick={onFocar}
      style={ativa ? { outline: `2px solid ${PELE.rox}`, outlineOffset: 4, borderRadius: 18 } : undefined}>
      {/* O BANCO DIZ — os pedaços e a soma */}
      <div className="flex min-w-0 flex-col justify-center rounded-[16px] px-4 py-[13px]" style={{ background: VIDA.bancoFundo, boxShadow: VIDA.cartaoSombra, color: PELE.ink }} data-lado="banco">
        <div className="flex items-center gap-2 text-[11px] font-extrabold tracking-[.07em]" style={{ color: PELE.ink2 }}>
          <ChipDoBanco conta={g.conta} /><span>{diaBR(g.data)} · {n} SAÍDAS</span>
        </div>
        <div className="mt-[5px] break-words font-extrabold" style={{ fontSize: VIDA.px.descricaoDoBanco }}>{descricaoDoGrupo(g)}</div>
        <div className="mt-[10px] flex flex-col gap-[5px]" data-pedacos>
          {g.pedacos.map((p) => (
            <div key={p.id} className="flex justify-between font-bold" style={{ fontSize: PONTES.px.pedaco, color: PELE.ink2 }} data-pedaco={p.id}>
              <span>{p.rotulo}</span><b className="font-extrabold tabular-nums" style={{ color: PONTES.pedaco.tinta }}>− {fmt(p.valor)}</b>
            </div>
          ))}
          <div className="mt-1 flex justify-between pt-[7px] font-black" style={{ borderTop: PONTES.pedaco.soma, fontSize: PONTES.px.soma }} data-soma-pedacos>
            <span>Σ os {n} pedaços</span><b className="tabular-nums" style={{ color: PONTES.pedaco.tinta }}>− R$ {fmt(g.soma)}</b>
          </div>
        </div>
      </div>
      {/* O OK NO MEIO */}
      <div className="relative flex flex-row items-center justify-center gap-[7px] min-[1100px]:flex-col">
        <span aria-hidden className="pointer-events-none absolute -left-[14px] -right-[14px] top-1/2 hidden h-[3px] -translate-y-[14px] rounded-full min-[1100px]:block" style={{ background: VIDA.feixe }} />
        <button type="button" disabled={!execucao || ocupado} data-ok-botao
          onClick={(e) => { e.stopPropagation(); if (execucao) onExecutar(execucao) }}
          className={`relative z-[1] rounded-full border-0 text-[15px] font-black tracking-[.02em] disabled:cursor-not-allowed ${farol}`}
          style={execucao ? { background: ACABAMENTO.okGo, color: ACABAMENTO.okGoTinta, boxShadow: ACABAMENTO.okGoSombra } : { background: PELE.linha, color: PELE.tinta3 }}>
          {ocupado ? '…' : 'OK'}{!ocupado && <><br /><span className="text-[11px]">⏎</span></>}
        </button>
        <span className="relative z-[1] font-extrabold tracking-[.04em]" style={{ fontSize: VIDA.px.legenda, color: VIDA.mk }}>{execucao ? `casar os ${n}` : 'responder'}</span>
      </div>
      {/* A RESPOSTA */}
      <div className="min-w-0 rounded-[16px] border px-4 py-[13px]" style={{ background: VIDA.papelFundo, borderColor: PELE.papelb, boxShadow: VIDA.cartaoSombra, color: PELE.ink }} data-lado="sistema">
        <div><EtiquetaDeModo modo="CONTA_GARANTIDA" onTrocar={() => setTrocar(!trocar)} aberta={trocar} /></div>
        {c ? (
          <div className="flex items-baseline gap-3">
            <div className="min-w-0 font-extrabold tracking-[-.01em]" style={{ fontSize: VIDA.px.alvo }} data-alvo-pedacos>{c.credor ?? c.nome} · parcela nº {c.parcela}</div>
            <div className="ml-auto whitespace-nowrap font-extrabold tabular-nums tracking-[-.01em]" style={{ fontSize: VIDA.px.dinheiro }}>R$ {fmt(g.soma)}</div>
          </div>
        ) : (
          <div className="font-extrabold tracking-[-.01em]" style={{ fontSize: VIDA.px.alvo, color: ACABAMENTO.evRos.cor }}>qual parcela os {n} pedaços pagam?</div>
        )}
        <div className="mt-[3px]" style={{ fontSize: VIDA.px.sub, color: PELE.ink2 }}>
          {c ? (exato ? `${n} pedaços somam a parcela ✓ · ` : `Σ ${fmt(g.soma)} · a parcela espera ${c.falta != null ? fmt(c.falta) : 'a apurar'} · `) : `Σ ${fmt(g.soma)} · nenhuma parcela aberta soma isso · `}
          <button type="button" onClick={(x) => { x.stopPropagation(); setTrocar(!trocar) }} className="font-semibold underline-offset-2 hover:underline" data-trocar-parcela>trocar parcela ⌄</button>
        </div>
        {c && (
          <div className="mt-2 flex flex-wrap items-center gap-[5px]" data-selos-pedacos>
            {exato ? <Selo t="soma ao centavo ✓" /> : <Selo t="soma ≠ parcela — confira" tom="amb" />}
            <Selo t="vínculo ao contrato principal" tom="rox" />
            <SeloCurto t="NUNCA DESPESA FINANCEIRA" tom="ros" />
          </div>
        )}
        {trocar && (
          <div className="overflow-y-auto" style={{ margin: `6px 0 4px ${PONTES.selet.recuo}px`, borderLeft: PONTES.selet.borda, paddingLeft: 12, maxHeight: GRAMATICA.px.listaMax }} data-seletor-ponte="PARCELA">
            {alvosDaPonte('PARCELA', g.soma, apoio).map((a) => (
              <Opcao key={a.id} compacta texto={a.texto} valor={a.valor != null ? fmt(a.valor) : 'a apurar'} on={escolhido === a.id}
                extra={escolhido === a.id && a.delta != null ? <span className="ml-2">{Math.abs(a.delta) <= 0.01 ? <Selo t="ao centavo ✓" /> : <Selo t={`Δ ${fmt(Math.abs(a.delta))}`} tom="amb" />}</span> : null}
                onClick={() => setEscolhido(a.id)} dados={{ 'data-alvo-ponte': a.id }} />
            ))}
            {apoio.contratos.length === 0 && <div className="py-1 text-[12px]" style={{ color: PELE.ink2 }}>nenhum contrato com parcela aberta</div>}
          </div>
        )}
        <button type="button" onClick={(x) => { x.stopPropagation(); onSeparar() }} className="mt-2 text-[11.5px] font-bold" style={{ color: GRAMATICA.voltar }} data-separar-pedacos>tratar os {n} pedaços um a um →</button>
        {erro && <div className="mt-2 text-[12px] font-semibold" style={{ color: PELE.ros2 }} data-erro-da-linha>{erro}</div>}
      </div>
    </div>
  )
}
