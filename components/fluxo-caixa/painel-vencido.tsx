'use client'

/**
 * ⭐⭐ R150 — PAGO NÃO É VENCIDO, na tela (09/12/2026, lei `docs/fluxo-referencia-v1-2.html`).
 * O painel VENCIDO resolve NA linha: "casar com débito →" (os candidatos do extrato ali mesmo: data · descrição ·
 * valor · escolher) e "paguei ✓" (pago por fora: só a data). Baixou → a tela se relê e a linha some sozinha;
 * zerou → painel, coluna rose e pill do hero somem. O rastro (ⓘ) e o DESFAZER moram em "baixas · N".
 * ⛔ Toda gravação vai pela rota `/fluxo-caixa/baixas` → `lib/fluxo-caixa/baixa.ts` (grava SÓ a baixa).
 * ⛔ Conta a pagar vencida NÃO tem porta aqui: a dela é o Contas a Pagar (pagar com conta de saída).
 * ⭐ R151 (v1.2, `docs/fluxo-referencia-v1-2.html`) — fatura de CARTÃO vencida ganha a 3ª porta "rolou p/ <mês> →":
 * o menu inline dos 3 sabores (tudo p/ a destino · paguei parte = casar + rolar resto · parcelei com o banco = N× no
 * radar), resolvido NA linha. Empréstimo segue com 2. Grava pela MESMA rota (`ROLAR` → `rolar`).
 */
import { useState } from 'react'
import { Info } from '@/components/emprestimos/visual'
import { fmt } from '@/lib/fluxo-caixa/regua-da-tela'
import { alvoDoItem, destinoPadrao, destinosPossiveis, mesMais, partesDoAlvoDaBaixa } from '@/lib/fluxo-caixa/alvo-da-baixa'
import type { ItemDoRadar } from '@/lib/fluxo-caixa/radar-de-tudo'
import type { BaixaDoRastro, Candidato } from '@/lib/fluxo-caixa/baixa'
import { COR_DA_FONTE } from './radar'
import { linkDasContasAPagar } from '@/lib/contas-pagar/link-da-tela'

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const Amo = ({ children }: { children: React.ReactNode }) => (
  <span className="whitespace-nowrap rounded-full px-[7px] py-[2px] text-[9px] font-extrabold" style={{ background: 'var(--emp-neutro)', color: 'var(--emp-ink3)' }}>{children}</span>
)
const porta = 'whitespace-nowrap rounded-full border px-2.5 py-1 text-[10px] font-extrabold flex-none disabled:opacity-50'
const CASAR = { background: 'var(--flx-casar-bg)', color: 'var(--flx-casar-ink)', borderColor: 'var(--flx-casar-borda)' }
const PAGO = { background: 'var(--flx-pago-bg)', color: 'var(--flx-pago-ink)', borderColor: 'var(--flx-pago-borda)' }
const ROLOU = { background: 'var(--flx-rolou-bg)', color: 'var(--flx-rolou-ink)', borderColor: 'var(--flx-rolou-borda)' }
const MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const mesDoAlvo = (alvo: string | null) => (alvo ? MES3[Number(alvo.slice(-2)) - 1] : '')
const mesCurto = (ym: string) => `${MES3[Number(ym.slice(5, 7)) - 1]}/${ym.slice(2, 4)}`
const r2 = (n: number) => Math.round(n * 100) / 100

/** R151 — o ⓘ da fatura DESTINO: só LÊ o vínculo (o valor dela é o do banco — nada é somado aqui) */
export function InfoDaRolagem({ rolagens }: { rolagens: ReadonlyArray<{ valor: number; de: string }> }) {
  return (
    <span className="inline-flex" data-inclui-rolagem={rolagens.map((r) => `${fmt(r.valor)} de ${MES3[Number(r.de.slice(5, 7)) - 1]}`).join(' · ')}>
      <Info titulo="Fatura que recebeu rolagem">
        {rolagens.map((r) => <p key={r.de}>inclui rolagem {fmt(r.valor)} de {MES3[Number(r.de.slice(5, 7)) - 1]}</p>)}
        <p>O valor é o que o sistema tem desta fatura: piso enquanto aberta, o do banco quando fechar (já com a rolagem e os encargos dentro). Nada é somado em dobro.</p>
      </Info>
    </span>
  )
}

async function postar(empresaId: string, body: unknown) {
  const r = await fetch(`/api/empresas/${empresaId}/fluxo-caixa/baixas`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j?.erro ?? 'não deu pra gravar')
  return j
}

/** uma linha do vencido: badge · DD/MM · quem · [portas] · valor */
function LinhaVencida({ i, empresaId, hoje, onMudou, inicial = null }: { i: ItemDoRadar; empresaId: string; hoje: string; onMudou: () => void; inicial?: 'rolou' | null }) {
  const f = COR_DA_FONTE[i.fonte]
  const alvo = alvoDoItem(i.id)
  const [modo, setModo] = useState<null | 'casar' | 'paguei' | 'rolou'>(inicial)
  // R151 — o menu dos 3 sabores (só fatura de cartão)
  const rola = alvo?.startsWith('cartao:') ? alvo : null
  const [destino, setDestino] = useState<string | null>(rola ? destinoPadrao(rola) : null)
  const [sabor, setSabor] = useState<null | 'PARTE' | 'PARCELEI'>(null)
  const [parciais, setParciais] = useState<Candidato[] | null>(null)
  const [parcial, setParcial] = useState<Candidato | null>(null)
  const [rolado, setRolado] = useState('')
  const [nParc, setNParc] = useState(6)
  const [mes1, setMes1] = useState(rola ? mesMais(partesDoAlvoDaBaixa(rola)!.mes, 1) : '')
  const [valParc, setValParc] = useState<string[]>([])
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
  const abrirParte = async () => {
    if (sabor === 'PARTE') { setSabor(null); return }
    setSabor('PARTE'); setErro(null); setParciais(null); setParcial(null)
    try {
      const r = await fetch(`/api/empresas/${empresaId}/fluxo-caixa/baixas?alvo=${encodeURIComponent(rola!)}&rolar=1`, { credentials: 'include' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.erro ?? 'não deu pra ler o extrato')
      setParciais(j.parciais)
    } catch (e) { setErro((e as Error).message) }
  }
  const escolherParcial = (c: Candidato) => { setParcial(c); setRolado(r2(i.valor - c.valor).toFixed(2).replace('.', ',')) }
  const numero = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'))
  const plano = Array.from({ length: Math.max(0, Math.min(48, nParc)) }, (_, k) => ({ mes: mes1 ? mesMais(mes1, k) : '', valor: numero(valParc[k] ?? valParc[0] ?? '') }))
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
            {rola && <button type="button" className={porta} style={ROLOU} onClick={() => { setModo(modo === 'rolou' ? null : 'rolou'); setSabor(null) }} data-porta="rolou">rolou p/ {mesDoAlvo(destino)} →</button>}
          </>
        ) : (
          <a href={linkDasContasAPagar(empresaId, 'VENCIDA')} className="whitespace-nowrap text-[11.5px] font-extrabold" style={{ color: 'var(--flx-conta)' }} data-porta="contas">abrir no Contas a Pagar →</a>
        )}
        <b className="num inline-flex min-w-[120px] items-baseline justify-end gap-1.5 whitespace-nowrap sm:min-w-[168px]">{i.rolagens?.length ? <InfoDaRolagem rolagens={i.rolagens} /> : null}{fmt(i.valor)}{i.estimado && <Amo>~ pós-fixado</Amo>}</b>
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
      {modo === 'rolou' && rola && (
        <div className="mb-2 ml-2 rounded-[12px] border border-dashed px-3 py-2 text-[12px] font-bold sm:ml-[26px]" style={{ background: 'var(--flx-rolou-menu)', borderColor: 'var(--flx-rolou-borda)' }} data-rolou-menu>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10.5px] font-extrabold" style={{ color: 'var(--flx-rolou-ink)' }}>rolou como:</span>
            <button type="button" disabled={ocupado} className={porta} style={ROLOU} onClick={() => gravar({ acao: 'ROLAR', alvo: rola, sabor: 'TUDO', destino })} data-sabor="TUDO">tudo p/ fatura {mesDoAlvo(destino)} ✓</button>
            <button type="button" disabled={ocupado} className={porta} style={ROLOU} onClick={abrirParte} data-sabor="PARTE">paguei parte · casar + rolar resto</button>
            <button type="button" disabled={ocupado} className={porta} style={ROLOU} onClick={() => setSabor(sabor === 'PARCELEI' ? null : 'PARCELEI')} data-sabor="PARCELEI">parcelei com o banco · N× → radar</button>
            <span className="flex-1" />
            <select value={destino ?? ''} onChange={(e) => setDestino(e.target.value)} className="rounded-[8px] border px-1.5 py-0.5 text-[11px]" style={{ borderColor: 'var(--flx-rolou-borda)', background: 'var(--emp-card)', color: 'var(--emp-ink)' }} aria-label="fatura destino" data-destino>
              {destinosPossiveis(rola).map((d) => <option key={d} value={d}>fatura {mesDoAlvo(d)}</option>)}
            </select>
            <Info titulo="A fatura que rola"><p>Não pagou e o banco jogou o saldo na fatura seguinte: a linha sai do vencido e fica ligada à fatura destino (o mesmo cartão). Não é pagamento — o rastro diz “rolou”.</p><p>O valor da destino é o do banco quando ela fechar (já com encargos). Parcial: o débito do extrato que pagou parte + o resto que rolou têm que fechar a fatura ao centavo. Parcelou: as parcelas do contrato entram no radar como cartão.</p><p>Dá pra desfazer em “baixas”.</p></Info>
          </div>
          {sabor === 'PARTE' && (
            <div className="mt-2" data-parcial>
              {parciais === null && !erro && <div className="py-1" style={{ color: 'var(--emp-ink3)' }}>…</div>}
              {parciais?.length === 0 && <div className="py-1" style={{ color: 'var(--emp-ink3)' }} data-sem-candidato>nenhum débito menor que a fatura na janela</div>}
              {!parcial && parciais?.map((c) => (
                <div key={c.txId} className="num flex flex-wrap items-center gap-2.5 py-1 sm:flex-nowrap" data-candidato-parcial={c.txId}>
                  <span className="whitespace-nowrap">{ddmm(c.data)} · {c.conta}</span>
                  <span className="min-w-0 truncate" style={{ color: 'var(--emp-ink2)' }}>{c.descricao}</span>
                  <span className="flex-1" />
                  <b className="whitespace-nowrap">{fmt(c.valor)}</b>
                  <button type="button" className={porta} style={CASAR} onClick={() => escolherParcial(c)} data-escolher>escolher</button>
                </div>
              ))}
              {parcial && (
                <div className="num flex flex-wrap items-center gap-2.5 py-1" data-parcial-escolhido>
                  <span>pago {fmt(parcial.valor)} ({ddmm(parcial.data)}) + rolou</span>
                  <input inputMode="decimal" value={rolado} onChange={(e) => setRolado(e.target.value)} className="w-[110px] rounded-[8px] border px-2 py-1 text-right" style={{ borderColor: 'var(--emp-line)', background: 'var(--emp-card)', color: 'var(--emp-ink)' }} aria-label="valor que rolou" />
                  <span style={{ color: 'var(--emp-ink3)' }}>= {fmt(i.valor)}</span>
                  <button type="button" disabled={ocupado} className={porta} style={ROLOU} onClick={() => gravar({ acao: 'ROLAR', alvo: rola, sabor: 'PARTE', destino, txId: parcial.txId, valorRolado: numero(rolado) })} data-gravar>gravar ✓</button>
                  <button type="button" className="text-[10.5px] font-extrabold" style={{ color: 'var(--emp-ink3)' }} onClick={() => setParcial(null)}>trocar</button>
                </div>
              )}
            </div>
          )}
          {sabor === 'PARCELEI' && (
            <div className="num mt-2" data-parcelei>
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="flex items-center gap-1.5">parcelas
                  <input type="number" min={1} max={48} value={nParc} onChange={(e) => setNParc(Number(e.target.value))} className="w-[58px] rounded-[8px] border px-2 py-1" style={{ borderColor: 'var(--emp-line)', background: 'var(--emp-card)', color: 'var(--emp-ink)' }} />
                </label>
                <label className="flex items-center gap-1.5">a 1ª em
                  <input type="month" value={mes1} onChange={(e) => setMes1(e.target.value)} className="rounded-[8px] border px-2 py-1" style={{ borderColor: 'var(--emp-line)', background: 'var(--emp-card)', color: 'var(--emp-ink)' }} />
                </label>
                <span style={{ color: 'var(--emp-ink3)' }}>valores do contrato</span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {plano.map((p, k) => (
                  <label key={k} className="flex items-center gap-1 rounded-[8px] px-1.5 py-1" style={{ background: 'var(--emp-card)' }} data-parcela-do-acordo>
                    <span className="text-[10.5px]" style={{ color: 'var(--emp-ink3)' }}>{k + 1}/{plano.length} · {p.mes ? mesCurto(p.mes) : '—'}</span>
                    <input inputMode="decimal" value={valParc[k] ?? (k > 0 ? valParc[0] ?? '' : '')} onChange={(e) => { const v = [...valParc]; v[k] = e.target.value; setValParc(v) }} placeholder="0,00" className="w-[84px] rounded-[6px] border px-1.5 py-0.5 text-right" style={{ borderColor: 'var(--emp-line)', background: 'var(--emp-card)', color: 'var(--emp-ink)' }} aria-label={`valor da parcela ${k + 1}`} />
                  </label>
                ))}
              </div>
              <div className="mt-1.5 flex items-center gap-2.5">
                <span style={{ color: 'var(--emp-ink3)' }}>Σ {fmt(r2(plano.reduce((a, p) => a + (Number.isFinite(p.valor) ? p.valor : 0), 0)))}</span>
                <button type="button" disabled={ocupado || plano.length === 0 || plano.some((p) => !(p.valor > 0) || !p.mes)} className={porta} style={ROLOU} onClick={() => gravar({ acao: 'ROLAR', alvo: rola, sabor: 'PARCELEI', parcelas: plano })} data-gravar>gravar plano ✓</button>
              </div>
            </div>
          )}
        </div>
      )}
      {erro && <div className="mb-2 ml-2 text-[11.5px] font-bold" style={{ color: 'var(--flx-venc)' }} data-erro>{erro}</div>}
    </div>
  )
}

/** R150 — o painel VENCIDO: as linhas do que passou do vencimento, cada uma com as 2 portas inline */
export function PainelVencido({ titulo = 'VENCIDO', itens, total, empresaId, hoje, onFechar, onMudou, inicial }: {
  titulo?: string; itens: readonly ItemDoRadar[]; total: number; empresaId: string; hoje: string; onFechar: () => void; onMudou: () => void
  /** a linha que nasce com o menu "rolou como:" aberto (âncora / prova estática) */
  inicial?: { id: string; modo: 'rolou' }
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
      {linhas.map((i) => <LinhaVencida key={i.id} i={i} empresaId={empresaId} hoje={hoje} onMudou={onMudou} inicial={inicial?.id === i.id ? inicial.modo : null} />)}
    </div>
  )
}

const ORIGEM: Record<string, string> = { EXTRATO: 'casada sozinha (prova única no extrato)', CASADA: 'casada com débito pelo dono', DONO: 'baixa manual do dono' }

/** R151 — o selo da linha do rastro: pago (baixa) ≠ rolou (não é pagamento) */
function seloDa(b: BaixaDoRastro): { texto: string; rolou: boolean } {
  if (b.tipo === 'ROLOU') return { texto: `rolou p/ ${b.destinoMes ?? '—'}`, rolou: true }
  if (b.tipo === 'PARCIAL') return { texto: `parte + rolou p/ ${b.destinoMes ?? '—'}`, rolou: true }
  if (b.tipo === 'PARCELOU') return { texto: `parcelada ${b.plano?.n ?? '?'}×`, rolou: true }
  return { texto: `pago ${ddmm(b.pagoEm)}`, rolou: false }
}

/** R151⑥ — o chip "baixas · N ✓" conta as baixas + rolagens VIVAS registradas no mês (do Brasil) */
export function baixasDoMes(baixas: readonly BaixaDoRastro[], hoje: string): BaixaDoRastro[] {
  return baixas.filter((b) => !b.desfeitaEm && new Date(Date.parse(b.criadaEm) - 3 * 3600_000).toISOString().slice(0, 7) === hoje.slice(0, 7))
}

/** o rastro das baixas vivas — ⓘ por linha e DESFAZER (o vencido volta pro painel) */
export function ListaDeBaixas({ baixas, empresaId, hoje, onMudou }: { baixas: readonly BaixaDoRastro[]; empresaId: string; hoje: string; onMudou: () => void }) {
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const doMes = baixasDoMes(baixas, hoje)
  // as vivas de meses anteriores continuam desfazíveis — moram embaixo, fora da contagem do chip
  const antigas = baixas.filter((b) => !b.desfeitaEm && !doMes.includes(b))
  const vivas = [...doMes, ...antigas]
  const desfazer = async (id: string) => {
    setOcupado(id); setErro(null)
    try { await postar(empresaId, { acao: 'DESFAZER', id }); onMudou() } catch (e) { setErro((e as Error).message) } finally { setOcupado(null) }
  }
  return (
    <div className="num mt-4 rounded-[14px] border-[1.5px] px-[15px] py-3" style={{ borderColor: 'var(--flx-pago-borda)', background: 'var(--emp-suave)' }} data-baixas>
      <div className="mb-1 text-[10px] font-extrabold tracking-[.08em]" style={{ color: 'var(--flx-pago-ink)' }}>BAIXAS · {doMes.length} ✓</div>
      {vivas.map((b, k) => { const selo = seloDa(b); return (
        <div key={b.id} className="flex flex-wrap items-center gap-2.5 border-b py-[7px] text-[12.5px] font-bold last:border-0 sm:flex-nowrap" style={{ borderColor: 'var(--emp-line)' }} data-baixa={b.alvo} data-origem={b.origem} data-tipo={b.tipo ?? 'BAIXA'}>
          {k === doMes.length && antigas.length > 0 && <span className="w-full text-[9.5px] font-extrabold tracking-[.06em]" style={{ color: 'var(--emp-ink3)' }}>DE MESES ANTERIORES</span>}
          <span className="flex-none rounded-full border px-[9px] py-[3px] text-[9.5px] font-extrabold" style={selo.rolou ? ROLOU : PAGO}>{selo.texto}</span>
          <span className="min-w-0 truncate">{b.quem}</span>
          <Info titulo={selo.rolou ? 'Rastro da rolagem' : 'Rastro da baixa'}>
            {b.tipo === 'ROLOU' && <p>Não foi paga: rolou inteira para a fatura de {b.destinoMes} do mesmo cartão · registrada em {ddmm(b.criadaEm.slice(0, 10))}.</p>}
            {b.tipo === 'PARCIAL' && <p>Paga em parte ({fmt(r2(b.valor - (b.valorRolado ?? 0)))}) e o resto ({fmt(b.valorRolado ?? 0)}) rolou para a fatura de {b.destinoMes} · registrada em {ddmm(b.criadaEm.slice(0, 10))}.</p>}
            {b.tipo === 'PARCELOU' && <p>Parcelada com o banco: {b.plano ? `${b.plano.n}× · Σ ${fmt(b.plano.total)} · ${mesCurto(b.plano.de)} a ${mesCurto(b.plano.ate)}` : 'plano sem parcelas'} (valores do contrato) · registrada em {ddmm(b.criadaEm.slice(0, 10))}.</p>}
            {!b.tipo && <p>{ORIGEM[b.origem] ?? b.origem} · registrada em {ddmm(b.criadaEm.slice(0, 10))}.</p>}
            {b.prova && <p>Prova: {ddmm(b.prova.data)} · {b.prova.conta} · {b.prova.descricao} · {fmt(b.prova.valor)}</p>}
          </Info>
          <span className="flex-1" />
          <button type="button" disabled={ocupado === b.id} onClick={() => desfazer(b.id)} className="whitespace-nowrap text-[10.5px] font-extrabold disabled:opacity-50" style={{ color: 'var(--flx-venc)' }} data-desfazer>desfazer</button>
          <b className="num whitespace-nowrap">{fmt(b.valor)}</b>
        </div>
      ) })}
      {erro && <div className="text-[11.5px] font-bold" style={{ color: 'var(--flx-venc)' }}>{erro}</div>}
    </div>
  )
}
