'use client'

/**
 * ⭐⭐ R71 + R75 — A FILA VIVA (lei `docs/fluxo-referencia.html`). O clique abre o ESCOLHEDOR INLINE:
 * palpite em primeiro (1 clique confirma), alternativas do lado, busca se precisar. A linha sai da
 * fila NA HORA, com contador e total atualizando ao vivo.
 * ⛔ NADA aqui navega pra fora pra se resolver — todo chip é <button>; a busca, o "cadastrar a
 * conta…" e o "outra resposta…" abrem dentro da própria linha. (O guard `fluxo-bate-com-a-lei`
 * renderiza esta fila e reprova qualquer <a href> dentro dela.)
 */
import { useMemo, useState } from 'react'
import { fmt, fmtR, type ChipDaFila, type ItemDaFila } from '@/lib/fluxo-caixa/regua-da-tela'
import { PALETA_FLUXO } from '@/lib/fluxo-caixa/paleta'

export interface CategoriaDoEscolhedor { id: string; nome: string; tipo: string }

export type Resolver = (item: ItemDaFila, chip: ChipDaFila, extra?: { categoryId?: string; conta?: { nome: string; banco: string }; texto?: string }) => Promise<string>

const PILL: Record<ItemDaFila['tipo'], { txt: string; bg: string; cor: string }> = {
  destino: { txt: 'QUE CONTA É ESSA?', bg: 'var(--emp-rosbg)', cor: 'var(--emp-ros)' },
  renovacao: { txt: 'o dono dá o destino', bg: 'var(--emp-ambbg)', cor: 'var(--emp-amb)' },
  pergunta: { txt: 'o dono diz', bg: 'var(--emp-ambbg)', cor: 'var(--emp-amb)' },
  ok: { txt: 'palpite pronto', bg: 'var(--emp-verbg)', cor: 'var(--emp-ver)' },
}

export function FilaViva({ itens, categorias, resolver, inicialAberto = null }: {
  itens: readonly ItemDaFila[]
  categorias: readonly CategoriaDoEscolhedor[]
  resolver: Resolver
  inicialAberto?: string | null
}) {
  const [aberto, setAberto] = useState<string | null>(inicialAberto)
  const [feitos, setFeitos] = useState<Record<string, string>>({})
  const [erro, setErro] = useState<Record<string, string>>({})
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [painel, setPainel] = useState<{ chave: string; abre: NonNullable<ChipDaFila['abre']> } | null>(null)
  const [busca, setBusca] = useState('')
  const [conta, setConta] = useState({ nome: '', banco: '' })
  const [texto, setTexto] = useState('')

  const pendentes = itens.filter((i) => !feitos[i.chave])
  const nPend = pendentes.reduce((s, i) => s + (i.txIds.length || 1), 0)
  const vPend = pendentes.reduce((s, i) => s + i.valor, 0)

  async function clicar(item: ItemDaFila, chip: ChipDaFila, extra?: Parameters<Resolver>[2]) {
    if (!chip.acao && !extra) { setPainel({ chave: item.chave, abre: chip.abre ?? 'BUSCA' }); setBusca(''); return }
    setOcupado(item.chave); setErro((e) => ({ ...e, [item.chave]: '' }))
    try {
      const rotulo = await resolver(item, chip, extra)
      setFeitos((f) => ({ ...f, [item.chave]: rotulo }))
      setAberto(null); setPainel(null)
    } catch (e) {
      setErro((x) => ({ ...x, [item.chave]: e instanceof Error ? e.message : 'não deu pra gravar' }))
    } finally { setOcupado(null) }
  }

  const doSentido = useMemo(() => (s: ItemDaFila['sentido']) =>
    categorias.filter((c) => (s === 'ENTRADA' ? c.tipo !== 'EXPENSE' : c.tipo !== 'INCOME')), [categorias])

  return (
    <div data-fila="viva">
      <p className="mb-2 text-[12.5px]" style={{ color: 'var(--emp-ink3)' }} data-fila-contador>
        {nPend} lançamento{nPend === 1 ? '' : 's'} · {fmt(vPend)} · resolve aqui mesmo, sem sair
      </p>
      {itens.length === 0 && <p className="py-3 text-[13px]" style={{ color: 'var(--emp-ver)' }}>✓ nada a classificar no recorte</p>}
      <div className="flex flex-col">
        {itens.map((x, ix) => {
          const feito = feitos[x.chave]
          const open = aberto === x.chave && !feito
          const pill = PILL[x.tipo]
          return (
            <div key={x.chave} data-item={x.chave} className="rounded-[12px]" style={{ background: ix % 2 === 0 ? 'var(--emp-suave)' : 'transparent', opacity: feito ? 0.5 : 1 }}>
              <button type="button" onClick={() => setAberto(open ? null : x.chave)} disabled={!!feito}
                className="flex w-full flex-wrap items-center gap-2.5 px-2.5 py-2 text-left text-[13px]">
                <span className="text-[11.5px]" style={{ color: 'var(--emp-ink3)' }}>{x.data}</span>
                <b className="min-w-0 break-words">{x.descricao}</b>
                <b className="num whitespace-nowrap" style={{ color: x.sentido === 'ENTRADA' ? 'var(--emp-ver)' : 'var(--emp-ink)' }}>{fmtR(x.valor)}</b>
                <span className="whitespace-nowrap rounded-full px-2.5 py-[3px] text-[10.5px] font-extrabold" style={{ background: pill.bg, color: pill.cor }}>{pill.txt}</span>
                <span className="ml-auto flex items-center gap-2 whitespace-nowrap">
                  {feito
                    ? <span className="rounded-full px-2.5 py-[3px] text-[10.5px] font-extrabold" style={{ background: 'var(--emp-verbg)', color: 'var(--emp-ver)' }}>✓ {feito}</span>
                    : <>
                        <span className="hidden text-[12px] sm:inline" style={{ color: 'var(--emp-ink2)' }}>{x.palpite}</span>
                        <span className="text-[12.5px] font-bold" style={{ color: 'var(--emp-ind)' }}>{x.tipo === 'ok' ? 'confirmar ⌄' : 'responder ⌄'}</span>
                      </>}
                </span>
              </button>
              {open && (
                <div className="flex flex-wrap items-center gap-2 pb-3 pl-7 pr-2.5 pt-1" data-escolhedor>
                  <span className="w-full text-[11.5px] sm:hidden" style={{ color: 'var(--emp-ink2)' }}>{x.palpite} · {x.conta}</span>
                  {x.chips.map((c, i) => {
                    const pri = !!c.palpite
                    const abre = !c.acao
                    return (
                      <button key={c.rotulo} type="button" disabled={ocupado === x.chave} onClick={() => clicar(x, c)}
                        className="whitespace-nowrap rounded-full px-[13px] py-1.5 text-[12px] font-bold disabled:opacity-60"
                        style={pri
                          ? { background: PALETA_FLUXO.primario, color: PALETA_FLUXO.branco }
                          : abre
                            ? { background: 'var(--emp-neutro)', color: 'var(--emp-ink3)' }
                            : { background: 'var(--emp-card)', color: 'var(--emp-ink2)', boxShadow: 'var(--emp-sh)' }}
                        data-chip={i}>
                        {pri ? '✓ ' : ''}{c.rotulo}
                      </button>
                    )
                  })}
                  {painel?.chave === x.chave && (painel.abre === 'BUSCA' || painel.abre === 'OUTRA') && (
                    <div className="mt-1 w-full">
                      {x.tipo === 'renovacao' ? (
                        <div className="flex flex-wrap gap-2">
                          <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="o que é essa diferença?"
                            className="h-8 min-w-0 flex-1 rounded-[10px] px-3 text-[13px]" style={{ background: 'var(--emp-card)', boxShadow: 'var(--emp-sh)', color: 'var(--emp-ink)' }} />
                          <button type="button" disabled={!texto.trim()} onClick={() => clicar(x, { rotulo: 'outra', acao: null }, { texto })}
                            className="rounded-[10px] px-3 text-[12.5px] font-bold text-white disabled:opacity-50" style={{ background: 'var(--emp-ind)' }}>gravar</button>
                        </div>
                      ) : (
                        <>
                          <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="buscar categoria"
                            className="mb-2 h-8 w-full max-w-[360px] rounded-[10px] px-3 text-[13px]" style={{ background: 'var(--emp-card)', boxShadow: 'var(--emp-sh)', color: 'var(--emp-ink)' }} />
                          <div className="flex max-h-[180px] flex-wrap gap-1.5 overflow-y-auto">
                            {doSentido(x.sentido).filter((c) => c.nome.toLowerCase().includes(busca.toLowerCase())).slice(0, 40).map((c) => (
                              <button key={c.id} type="button" onClick={() => clicar(x, { rotulo: c.nome, acao: { kind: 'CATEGORIA', categoryId: c.id } }, { categoryId: c.id })}
                                className="rounded-full px-3 py-1 text-[12px] font-semibold" style={{ background: 'var(--emp-card)', color: 'var(--emp-ink2)', boxShadow: 'var(--emp-sh)' }}>{c.nome}</button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                  {painel?.chave === x.chave && painel.abre === 'CADASTRAR_CONTA' && (
                    <div className="mt-1 flex w-full flex-wrap gap-2">
                      <input value={conta.nome} onChange={(e) => setConta({ ...conta, nome: e.target.value })} placeholder="nome da conta"
                        className="h-8 min-w-[140px] flex-1 rounded-[10px] px-3 text-[13px]" style={{ background: 'var(--emp-card)', boxShadow: 'var(--emp-sh)', color: 'var(--emp-ink)' }} />
                      <input value={conta.banco} onChange={(e) => setConta({ ...conta, banco: e.target.value })} placeholder="banco"
                        className="h-8 min-w-[120px] flex-1 rounded-[10px] px-3 text-[13px]" style={{ background: 'var(--emp-card)', boxShadow: 'var(--emp-sh)', color: 'var(--emp-ink)' }} />
                      <button type="button" disabled={conta.nome.trim().length < 2} onClick={() => clicar(x, { rotulo: 'conta cadastrada', acao: null }, { conta })}
                        className="rounded-[10px] px-3 text-[12.5px] font-bold text-white disabled:opacity-50" style={{ background: 'var(--emp-ind)' }}>cadastrar e marcar como minha</button>
                    </div>
                  )}
                  {erro[x.chave] && <span className="w-full text-[12px] font-semibold" style={{ color: 'var(--emp-ros)' }}>{erro[x.chave]}</span>}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
