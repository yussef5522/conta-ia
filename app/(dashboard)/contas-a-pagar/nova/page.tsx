'use client'

/**
 * ⭐⭐⭐ R161 — CRIAR CONTA v1.2 "A PORTA RÁPIDA" (11/12/2026, lei `docs/criar-referencia-v1-2.html`, aprovada 10/12 23:35).
 *
 * O gabarito é a lei pixel a pixel (PELE v1.2 em `globals.css` § R161, classes `cc-*`). O que a tela faz:
 *   ① fornecedor VIVO (combobox com busca nos ativos · cria inline · volta a "sem fornecedor") — a regra (categoria +
 *     meio) e a sugestão com história passam a morder;      ② DO COSTUME: 1 clique preenche como SUGESTÃO marcada;
 *   ③ JÁ PAGUEI: nasce paga num passo (porta única do pagar; cofre → dinheiro ✓ derivado);
 *   ④ a conta PREVISTA grava (`contaPrevistaId`) e a trava é categoria OU fornecedor;
 *   ⑤ repete todo mês (generator existente) · parcelada em N× (installmentGroupId existente);
 *   ⑥ nº da nota onde a busca lê · ⑦ erro com NOME de campo · ⑧ criar e lançar outra (⌘⏎) · ⑪ a nota grudada, lado a lado ·
 *   ⑫ data da nota + prazo → vencimento · ⑬ rateio em linhas (Σ ≡ valor ao centavo) · ⑭ aviso de parecida (nunca bloqueia).
 * R95 — mantidos: empresa * quando > 1 · validações do servidor · categoria cria inline · só EXPENSE · auditoria CREATE ·
 * toast com a criada.
 */
import { useCallback, useEffect, useMemo, useRef, useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { useToast } from '@/components/ui/use-toast'
import { CategoryCombobox } from '@/components/transacoes/category-combobox'
import { createCategoryForPJ } from '@/lib/transacoes/on-create-category'
import { FornecedorCombobox, type OpcaoFornecedor } from '@/components/contas-pagar/porta/FornecedorCombobox'
import { diaEmBrasilia } from '@/lib/datas/relogio-de-brasilia'
import {
  PRAZOS, rotuloDoPrazo, vencimentoPeloPrazo, estadoInicial, limparParaOutra, lerValor, faltasLocais, faltasDoServidor,
  montarCorpo, type EstadoDaPorta, type MeioDaPorta, type Prazo,
} from '@/lib/contas-pagar/porta-form'
import { rateioFecha, dividirEmParcelas } from '@/lib/contas-pagar/porta-rapida-puro'

interface Empresa { id: string; name: string; tradeName: string | null }
interface BankAccount { id: string; name: string; bankName: string | null; companyId: string; accountType?: string }
interface Category { id: string; name: string; type: string; color: string | null; dreGroup?: string | null }
interface Atalho { chave: string; tipo: 'favorecido' | 'categoria'; rotulo: string; pf: boolean; vezes: number; preenche: { supplierId: string | null; description: string | null; categoryId: string | null; meio: string | null } }
interface Parecida { id: string; description: string; amount: number; dueDate: string | null }

const MEIOS: Array<{ id: MeioDaPorta; rotulo: string; ponto: string }> = [
  { id: 'boleto', rotulo: 'boleto', ponto: 'cc-db' }, { id: 'pix', rotulo: 'pix', ponto: 'cc-dp' },
  { id: 'dinheiro', rotulo: 'dinheiro', ponto: 'cc-dd' }, { id: 'cartao', rotulo: 'cartão', ponto: 'cc-dc' },
]
const ehMeio = (m: unknown): m is MeioDaPorta => m === 'boleto' || m === 'pix' || m === 'dinheiro' || m === 'cartao'
/** os rostos dos atalhos: tokens `--cc-rosto-1..7` (as cores do gabarito, na ordem) */
const rosto = (i: number) => `var(--cc-rosto-${(i % 7) + 1})`
const brl = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const dma = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
const semana = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'UTC' }).replace('.', '')

export default function NovaContaAPagarPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Carregando…</div>}>
      <PortaRapida />
    </Suspense>
  )
}

function Info({ t }: { t: string }) {
  return <span className="cc-inf" title={t} aria-label={t}>ⓘ</span>
}

function PortaRapida() {
  const router = useRouter()
  const { toast } = useToast()
  const searchParams = useSearchParams()
  const hoje = diaEmBrasilia()

  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [e, setE] = useState<EstadoDaPorta>(() => estadoInicial(searchParams.get('empresaId') ?? '', diaEmBrasilia()))
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [fornecedores, setFornecedores] = useState<OpcaoFornecedor[]>([])
  const [totalFornecedores, setTotalFornecedores] = useState(0)
  const [atalhos, setAtalhos] = useState<Atalho[]>([])
  const [regra, setRegra] = useState<{ categoryId: string | null; meio: MeioDaPorta | null } | null>(null)
  const [sugestaoMeio, setSugestaoMeio] = useState<{ meio: MeioDaPorta; vezes: number } | null>(null)
  const [doCostume, setDoCostume] = useState<{ categoria: boolean; meio: boolean; fornecedor: boolean }>({ categoria: false, meio: false, fornecedor: false })
  const [parecidas, setParecidas] = useState<Parecida[]>([])
  const [parecidaDispensada, setParecidaDispensada] = useState<string | null>(null)
  const [faltas, setFaltas] = useState<string[]>([])
  const [saving, setSaving] = useState<null | 'outra' | 'mesa'>(null)
  const [ultima, setUltima] = useState<string | null>(null)
  const [nota, setNota] = useState<File | null>(null)
  const [notaUrl, setNotaUrl] = useState<string | null>(null)
  const [arrastando, setArrastando] = useState(false)
  const [meioTocado, setMeioTocado] = useState(false)
  const arquivoRef = useRef<HTMLInputElement>(null)
  const descRef = useRef<HTMLInputElement>(null)

  const set = useCallback(<K extends keyof EstadoDaPorta>(k: K, v: EstadoDaPorta[K]) => setE((s) => ({ ...s, [k]: v })), [])
  const empresaId = e.empresaId

  // ── a nota (⑪): URL de prévia vive enquanto o arquivo vive
  useEffect(() => {
    if (!nota) { setNotaUrl(null); return }
    const u = URL.createObjectURL(nota)
    setNotaUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [nota])

  // ── empresas
  useEffect(() => {
    fetch('/api/empresas', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.empresas) return
        setEmpresas(data.empresas)
        if (data.empresas.length === 1) setE((s) => (s.empresaId ? s : { ...s, empresaId: data.empresas[0].id }))
      })
      .catch(() => {})
  }, [])

  // ── os dados da empresa: contas, categorias (só EXPENSE), fornecedores ATIVOS, atalhos do costume
  const carregarCostume = useCallback(() => {
    if (!empresaId) { setAtalhos([]); return }
    fetch(`/api/empresas/${empresaId}/contas-pagar/porta?parte=costume`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null)).then((d) => setAtalhos(d?.atalhos ?? [])).catch(() => {})
  }, [empresaId])
  useEffect(() => {
    if (!empresaId) return
    fetch('/api/contas-bancarias', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (data?.contas) setBankAccounts(data.contas.filter((c: BankAccount) => c.companyId === empresaId)) })
      .catch(() => {})
    fetch(`/api/empresas/${empresaId}/categorias?soAtivas=true`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (data?.categorias) setCategories(data.categorias.filter((c: Category) => c.type === 'EXPENSE')) })
      .catch(() => {})
    fetch(`/api/empresas/${empresaId}/contas-pagar/porta?parte=fornecedores`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.itens) { setFornecedores(d.itens); setTotalFornecedores(d.total) } })
      .catch(() => {})
    carregarCostume()
  }, [empresaId, carregarCostume])

  // ── ① com o fornecedor VIVO: a regra (categoria + meio, preenche com rastro no servidor) e a sugestão com história
  useEffect(() => {
    setRegra(null); setSugestaoMeio(null)
    if (!empresaId || !e.supplierId) return
    let vivo = true
    fetch(`/api/empresas/${empresaId}/contas-pagar/varrer?fornecedor=${e.supplierId}`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { regra: { categoryId: string | null; meio: string | null } | null; sugestaoMeio: { meio: MeioDaPorta; vezes: number } | null } | null) => {
        if (!vivo || !d) return
        const rm = ehMeio(d.regra?.meio) ? d.regra!.meio as MeioDaPorta : null
        setRegra(d.regra ? { categoryId: d.regra.categoryId, meio: rm } : null)
        const sug = rm ? null : d.sugestaoMeio
        setSugestaoMeio(sug)
        if (!meioTocado && !rm && sug) setE((s) => (s.meio ? s : { ...s, meio: sug.meio }))
      })
      .catch(() => {})
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresaId, e.supplierId])

  // ── ⑭ parecida: mesmo fornecedor + mesmo valor em aberto (avisa; nunca bloqueia)
  const valorNum = lerValor(e.valor)
  useEffect(() => {
    setParecidas([])
    if (!empresaId || !e.supplierId || !(Number(valorNum) > 0)) return
    let vivo = true
    const t = setTimeout(() => {
      fetch(`/api/empresas/${empresaId}/contas-pagar/porta?parte=parecidas&fornecedor=${e.supplierId}&valor=${valorNum}`, { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null)).then((d) => { if (vivo) setParecidas(d?.parecidas ?? []) }).catch(() => {})
    }, 250)
    return () => { vivo = false; clearTimeout(t) }
  }, [empresaId, e.supplierId, valorNum])

  // ── ⑫ prazo → vencimento
  function escolherPrazo(p: Prazo) {
    setE((s) => ({ ...s, prazo: p, vencimento: p === 'outra' ? (s.vencimento || s.dataDaNota) : vencimentoPeloPrazo(s.dataDaNota, p) }))
  }
  function mudarDataDaNota(d: string) {
    setE((s) => ({ ...s, dataDaNota: d, vencimento: s.prazo != null && s.prazo !== 'outra' ? vencimentoPeloPrazo(d, s.prazo) : s.vencimento }))
  }

  // ── ② atalho do costume: preenche como SUGESTÃO marcada; nada grava
  function usarAtalho(a: Atalho) {
    setE((s) => ({
      ...s,
      supplierId: a.preenche.supplierId ?? s.supplierId,
      descricao: a.preenche.description ?? s.descricao,
      categoryId: a.preenche.categoryId ?? s.categoryId,
      meio: ehMeio(a.preenche.meio) ? a.preenche.meio : s.meio,
    }))
    setDoCostume({ categoria: !!a.preenche.categoryId, meio: ehMeio(a.preenche.meio), fornecedor: !!a.preenche.supplierId })
    setTimeout(() => (document.querySelector<HTMLInputElement>('[data-testid="porta-valor"]'))?.focus(), 30)
  }

  const contaDeSaida = bankAccounts.find((b) => b.id === e.contaDeSaidaId) ?? null
  const saidaNoCofre = e.jaPaguei && contaDeSaida?.accountType === 'CASH'
  const fecha = e.modo !== 'rateio' || (valorNum != null && rateioFecha(valorNum, e.linhas.map((l) => ({ valor: lerValor(l.valor) ?? 0 }))))
  const somaLinhas = e.linhas.reduce((s, l) => s + Math.round((lerValor(l.valor) ?? 0) * 100), 0) / 100
  const parcelasPrevia = e.modo === 'parcelada' && valorNum && Number(e.parcelas) >= 2 ? dividirEmParcelas(valorNum, Number(e.parcelas)) : null
  const parecidaVisivel = parecidas.find((p) => p.id !== parecidaDispensada) ?? null
  const nomeDoFornecedor = fornecedores.find((f) => f.id === e.supplierId)?.nome ?? null
  const categoriaPelaRegra = !e.categoryId && regra?.categoryId ? categories.find((c) => c.id === regra.categoryId)?.name ?? null : null

  async function salvar(destino: 'outra' | 'mesa') {
    if (saving) return
    const locais = faltasLocais(e, { regraPreencheCategoria: !!regra?.categoryId })
    if (!fecha) locais.push('linhas do rateio')
    if (locais.length) { setFaltas(locais); return }
    setFaltas([])
    setSaving(destino)
    try {
      const corpo = montarCorpo({ ...e, meio: saidaNoCofre ? null : e.meio })
      const res = await fetch('/api/contas-a-pagar', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setFaltas(faltasDoServidor(data.campos, data.erro ?? `HTTP ${res.status}`))
        toast({ variant: 'destructive', title: 'Falha ao criar', description: data.erro ?? `HTTP ${res.status}` })
        return
      }
      const primeira = data.criadas?.[0] as { id: string } | undefined
      // ⑪ a nota sobe GRUDADA na conta (as irmãs/parcelas enxergam pelo grupo)
      if (nota && primeira) {
        const fd = new FormData(); fd.append('arquivo', nota)
        const up = await fetch(`/api/contas-a-pagar/${primeira.id}/anexo`, { method: 'POST', credentials: 'include', body: fd })
        if (!up.ok) {
          const d = await up.json().catch(() => ({}))
          toast({ variant: 'destructive', title: 'A conta nasceu; a nota não subiu', description: d.erro ?? `HTTP ${up.status}` })
        }
      }
      const n = data.criadas?.length ?? 1
      const resumo = `${e.descricao.trim()} · ${brl(valorNum ?? 0)}${n > 1 ? ` · ${n} contas` : ''}${data.pagas ? ' · paga ✓' : ''}`
      toast({ title: 'Conta a pagar criada', description: resumo })
      if (destino === 'mesa') {
        router.push(`/contas-a-pagar?empresaId=${e.empresaId}${primeira ? `&conta=${primeira.id}` : ''}`)
        return
      }
      // ⑧ criar e lançar outra: limpa e FICA, só a empresa se mantém
      setUltima(resumo)
      setE((s) => limparParaOutra(s, diaEmBrasilia()))
      setNota(null); setDoCostume({ categoria: false, meio: false, fornecedor: false }); setMeioTocado(false); setParecidaDispensada(null)
      carregarCostume()
      setTimeout(() => descRef.current?.focus(), 30)
    } catch {
      setFaltas(['rede'])
      toast({ variant: 'destructive', title: 'Erro', description: 'Falha de rede.' })
    } finally {
      setSaving(null)
    }
  }

  // ⑧ ⌘⏎ / Ctrl+Enter = criar e lançar outra
  const salvarRef = useRef(salvar); salvarRef.current = salvar
  useEffect(() => {
    const h = (ev: KeyboardEvent) => { if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') { ev.preventDefault(); void salvarRef.current('outra') } }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  function pegarArquivo(f: File | null | undefined) {
    if (!f) return
    if (f.size > 10 * 1024 * 1024) { setFaltas(['nota (passa de 10 MB)']); return }
    if (!/^(application\/pdf|image\/(jpeg|png))$/.test(f.type)) { setFaltas(['nota (PDF · JPG · PNG)']); return }
    setFaltas((x) => x.filter((y) => !y.startsWith('nota')))
    setNota(f)
  }

  const categoriasLite = useMemo(() => categories.map((c) => ({ id: c.id, name: c.name, color: c.color, type: c.type, dreGroup: c.dreGroup ?? null })), [categories])
  const criarCategoria = async (name: string) => {
    if (!empresaId) return null
    const cat = await createCategoryForPJ(empresaId, name, 'EXPENSE')
    if (cat) setCategories((prev) => [...prev, { id: cat.id, name: cat.name, type: cat.type ?? 'EXPENSE', color: cat.color ?? null, dreGroup: cat.dreGroup ?? null }])
    return cat
  }

  const voltar = `/contas-a-pagar${empresaId ? `?empresaId=${empresaId}` : ''}`

  const zonaDaNota = (
    <div
      className={`cc-nota${arrastando ? ' cc-arrastando' : ''}`} data-testid="porta-zona-da-nota" role="button" tabIndex={0}
      onClick={() => arquivoRef.current?.click()} onKeyDown={(ev) => { if (ev.key === 'Enter') arquivoRef.current?.click() }}
      onDragOver={(ev) => { ev.preventDefault(); setArrastando(true) }} onDragLeave={() => setArrastando(false)}
      onDrop={(ev) => { ev.preventDefault(); setArrastando(false); pegarArquivo(ev.dataTransfer.files?.[0]) }}
    >
      <span className="cc-ic">▣</span>
      <div>
        <b>{nota ? nota.name : 'arrasta a nota aqui · ou buscar no computador'}</b>
        <div style={{ fontSize: 10.5, color: 'var(--cap-ink3)', fontWeight: 700 }}>
          {nota ? `${(nota.size / 1024).toFixed(0)} KB` : 'fica grudada na conta'}{' '}
          <Info t="A nota fica guardada junto da conta: abre na mesa e no histórico. Sem leitura automática — os campos são os que tu digitar." />
        </div>
      </div>
      {nota
        ? <button type="button" className="cc-novo" data-testid="porta-nota-tirar" onClick={(ev) => { ev.stopPropagation(); setNota(null) }}>× tirar</button>
        : <span className="cc-amo">PDF · JPG · PNG</span>}
      <input ref={arquivoRef} type="file" accept="application/pdf,image/jpeg,image/png" hidden data-testid="porta-arquivo" onChange={(ev) => { pegarArquivo(ev.target.files?.[0]); ev.target.value = '' }} />
    </div>
  )

  const campos = (
    <>
      <div className="cc-fgrid">
        <div className="cc-fld" style={{ gridColumn: '1/-1' }}>
          <div className="cc-row2">
            <div>
              <label htmlFor="cc-desc">Descrição <b>*</b></label>
              <input id="cc-desc" ref={descRef} autoFocus className="cc-in" value={e.descricao} maxLength={255} data-testid="porta-descricao"
                onChange={(ev) => set('descricao', ev.target.value)} placeholder="Ex: Energia ENERGISA — dezembro" />
            </div>
            <div>
              <label htmlFor="cc-valor">Valor (R$) <b>*</b></label>
              <input id="cc-valor" className="cc-in cc-hero" inputMode="decimal" value={e.valor} data-testid="porta-valor"
                onChange={(ev) => set('valor', ev.target.value)} placeholder="0,00" />
            </div>
          </div>
        </div>

        <div className="cc-fld">
          <label htmlFor="cc-data-nota">Data da nota</label>
          <input id="cc-data-nota" type="date" className="cc-in" value={e.dataDaNota} data-testid="porta-data-nota" onChange={(ev) => mudarDataDaNota(ev.target.value)} />
        </div>
        <div className="cc-fld">
          <label>Prazo → vencimento <b>*</b></label>
          <div className="cc-prazos" role="radiogroup" aria-label="prazo" data-testid="porta-prazos">
            {[...PRAZOS, 'outra' as const].map((p) => {
              const on = e.prazo === p
              const venc = p === 'outra' ? null : vencimentoPeloPrazo(e.dataDaNota, p)
              return (
                <button key={String(p)} type="button" role="radio" aria-checked={on} className={`cc-pz${on ? ' cc-on' : ''}`} data-prazo={p} onClick={() => escolherPrazo(p)}>
                  {rotuloDoPrazo(p)}{on && venc ? ` → ${dma(venc)}` : ''}{p === 'outra' ? ' ⌄' : ''}
                </button>
              )
            })}
          </div>
          {(e.prazo === 'outra' || (e.prazo != null && e.vencimento)) && (
            <input type="date" className="cc-in" style={{ marginTop: 8 }} value={e.vencimento} data-testid="porta-vencimento" aria-label="vencimento"
              onChange={(ev) => setE((s) => ({ ...s, vencimento: ev.target.value, prazo: 'outra' }))} />
          )}
        </div>

        <div className="cc-fld">
          <label>Fornecedor · vínculo</label>
          <FornecedorCombobox
            empresaId={empresaId} value={e.supplierId} opcoes={fornecedores} total={totalFornecedores} disabled={!empresaId}
            sugerido={doCostume.fornecedor}
            onChange={(id) => { set('supplierId', id); setDoCostume((d) => ({ ...d, fornecedor: false })); setParecidaDispensada(null) }}
            onCriado={(f, jaExistia) => {
              setFornecedores((xs) => (xs.some((x) => x.id === f.id) ? xs : [...xs, f].sort((a, b) => a.razaoSocial.localeCompare(b.razaoSocial))))
              if (!jaExistia) setTotalFornecedores((n) => n + 1)
              set('supplierId', f.id)
              toast({ title: jaExistia ? 'Esse fornecedor já existe — usei o cadastro' : 'Fornecedor criado', description: f.nome })
            }}
          />
        </div>
        <div className="cc-fld">
          {/* ⭐⭐ R177 — a categoria NASCE NA ORIGEM: obrigatória (a regra do fornecedor preenche sozinha; sem regra, escolhe aqui) */}
          <label data-categoria-obrigatoria>Categoria · vínculo *</label>
          <CategoryCombobox
            value={e.categoryId || null} categorias={categoriasLite} allowClear={false}
            sugestao={regra?.categoryId && !e.categoryId ? { categoryId: regra.categoryId, fonte: 'REGRA_DO_FORNECEDOR' } : null}
            onChange={(v) => { set('categoryId', v ?? ''); setDoCostume((d) => ({ ...d, categoria: false })) }}
            onCreate={criarCategoria} disabled={!empresaId || e.modo === 'rateio'}
            placeholder={e.modo === 'rateio' ? 'nas linhas ↓' : categoriaPelaRegra ? `pela regra · ${categoriaPelaRegra}` : 'buscar ou criar…'}
            className="cc-combo justify-between" ariaLabel="Categoria"
          />
          {doCostume.categoria && e.categoryId && <span className="cc-tag" style={{ display: 'inline-block', marginTop: 6 }}>do costume</span>}
        </div>

        <div className="cc-fld">
          <label htmlFor="cc-nota">Nº da nota</label>
          <input id="cc-nota" className="cc-in" value={e.numeroNota} maxLength={60} data-testid="porta-numero-nota" onChange={(ev) => set('numeroNota', ev.target.value)} placeholder="ex: 48213" />
        </div>
        <div className="cc-fld" data-como-vamos-pagar-na-avulsa>
          <label>Como vamos pagar</label>
          {saidaNoCofre
            ? <span className="cc-chipdin" data-testid="porta-meio-do-cofre">dinheiro ✓ · automático do cofre</span>
            : (
              <div className="cc-meios" role="radiogroup" aria-label="como vamos pagar" data-testid="escolha-do-meio">
                {MEIOS.map((m) => {
                  const on = e.meio === m.id
                  return (
                    <button key={m.id} type="button" role="radio" aria-checked={on} data-escolha={m.id} className={`cc-pm cc-m-${m.id}${on ? ' cc-on' : ''}`}
                      onClick={() => { setMeioTocado(true); setDoCostume((d) => ({ ...d, meio: false })); set('meio', on ? null : m.id) }}>
                      <i className={m.ponto} />{m.rotulo}
                    </button>
                  )
                })}
                {!e.meio && regra?.meio && <span className="cc-tag" data-testid="porta-meio-pela-regra">pela regra · {MEIOS.find((m) => m.id === regra.meio)?.rotulo}</span>}
                {e.meio && !meioTocado && sugestaoMeio?.meio === e.meio && !doCostume.meio && <span className="cc-tag" data-sugestao-de-meio={e.meio}>sugestão · visto {sugestaoMeio.vezes}×</span>}
                {e.meio && doCostume.meio && <span className="cc-tag">do costume</span>}
              </div>
            )}
        </div>

        {!e.jaPaguei && (
          <div className="cc-fld">
            <label htmlFor="cc-prevista">Conta de saída prevista <Info t="Ajuda a enxergar de onde a conta vai sair. Não mexe em saldo nenhum: o dinheiro só sai quando a conta for paga." /></label>
            <select id="cc-prevista" className="cc-in" value={e.contaPrevistaId} data-testid="porta-conta-prevista" onChange={(ev) => set('contaPrevistaId', ev.target.value)} disabled={!empresaId}>
              <option value="">decidir depois ⌄</option>
              {bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.bankName ?? b.name}</option>)}
            </select>
          </div>
        )}
        <div className="cc-fld" style={{ gridColumn: e.jaPaguei ? 'auto' : '1/-1' }}>
          <label htmlFor="cc-obs">Observações · máx. 1000</label>
          <input id="cc-obs" className="cc-in" value={e.notes} maxLength={1000} data-testid="porta-observacoes" onChange={(ev) => set('notes', ev.target.value)} />
        </div>
      </div>

      {/* ⑬ RATEIO */}
      <div className="cc-rateio num" data-testid="porta-rateio">
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="cc-bl">DIVIDIR EM LINHAS DE CATEGORIA</span>
          <Info t="Uma nota com mais de uma categoria vira contas irmãs, uma por linha — a soma das linhas tem que fechar com o valor ao centavo." />
          <span style={{ flex: 1 }} />
          {e.modo === 'rateio' && (fecha
            ? <span className="cc-soma-ok" data-testid="porta-rateio-fecha">Σ das linhas = valor · ao centavo ✓</span>
            : <span className="cc-soma-torta" data-testid="porta-rateio-torto">Σ {brl(somaLinhas)} ≠ {brl(valorNum ?? 0)}</span>)}
        </div>
        {e.modo === 'rateio' && e.linhas.map((l, i) => (
          <div key={i} className="cc-rt-l" data-linha-do-rateio={i}>
            <span style={{ color: 'var(--cap-ink3)' }}>{i + 1} ·</span>
            <div style={{ minWidth: 170, flex: '1 1 170px' }}>
              <CategoryCombobox value={l.categoryId || null} categorias={categoriasLite} onCreate={criarCategoria}
                onChange={(v) => setE((s) => ({ ...s, linhas: s.linhas.map((x, j) => (j === i ? { ...x, categoryId: v ?? '' } : x)) }))}
                placeholder="categoria ⌄" className="cc-combo justify-between" ariaLabel={`categoria da linha ${i + 1}`} />
            </div>
            <input className="cc-in" style={{ flex: '2 1 140px', padding: '9px 12px' }} value={l.descricao} placeholder="descrição" aria-label={`descrição da linha ${i + 1}`}
              onChange={(ev) => setE((s) => ({ ...s, linhas: s.linhas.map((x, j) => (j === i ? { ...x, descricao: ev.target.value } : x)) }))} />
            <input className="cc-in" style={{ flex: '0 1 120px', padding: '9px 12px', textAlign: 'right' }} inputMode="decimal" value={l.valor} placeholder="0,00" aria-label={`valor da linha ${i + 1}`}
              onChange={(ev) => setE((s) => ({ ...s, linhas: s.linhas.map((x, j) => (j === i ? { ...x, valor: ev.target.value } : x)) }))} />
            {e.linhas.length > 2 && <button type="button" className="cc-novo" aria-label={`tirar linha ${i + 1}`} onClick={() => setE((s) => ({ ...s, linhas: s.linhas.filter((_, j) => j !== i) }))}>×</button>}
          </div>
        ))}
        <button type="button" className="cc-rt-mais" data-testid="porta-rateio-mais"
          onClick={() => setE((s) => (s.modo === 'rateio'
            ? { ...s, linhas: [...s.linhas, { categoryId: '', descricao: '', valor: '' }] }
            : { ...s, modo: 'rateio', linhas: [{ categoryId: s.categoryId, descricao: '', valor: s.valor }, { categoryId: '', descricao: '', valor: '' }] }))}>
          + linha
        </button>
        {e.modo === 'rateio' && <button type="button" className="cc-rt-mais" onClick={() => setE((s) => ({ ...s, modo: 'unica' }))}>× uma categoria só</button>}
      </div>

      {/* ⑭ PARECIDA — avisa com fato, nunca bloqueia */}
      {parecidaVisivel && (
        <div className="cc-parecida" data-testid="porta-parecida" role="status">
          <span>⚠</span><b>parecida na mesa:</b>
          <span>{nomeDoFornecedor ?? parecidaVisivel.description} · {brl(parecidaVisivel.amount)}{parecidaVisivel.dueDate ? ` · venc ${semana(parecidaVisivel.dueDate)} ${dm(parecidaVisivel.dueDate)}` : ''}{parecidas.length > 1 ? ` · +${parecidas.length - 1}` : ''}</span>
          <span style={{ flex: 1 }} />
          <button type="button" className="cc-sel" data-testid="porta-parecida-outra" onClick={() => setParecidaDispensada(parecidaVisivel.id)}>é outra (parcela) ✓</button>
          <Link className="cc-sel" data-testid="porta-parecida-abrir" href={`/contas-a-pagar?empresaId=${empresaId}&conta=${parecidaVisivel.id}`}>abrir a existente →</Link>
        </div>
      )}

      {/* ③ JÁ PAGUEI */}
      <div className="cc-japag" data-testid="porta-ja-paguei">
        <button type="button" className="cc-tog" role="switch" aria-checked={e.jaPaguei} disabled={e.modo === 'parcelada'}
          onClick={() => set('jaPaguei', !e.jaPaguei)} data-testid="porta-ja-paguei-toggle">
          <span className="cc-sw"><i /></span>JÁ PAGUEI ESTA CONTA
        </button>
        {e.jaPaguei && (
          <div className="cc-fgrid">
            <div className="cc-fld">
              <label htmlFor="cc-paga-em">Paga em <b>*</b></label>
              <input id="cc-paga-em" type="date" className="cc-in" value={e.pagaEm} data-testid="porta-paga-em" onChange={(ev) => set('pagaEm', ev.target.value)} />
            </div>
            <div className="cc-fld">
              <label htmlFor="cc-saida">Conta de saída <b>*</b></label>
              <select id="cc-saida" className="cc-in" value={e.contaDeSaidaId} data-testid="porta-conta-de-saida" onChange={(ev) => set('contaDeSaidaId', ev.target.value)}>
                <option value="">escolher ⌄</option>
                {bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.bankName ?? b.name}</option>)}
              </select>
            </div>
            <div className="cc-fld">
              <label>Meio</label>
              {saidaNoCofre
                ? <span className="cc-chipdin">dinheiro ✓ · automático do cofre</span>
                : e.meio ? <span className={`cc-pm cc-on cc-m-${e.meio}`} style={{ padding: '5px 12px' }}><i />{MEIOS.find((m) => m.id === e.meio)?.rotulo}</span>
                : <span className="cc-amo">—</span>}
            </div>
          </div>
        )}
      </div>

      {/* ⑤ REPETE · PARCELA */}
      <div className="cc-reprow">
        <button type="button" className={`cc-rep${e.modo === 'repete' ? ' cc-on' : ''}`} data-testid="porta-repete" aria-pressed={e.modo === 'repete'}
          onClick={() => set('modo', e.modo === 'repete' ? 'unica' : 'repete')}>
          repete todo mês {e.modo === 'repete' && e.vencimento ? `· dia ${Number(e.vencimento.slice(8, 10))} ✓` : '⌄'}
        </button>
        <button type="button" className={`cc-rep${e.modo === 'parcelada' ? ' cc-on' : ''}`} data-testid="porta-parcelada" aria-pressed={e.modo === 'parcelada'}
          onClick={() => setE((s) => ({ ...s, modo: s.modo === 'parcelada' ? 'unica' : 'parcelada', jaPaguei: s.modo === 'parcelada' ? s.jaPaguei : false }))}>
          parcelada em {e.modo === 'parcelada' ? `${e.parcelas}×` : 'N×'} ⌄
        </button>
        {e.modo === 'parcelada' && (
          <>
            <select className="cc-in" style={{ width: 'auto', padding: '6px 10px' }} value={e.parcelas} aria-label="parcelas" data-testid="porta-parcelas" onChange={(ev) => set('parcelas', ev.target.value)}>
              {Array.from({ length: 23 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{n}×</option>)}
            </select>
            {parcelasPrevia && <span className="cc-amo num" data-testid="porta-parcelas-previa">{parcelasPrevia.length}× · 1ª {brl(parcelasPrevia[0]!)}{parcelasPrevia[1] !== parcelasPrevia[0] ? ` · demais ${brl(parcelasPrevia[1]!)}` : ''}</span>}
          </>
        )}
      </div>

      {faltas.length > 0 && (
        <div className="cc-errow" data-testid="porta-faltas" role="alert">
          {faltas.map((f) => <span key={f} className="cc-err">faltou: {f}</span>)}
        </div>
      )}

      <div className="cc-btns">
        <button type="button" className="cc-btn cc-pri" onClick={() => salvar('outra')} disabled={!!saving} data-testid="porta-criar-outra">
          {saving === 'outra' ? 'criando…' : 'criar e lançar outra'} <span style={{ opacity: 0.7, fontSize: 10.5 }}>⌘⏎</span>
        </button>
        <button type="button" className="cc-btn cc-sec" onClick={() => salvar('mesa')} disabled={!!saving} data-testid="porta-criar-mesa">
          {saving === 'mesa' ? 'criando…' : 'criar e ir pra mesa'}
        </button>
        <Link href={voltar} className="cc-btn">cancelar</Link>
        <span style={{ flex: 1 }} />
        {ultima && <span className="cc-amo" data-testid="porta-ultima">criada ✓ · {ultima}</span>}
      </div>
    </>
  )

  return (
    <div data-tela="criar-conta" className="relative -mx-4 -mb-6 -mt-6 min-h-full px-4 pb-24 pt-6 lg:-mx-6 lg:-mb-8 lg:-mt-8 lg:px-6 lg:pt-8" style={{ color: 'var(--cap-ink)', background: 'var(--cap-sky)' }}>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[148px]" style={{ background: 'var(--flx-band)' }} data-band />
      <div className="cc-wrap cc-cascata num">
        <div className="cc-tit">
          <h1>Nova conta a pagar</h1>
          <Info t="Lança uma conta a pagar: avulsa, já paga, com rateio, parcelada ou repetindo todo mês." />
          {empresas.length > 1 && (
            <select className="cc-in" style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }} value={empresaId} aria-label="empresa" data-testid="porta-empresa"
              onChange={(ev) => setE(estadoInicial(ev.target.value, hoje))}>
              <option value="">empresa * ⌄</option>
              {empresas.map((x) => <option key={x.id} value={x.id}>{x.tradeName ?? x.name}</option>)}
            </select>
          )}
          <Link href={voltar} className="cc-volta">← voltar</Link>
        </div>

        {atalhos.length > 0 && (
          <div className="cc-card" data-testid="porta-atalhos">
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <span className="cc-bl">DO COSTUME · 1 CLIQUE PREENCHE</span>
              <Info t="Os favorecidos que tu mais lança. O clique preenche como sugestão marcada — nada é gravado até criar." />
              <span style={{ flex: 1 }} />
              <span className="cc-amo">1 clique · história real</span>
            </div>
            <div className="cc-atrow">
              {atalhos.map((a, i) => (
                <button key={a.chave} type="button" className="cc-at" data-atalho={a.chave} onClick={() => usarAtalho(a)}>
                  <span className="cc-av" style={{ background: rosto(i) }}>{a.rotulo.trim()[0]?.toUpperCase()}</span>
                  {a.rotulo} <small>· {a.tipo === 'categoria' ? `${a.vezes} na vida` : `${a.vezes}×`}</small>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="cc-card">
          {nota && notaUrl ? (
            <div className="cc-lado" data-testid="porta-lado-a-lado">
              <div>
                {zonaDaNota}
                <div className="cc-painel-nota" data-testid="porta-painel-nota">
                  {nota.type === 'application/pdf' ? <iframe src={notaUrl} title="nota" /> : <img src={notaUrl} alt="nota" />}
                </div>
              </div>
              <div>{campos}</div>
            </div>
          ) : (
            <>
              {zonaDaNota}
              {campos}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
