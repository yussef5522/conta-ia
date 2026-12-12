/**
 * ⭐ R161 — as peças PURAS da porta rápida (tela + teste usam as MESMAS):
 *   ⑫ `vencimentoPeloPrazo` — data da nota + prazo → vencimento (editável depois);
 *   ⑧ `limparParaOutra`     — "criar e lançar outra": limpa tudo e MANTÉM só a empresa;
 *   ⑦ `faltasDoServidor`    — os campos do Zod/da porta viram chips "faltou: <campo>" (nunca "Dados inválidos" seco);
 *      `montarCorpo`         — o corpo do POST /api/contas-a-pagar (um dono só).
 */

import { vencimentoDoModo } from './porta-rapida-puro'

export const PRAZOS = [0, 7, 14, 21, 28, 30] as const
export type Prazo = (typeof PRAZOS)[number] | 'outra'

/** "2026-12-10" + 28 → "2027-01-07" (dia de negócio: aritmética em UTC ao meio-dia, sem fuso) */
export function vencimentoPeloPrazo(dataDaNota: string, dias: number): string {
  const t = new Date(`${dataDaNota}T12:00:00Z`)
  if (Number.isNaN(t.getTime())) return ''
  t.setUTCDate(t.getUTCDate() + dias)
  return t.toISOString().slice(0, 10)
}

export const rotuloDoPrazo = (p: Prazo) => (p === 'outra' ? 'outra data' : p === 0 ? 'à vista' : p === 28 || p === 30 ? `${p}dd` : String(p))

export type MeioDaPorta = 'boleto' | 'pix' | 'dinheiro' | 'cartao'
export interface LinhaDoForm { categoryId: string; descricao: string; valor: string }
export type ModoDoForm = 'unica' | 'rateio' | 'parcelada' | 'repete'

export interface EstadoDaPorta {
  empresaId: string
  descricao: string
  valor: string
  dataDaNota: string
  prazo: Prazo | null
  vencimento: string
  supplierId: string
  categoryId: string
  numeroNota: string
  meio: MeioDaPorta | null
  contaPrevistaId: string
  notes: string
  jaPaguei: boolean
  pagaEm: string
  contaDeSaidaId: string
  modo: ModoDoForm
  linhas: LinhaDoForm[]
  parcelas: string
}

export function estadoInicial(empresaId: string, hoje: string): EstadoDaPorta {
  return {
    empresaId, descricao: '', valor: '', dataDaNota: hoje, prazo: null, vencimento: '', supplierId: '', categoryId: '',
    numeroNota: '', meio: null, contaPrevistaId: '', notes: '', jaPaguei: false, pagaEm: hoje, contaDeSaidaId: '',
    modo: 'unica', linhas: [{ categoryId: '', descricao: '', valor: '' }, { categoryId: '', descricao: '', valor: '' }], parcelas: '2',
  }
}

/** ⑧ "criar e lançar outra": tudo limpo, SÓ a empresa fica */
export function limparParaOutra(e: EstadoDaPorta, hoje: string): EstadoDaPorta {
  return estadoInicial(e.empresaId, hoje)
}

/** "1.234,56" · "1234,56" · "1234.56" → 1234.56 (null quando não é número) */
export function lerValor(s: string): number | null {
  const t = s.trim().replace(/^r\$\s*/i, '')
  if (!t) return null
  const n = t.includes(',') ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null
}

export const NOMES_DOS_CAMPOS: Record<string, string> = {
  companyId: 'empresa', description: 'descrição', amount: 'valor', dueDate: 'vencimento',
  supplierId: 'fornecedor', categoryId: 'categoria', categoriaOuFornecedor: 'categoria OU fornecedor',
  contaPrevistaId: 'conta de saída prevista', bankAccountId: 'conta de saída', jaPaguei: 'já paguei',
  numeroNota: 'nº da nota', notes: 'observações', linhas: 'linhas do rateio', parcelas: 'parcelas', modo: 'modo',
  meioPlanejado: 'como vamos pagar', anexo: 'nota', repete: 'repete todo mês',
}

/** ⑦ o que FALTA antes de ir ao servidor (a mesma régua do servidor, para a tela não pagar pedágio) */
export function faltasLocais(e: EstadoDaPorta, o: { regraPreencheCategoria?: boolean } = {}): string[] {
  const f: string[] = []
  if (!e.empresaId) f.push('empresa')
  if (!e.descricao.trim()) f.push('descrição')
  if (!(Number(lerValor(e.valor)) > 0)) f.push('valor')
  // ⭐ R182 — com "já paguei" o vencimento não é exigido (vazio vira a PAGA EM em `montarCorpo`)
  if (!e.jaPaguei && !vencimentoDoModo(e.vencimento, e.pagaEm, e.jaPaguei)) f.push('vencimento')
  // ⭐⭐ R177 (lei `docs/mesa-emenda-referencia-v4.html`) — a categoria NASCE NA ORIGEM: a escolhida, ou a da REGRA do
  // fornecedor (o servidor preenche com rastro). ⛔ "categoria OU fornecedor" (R161 ④) morreu: fornecedor sem regra não basta.
  const temCategoria = e.modo === 'rateio' ? e.linhas.every((l) => !!l.categoryId) : (!!e.categoryId || !!o.regraPreencheCategoria)
  if (!temCategoria) f.push('categoria')
  if (e.jaPaguei && !e.contaDeSaidaId) f.push('conta de saída')
  if (e.jaPaguei && !e.pagaEm) f.push('paga em')
  return f
}

/** ⑦ os campos que o servidor devolveu → chips com NOME (nunca "Dados inválidos" seco) */
export function faltasDoServidor(campos: Record<string, string> | null | undefined, erro?: string | null): string[] {
  const nomes = Object.keys(campos ?? {}).map((k) => NOMES_DOS_CAMPOS[k] ?? k)
  if (nomes.length) return [...new Set(nomes)]
  return erro ? [erro] : []
}

export function montarCorpo(e: EstadoDaPorta) {
  const amount = lerValor(e.valor) ?? 0
  const modo =
    e.modo === 'rateio' ? { tipo: 'rateio' as const, linhas: e.linhas.map((l) => ({ categoryId: l.categoryId, descricao: l.descricao.trim() || null, valor: lerValor(l.valor) ?? 0 })) }
    : e.modo === 'parcelada' ? { tipo: 'parcelada' as const, n: Number(e.parcelas) }
    : e.modo === 'repete' ? { tipo: 'repete' as const }
    : { tipo: 'unica' as const }
  return {
    companyId: e.empresaId,
    description: e.descricao.trim(),
    amount,
    dueDate: vencimentoDoModo(e.vencimento, e.pagaEm, e.jaPaguei) ?? '',
    supplierId: e.supplierId || null,
    categoryId: e.modo === 'rateio' ? null : e.categoryId || null,
    meioPlanejado: e.meio,
    contaPrevistaId: e.jaPaguei ? null : e.contaPrevistaId || null,
    numeroNota: e.numeroNota.trim() || null,
    notes: e.notes.trim() || null,
    jaPaguei: e.jaPaguei ? { paymentDate: e.pagaEm, bankAccountId: e.contaDeSaidaId } : null,
    modo,
  }
}
