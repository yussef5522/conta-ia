'use client'
// ⭐⭐⭐ R239 ② (v4 · parte 3, 24/12/2026) — "QUE PRODUTO É ESTE?" ABRE NA LINHA, não em janela.
//
// TUDO o que a janela de hoje fazia mora aqui, nada some (R95): buscar no estoque (a régua da casa, `filtrarPorBusca`,
// universo COMPRÁVEL) · o vazio que diz o recorte · o aviso do saldo negativo · a unidade diferente → o fator (com a
// sugestão, voltar · usar) · criar novo (nome · controla em · o que é — o funil do dono único, com EQUIPAMENTO · a
// embalagem) · registrar como equipamento. O que a lei ACRESCENTA: as sugestões do motor em ordem, com o porquê
// (rota `…/que-produto`, que antes nenhuma tela chamava), a 1ª destacada.
// ⛔ Escolher aqui grava o MESMO `MapeadoSel` que a janela gravava (o corpo do confirmar é a prova: 0-D).
import { useEffect, useMemo, useState } from 'react'
import { Search, ArrowLeft, Factory, Check } from 'lucide-react'
import { useEscape } from '@/lib/hooks/use-dismissivel'
import { filtrarPorBusca } from '@/lib/busca-texto'
import { sugerirFator, placeholderFator } from '@/lib/stock/unidade-fator'
import { OPCOES_DO_FUNIL, VALOR_EQUIPAMENTO_NO_FUNIL, escolhaDoFunil, ehEquipamento, DESTINO_EQUIPAMENTO, type DestinoDaLinha } from '@/lib/stock/destino-da-linha'
import type { CategoriaEstoque } from '@/lib/stock/sugestoes'
import type { Sugestao } from '@/lib/stock/recebimentos/que-produto'
import { fatosDaSugestao } from '@/lib/stock/recebimentos/sugestao-da-linha'
import { lerNumero } from '@/lib/stock/recebimentos/corpo-do-confirmar'

type Unidade = 'KG' | 'UN' | 'LT'
export interface ItemDaLinha {
  nfeItemId: string; xProd: string; uCom: string; qCom: number; vUnCom: number; fatorNota?: number | null
  destino?: DestinoDaLinha | null
  sugestao: { nome: string; unidade: Unidade | null; categoria: CategoriaEstoque }
}
export interface Existente { id: string; nome: string; unidadeControle: string; categoria: string; saldo?: number }
export interface Escolha { itemId: string; nome: string; unidadeControle: Unidade; categoria?: CategoriaEstoque; fatorConversao: number; novo: boolean }

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const virg = (n: number) => String(Number(n.toFixed(4))).replace('.', ',')
const FRASE_EQUIPAMENTO = 'Isto NÃO entra no estoque: vai pro cadastro de equipamentos como investimento — sem saldo, sem custo médio, fora de toda tela de estoque. O boleto desta nota segue o caminho normal do contas a pagar, na categoria Equipamentos (investimento), que no DRE não come o lucro do mês.'

/** a escolha de um item que já existe: mesma unidade → direto; outra → pergunta o fator UMA vez (a janela de hoje) */
export function escolhaDoExistente(e: Existente, fator = 1): Escolha {
  return { itemId: e.id, nome: e.nome, unidadeControle: e.unidadeControle as Unidade, categoria: e.categoria as CategoriaEstoque, fatorConversao: fator, novo: false }
}
export const precisaDeFator = (uCom: string, e: Pick<Existente, 'unidadeControle'>) => uCom.toUpperCase() !== e.unidadeControle.toUpperCase()

export function QueProdutoNaLinha({ item, existentes, sugestoes, fornecedor, inicial, onEscolher, onEquipamento, onFechar }: {
  item: ItemDaLinha; existentes: Existente[]
  /** as sugestões do motor (null = buscando; a tela não espera por elas) */
  sugestoes: Sugestao[] | null
  fornecedor: string
  /** abre direto na pergunta do fator de um item (a sugestão aceita cuja unidade difere) */
  inicial?: Existente | null
  onEscolher: (m: Escolha) => void
  onEquipamento: (nome: string) => void
  onFechar: () => void
}) {
  const sugeridos = useMemo(() => (sugestoes ?? []).map((s) => ({ s, e: existentes.find((x) => x.id === s.itemId) })).filter((x): x is { s: Sugestao; e: Existente } => !!x.e), [sugestoes, existentes])
  const [aba, setAba] = useState<'sug' | 'todos'>('todos')
  useEffect(() => { if (sugeridos.length) setAba('sug') }, [sugeridos.length])
  const [busca, setBusca] = useState('')
  const [sel, setSel] = useState<Existente | null>(inicial ?? null)
  const sugestaoPara = (un: string) => sugerirFator({ xProd: item.xProd, unidadeControle: un, uCom: item.uCom, fatorNota: item.fatorNota, vUnCom: item.vUnCom })
  const [fatorSel, setFatorSel] = useState<string>(() => (inicial ? virg(sugestaoPara(inicial.unidadeControle).fator ?? 1) : '1'))
  const sugSel = sel ? sugestaoPara(sel.unidadeControle) : null
  // criar novo — os mesmos estados da janela (nome sugerido · unidade sugerida · o funil num estado só · o fator)
  const [nome, setNome] = useState(item.sugestao.nome)
  const [unidade, setUnidade] = useState<Unidade>(item.sugestao.unidade ?? 'UN')
  const [funil, setFunil] = useState<string>(item.destino === DESTINO_EQUIPAMENTO ? VALOR_EQUIPAMENTO_NO_FUNIL : item.sugestao.categoria)
  const escolha = escolhaDoFunil(funil)
  const sugNovo = useMemo(() => sugestaoPara(unidade), [unidade]) // eslint-disable-line react-hooks/exhaustive-deps
  const [fatorNovo, setFatorNovo] = useState<string>(virg(sugNovo.fator ?? 1))
  useEffect(() => { setFatorNovo(virg(sugestaoPara(unidade).fator ?? 1)) }, [unidade]) // eslint-disable-line react-hooks/exhaustive-deps
  const difNovo = item.uCom.toUpperCase() !== unidade
  useEscape(true, onFechar)

  const filtrados = filtrarPorBusca(existentes, busca, (e) => e.nome)
  const lista: Array<{ e: Existente; s?: Sugestao }> = aba === 'sug' && !busca.trim() ? sugeridos.map(({ s, e }) => ({ e, s })) : filtrados.map((e) => ({ e }))
  const pegar = (e: Existente) => {
    if (precisaDeFator(item.uCom, e)) { setSel(e); setFatorSel(virg(sugestaoPara(e.unidadeControle).fator ?? 1)) }
    else onEscolher(escolhaDoExistente(e))
  }
  const fs = lerNumero(fatorSel), fn = lerNumero(fatorNovo)

  return (
    <div className="qp" data-que-produto-aberto={item.nfeItemId}>
      <div>
        <div className="qh">
          <span className="kl">QUE PRODUTO É ESTE?</span><span className="sp" />
          <button type="button" className={`sg${aba === 'sug' ? ' on' : ''}`} onClick={() => setAba('sug')} aria-pressed={aba === 'sug'} data-aba-do-mapear="sugestoes">sugestões <span className="n">{sugestoes === null ? '…' : sugeridos.length}</span></button>
          <button type="button" className={`sg${aba === 'todos' ? ' on' : ''}`} onClick={() => setAba('todos')} aria-pressed={aba === 'todos'} data-aba-do-mapear="buscar">todos do estoque</button>
        </div>
        <label className="busca">
          <Search size={14} />
          <input value={busca} onChange={(e) => { setBusca(e.target.value); if (e.target.value.trim()) setAba('todos') }} placeholder="nome, código ou código de barras" autoFocus={!inicial}
            aria-label="buscar no estoque" data-busca-produto style={{ flex: 1, minWidth: 0, font: 'inherit', color: 'var(--rcb-ink)', background: 'none', border: 0, outline: 0, padding: 0 }} />
        </label>
        {sel ? (
          /* a unidade da nota ≠ a do item → o fator, UMA vez (a mesma pergunta da janela) */
          <div className="novo4" data-fator-existente>
            <div className="f4"><b style={{ fontWeight: 600 }}>{sel.nome}</b><span className="cst">({sel.unidadeControle})</span></div>
            <div className="f4"><span className="fl">Embalagem</span>
              <span className="eq" style={{ marginTop: 0 }}>1 {item.uCom} = <input className="inp" inputMode="decimal" value={fatorSel} onChange={(e) => setFatorSel(e.target.value)} placeholder="12" aria-label={placeholderFator(sel.unidadeControle, item.uCom)} style={{ width: 72, font: 'inherit', textAlign: 'right' }} /> {sel.unidadeControle}</span>
              {sugSel?.explicacao && <span className="inf" title={`sugestão: ${sugSel.explicacao}`} aria-label={`sugestão: ${sugSel.explicacao}`}>i</span>}
            </div>
            <div className="f4 cst num">{item.qCom} {item.uCom} = {virg(item.qCom * (fs || 0))} {sel.unidadeControle} · {brl(item.vUnCom / (fs || 1))}/{sel.unidadeControle}</div>
            <div className="f4">
              <button type="button" className="btn ghost sm" onClick={() => setSel(null)} data-mapear-voltar><ArrowLeft size={13} />voltar</button>
              <span className="sp" />
              <button type="button" className="btn dark sm" disabled={!(fs > 0)} onClick={() => onEscolher(escolhaDoExistente(sel, fs))} data-mapear-usar>usar (1 {item.uCom} = {virg(fs || 0)} {sel.unidadeControle})</button>
            </div>
          </div>
        ) : (
          <>
            {lista.length === 0 && (
              <p className="cst" data-vazio-produto style={{ fontSize: 12, padding: '8px 2px' }}>
                {sugestoes === null && aba === 'sug' ? 'buscando sugestões…'
                  : busca.trim() ? <>nada com «{busca.trim()}» entre os {existentes.length} itens que se COMPRAM · criar novo ao lado</>
                  : aba === 'sug' ? 'sem sugestão forte · busque em todos do estoque' : 'nenhum item ainda · criar novo ao lado'}
              </p>
            )}
            {lista.slice(0, aba === 'sug' && !busca.trim() ? 8 : 60).map(({ e, s }, i) => (
              <button key={e.id} type="button" className={`cand${s && i === 0 ? ' top1' : ''}`} onClick={() => pegar(e)} data-candidato={e.nome}>
                <span className="cn2"><b>{e.nome}</b>
                  <small>{e.unidadeControle}{precisaDeFator(item.uCom, e) ? ` · converter de ${item.uCom}` : ''}
                    {s && fatosDaSugestao(s, fornecedor).map((f, k) => <span key={f} className={`rz${k > 0 || i > 0 ? ' n' : ''}`}>{f}</span>)}
                    {(e.saldo ?? 0) < 0 && <span className="rz n" style={{ color: 'var(--rcb-amb)', background: 'var(--rcb-ambbg)' }} title="saiu mais do que entrou · esta nota conserta">saldo {String(e.saldo).replace('.', ',')} {e.unidadeControle}</span>}
                  </small>
                </span>
                <span className="cp4" />
                <span className="usar">usar{s && i === 0 ? <span className="kbd k-on">↵</span> : null}</span>
              </button>
            ))}
          </>
        )}
      </div>
      <div>
        <div className="qh"><span className="kl">CRIAR NOVO</span></div>
        <div className="novo4">
          <div className="f4"><span className="fl">Nome</span><input className="inp" value={nome} onChange={(e) => setNome(e.target.value)} aria-label="nome do produto novo" style={{ font: 'inherit' }} /></div>
          {!ehEquipamento(escolha.destino) && (
            <div className="f4"><span className="fl">Controla em</span>
              {(['KG', 'UN', 'LT'] as Unidade[]).map((u) => <button key={u} type="button" className={`opc${unidade === u ? ' on' : ''}`} aria-pressed={unidade === u} onClick={() => setUnidade(u)}>{u}</button>)}
            </div>
          )}
          <div className="f4"><span className="fl">O que é</span>
            <select className="sel" value={funil} onChange={(e) => setFunil(e.target.value)} aria-label="o que é este produto" style={{ font: 'inherit' }}>
              {OPCOES_DO_FUNIL.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
            </select>
          </div>
          {ehEquipamento(escolha.destino) ? (
            <div className="f4">
              <span className="fl">Equipamento</span>
              <span className="cst num">{nome || item.xProd} · {item.qCom} {item.uCom} · {brl(item.qCom * item.vUnCom)}</span>
              <span className="inf" title={FRASE_EQUIPAMENTO} aria-label={FRASE_EQUIPAMENTO}>i</span>
              <span className="sp" />
              <button type="button" className="btn dark sm" onClick={() => onEquipamento(nome.trim() || item.xProd)} data-registrar-equipamento><Factory size={13} />registrar como equipamento</button>
            </div>
          ) : (
            <div className="f4"><span className="fl">Embalagem</span>
              {difNovo ? (
                <span className="eq" style={{ marginTop: 0 }}>1 {item.uCom} = <input className="inp" inputMode="decimal" value={fatorNovo} onChange={(e) => setFatorNovo(e.target.value)} placeholder="12" aria-label={placeholderFator(unidade, item.uCom)} style={{ width: 64, font: 'inherit', textAlign: 'right' }} /> {unidade}</span>
              ) : <span className="eq" style={{ marginTop: 0 }}>1 {item.uCom} = 1 {unidade}</span>}
              {difNovo && sugNovo.explicacao && <span className="inf" title={`sugestão: ${sugNovo.explicacao}`} aria-label={`sugestão: ${sugNovo.explicacao}`}>i</span>}
              <span className="sp" />
              <button type="button" className="btn dark sm" disabled={!nome.trim() || (difNovo && !(fn > 0))}
                onClick={() => onEscolher({ itemId: `novo-${item.nfeItemId}`, nome, unidadeControle: unidade, categoria: escolha.categoria ?? 'USO_INTERNO', fatorConversao: difNovo ? fn : 1, novo: true })}
                data-mapear-usar-novo><Check size={13} />criar e usar</button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
