// ⭐⭐⭐ R178 ① + R187 — A FILA SE SEPARA SOZINHA (lei docs/recebimentos-referencia-v3.html)
//
// A nota DECLARA o que é, e a fila obedece. Os 4 detectores leem SÓ campos declarados da
// própria nota (tpNF · CFOP dos itens · refNFe do XML) — nunca texto livre, nunca nome.
//
// ⛔ VALOR IGUAL NUNCA É PROVA (regra do dono): par só é PROVADO quando o XML de um dos lados
// referencia a chave do outro (refNFe). Mesmo fornecedor + mesmo valor = par PROVÁVEL, que a
// tela junta e PERGUNTA — gente confirma. Nada aqui arquiva, estorna ou decide.
//
// ⛔ R187 ③: remessa/brinde (CFOP 5949/5910) NÃO sai da fila — o dono confere essas notas.
// Ganha só o selo; o trilho dela continua COMPRA.
//
// PURO: sem banco, sem relógio. Quem chama monta as notas (`NotaParaNatureza`).

/** CFOPs de DEVOLUÇÃO (tabela CFOP do Convênio s/nº de 1970, grupos x.2xx/x.41x/x.5xx/x.55x/x.66x/x.91x).
 *  Primeiro dígito 1/2/3 = entrada, 5/6/7 = saída — a nota que chega pode ser de qualquer lado. */
const FINAIS_DE_DEVOLUCAO = new Set([
  '201', '202', '203', '204', '208', '209', // devolução de venda / de compra (comercial, industrial, transferência)
  '410', '411', // devolução com substituição tributária
  '503', '504', // devolução de remessa com fim específico de exportação
  '553', '556', // devolução de ativo imobilizado / de material de uso e consumo
  '660', '661', '662', // devolução de combustível/lubrificante
  '918', '919', // devolução de mercadoria remetida em consignação
])
export function ehCfopDeDevolucao(cfop: string | null | undefined): boolean {
  if (!cfop || !/^[123567]\d{3}$/.test(cfop)) return false
  return FINAIS_DE_DEVOLUCAO.has(cfop.slice(1))
}

/** Remessa / brinde / bonificação (R187 ③ — só selo, não sai da fila). */
const CFOP_REMESSA = new Set(['5949', '6949', '5910', '6910'])
export function ehCfopDeRemessa(cfop: string | null | undefined): boolean {
  return !!cfop && CFOP_REMESSA.has(cfop)
}

/** Todas as chaves referenciadas pelo XML (`<refNFe>`), na ordem em que aparecem. */
export function chavesReferenciadas(docXml: string | null | undefined): string[] {
  if (!docXml) return []
  const out: string[] = []
  for (const m of docXml.matchAll(/<refNFe>\s*(\d{44})\s*<\/refNFe>/g)) if (!out.includes(m[1])) out.push(m[1])
  return out
}

export interface NotaParaNatureza {
  id: string
  chave: string
  emitCnpj: string | null
  vNF: number | null
  /** '0' entrada · '1' saída — como o EMITENTE declarou */
  tpNF: string | null
  /** CFOPs dos itens (distintos ou não — tanto faz) */
  cfops: string[]
  /** as chaves do `<refNFe>` (use `chavesReferenciadas(docXml)`) */
  refs: string[]
  /** status da nota no sistema (AGUARDANDO_MERCADORIA · CONFIRMADA · ARQUIVADA · HISTORICA) */
  status: string
  dataEmissao?: Date | null
}

export type Selo =
  | { tipo: 'TPNF_ENTRADA' }
  | { tipo: 'CFOP_DEVOLUCAO'; cfop: string }
  | { tipo: 'REMESSA'; cfop: string }
  | { tipo: 'PAR'; prova: 'PROVADO' | 'PROVAVEL'; outraId: string; outraChave: string; outraStatus: string; outraTpNF: string | null; ladoDevolucao: 'ESTA' | 'OUTRA'; outraEmissao: string | null }

export type Trilho = 'COMPRA' | 'NAO_E_COMPRA'

export interface Natureza {
  trilho: Trilho
  selos: Selo[]
  /** o par (se houver) — atalho do selo PAR */
  par: Extract<Selo, { tipo: 'PAR' }> | null
  /** ⭐ R191 ③ — o par que o DONO disse que não é (gravado): a outra nota, pra o ⋯ oferecer o desfazer */
  parNegado: { outraId: string } | null
}

/** ⭐ R191 ③ — a chave de um "não é par" (a ordem das duas notas não importa). */
export function chaveDoNaoEPar(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

/** É o lado "devolução" de um par? tpNF=0 (o emitente registrou ENTRADA) ou CFOP de devolução. */
export function ehLadoDevolucao(n: Pick<NotaParaNatureza, 'tpNF' | 'cfops'>): boolean {
  return n.tpNF === '0' || n.cfops.some(ehCfopDeDevolucao)
}

const CENTAVO = 0.005
const mesmoValor = (a: number | null, b: number | null) => a != null && b != null && a > 0 && Math.abs(a - b) < CENTAVO

/**
 * Acha o par de `nota` entre `universo` (todas as notas da empresa que interessam).
 *
 * PROVADO: o refNFe de um lado é a chave do outro (e um dos lados é devolução).
 * PROVÁVEL: nenhum refNFe liga, mas mesmo CNPJ emitente + mesmo valor ao centavo + exatamente
 *           um dos lados é devolução (venda × devolução). Duas COMPRAS iguais nunca viram par.
 * Mais de um candidato provável → nenhum (ambíguo não é par; a tela não adivinha).
 */
export function acharPar(nota: NotaParaNatureza, universo: NotaParaNatureza[], naoEPar: ReadonlySet<string> = new Set()): Extract<Selo, { tipo: 'PAR' }> | null {
  const estaDev = ehLadoDevolucao(nota)
  // ⭐ R191 ③ — o "não é par" do dono vale pra sempre (até ele desfazer): a outra nota some do universo do par
  const outras = universo.filter((o) => o.id !== nota.id && !naoEPar.has(chaveDoNaoEPar(nota.id, o.id)))
  const emissao = (o: NotaParaNatureza) => (o.dataEmissao ? o.dataEmissao.toISOString() : null)

  // 1) PROVADO — pelo refNFe, em qualquer direção
  for (const o of outras) {
    const liga = nota.refs.includes(o.chave) || o.refs.includes(nota.chave)
    if (!liga) continue
    const outraDev = ehLadoDevolucao(o)
    if (!estaDev && !outraDev) continue // refNFe entre duas compras (ex.: complementar) não é devolução
    return {
      tipo: 'PAR', prova: 'PROVADO', outraId: o.id, outraChave: o.chave, outraStatus: o.status, outraTpNF: o.tpNF,
      ladoDevolucao: estaDev ? 'ESTA' : 'OUTRA', outraEmissao: emissao(o),
    }
  }

  // 2) PROVÁVEL — mesmo fornecedor + mesmo valor, exatamente um lado devolução
  if (!nota.emitCnpj) return null
  const candidatas = outras.filter((o) =>
    o.emitCnpj === nota.emitCnpj && mesmoValor(o.vNF, nota.vNF) && ehLadoDevolucao(o) !== estaDev
    // um refNFe que aponta pra OUTRA nota desmente o provável
    && !(estaDev && nota.refs.length > 0) && !(!estaDev && o.refs.length > 0))
  if (candidatas.length !== 1) return null
  const o = candidatas[0]
  return {
    tipo: 'PAR', prova: 'PROVAVEL', outraId: o.id, outraChave: o.chave, outraStatus: o.status, outraTpNF: o.tpNF,
    ladoDevolucao: estaDev ? 'ESTA' : 'OUTRA', outraEmissao: emissao(o),
  }
}

/** Os selos e o trilho de UMA nota. */
export function naturezaDaNota(nota: NotaParaNatureza, universo: NotaParaNatureza[], naoEPar: ReadonlySet<string> = new Set()): Natureza {
  const selos: Selo[] = []
  if (nota.tpNF === '0') selos.push({ tipo: 'TPNF_ENTRADA' })
  const cfopDev = nota.cfops.find(ehCfopDeDevolucao)
  if (cfopDev) selos.push({ tipo: 'CFOP_DEVOLUCAO', cfop: cfopDev })
  const par = acharPar(nota, universo, naoEPar)
  if (par) selos.push(par)
  // o par que o dono negou: o que SERIA par sem a negação (só pra o ⋯ oferecer o desfazer)
  const negado = naoEPar.size ? acharPar(nota, universo) : null
  const parNegado = negado && naoEPar.has(chaveDoNaoEPar(nota.id, negado.outraId)) ? { outraId: negado.outraId } : null
  const remessa = nota.cfops.find(ehCfopDeRemessa)
  if (remessa) selos.push({ tipo: 'REMESSA', cfop: remessa })

  // R178 ①: devolução e par saem do trilho de compra · R187 ③: remessa SÓ ganha selo
  const naoECompra = nota.tpNF === '0' || !!cfopDev || !!par
  return { trilho: naoECompra ? 'NAO_E_COMPRA' : 'COMPRA', selos, par, parNegado }
}

/**
 * R187 ② — o que a tela OFERECE pro par. Nunca age: devolve o GESTO possível.
 *  - a outra nota ainda está na fila → ARQUIVAR_PAR (clique humano; provável exige confirmar que é par)
 *  - a compra original já foi RECEBIDA → PROPOR_ESTORNO (o dono decide; nada arquiva calado)
 *  - a outra já está arquivada/histórica → nenhum gesto (só o selo)
 */
export type GestoDoPar = 'ARQUIVAR_PAR' | 'PROPOR_ESTORNO' | 'NENHUM'
export function gestoDoPar(par: Extract<Selo, { tipo: 'PAR' }>): GestoDoPar {
  if (par.outraStatus === 'AGUARDANDO_MERCADORIA') return 'ARQUIVAR_PAR'
  if (par.outraStatus === 'CONFIRMADA' && par.ladoDevolucao === 'ESTA') return 'PROPOR_ESTORNO'
  return 'NENHUM'
}
