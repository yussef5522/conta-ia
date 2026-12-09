'use client'

/**
 * ⭐⭐ R150 — PAGO NÃO É VENCIDO, na tela (09/12/2026, lei `docs/fluxo-referencia-v1-1.html`).
 * O painel VENCIDO resolve NA linha: "casar com débito →" (os candidatos do extrato ali mesmo: data · descrição ·
 * valor · escolher) e "paguei ✓" (pago por fora: só a data). Baixou → a tela se relê e a linha some sozinha;
 * zerou → painel, coluna rose e pill do hero somem. O rastro (ⓘ) e o DESFAZER moram em "baixas · N".
 * ⛔ Toda gravação vai pela rota `/fluxo-caixa/baixas` → `lib/fluxo-caixa/baixa.ts` (grava SÓ a baixa).
 * ⛔ Conta a pagar vencida NÃO tem porta aqui: a dela é o Contas a Pagar (pagar com conta de saída).
 */
import { useState } from 'react'
import { Info } from '@/components/emprestimos/visual'
import { fmt } from '@/lib/fluxo-caixa/regua-da-tela'
import { alvoDoItem } from '@/lib/fluxo-caixa/alvo-da-baixa'
import type { ItemDoRadar } from '@/lib/fluxo-caixa/radar-de-tudo'
import type { BaixaDoRastro, Candidato } from '@/lib/fluxo-caixa/baixa'
import { COR_DA_FONTE } from './radar'

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const Amo = ({ children }: { children: React.ReactNode }) => (
  <span className="whitespace-nowrap rounded-full px-[7px] py-[2px] text-[9px] font-extrabold" style={{ background: 'var(--emp-neutro)', color: 'var(--emp-ink3)' }}>{children}</span>
)
const porta = 'whitespace-nowrap rounded-full border px-2.5 py-1 text-[10px] font-extrabold flex-none disabled:opacity-50'
const CASAR = { background: 'var(--flx-casar-bg)', color: 'var(--flx-casar-ink)', borderColor: 'var(--flx-casar-borda)' }
const PAGO = { background: 'var(--flx-pago-bg)', color: 'var(--flx-pago-ink)', borderColor: 'var(--flx-pago-borda)' }

async function postar(empresaId: string, body: unknown) {
  const r = await fetch(`/api/empresas/${empresaId}/fluxo-caixa/baixas`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j?.erro ?? 'não deu pra gravar')
  return j
}

/** uma linha do vencido: badge · DD/MM · quem · [portas] · valor */
function LinhaVencida({ i, empresaId, hoje, onMudou }: { i: ItemDoRadar; empresaId: string; hoje: string; onMudou: () => void }) {
  const f = COR_DA_FONTE[i.fonte]
  const alvo = alvoDoItem(i.id)
  const [modo, setModo] = useState<null | 'casar' | 'paguei'>(null)
  const [cands, setCands] = useState<Candidato[] | null>(null)
  const [data, setData] = useState(i.vence <= hoje ? i.vence : hoje)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const abrirCasar = async () => {
    if (modo === 'casar') { setModo(null); return }
    setModo('casar'); setErro(null); setCands(null)
    try {
      const r = await fetch(`/api/empresas/${empresaId}/fluxo-caixa/baixas?alvo=${encodeURIComponent(alvo!)}`, { credentials: 'include' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.erro ?? 'não deu pra ler o extrato')
      setCands(j.candidatos)
    } catch (e) { setErro((e as Error).message) }
  }
  const gravar = async (body: unknown) => {
    setOcupado(true); setErro(null)
    try { await postar(empresaId, body); onMudou() } catch (e) { setErro((e as Error).message); setOcupado(false) }
  }

  return (
    <div className="border-b last:border-0" style={{ borderColor: 'var(--emp-line)' }} data-vencido-linha={i.id}>
      <div className="flex flex-wrap items-center gap-2.5 py-[7px] text-[12.5px] font-bold sm:flex-nowrap" data-item-fonte={i.fonte}>
        <span className="flex-none rounded-full px-[9px] py-[3px] text-[9.5px] font-extrabold" style={{ background: f.bg, color: f.ink }}>{f.rotulo}</span>
        <span className="min-w-0 truncate">{ddmm(i.vence)} · {i.href ? <a href={i.href} style={{ color: 'inherit' }}>{i.quem}</a> : i.quem}</span>
        <span className="flex-1" />
        {alvo ? (
          <>
            <button type="button" className={porta} style={CASAR} onClick={abrirCasar} data-porta="casar">casar com débito →</button>
            <button type="button" className={porta} style={PAGO} onClick={() => setModo(modo === 'paguei' ? null : 'paguei')} data-porta="paguei">paguei ✓</button>
          </>
        ) : (
          <a href="/contas-a-pagar" className="whitespace-nowrap text-[11.5px] font-extrabold" style={{ color: 'var(--flx-conta)' }} data-porta="contas">abrir no Contas a Pagar →</a>
        )}
        <b className="num inline-flex min-w-[120px] items-baseline justify-end gap-1.5 whitespace-nowrap sm:min-w-[168px]">{fmt(i.valor)}{i.estimado && <Amo>~ pós-fixado</Amo>}</b>
      </div>
      {modo === 'casar' && (
        <div className="mb-2 ml-2 rounded-[12px] px-3 py-2" style={{ background: 'var(--emp-card)' }} data-candidatos>
          {cands === null && !erro && <div className="py-1 text-[12px]" style={{ color: 'var(--emp-ink3)' }}>…</div>}
          {cands?.length === 0 && (
            <div className="flex items-center gap-2 py-1 text-[12px] font-bold" style={{ color: 'var(--emp-ink3)' }} data-sem-candidato>
              nenhum débito ±3% · {ddmm(new Date(Date.parse(`${i.vence}T12:00:00Z`) - 5 * 864e5).toISOString().slice(0, 10))}–{ddmm(new Date(Date.parse(`${i.vence}T12:00:00Z`) + 45 * 864e5).toISOString().slice(0, 10))}
              <Info titulo="Casar com débito"><p>Procura no extrato da empresa um débito de valor igual (ou até 3% diferente) entre 5 dias antes e 45 dias depois do vencimento.</p><p>Nenhum apareceu: o extrato da conta que pagou pode não estar importado — ou foi pago por fora (use “paguei ✓”).</p></Info>
            </div>
          )}
          {cands?.map((c) => (
            <div key={c.txId} className="num flex flex-wrap items-center gap-2.5 py-1 text-[12px] sm:flex-nowrap" data-candidato={c.txId}>
              <span className="whitespace-nowrap font-bold">{ddmm(c.data)} · {c.conta}</span>
              <span className="min-w-0 truncate" style={{ color: 'var(--emp-ink2)' }}>{c.descricao}</span>
              <span className="flex-1" />
              <b className="whitespace-nowrap">{fmt(c.valor)}{c.exato ? ' ✓' : ` · Δ ${fmt(Math.abs(c.valor - i.valor))}`}</b>
              <button type="button" disabled={ocupado} className={porta} style={CASAR} onClick={() => gravar({ acao: 'CASAR', alvo, txId: c.txId })} data-escolher>escolher</button>
            </div>
          ))}
        </div>
      )}
      {modo === 'paguei' && (
        <div className="mb-2 ml-2 flex flex-wrap items-center gap-2.5 rounded-[12px] px-3 py-2 text-[12px] font-bold" style={{ background: 'var(--emp-card)' }} data-paguei>
          <label className="flex items-center gap-2">pago em
            <input type="date" value={data} max={hoje} onChange={(e) => setData(e.target.value)} className="rounded-[8px] border px-2 py-1 text-[12px]" style={{ borderColor: 'var(--emp-line)', background: 'var(--emp-card)', color: 'var(--emp-ink)' }} />
          </label>
          <button type="button" disabled={ocupado || !data} className={porta} style={PAGO} onClick={() => gravar({ acao: 'PAGUEI', alvo, pagoEm: data })} data-gravar>gravar ✓</button>
          <Info titulo="Paguei por fora"><p>Baixa manual do dono: o radar para de mostrar como vencido. Nenhum lançamento é criado — o pagamento já saiu (ou saiu por fora do sistema).</p><p>Fica no rastro em “baixas”, com a data e quem baixou. Dá pra desfazer.</p></Info>
        </div>
      )}
      {erro && <div className="mb-2 ml-2 text-[11.5px] font-bold" style={{ color: 'var(--flx-venc)' }} data-erro>{erro}</div>}
    </div>
  )
}

/** R150 — o painel VENCIDO: as linhas do que passou do vencimento, cada uma com as 2 portas inline */
export function PainelVencido({ titulo = 'VENCIDO', itens, total, empresaId, hoje, onFechar, onMudou }: {
  titulo?: string; itens: readonly ItemDoRadar[]; total: number; empresaId: string; hoje: string; onFechar: () => void; onMudou: () => void
}) {
  const linhas = [...itens].sort((a, b) => b.valor - a.valor)
  return (
    <div className="num mt-4 rounded-[14px] border-[1.5px] px-[15px] py-3" style={{ borderColor: 'var(--flx-venc-painel-borda)', background: 'var(--flx-venc-painel)' }} data-painel-vencido>
      <div className="mb-1 flex items-center gap-[9px]">
        <span className="text-[10px] font-extrabold tracking-[.08em]" style={{ color: 'var(--flx-venc)' }}>{titulo} · R$ {fmt(total)}</span>
        <Info titulo="Vencido em aberto"><p>O que passou do vencimento e o sistema ainda não sabe que foi pago. Pago na vida real? Casa com o débito do extrato ou marca “paguei” — a linha sai sozinha.</p><p>A baixa não cria lançamento nem mexe no DRE: o débito que pagou já saiu no mês em que saiu.</p><p>Conta a pagar vencida se resolve no Contas a Pagar.</p></Info>
        <span className="flex-1" />
        <button type="button" onClick={onFechar} className="whitespace-nowrap text-[10.5px] font-extrabold" style={{ color: 'var(--flx-venc)' }}>fechar ×</button>
      </div>
      {linhas.map((i) => <LinhaVencida key={i.id} i={i} empresaId={empresaId} hoje={hoje} onMudou={onMudou} />)}
    </div>
  )
}

const ORIGEM: Record<string, string> = { EXTRATO: 'casada sozinha (prova única no extrato)', CASADA: 'casada com débito pelo dono', DONO: 'baixa manual do dono' }

/** o rastro das baixas vivas — ⓘ por linha e DESFAZER (o vencido volta pro painel) */
export function ListaDeBaixas({ baixas, empresaId, onMudou }: { baixas: readonly BaixaDoRastro[]; empresaId: string; onMudou: () => void }) {
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const vivas = baixas.filter((b) => !b.desfeitaEm)
  const desfazer = async (id: string) => {
    setOcupado(id); setErro(null)
    try { await postar(empresaId, { acao: 'DESFAZER', id }); onMudou() } catch (e) { setErro((e as Error).message) } finally { setOcupado(null) }
  }
  return (
    <div className="num mt-4 rounded-[14px] border-[1.5px] px-[15px] py-3" style={{ borderColor: 'var(--flx-pago-borda)', background: 'var(--emp-suave)' }} data-baixas>
      <div className="mb-1 text-[10px] font-extrabold tracking-[.08em]" style={{ color: 'var(--flx-pago-ink)' }}>BAIXAS · {vivas.length}</div>
      {vivas.map((b) => (
        <div key={b.id} className="flex flex-wrap items-center gap-2.5 border-b py-[7px] text-[12.5px] font-bold last:border-0 sm:flex-nowrap" style={{ borderColor: 'var(--emp-line)' }} data-baixa={b.alvo} data-origem={b.origem}>
          <span className="flex-none rounded-full border px-[9px] py-[3px] text-[9.5px] font-extrabold" style={PAGO}>pago {ddmm(b.pagoEm)}</span>
          <span className="min-w-0 truncate">{b.quem}</span>
          <Info titulo="Rastro da baixa">
            <p>{ORIGEM[b.origem] ?? b.origem} · registrada em {ddmm(b.criadaEm.slice(0, 10))}.</p>
            {b.prova && <p>Prova: {ddmm(b.prova.data)} · {b.prova.conta} · {b.prova.descricao} · {fmt(b.prova.valor)}</p>}
          </Info>
          <span className="flex-1" />
          <button type="button" disabled={ocupado === b.id} onClick={() => desfazer(b.id)} className="whitespace-nowrap text-[10.5px] font-extrabold disabled:opacity-50" style={{ color: 'var(--flx-venc)' }} data-desfazer>desfazer</button>
          <b className="num whitespace-nowrap">{fmt(b.valor)}</b>
        </div>
      ))}
      {erro && <div className="text-[11.5px] font-bold" style={{ color: 'var(--flx-venc)' }}>{erro}</div>}
    </div>
  )
}
