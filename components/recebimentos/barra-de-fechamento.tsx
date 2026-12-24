'use client'
// ⭐⭐⭐ R185 + R186 — A BARRA DE FECHAMENTO (lei docs/recebimentos-referencia-v3.html): "N/N mapeados" + o que FALTA
// em chips + o que o confirmar VAI GRAVAR em número (estoque · conta a pagar · SEFAZ). O botão só fica verde quando
// NADA falta (nunca verde mentindo — A7); ⌘↵ confirma; a barra diz qual nota abre depois (a esteira).
import { useEffect } from 'react'
import { ArrowRight, Check, Package, Receipt, Send, Loader2 } from 'lucide-react'
import { brl, brlR } from './tipos'

export interface FaltaDaNota { chave: string; texto: string; n?: number }
export interface OQueGrava { estoque: Array<{ qtd: number; unidade: string }>; conta: { valor: number; como: string } | null; sefaz: boolean; equipamentos: number }

/** PURO: o que falta pra confirmar (a mesma lista que trava o botão e que a barra mostra). */
export function faltasDaNota(f: {
  semItem: number; perguntasDeEmbalagem: number; geraConta: boolean; categoriaOk: boolean; semDuplicataNoXml: boolean
  porta: 'VENCIMENTO' | 'SEM_DATA' | 'CORTESIA' | null; parcelasComData: boolean; parcelasFecham: boolean
}): FaltaDaNota[] {
  const out: FaltaDaNota[] = []
  if (f.semItem) out.push({ chave: 'mapear', texto: `mapear ${f.semItem} ${f.semItem === 1 ? 'item' : 'itens'}`, n: f.semItem })
  // R192 ③ — o irmão do "mapear": "embalagem" (a linha diz o mesmo)
  if (f.perguntasDeEmbalagem) out.push({ chave: 'embalagem', texto: f.perguntasDeEmbalagem === 1 ? 'embalagem' : `${f.perguntasDeEmbalagem} embalagens` })
  if (f.semDuplicataNoXml && !f.porta) out.push({ chave: 'pagamento', texto: 'como vai ser paga' })
  if (f.semDuplicataNoXml && f.porta === 'VENCIMENTO' && !f.parcelasComData) out.push({ chave: 'vencimento', texto: 'vencimento' })
  if (f.semDuplicataNoXml && f.porta === 'VENCIMENTO' && f.parcelasComData && !f.parcelasFecham) out.push({ chave: 'parcelas', texto: 'parcelas = nota' })
  if (f.geraConta && !f.categoriaOk) out.push({ chave: 'categoria', texto: 'categoria' })
  return out
}

/**
 * ⭐ v4 parte 1 (B4 · R245 ⑤, 23/12) — "motivo de N divergências" ACENDE na barra, mas só INFORMA: a rota do confirmar
 * não exige motivo (`corpo-do-confirmar.ts`: `motivo` opcional), então ele não trava o botão. Se um dia a rota exigir,
 * ele volta pra `faltasDaNota` (a lista que trava) — nunca as duas réguas ao mesmo tempo.
 */
export function avisosDaNota(f: { divergenciaSemMotivo: number }): FaltaDaNota[] {
  const n = f.divergenciaSemMotivo
  return n > 0 ? [{ chave: 'motivo', texto: `motivo de ${n} ${n === 1 ? 'divergência' : 'divergências'}`, n }] : []
}

/** PURO — o texto do botão travado. ⭐ 23/12 (C3): 1 → "Mapeie o item pra confirmar" · N → "Mapeie os N itens pra confirmar" */
export function rotuloDoBotaoTravado(faltas: FaltaDaNota[], podeConfirmar: boolean): string {
  if (!podeConfirmar) return 'Sem permissão pra confirmar'
  const f = faltas[0]
  if (f?.chave === 'mapear') return f.n === 1 ? 'Mapeie o item pra confirmar' : `Mapeie os ${f.n} itens pra confirmar`
  return 'Falta responder pra confirmar'
}

export function BarraDeFechamento({ mapeados, nItens, faltas, avisos = [], grava, provaCentavo, onConfirmar, onRecusar, ocupado, proxima, podeConfirmar }: {
  mapeados: number; nItens: number; faltas: FaltaDaNota[]; avisos?: FaltaDaNota[]; grava: OQueGrava; provaCentavo: { itens: number; nota: number | null } | null
  onConfirmar: () => void; onRecusar: () => void; ocupado: boolean; proxima: string | null; podeConfirmar: boolean
}) {
  const pronto = faltas.length === 0 && podeConfirmar
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && pronto && !ocupado) { e.preventDefault(); onConfirmar() } }
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [pronto, ocupado, onConfirmar])
  const fecha = provaCentavo && provaCentavo.nota != null && Math.round(provaCentavo.itens * 100) === Math.round(provaCentavo.nota * 100)
  return (
    <div className="fech num" data-testid="barra-de-fechamento" style={{ position: 'sticky', bottom: 0, zIndex: 5 }}>
      <div className="fi">
        <span className="cnt" data-testid="mapeados">{mapeados}/{nItens} mapeados</span>
        {faltas.length > 0 ? (
          <span className="grp" data-testid="faltas"><span className="gl">falta</span>{faltas.map((f) => <span key={f.chave} className="fx miss">{f.texto}</span>)}</span>
        ) : (
          <span className="grp"><span className="fx ok"><Check size={12} />tudo conferido</span></span>
        )}
        {/* ⭐ B4 (v4) — acende, não trava: o confirmar não exige o motivo */}
        {avisos.length > 0 && <span className="grp" data-testid="avisos">{avisos.map((a) => <span key={a.chave} className="fx miss" data-aviso={a.chave} title="opcional — o confirmar não exige">{a.texto}</span>)}</span>}
        {/* ⭐ R185 ③ (pino P24) — a prova aparece SEMPRE que a soma fecha, com pendência ou sem (A3, v3.1 fecho) */}
        {fecha && <span className="grp"><span className="fx ok" data-testid="fecha-ao-centavo"><Check size={12} />itens {brlR(provaCentavo!.itens)} = nota {brlR(provaCentavo!.nota)} · fecha ao centavo</span></span>}
        <span className="grp" data-testid="ao-confirmar"><span className="gl">ao confirmar</span>
          {grava.estoque.length > 0 && <span className="fx"><Package size={12} />estoque <b>{grava.estoque.map((e) => `+${String(Number(e.qtd.toFixed(3))).replace('.', ',')} ${e.unidade}`).join(' · ')}</b></span>}
          {grava.equipamentos > 0 && <span className="fx">{grava.equipamentos} equipamento{grava.equipamentos > 1 ? 's' : ''} (fora do estoque)</span>}
          {grava.conta ? <span className="fx"><Receipt size={12} />conta a pagar <b>{brlR(grava.conta.valor)}</b> · {grava.conta.como}</span> : <span className="fx">sem conta a pagar</span>}
          {grava.sefaz && <span className="fx"><Send size={12} />SEFAZ <b>confirmação</b></span>}
        </span>
      </div>
      <div className="fa">
        <button type="button" className="btn ros" onClick={onRecusar}>recusar nota</button>
        {pronto ? (
          <button type="button" className="btn go xl" onClick={onConfirmar} disabled={ocupado} data-testid="confirmar-recebimento">
            {ocupado ? <Loader2 size={15} className="animate-spin" /> : null}Confirmar recebimento<span className="kbd k-on">⌘↵</span>
          </button>
        ) : (
          <button type="button" className="btn off xl" disabled data-testid="confirmar-recebimento">
            {rotuloDoBotaoTravado(faltas, podeConfirmar)}
          </button>
        )}
        {proxima && <span className="prox">depois abre<ArrowRight size={12} /><b>{proxima}</b></span>}
      </div>
    </div>
  )
}
