'use client'

/**
 * ⭐⭐ R204 ③ + R157 — O VARRER na mesa (lei `docs/cap-referencia-v2.html`, 16/12/2026): abre DENTRO da mesa, acima
 * da lista; a pílula-porta some enquanto ele está aberto; SEM caixa âmbar. Cabeçalho com os 2 focos e o contador
 * vivo (sem categoria N · sem meio N · R$). 1 linha por conta. A categoria vem em 3 estados: SUGESTÃO só com
 * história do fornecedor ("aceitar ↵") · LIVRE ("escolher categoria", o Escolhedor de hoje) · FEITA (✓ + "aplicar
 * às outras N" + "lembrar pras próximas" + "desfazer"). O meio na mesma passada (R159 ③).
 *
 * ⛔ A FUNÇÃO é a da R157 1:1 — os mesmos POSTs da rota `/contas-pagar/varrer` (dar · dar-meio · aplicar-outras ·
 * lembrar · desfazer); só a pele mudou.
 */
import { useCallback, useEffect, useState } from 'react'
import { fetchComTimeout } from '@/lib/http/fetch-com-timeout'
import type { Varrer as DadosDoVarrer, LinhaDoVarrer } from '@/lib/contas-pagar/regra-do-fornecedor'
import { MEIOS, ROTULO_DO_MEIO, ehMeio, type Meio } from '@/lib/contas-pagar/meio'
import { iniciais, tomDoAvatar } from '@/lib/contas-pagar/linha-calma'
import { CategoryCombobox } from '@/components/transacoes/category-combobox'
import { IcCheck, IcChevB, IcDesfazer, IcFechar, IcMais, MEIO_DA_LEI } from './icones'

interface CategoriaSimples { id: string; name: string; type?: string | null; dreGroup?: string | null; color?: string | null }
type Feito = { chave: string; campo: 'nome' | 'meio'; linha: LinhaDoVarrer; rotulo: string; categoryId: string; meio?: Meio; supplierId: string | null; outras: number; aplicadas?: string[]; regraId?: string }

const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const DOW = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const dia = (iso: string | null) => (iso ? `${DOW[new Date(`${iso.slice(0, 10)}T12:00:00Z`).getUTCDay()]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—')
const PRIMEIRAS = 5

export function VarrerNaMesa({ empresaId, categorias, foco, onFoco, onMudou, onFechar }: {
  empresaId: string; categorias: CategoriaSimples[]; foco: 'nome' | 'meio'; onFoco: (f: 'nome' | 'meio') => void; onMudou: () => void; onFechar: () => void
}) {
  const [d, setD] = useState<DadosDoVarrer | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [feitos, setFeitos] = useState<Feito[]>([])
  const [ocupado, setOcupado] = useState(false)
  const [todas, setTodas] = useState(false)
  const carregar = useCallback(async () => {
    const r = await fetchComTimeout<DadosDoVarrer>(`/api/empresas/${empresaId}/contas-pagar/varrer`)
    if (r.ok && r.data) setD(r.data); else setErro('não consegui ler as contas sem categoria')
  }, [empresaId])
  useEffect(() => { void carregar() }, [carregar])
  const post = async <T,>(corpo: Record<string, unknown>) => fetchComTimeout<T>(`/api/empresas/${empresaId}/contas-pagar/varrer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
  const nomeDa = (id: string) => categorias.find((c) => c.id === id)?.name ?? 'categoria'
  // ⭐ R176 — o catálogo de despesa, o MESMO do Escolhedor em toda porta (a busca é dele)
  const cats = categorias.filter((c) => !c.type || c.type === 'EXPENSE')

  async function dar(l: LinhaDoVarrer, categoryId: string) {
    setOcupado(true); setErro(null)
    const r = await post<{ oferta: { supplierId: string | null; outras: number } }>({ acao: 'dar', contaId: l.id, categoryId })
    setOcupado(false)
    if (!r.ok || !r.data) { setErro(r.erro ?? 'não gravou'); return }
    setFeitos((f) => [{ chave: `nome:${l.id}`, campo: 'nome', linha: l, rotulo: nomeDa(categoryId), categoryId, supplierId: r.data!.oferta.supplierId, outras: r.data!.oferta.outras }, ...f])
    await carregar(); onMudou()
  }
  async function darMeio(l: LinhaDoVarrer, meio: Meio) {
    setOcupado(true); setErro(null)
    const r = await post<{ oferta: { supplierId: string | null; outras: number } }>({ acao: 'dar-meio', contaId: l.id, meio })
    setOcupado(false)
    if (!r.ok || !r.data) { setErro(r.erro ?? 'não gravou'); return }
    setFeitos((f) => [{ chave: `meio:${l.id}`, campo: 'meio', linha: l, rotulo: ROTULO_DO_MEIO[meio], categoryId: '', meio, supplierId: r.data!.oferta.supplierId, outras: r.data!.oferta.outras }, ...f])
    await carregar(); onMudou()
  }
  async function aplicar(f: Feito) {
    if (!f.supplierId) return
    setOcupado(true)
    const r = await post<{ gravadas: Array<{ contaId: string }> }>(f.campo === 'meio'
      ? { acao: 'aplicar-outras-meio', supplierId: f.supplierId, meio: f.meio, exceto: [f.linha.id] }
      : { acao: 'aplicar-outras', supplierId: f.supplierId, categoryId: f.categoryId, exceto: [f.linha.id] })
    setOcupado(false)
    if (!r.ok || !r.data) { setErro(r.erro ?? 'não aplicou'); return }
    setFeitos((x) => x.map((y) => (y.chave === f.chave ? { ...y, aplicadas: r.data!.gravadas.map((g) => g.contaId) } : y)))
    await carregar(); onMudou()
  }
  async function lembrar(f: Feito) {
    if (!f.supplierId) return
    setOcupado(true)
    const r = await post<{ regraId: string }>(f.campo === 'meio' ? { acao: 'lembrar', supplierId: f.supplierId, meio: f.meio } : { acao: 'lembrar', supplierId: f.supplierId, categoryId: f.categoryId })
    setOcupado(false)
    if (!r.ok || !r.data) { setErro(r.erro ?? 'não lembrou'); return }
    setFeitos((x) => x.map((y) => (y.chave === f.chave ? { ...y, regraId: r.data!.regraId } : y)))
  }
  async function desfazer(f: Feito) {
    setOcupado(true)
    const r = await post<unknown>({ acao: f.campo === 'meio' ? 'desfazer-meio' : 'desfazer', ids: [f.linha.id, ...(f.aplicadas ?? [])] })
    if (r.ok && f.regraId) await post<unknown>({ acao: 'desfazer-regra', regraId: f.regraId })
    setOcupado(false)
    if (!r.ok) { setErro(r.erro ?? 'não desfez'); return }
    setFeitos((x) => x.filter((y) => y.chave !== f.chave))
    await carregar(); onMudou()
  }

  const semCat = d?.total ?? { n: 0, v: 0 }
  const semMeio = d?.semMeio ?? { n: 0, v: 0 }
  const restam = foco === 'meio' ? semMeio : semCat
  const linhas = (d?.linhas ?? []).filter((l) => (foco === 'meio' ? !l.meio : l.semCategoria))
  const doFoco = feitos.filter((f) => f.campo === foco)
  const visiveis = todas ? linhas : linhas.slice(0, Math.max(0, PRIMEIRAS - doFoco.length))
  const mostradas = doFoco.length + visiveis.length

  return (
    <div className="varrer" id="painel-varrer" data-painel-varrer data-foco={foco} data-inv="B4a">
      <div className="vh num">
        <span className="kl">VARRER</span>
        <button type="button" className={`tab${foco === 'nome' ? ' on' : ''}`} onClick={() => onFoco('nome')} aria-pressed={foco === 'nome'} data-foco="nome">sem categoria <span className="n">{semCat.n}</span></button>
        <button type="button" className={`tab${foco === 'meio' ? ' on' : ''}`} onClick={() => onFoco('meio')} aria-pressed={foco === 'meio'} data-foco="meio">sem meio <span className="n">{semMeio.n}</span></button>
        <span className="vt" data-restam>R$ {fmt(restam.v)}</span>
        <span className="sp" />
        <button type="button" className="lk" onClick={onFechar} data-inv="V-fechar">fechar<IcFechar /></button>
      </div>
      {erro && <div className="vf w-ros">{erro}</div>}

      {doFoco.map((f) => (
        <div key={f.chave} className="vrow v-feita" data-varrer="feita" data-feito={f.linha.id}>
          <QuemDoVarrer l={f.linha} />
          <span className="vc num"><b>{dia(f.linha.vencimento)}</b></span>
          <span className="num r val">{fmt(f.linha.valor)}</span>
          <span className="vcc">{f.campo === 'nome' ? <span className="vcat ok"><IcCheck s={12} w={2.8} />{f.rotulo}</span> : <span className="trc">—</span>}</span>
          <span className="vm">{f.campo === 'meio' && f.meio ? <PmDoVarrer meio={f.meio} /> : <MeioDoVarrer l={f.linha} ocupado={ocupado} onMeio={darMeio} />}</span>
          <span className="vd">
            {f.supplierId && f.outras > 0 && !f.aplicadas && <button type="button" className="chipv" disabled={ocupado} onClick={() => void aplicar(f)} data-testid={f.campo === 'meio' ? 'aplicar-outras-meio' : 'aplicar-outras'} data-inv="V-aplicar"><IcMais s={12} w={2.4} />aplicar às outras {f.outras}</button>}
            {f.aplicadas && <span className="vcat ok"><IcCheck s={12} w={2.8} />{f.aplicadas.length} aplicadas</span>}
            {f.supplierId && !f.regraId && <button type="button" className="chipv" disabled={ocupado} onClick={() => void lembrar(f)} data-testid="lembrar-regra" data-inv="V-lembrar"><IcMais s={12} w={2.4} />lembrar pras próximas</button>}
            {f.regraId && <span className="vcat ok"><IcCheck s={12} w={2.8} />lembrado</span>}
            <button type="button" className="lk" disabled={ocupado} onClick={() => void desfazer(f)} data-testid="desfazer-varrer" data-inv="V-desfazer"><IcDesfazer />desfazer</button>
          </span>
        </div>
      ))}

      {visiveis.map((l) => {
        const sug = foco === 'nome' && l.semCategoria ? l.sugestao : null
        return (
          <div key={l.id} className={`vrow ${sug ? 'v-sug' : 'v-livre'}`} data-varrer={sug ? 'sug' : 'livre'} data-linha-varrer={l.id}>
            <QuemDoVarrer l={l} />
            <span className="vc num"><b>{dia(l.vencimento)}</b></span>
            <span className="num r val">{fmt(l.valor)}</span>
            <span className="vcc">
              {!l.semCategoria ? <span className="vcat ok" data-tem-categoria><IcCheck s={12} w={2.8} />{l.categoryId ? nomeDa(l.categoryId) : 'categoria'}</span>
                : sug ? (
                  <>
                    <span data-inv="V-sugestao" data-escolhedor-varrer={l.id} className="inline-flex min-w-0 items-center gap-[6px]">
                      <CategoryCombobox className="sel inl vsg" value={sug.categoryId} categorias={cats} allowClear={false} disabled={ocupado} sugestao={{ categoryId: sug.categoryId, fonte: 'FREQUENTE' }}
                        placeholder={nomeDa(sug.categoryId)} dataTestId="escolher-categoria" onChange={(id) => { if (id) void dar(l, id) }} />
                      <span className="sug">sugestão</span>
                    </span>
                    <button type="button" className="btn ac sm" disabled={ocupado} onClick={() => void dar(l, sug.categoryId)} data-testid="sugestao" data-inv="V-aceitar">aceitar<span className="kbd k-on">↵</span></button>
                  </>
                ) : (
                  <span data-inv="V-escolher" data-escolhedor-varrer={l.id} className="inline-flex min-w-0">
                    <CategoryCombobox className="sel inl" value={null} categorias={cats} allowClear={false} disabled={ocupado} placeholder="escolher categoria" dataTestId="escolher-categoria" onChange={(id) => { if (id) void dar(l, id) }} />
                  </span>
                )}
            </span>
            <span className="vm">{l.meio ? <PmDoVarrer meio={l.meio} /> : <MeioDoVarrer l={l} ocupado={ocupado} onMeio={darMeio} />}</span>
            <span className="vd">{l.sugestaoMeio && !l.meio && <button type="button" className="chipv" disabled={ocupado} onClick={() => void darMeio(l, l.sugestaoMeio!.meio)} data-testid="sugestao-meio">{ROTULO_DO_MEIO[l.sugestaoMeio.meio]} · sugestão</button>}</span>
          </div>
        )
      })}

      <div className="vf num">
        <span>{mostradas} de {restam.n}</span>
        {!todas && linhas.length > visiveis.length && <button type="button" className="lk" onClick={() => setTodas(true)} data-inv="V-mais">abrir as outras {restam.n - mostradas}<IcChevB s={12} w={2.3} /></button>}
        <span className="sp" />
        <span className="kbd">↵</span><span className="kh2">aceita</span><span className="kbd">↓</span><span className="kh2">próxima</span>
      </div>
    </div>
  )
}

function QuemDoVarrer({ l }: { l: LinhaDoVarrer }) {
  return (
    <span className="who"><span className={`ava a-${tomDoAvatar(l.nome)}`} aria-hidden>{iniciais(l.nome)}</span>
      {/* E6 (v2.1): a origem da conta — "NF nnn · parcela nnn" pela MESMA porta da mesa; duas do mesmo fornecedor e valor não são mais linhas iguais */}
      <span className="wn"><b>{l.nome}</b><small className="num" data-origem>{l.origem?.nf && <span className="nf" data-nf>{l.origem.nf}</span>}{l.origem?.nf && l.origem?.resto ? ' · ' : ''}{l.origem?.resto}{l.semDono && <>{l.origem?.nf || l.origem?.resto ? ' · ' : ''}sem fornecedor</>}</small></span></span>
  )
}
function PmDoVarrer({ meio }: { meio: Meio }) {
  const m = MEIO_DA_LEI[meio]
  return <span className={`pm ${m.cls}`}><m.Ic />{m.rotulo}</span>
}
/** o meio na mesma passada: o <select> de hoje vestido de `.sel.inl` "meio ⌄" */
function MeioDoVarrer({ l, ocupado, onMeio }: { l: LinhaDoVarrer; ocupado: boolean; onMeio: (l: LinhaDoVarrer, m: Meio) => void }) {
  return (
    <span className="sel inl relative" data-inv="V-meio">meio<IcChevB s={11} w={2.3} />
      <select aria-label="como vamos pagar" value="" disabled={ocupado} data-testid={`varrer-meio-${l.id}`} onChange={(e) => { if (ehMeio(e.target.value)) onMeio(l, e.target.value) }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
        <option value="">meio</option>
        {MEIOS.map((x) => <option key={x} value={x}>{ROTULO_DO_MEIO[x]}</option>)}
      </select>
    </span>
  )
}
