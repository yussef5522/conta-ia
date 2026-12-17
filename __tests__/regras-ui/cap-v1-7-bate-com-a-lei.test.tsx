/**
 * ⭐⭐⭐ CONTAS A PAGAR v1.3 "A MESA VIVA" BATE COM A LEI — hoje a v1.4 (`docs/cap-referencia-v1-4.html`, aprovada 10/12 13:52:
 *   R153⑤ vencidas na régua · morte do TAMBÉM VENCE aqui (ponte pro fluxo) · PELE ④ os 3 de aberto grandes)
 *   e a v1.5 (aprovada 10/12 14:17: R159 O MEIO DA CONTA — seção 8)
 *   e HOJE a v1.7 (`docs/cap-referencia-v1-7.html`, aprovada 10/12 21:19: R160 a semana do CALENDÁRIO e os cards
 *   SOBERANOS + PELE ⑤ o card é só o número — seção 9).
 *
 * O guard ABRE a lei:
 *   1. título exato + md5 + o script da lei passa os 17 pinos dela em node;
 *   2. os números de OURO da lei (o dossiê) rodam nos MOTORES da lib (radar 14d, semanas, fornecedores, tríade);
 *   3. a pele por VALOR: cada token `--cap-*` claro está no <style> da lei (os fora-da-lei são nomeados e são os do fluxo);
 *   4. R158 — o movimento: o bloco CSS é o da lei, UM infinite (o HOJE), reduced-motion respeitado; o count-up é o da lei;
 *   5. R152 — as 6 famílias de palavra-no-lugar-de-número = 0 nas telas (sem comentário); zero renderiza número;
 *   6. a ORDEM da emenda v1.2 e os 36 MANTIDOS do R95, um a um, no USO (sem comentário).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import vm from 'node:vm'
import { renderToStaticMarkup } from 'react-dom/server'
import { montarRadar, DIAS_DO_RADAR_DAS_CONTAS } from '@/lib/contas-pagar/radar'
import { DIAS_DO_RADAR } from '@/lib/fluxo-caixa/radar-de-tudo'
import { montarQuandoVence, semanasCivisDoMes, semanaCivilDe } from '@/lib/contas-pagar/quando-vence'
import { baseSoberanaDosCards, buildPayableListWhere, listPayableSchema } from '@/lib/contas-pagar/list-filters'
import { rotuloDoCard } from '@/lib/contas-pagar/rotulo-do-tempo'
import { montarPorFornecedor } from '@/lib/contas-pagar/por-fornecedor'
import { textoDaTriade, comoFoiPaga, placarDoGrupo } from '@/lib/contas-pagar/lista-da-lei'
import { ROTULO_RECORTE } from '@/lib/contas-pagar/rotulos'
import { MeioNaLinha, ChipDoMeio, EscolhaDoMeio } from '@/components/contas-pagar/lei/MeioDaConta'
import { LinhaDaLeiView, type ListaDaLeiProps } from '@/components/contas-pagar/lei/ListaDaLei'
import { FiltroDaMesa } from '@/components/contas-pagar/lei/FiltroDaMesa'
import { montarComoVamosPagar, meioDaLinha, MEIOS } from '@/lib/contas-pagar/meio'
import { meioDoTexto, colunaDoMeio } from '@/lib/contas-pagar/meio-do-arquivo'
import { Conta } from '@/components/contas-pagar/lei/MesaViva'
// ⭐ v2 (16/12, lei docs/cap-referencia-v2.html): as peças da mesa viva mudaram de casa — os FATOS desta lei (os números
//   do OURO/V14/V16) seguem provados nelas; a forma é a da v2 (régua de 128 px, painel de 3 zonas, aba das vencidas).
import { CartoesDasContas } from '@/components/contas-pagar/v2/Topo'
import { PainelDasContas, alturaDaBarra } from '@/components/contas-pagar/v2/Painel'
import { PorFornecedor } from '@/components/contas-pagar/v2/Embaixo'

const RAIZ = join(__dirname, '..', '..')
const LEI_PATH = join(RAIZ, 'docs/cap-referencia-v1-7.html')
const LEI = readFileSync(LEI_PATH, 'utf8')
const SCRIPTS = [...LEI.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])
const PINOS = SCRIPTS[SCRIPTS.length - 1]
const COUNTUP = SCRIPTS[SCRIPTS.length - 2]
const LEI_COMPACTA = LEI.replace(/\s+/g, '')
const STYLE = LEI.slice(LEI.indexOf('<style>'), LEI.indexOf('</style>')).replace(/\s+/g, '')
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
const ler = (p: string) => semComentario(readFileSync(join(RAIZ, p), 'utf8'))
const GLOBALS = readFileSync(join(RAIZ, 'app/globals.css'), 'utf8')
const BLOCO_CAP = semComentario(GLOBALS.slice(GLOBALS.indexOf('--cap-* — CONTAS A PAGAR v1.3'), GLOBALS.indexOf('.cap-act:active { transform: scale(.96) }') + 60))
const ROOT_CAP = BLOCO_CAP.slice(BLOCO_CAP.indexOf(':root {'), BLOCO_CAP.indexOf('.dark {'))
const DARK_CAP = BLOCO_CAP.slice(BLOCO_CAP.indexOf('.dark {'), BLOCO_CAP.indexOf('@media'))
const MOVIMENTO = BLOCO_CAP.slice(BLOCO_CAP.indexOf('@media (prefers-reduced-motion: no-preference)'))
const tokens = (bloco: string) => Object.fromEntries([...bloco.matchAll(/(--cap-[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
const r2 = (n: number) => Math.round(n * 100) / 100
const NADA = () => {}
type Med = Record<'VENCIDA' | 'VENCE_HOJE' | 'A_PAGAR', { contagem: number; total: number; rotulo: string }>
type Pg = { total: number; contagem: number; triade: { conciliadas: number; noCaixa: number; aguardando: number } }
const cartoes = (m: Med, total: number, p: Pg) => renderToStaticMarkup(<CartoesDasContas medidas={m} totalEmAberto={total} onEscolherEscopo={NADA} onVerVencidas={NADA} diaDeHoje="QUA 09"
  pagas={{ rotulo: 'PAGAS · DEZ', total: p.total, contagem: p.contagem, triade: p.triade, ativo: false, onEscolher: NADA }} />)
const painel = (o: { radar?: ReturnType<typeof montarRadar>; q?: ReturnType<typeof montarQuandoVence>; meios?: ReturnType<typeof montarComoVamosPagar> }) => renderToStaticMarkup(
  <PainelDasContas radar={o.radar ?? null} quandoVence={o.q ?? null} meios={o.meios ?? null} diaAtivo={null} semanaAtiva={null} meioAtivo={null}
    onDia={NADA} onVencidas={NADA} onAlem={NADA} onSemana={NADA} onMeio={NADA} onDefinirMeio={NADA} />)
const fatiaCard = (h: string, de: string, ate: string) => h.slice(h.indexOf(`data-testid="${de}"`), ate ? h.indexOf(`data-testid="${ate}"`) : undefined)

function ctxDaLei() {
  const saida: string[] = []
  const ctx: Record<string, unknown> = { console: { log: (x: string) => saida.push(String(x)) } }
  vm.createContext(ctx)
  vm.runInContext(PINOS, ctx)
  return { saida, get: <T,>(n: string) => vm.runInContext(n, ctx) as T }
}
const LEI_CTX = ctxDaLei()
type Ouro = {
  hoje: { abatedouro: number; manutencao: number; total: number; n: number }
  abertas: { n: number; total: number }; aVencer: { n: number; total: number }
  pagas: { n: number; total: number; conciliadas: { n: number; total: number }; caixa: { n: number; total: number }; aguardando: { n: number } }
  radar: { dias: Array<{ d: string; n: number; v: number }>; semana: { n: number; v: number }; alem: { n: number; v: number } }
  top: Array<{ f: string; pago: number; aberto: number; total: number }>
  semCategoria: { n: number; total: number; maior: number }
}
const OURO = LEI_CTX.get<Ouro>('OURO')

/** as abertas do dossiê, dia a dia (09–15/12) + o além (55 · 116.697,92) num dia da 4ª semana (depois dos 14 do radar) */
function abertasDoDossie(): Array<{ dueDate: Date | null; amount: number; categoryId: string | null }> {
  const out: Array<{ dueDate: Date | null; amount: number; categoryId: string | null }> = []
  const poe = (iso: string, n: number, v: number) => { for (let k = 0; k < n; k++) out.push({ dueDate: new Date(`${iso}T00:00:00Z`), amount: k === 0 ? r2(v - (n - 1)) : 1, categoryId: 'c' }) }
  OURO.radar.dias.forEach((d, i) => poe(`2026-12-${String(9 + i).padStart(2, '0')}`, d.n, d.v))
  poe('2026-12-28', OURO.radar.alem.n, OURO.radar.alem.v)
  return out
}

describe('1 · a lei é a aprovada e roda', () => {
  it('título EXATO + md5 + "PINOS OK — 21/21"', () => {
    expect(LEI).toContain('<title>CONTAS A PAGAR (a mesa viva) — referência v1.7 APROVADA</title>')
    expect(createHash('md5').update(readFileSync(LEI_PATH)).digest('hex')).toBe('74c6060f63a559bd642b4daed18b1b12')
    expect(LEI_CTX.saida[LEI_CTX.saida.length - 1]).toBe('PINOS OK — 21/21')
  })
})

describe('2 · o OURO da lei roda nos MOTORES da lib', () => {
  it('R153 — radar de 14 dias (o MESMO número do fluxo): hoje 2 · 1.202,98; esta semana CIVIL seg 07–dom 13 (R160) = os dias 09→13 do dossiê; Σ = 90 · 163.317,55', () => {
    expect(DIAS_DO_RADAR_DAS_CONTAS).toBe(14)
    expect(DIAS_DO_RADAR).toBe(DIAS_DO_RADAR_DAS_CONTAS)
    const r = montarRadar(abertasDoDossie(), '2026-12-09')
    expect(r.dias).toHaveLength(14)
    expect([r.dias[0].n, r.dias[0].v]).toEqual([OURO.hoje.n, OURO.hoje.total])
    const civil = OURO.radar.dias.slice(0, 5) // qua 09 → dom 13 (seg 07 e ter 08 não têm conta no dossiê)
    expect(r.semana).toEqual({ de: '2026-12-07', ate: '2026-12-13', n: civil.reduce((t, d) => t + d.n, 0), v: r2(civil.reduce((t, d) => t + d.v, 0)) })
    expect(r.semana).toMatchObject({ n: 18, v: 25902.53 })
    expect(r.total).toEqual({ n: OURO.abertas.n, v: OURO.abertas.total })
    expect(r.vencido).toMatchObject({ n: 0, v: 0, desde: null, maiores: [] })
  })

  it('R154 + R160① — QUANDO VENCE nas semanas CIVIS: ter 01–dom 06 = R$ 0,00 · 0 ✓; seg 07–dom 13 = 18 · 25.902,53 (HOJE); Σ das caixas = 163.317,55 · 90 AO CENTAVO', () => {
    const q = montarQuandoVence(abertasDoDossie(), '2026-12-09')
    const s = Object.fromEntries(q.caixas.map((c) => [c.id, c]))
    expect([s.S1.n, s.S1.v, s.S1.passada, s.S1.rotulo]).toEqual([0, 0, true, 'TER 01 – DOM 06'])
    expect([s.S2.n, s.S2.v, s.S2.temHoje, s.S2.rotulo]).toEqual([18, 25902.53, true, 'SEG 07 – DOM 13'])
    expect(q.caixas.map((c) => c.id)).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'PROXIMOS'])
    expect(q.caixas.find((c) => c.id === 'PROXIMOS')?.rotulo).toBe('JANEIRO →')
    expect(q.total).toEqual({ n: OURO.abertas.n, v: OURO.abertas.total })
    expect(r2(q.caixas.reduce((t, c) => t + c.v, 0))).toBe(OURO.abertas.total)
  })

  it('R154② / P7 — POR FORNECEDOR: pago + a pagar = total nos 8; "fgts" sem dono', () => {
    const linhas = OURO.top.flatMap((f) => {
      const sem = f.f === 'fgts'
      const base = { description: f.f, supplierId: sem ? null : `s-${f.f}`, employeeId: null, supplier: sem ? null : { razaoSocial: f.f, nomeFantasia: null }, employee: null }
      return [
        ...(f.pago ? [{ ...base, amount: f.pago, paymentDate: new Date('2026-12-05T00:00:00Z') }] : []),
        ...(f.aberto ? [{ ...base, amount: f.aberto, paymentDate: null }] : []),
      ]
    })
    const m = montarPorFornecedor(linhas)
    expect(m).toHaveLength(8)
    for (const l of m) expect(r2(l.pago + l.aPagar), l.nome).toBe(l.total)
    expect(m.map((l) => l.total)).toEqual([...OURO.top.map((f) => f.total)].sort((a, b) => b - a))
    expect(m.find((l) => l.nome === 'fgts')).toMatchObject({ semDono: true, total: 10156.55 })
  })

  it('R156 — a tríade com os números do dossiê: "142 · banco 118 ✓ · caixa 24 ✓ · aguard. 0"; o caixa NUNCA é ⚠', () => {
    const t = { conciliadas: OURO.pagas.conciliadas.n, noCaixa: OURO.pagas.caixa.n, aguardando: OURO.pagas.aguardando.n }
    expect(`${OURO.pagas.n} · ${textoDaTriade(t, true)}`).toBe('142 · banco 118 ✓ · caixa 24 ✓ · aguard. 0')
    expect(textoDaTriade(t)).not.toContain('⚠')
    expect(textoDaTriade({ ...t, aguardando: 3 })).toContain('aguardando extrato 3 ⚠')
    expect(placarDoGrupo('PAGA', new Date('2026-12-09T15:00:00Z'), { mes: '2026-12', triade: t }).sub).toBe('banco 118 ✓ · caixa 24 ✓ · aguardando extrato 0')
    // a régua da LINHA é a mesma dos recortes: vínculo → conciliada; CASH → caixa; o resto → aguardando
    expect(comoFoiPaga({ reconciledWithId: 'x', bankAccount: { accountType: 'CASH' } })).toBe('CONCILIADA')
    expect(comoFoiPaga({ reconciledWithId: null, bankAccount: { accountType: 'CASH' } })).toBe('NO_CAIXA')
    expect(comoFoiPaga({ reconciledWithId: null, bankAccount: { accountType: 'CHECKING' } })).toBe('AGUARDANDO')
    expect(comoFoiPaga({ reconciledWithId: null, bankAccount: null })).toBe('AGUARDANDO')
    const esc = ler('lib/contas-pagar/escopo.ts')
    expect(esc).toContain("const DO_CAIXA = { bankAccount: { is: { accountType: 'CASH' } } }")
    expect(ROTULO_RECORTE.PAGA_NO_CAIXA).toBe('Só no caixa')
  })
})

describe('3 · a pele POR VALOR (a lei é a fonte)', () => {
  /**
   * ⚠️ FORA DA LEI, declarados: o fio da linha vencida e a listra (sintaxe longa) são os do fluxo v1.1.
   * ⭐ v1.4 — o card rose (`.k.rosv`), os chips `.kmini` e o painel das vencidas AGORA estão na lei, por valor.
   */
  const FORA_DA_LEI: Record<string, string> = { '--cap-fio-v': '--flx-fio', '--cap-venc-listra': '--flx-venc-listra' }
  const SEM_PAR = ['--cap-zebra-v', '--cap-valor-v', '--cap-gh-v']
  /**
   * ⚠️ v1.7 — o retrato da lei é o print de 10/12 21:07, com 0 VENCIDAS: o painel rose das vencidas não está no
   * markup dela. Os valores são os da lei v1.4/v1.5 (git), presos aqui POR VALOR pra não derivarem.
   */
  const DO_RETRATO_COM_VENCIDA: Record<string, string> = { '--cap-dia-venc': 'linear-gradient(135deg,#FFF7F9,#FDEFF4)', '--cap-dia-venc-borda': 'rgba(190,18,60,.35)' }
  it('cada token --cap-* claro está no <style> da lei, por VALOR', () => {
    const t = tokens(ROOT_CAP)
    expect(Object.keys(t).length).toBeGreaterThan(60)
    for (const [k, v] of Object.entries(t)) {
      if (k in FORA_DA_LEI || SEM_PAR.includes(k)) continue
      if (k in DO_RETRATO_COM_VENCIDA) { expect(v.replace(/\s+/g, ''), k).toBe(DO_RETRATO_COM_VENCIDA[k]); continue }
      // a lei é o ARQUIVO inteiro: o <style> e os estilos inline do gabarito (o painel rose das vencidas mora no markup)
      expect(LEI_COMPACTA, `${k}: ${v}`).toContain(v.replace(/\s+/g, ''))
    }
  })
  it('os fora-da-lei são os valores do FLUXO v1.1 (mesmo produto, mesma cara) — e os sem par são os da família --cap-ros', () => {
    const t = tokens(ROOT_CAP)
    for (const [k, flx] of Object.entries(FORA_DA_LEI)) {
      const m = GLOBALS.match(new RegExp(`${flx}:\\s*([^;]+);`))
      expect(m?.[1].trim(), `${k} ≡ ${flx}`).toBe(t[k])
    }
    expect(t['--cap-valor-v']).toBe(t['--cap-ros'])
    expect(t['--cap-gh-v']).toBe('#FCE9EE')
    expect(STYLE).toContain('--rosbg:#FCE9EE')
  })
  it('o band é o --band-* do fluxo e o wash é o body da lei; o escuro redefine os MESMOS tokens', () => {
    expect(STYLE).toContain('--band-a:#14182B;--band-b:#1F2650;--band-c:#392F6B')
    expect(STYLE.replace(/\s+/g, '')).toContain(tokens(ROOT_CAP)['--cap-sky'].replace(/\s+/g, ''))
    expect(Object.keys(tokens(DARK_CAP)).sort()).toEqual(Object.keys(tokens(ROOT_CAP)).sort())
  })
  it('⛔ zero hex cravado nas peças da mesa viva (a cor é token)', () => {
    for (const f of ['components/contas-pagar/lei/MesaViva.tsx', 'components/contas-pagar/lei/MeioDaConta.tsx']) expect(ler(f), f).not.toMatch(/#[0-9A-Fa-f]{3,8}\b/)
  })
})

describe('4 · R158 — o movimento é o da lei', () => {
  it('só roda com movimento aceito; UM infinite (a pílula HOJE); só transform/opacity/filter (+ o anel do pulso, como na lei)', () => {
    expect(BLOCO_CAP).toContain('@media (prefers-reduced-motion: no-preference)')
    expect((MOVIMENTO.match(/infinite/g) ?? []).length).toBe(1)
    expect(MOVIMENTO).toMatch(/\.cap-hoje \{ animation: cap-pulsa 2s ease-in-out infinite \}/)
    const frames = [...MOVIMENTO.matchAll(/@keyframes [a-z-]+ \{([^{}]*\{[^{}]*\}[^{}]*)\}/g)].map((m) => m[1])
    expect(frames.length).toBe(4)
    for (const f of frames) expect(f, f).toMatch(/^\s*(to|from|50%) \{ (opacity: 1; transform: none|transform: scale[XY]\(0\)|box-shadow: 0 0 0 5px var\(--cap-pulsa\)) \}\s*$/)
    // as mesmas curvas e tempos do gabarito (rise .5s · grow .65s · growx .6s .45s · hover .18s)
    expect(STYLE).toContain('animation:rise.5scubic-bezier(.2,.7,.3,1)forwards')
    expect(MOVIMENTO).toContain('animation: cap-sobe .5s cubic-bezier(.2,.7,.3,1) forwards')
    expect(MOVIMENTO).toContain('animation: cap-cresce .65s cubic-bezier(.2,.7,.3,1) backwards')
    expect(MOVIMENTO).toContain('animation: cap-crescex .6s .45s cubic-bezier(.2,.7,.3,1) backwards')
    expect(MOVIMENTO).toContain('transform: translateY(-2px)')
    // a cascata: 50–80ms entre irmãs
    const delays = [...MOVIMENTO.matchAll(/\.cap-cascata > :nth-child\((\d+)\) \{ animation-delay: \.(\d+)s \}/g)].map((m) => Number(`0.${m[2]}`))
    for (let i = 1; i < delays.length; i++) expect(Math.round((delays[i] - delays[i - 1]) * 1000)).toBeGreaterThanOrEqual(50)
    for (let i = 1; i < delays.length; i++) expect(Math.round((delays[i] - delays[i - 1]) * 1000)).toBeLessThanOrEqual(80)
    // ⛔ proibidos por lei: partícula, flash, re-animar no scroll
    expect(MOVIMENTO).not.toMatch(/IntersectionObserver|particle|flash/i)
  })
  it('② o count-up é o do <script> da lei (700 + i·25 ms, 1−(1−p)³, reduced-motion → o número no destino) — e o servidor desenha o FATO', () => {
    expect(COUNTUP).toContain('var dur=700+i*25')
    expect(COUNTUP).toContain('e=1-Math.pow(1-p,3)')
    const mv = ler('components/contas-pagar/lei/MesaViva.tsx')
    expect(mv).toContain('const dur = 700 + i * 25')
    expect(mv).toContain('const e = 1 - Math.pow(1 - p, 3)')
    expect(mv).toContain("matchMedia('(prefers-reduced-motion: reduce)').matches")
    expect(renderToStaticMarkup(<Conta v={153812.34} />)).toContain('R$ 153.812,34')
    expect(renderToStaticMarkup(<Conta v={0} />)).toContain('R$ 0,00')
  })
})

describe('5 · R152 — número onde cabe número', () => {
  const TELAS = ['components/contas-pagar/lei/MesaViva.tsx', 'components/contas-pagar/lei/MeioDaConta.tsx', 'components/contas-pagar/lei/ListaDaLei.tsx', 'components/contas-pagar/lei/FiltroDaMesa.tsx', 'components/contas-pagar/lei/PecasDaLei.tsx', 'app/(dashboard)/contas-a-pagar/page.tsx', 'components/contas-pagar/PayableEmptyState.tsx',
    'components/contas-pagar/v2/Topo.tsx', 'components/contas-pagar/v2/Painel.tsx', 'components/contas-pagar/v2/Varrer.tsx', 'components/contas-pagar/v2/Embaixo.tsx', 'components/contas-pagar/BulkActionsBar.tsx']
  /** v2 (R196 ③): "—" é a CÉLULA sem dado (categoria, conta de saída, data) — proibido só onde mora número (topo, painel, barra) */
  const CELULA_SEM_DADO = new Set(['components/contas-pagar/lei/ListaDaLei.tsx', 'components/contas-pagar/v2/Varrer.tsx', 'components/contas-pagar/v2/Embaixo.tsx'])
  const BANIDAS: Array<[string, RegExp]> = [
    ["'nada'", /'nada'|>nada</], ["'—' no topo da barra", /'—'/], ["'…' nos totais", /'…'/],
    ['nenhuma conta aqui neste filtro', /nenhuma conta aqui neste filtro/], ['nenhuma com esse nome/ainda', /nenhuma com esse nome|nenhuma ainda/],
    ['nada se repete por enquanto', /nada se repete/],
  ]
  it('as 6 famílias = 0 nas telas (sem comentário) — o "sem vínculo ⚠" morreu junto (R156②)', () => {
    for (const f of TELAS) {
      const s = ler(f)
      for (const [nome, re] of BANIDAS) { if (nome.startsWith("'—'") && CELULA_SEM_DADO.has(f)) continue; expect(s, `${f} · ${nome}`).not.toMatch(re) }
      expect(s, f).not.toMatch(/sem vínculo/)
    }
  })
  const medidas = (venc: number) => ({
    VENCIDA: { contagem: venc ? 3 : 0, total: venc, rotulo: 'VENCIDAS · até 08/12' },
    VENCE_HOJE: { contagem: OURO.hoje.n, total: OURO.hoje.total, rotulo: 'VENCE HOJE · qua 09/12' },
    A_PAGAR: { contagem: OURO.aVencer.n, total: OURO.aVencer.total, rotulo: 'A VENCER · a partir de 10/12' },
  })
  const pagas = { total: OURO.pagas.total, contagem: OURO.pagas.n, triade: { conciliadas: 118, noCaixa: 24, aguardando: 0 } }
  it('② VENCIDAS ZERADA é VITÓRIA: verde-calmo, "R$ 0,00" e "0 contas ✓" — nunca vermelho, nunca palavra', () => {
    const h = cartoes(medidas(0), OURO.abertas.total, pagas)
    const venc = fatiaCard(h, 'cartao-escopo-VENCIDA', 'cartao-escopo-VENCE_HOJE')
    expect(venc).toContain('data-tom="verde"')
    expect(venc).toContain('R$ 0,00')
    expect(venc).toContain('0 contas ✓')
    // v2 (R197 ③): a tríade mora no cartão PAGAS — "banco 118 · caixa 24 · aguard. 0" (o ✓ por item morreu com a pele)
    expect(h.replace(/<[^>]+>/g, '')).toContain('banco 118 · caixa 24 · aguard. 0')
    expect(h).toContain('R$ 162.114,57')
    // ③ a trava fica de pé — e na v2 ela acusa no HERÓI (R197 ②): só aparece quando NÃO fecha
    expect(h).not.toContain('data-soma-nao-fecha')
    expect(cartoes(medidas(0), 1, pagas)).toContain('data-soma-nao-fecha')
    // com vencida: rose (o tom muda, o número continua)
    expect(cartoes(medidas(500), OURO.abertas.total + 500, pagas)).toContain('data-tom="ros"')
  })
  it('zero no radar, nas semanas e nos fornecedores é número ("0" e "0,00"), e a empresa zerada diz "0 contas · R$ 0,00"', () => {
    // v2 (R197 ④): o radar e as semanas moram no PAINEL; zero é número em cima de cada dia
    // v2.1 (R197 ⑦, o gráfico limpo): a contagem SAIU de baixo da data e mora na dica — "· 0 contas · R$ 0,00"
    const r = painel({ radar: montarRadar([], '2026-12-09') })
    expect(r).not.toMatch(/—/)
    expect(r).not.toMatch(/class="q[ "]/)
    expect(r.match(/title="[^"]* · 0 contas · R\$ 0,00"/g)?.length).toBeGreaterThanOrEqual(14)
    expect(r.match(/class="v num">0</g)?.length).toBeGreaterThanOrEqual(14)
    const q = painel({ q: montarQuandoVence([], '2026-12-09') })
    expect(q.match(/class="c">0</g)?.length).toBe(montarQuandoVence([], '2026-12-09').caixas.length)
    expect(q).toContain('>0,00<')
    const f = renderToStaticMarkup(<PorFornecedor linhas={[]} mes="2026-12" onBuscar={NADA} />)
    expect(f).toContain('0 fornecedores'); expect(f).toContain('0,00')
    expect(ler('components/contas-pagar/PayableEmptyState.tsx')).toContain('0 contas · R$ 0,00')
  })
})

describe('R153 — o radar renderizado', () => {
  const r = montarRadar([...abertasDoDossie(), { dueDate: new Date('2026-12-01T00:00:00Z'), amount: 400, categoryId: null }], '2026-12-09')
  const html = painel({ radar: r })
  it('14 dias clicáveis com tooltip nome-do-dia · valor; HOJE marcado (o único que pulsa)', () => {
    expect(html.match(/data-dia-radar=/g)).toHaveLength(14)
    // v2.1 (R197 ⑦): a dica leva a contagem — "qua 09/12 · N contas · R$ X" (N do motor)
    const n09 = r.dias.find((d) => d.dia === '2026-12-09')!.n
    expect(n09).toBeGreaterThan(1)
    expect(html).toContain(`title="qua 09/12 · ${n09} contas · R$ 1.202,98"`)
    expect(html).toMatch(/class="dia hoje[^"]*"[^>]*data-dia-radar="2026-12-09"/)
    // v2 (R197 ④): "esta semana" deixou de ser legenda do radar — a semana civil mora na zona POR SEMANA (prova no P20)
    expect(r.semana).toMatchObject({ de: '2026-12-07', ate: '2026-12-13', n: 18, v: 25902.53 })
  })
  it('VENCIDAS listrada só quando há; ALÉM agregado com número, tracejado, no teto FORA da régua e o "soma de N dias"', () => {
    expect(html).toContain('data-coluna-vencidas')
    expect(painel({ radar: montarRadar(abertasDoDossie(), '2026-12-09') })).not.toContain('data-coluna-vencidas')
    // v2.1 (R197 ⑦): "de DD/MM em diante · N contas · R$ X"
    expect(html).toContain(`title="de ${r.alem.de.slice(8, 10)}/${r.alem.de.slice(5, 7)} em diante · ${r.alem.n} ${r.alem.n === 1 ? 'conta' : 'contas'} · R$ 116.697,92"`)
    expect(html).toMatch(/class="dia alem"/)
    // ⛔ R153⑤ — VENCIDAS na MESMA régua dos dias (v2: teto 128 px, piso 3): 400 ao lado do maior dia (13.879,05) =
    //   alturaDaBarra(400, 13879,05) = 4; o além (116 mil) NÃO puxa a régua e fica no teto do poço (100%)
    const hs = [...html.matchAll(/data-h="(\d+)"/g)].map((m) => Number(m[1]))
    expect(hs).toHaveLength(15) // vencidas + 14 dias (o além não leva altura de régua)
    expect(hs[0]).toBe(alturaDaBarra(400, 13879.05))
    expect(Math.max(...hs.slice(1))).toBe(128)
    expect(html).toMatch(/data-coluna-alem[^>]*>[\s\S]*?height:100\.00%/)
  })
})

describe('6 · a ORDEM da emenda v1.2 e os 36 MANTIDOS (R95), no USO', () => {
  const PAGINA = ler('app/(dashboard)/contas-a-pagar/page.tsx')
  const LISTA = ler('components/contas-pagar/lei/ListaDaLei.tsx')
  const MESA = ler('components/contas-pagar/lei/FiltroDaMesa.tsx')
  const BARRA = ler('components/contas-pagar/BulkActionsBar.tsx')
  const MV = ler('components/contas-pagar/v2/Topo.tsx') + ler('components/contas-pagar/v2/Painel.tsx')
  const TOPO = ler('components/contas-pagar/v2/Topo.tsx')
  it('v2 (R197 ①): topo → cartões → PAINEL (dia · semana · meio) → A MESA (filtros · varrer · lista) → por fornecedor | repete → ponte', () => {
    const ordem = ['<TopoDasContas', '<CartoesDasContas', '<PainelDasContas', '<FiltroDaMesa', '<VarrerNaMesa', '<ListaDaLei', '<PorFornecedor', '<OMesQueSeRepete', '<PonteDoFluxo']
    const pos = ordem.map((t) => PAGINA.indexOf(t))
    for (const [i, p] of pos.entries()) expect(p, ordem[i]).toBeGreaterThan(-1)
    expect([...pos].sort((a, b) => a - b)).toEqual(pos)
    // v2 (R196 ①): fundo claro da família, SEM band escuro (o --cap-sky e o --flx-band saem da mesa)
    expect(PAGINA).toContain('data-tela="contas-a-pagar"')
    expect(PAGINA).not.toContain("background: 'var(--flx-band)'")
    expect(PAGINA).not.toContain("background: 'var(--cap-sky)'")
    expect(PAGINA).toContain('/contas-pagar/aging?mes=') // R154③ + R203 ④ — a rota aging, com o mês do topo
    expect(PAGINA).not.toMatch(/className="[^"]*\bmax-w-\[(1[0-9]{3})px\]/) // S24
  })
  it('R95 — os 36 mantidos atravessam vivos, um a um', () => {
    const LEI_MANTIDOS = LEI_CTX.get<string[]>('MANTIDOS')
    const PROVA: Record<string, () => void> = {
      'contas removidas/lixeira': () => expect(TOPO).toContain('href="/contas-a-pagar/removidas"'),
      'exportar CSV': () => expect(TOPO).toMatch(/<ExportButton\b[^>]*selectedIds=/),
      'imprimir': () => expect(TOPO).toContain('window.print()'),
      'importar excel': () => expect(TOPO).toContain('/contas-pagar/import'),
      'nova avulsa': () => expect(TOPO).toContain('data-testid="nova-avulsa"'),
      'folha em lote': () => expect(PAGINA).toMatch(/<FolhaEmLote\b/),
      'recorrente': () => expect(TOPO).toContain('data-testid="nova-recorrente"'),
      // v2 (R197 ⑤): a faixa virou a PÍLULA-porta do varrer na barra da mesa
      'dar nome agora': () => expect(MESA).toContain('data-banner-sem-categoria'),
      'busca': () => expect(MESA).toContain('data-testid="filter-q"'),
      'período popover': () => expect(MESA).toContain('periodoDoAtalho(a)'),
      'status Pendentes/Pagas/Ignoradas/Todos': () => expect(MESA).toContain("PENDING: 'pendentes'"),
      'sub-status de pagas': () => expect(MESA).toContain("'PAGA', 'PAGA_CONCILIADA', 'PAGA_NO_CAIXA', 'PAGA_AGUARDANDO'"),
      'visões salvas': () => expect(PAGINA).toContain('visoes={savedViewsApi.views}'),
      'filtro custom': () => expect(PAGINA).toContain('onNovaVisao={() => setNewViewOpen(true)}'),
      'limpar filtros': () => expect(PAGINA).toMatch(/onLimpar=\{\(\) => \{ setCaixaAtiva\(null\); setDiaAtivo\(null\); clearFilters\(\) \}\}/),
      'grupos com recolher': () => expect(LISTA).toContain('data-recolher={g}'),
      'seleção por grupo /ids': () => expect(LISTA).toContain('/api/contas-a-pagar/ids'),
      'lotes de 100': () => expect(LISTA).toContain('abrir as outras'),
      'colunas ordenação ciclada': () => expect(LISTA).toMatch(/data-ordenar=\{h\.c/),
      '⌕ extrato': () => expect(LISTA).toContain('row-procurar-extrato-'),
      '✎ editar': () => expect(LISTA).toContain('data-testid="row-action-edit"'),
      '✓ paga': () => expect(LISTA).toContain('data-testid="row-action-mark-paid"'),
      'não paga': () => expect(LISTA).toContain('data-testid="row-action-mark-unpaid"'),
      'efetivar': () => expect(LISTA).toContain('data-testid="row-action-efetivar"'),
      'histórico': () => expect(LISTA).toContain('data-testid="row-action-historico"'),
      '⟳ repetição': () => expect(LISTA).toContain('data-testid="row-action-agendar"'),
      '⧉ duplicar': () => expect(LISTA).toContain('data-testid="row-action-duplicate"'),
      'excluir com lixeira': () => expect(LISTA).toContain('data-testid="row-action-delete"'),
      // v2 (R198 ⑤): o gesto mora na CÉLULA (o fantasma abre o seletor de hoje; paga sem conta = "declarar conta")
      'chips dar nome/conta de saída': () => { expect(LISTA).toContain('data-dar-nome'); expect(LISTA).toContain('declarar conta</button>') },
      'bulk 6 ações': () => { for (const t of ['bulk-mark-paid', 'bulk-delete', 'bulk-clear', 'bulk-declarar-conta', 'bulk-mudar-categoria', 'bulk-exportar']) expect(BARRA, t).toContain(`data-testid="${t}"`) },
      'régua saldo→pagando': () => expect(BARRA).toContain('data-testid="regua-do-caixa"'),
      'trava ⛔': () => expect(TOPO).toContain('data-soma-nao-fecha'), // v2 (R197 ②): no herói
      // ⭐ v1.4 — a TROCA autorizada pelo dono: a seção sai, a PONTE entra (a casa das faturas/parcelas é o fluxo)
      'ponte "tudo que vence" → fluxo de caixa (a seção DeOutrasTelas morre aqui — a casa é o fluxo)': () => {
        expect(PAGINA).not.toMatch(/DeOutrasTelas/)
        const E = ler('components/contas-pagar/v2/Embaixo.tsx')
        expect(PAGINA).toMatch(/<PonteDoFluxo\b/)
        expect(E).toMatch(/href=\{`\/empresas\/\$\{empresaId\}\/fluxo-caixa`\}[^>]*data-testid="ponte-fluxo-de-caixa"/)
        expect(E).toContain('tudo que vence (faturas + empréstimos) no fluxo de caixa')
      },
      'cards ver →': () => expect(TOPO).toContain('data-testid="vencidas-ver"'),
      'banner sem categoria': () => expect(PAGINA).toMatch(/varrer=\{varrer \? \{ n: varrer\.total\.n/),
      'empty state com números': () => expect(PAGINA).toContain('<PayableEmptyState kind="zerada"'),
    }
    expect(LEI_MANTIDOS).toHaveLength(36)
    expect(Object.keys(PROVA).sort()).toEqual([...LEI_MANTIDOS].sort())
    for (const m of LEI_MANTIDOS) PROVA[m]()
  })
  it('R157 + R197 ⑤ — a pílula do varrer É porta (abre o VARRER dentro da mesa), diz N · R$ e some quando zera ou abre', () => {
    const base = { aba: 'TODAS' as const, contagens: { TODAS: null, VENCIDA: 0, VENCE_HOJE: 0, A_PAGAR: 0, PAGA: 0 }, onAba: NADA, mesCurto: 'dez', q: '', onQ: NADA, dataDe: '', dataAte: '', onPeriodo: NADA,
      status: 'PENDING' as const, onStatus: NADA, onRecorte: NADA, onMeio: NADA, visoes: [], visaoAtiva: null, onVisao: NADA, onNovaVisao: NADA, onRenomearVisao: NADA,
      onDuplicarVisao: NADA, onApagarVisao: NADA, ativo: false, onLimpar: NADA, todosRecolhidos: false, onRecolher: NADA, total: { n: 0, v: 0 } }
    const b = renderToStaticMarkup(<FiltroDaMesa {...base} varrer={{ n: OURO.semCategoria.n, v: OURO.semCategoria.total, aberto: false, onAbrir: NADA }} />)
    expect(b.replace(/<[^>]+>/g, '')).toContain('62 sem categoria · 117.476,84 · varrer')
    expect(renderToStaticMarkup(<FiltroDaMesa {...base} varrer={{ n: 0, v: 0, aberto: false, onAbrir: NADA }} />)).not.toContain('data-banner-sem-categoria')
    expect(renderToStaticMarkup(<FiltroDaMesa {...base} varrer={{ n: 62, v: 1, aberto: true, onAbrir: NADA }} />)).not.toContain('data-banner-sem-categoria')
    expect(PAGINA).toMatch(/<VarrerNaMesa\b/)
  })
})

describe('7 · EMENDA v1.4 — a base real de 10/12 (o V14 da lei) nos componentes', () => {
  type V14 = {
    vencidas: { total: number; n: number; abatedouro: number; manutencao: number; desde: string }
    hoje: { v: number; n: number }; amanha: { v: number }; aVencer: { v: number; n: number }
    dias: { sex11: number; sab12: number; dom13: number; seg14: number; ter15: number; qua16Derivado: number }
    semanaSexQua: { v: number; n: number }; alem2412: { v: number; n: number }; restoQui17aQua23: { v: number; n: number }
    totalAberto: number; nAberto: number
  }
  const W = LEI_CTX.get<V14>('V14')
  /** o radar do GABARITO (rrow da lei): rótulo · valor · altura — a régua que a tela tem que reproduzir */
  const RROW = LEI.slice(LEI.indexOf('<div class="rrow">'), LEI.indexOf('<div class="dia-aberto"'))
  const GABARITO = [...RROW.matchAll(/<div class="rv"[^>]*>([\d.]+)<\/div><div class="rbar" style="height:(\d+)[^"]*"[^>]*><\/div><div class="rl"[^>]*>([^<]+)/g)]
    .map((m) => ({ rv: Number(m[1].replace(/\./g, '')), h: Number(m[2]), rl: m[3].trim() }))
  /** as abertas de 10/12 13:45: vencidas (2, nomeadas) + os 14 dias do gabarito + o além; a semana sex→qua vem do V14 ao centavo */
  function abertasDe1012() {
    type A = { dueDate: Date | null; amount: number; categoryId: string | null; nome?: string; semDono?: boolean }
    const out: A[] = []
    const poe = (iso: string, n: number, v: number) => { for (let k = 0; k < n; k++) out.push({ dueDate: new Date(`${iso}T00:00:00Z`), amount: k === 0 ? r2(v - (n - 1)) : 1, categoryId: 'c', nome: `F${iso}-${k}` }) }
    out.push({ dueDate: new Date('2026-12-09T00:00:00Z'), amount: W.vencidas.abatedouro, categoryId: 'c', nome: 'ABATEDOURO GALLAS LTDA' })
    out.push({ dueDate: new Date('2026-12-09T00:00:00Z'), amount: W.vencidas.manutencao, categoryId: null, nome: 'manutenção', semDono: true })
    poe('2026-12-10', W.hoje.n, W.hoje.v)
    const d = W.dias
    ;([['11', 3, d.sex11], ['12', 1, d.sab12], ['13', 1, d.dom13], ['14', 12, d.seg14], ['15', 5, d.ter15], ['16', 6, d.qua16Derivado]] as const).forEach(([dd, n, v]) => poe(`2026-12-${dd}`, n, v))
    // qui 17 → qua 23: os valores do gabarito; a qua 23 fecha o resto do V14 ao centavo (42.197,32 · 21)
    const g = (rl: string) => GABARITO.find((x) => x.rl === rl)!.rv
    const resto = [['17', 7, g('QUI 17')], ['18', 5, g('SEX 18')], ['19', 1, g('SÁB 19')], ['21', 3, g('SEG 21')], ['22', 1, g('TER 22')]] as Array<[string, number, number]>
    resto.forEach(([dd, n, v]) => poe(`2026-12-${dd}`, n, v))
    poe('2026-12-23', 4, r2(W.restoQui17aQua23.v - resto.reduce((t, x) => t + x[2], 0)))
    poe('2026-12-28', W.alem2412.n, W.alem2412.v)
    return out
  }
  const R = montarRadar(abertasDe1012(), '2026-12-10')
  const html = painel({ radar: R })
  const altura = (h: string, sel: string) => Number(h.match(new RegExp(`${sel}[^>]*data-h="(\\d+)"`))?.[1] ?? h.match(new RegExp(`data-h="(\\d+)"[^>]*${sel}`))?.[1])

  it('P18 no motor: as peças (vencidas · hoje · 14 dias · além) = 163.317,55 · 90 ao centavo; a semana é a CIVIL seg 07–dom 13 (R160: vencidas de 09 + qui 10 → dom 13)', () => {
    expect(R.vencido).toMatchObject({ n: W.vencidas.n, v: W.vencidas.total, desde: '2026-12-09' })
    expect([R.dias[0].n, R.dias[0].v]).toEqual([W.hoje.n, W.hoje.v])
    expect(R.semana).toEqual({ de: '2026-12-07', ate: '2026-12-13', n: 18, v: r2(W.vencidas.total + W.hoje.v + W.dias.sex11 + W.dias.sab12 + W.dias.dom13) })
    const resto = R.dias.slice(7)
    expect([resto.reduce((t, x) => t + x.n, 0), r2(resto.reduce((t, x) => t + x.v, 0))]).toEqual([W.restoQui17aQua23.n, W.restoQui17aQua23.v])
    expect({ n: R.alem.n, v: R.alem.v }).toEqual(W.alem2412)
    expect(R.total).toEqual({ n: W.nAberto, v: W.totalAberto })
  })

  it('R153⑤ PROVA DE PIXEL (régua v2 = 128 px): altura(vencidas)/altura(hoje) ≈ 1.202,98/13.879,05 (±1px) — e as 14 colunas do gabarito v1.7 na régua v2 (±1px)', () => {
    const hv = altura(html, 'data-coluna-vencidas')
    const hh = altura(html, 'data-hoje="true"')
    expect(Math.abs(hv - hh * (W.vencidas.total / W.hoje.v))).toBeLessThanOrEqual(1)
    expect(hv).toBeLessThan(hh / 5) // 1.203 fica BAIXINHA ao lado de 13.879 — a listra destaca, nunca o tamanho
    expect(html.match(/class="dia[ "]/g)).toHaveLength(16) // vencidas + 14 dias + além
    // o gabarito da v1.7 (112 px) na régua da v2 (128 px): mesma PROPORÇÃO, ±1px
    expect(GABARITO).toHaveLength(15)
    const doPrint = montarRadar([
      ...GABARITO.slice(0, 14).map((g, i) => ({ dueDate: new Date(Date.UTC(2026, 11, 10 + i)), amount: g.rv, categoryId: 'c' })),
      { dueDate: new Date('2026-12-28T00:00:00Z'), amount: GABARITO[14].rv, categoryId: 'c' },
    ], '2026-12-10')
    const h16 = painel({ radar: doPrint })
    const c16 = [...h16.matchAll(/data-h="(\d+)"/g)].map((m) => Number(m[1]))
    expect(c16).toHaveLength(14)
    GABARITO.slice(0, 14).forEach((g, i) => expect(Math.abs(c16[i] - Math.round((g.h * 128) / 112)), `${g.rl}: tela ${c16[i]} × lei ${g.h}·128/112`).toBeLessThanOrEqual(1))
    // a cor destaca: a coluna das vencidas é a listra rose da lei (`.dia.venc`)
    expect(html).toMatch(/class="dia venc"[^>]*data-coluna-vencidas/)
  })
  it('R152 — dom 20 (R$ 0): mostra "0" em cima e NENHUMA barra', () => {
    const dom = html.slice(html.indexOf('data-dia-radar="2026-12-20"'))
    const col = dom.slice(0, dom.indexOf('</button>'))
    expect(col).toContain('class="v num">0<')
    expect(col).toContain('data-h="0"')
    expect(col).toContain('height:0.00%')
  })
  const AGORA_1012 = new Date('2026-12-10T15:00:00Z')
  const medidas = (venc: { n: number; v: number }, hoje: { n: number; v: number }) => ({
    VENCIDA: { contagem: venc.n, total: venc.v, rotulo: rotuloDoCard('VENCIDA', AGORA_1012) },
    VENCE_HOJE: { contagem: hoje.n, total: hoje.v, rotulo: rotuloDoCard('VENCE_HOJE', AGORA_1012) },
    A_PAGAR: { contagem: W.aVencer.n, total: W.aVencer.v, rotulo: rotuloDoCard('A_PAGAR', AGORA_1012) },
  })
  const pagas = { total: 153812.34, contagem: 142, triade: { conciliadas: 118, noCaixa: 24, aguardando: 0 } }
  const fatia = fatiaCard

  it('PELE ⑤ (de pé na v2, R197 ③) — cada cartão é SÓ rótulo + número + 1 linha (+ a barra da lei): "N contas · ver"', () => {
    const h = cartoes(medidas({ n: W.vencidas.n, v: W.vencidas.total }, W.hoje), W.totalAberto, pagas)
    const v = fatia(h, 'cartao-escopo-VENCIDA', 'cartao-escopo-VENCE_HOJE')
    const ho = fatia(h, 'cartao-escopo-VENCE_HOJE', 'cartao-escopo-A_PAGAR')
    const av = fatia(h, 'cartao-escopo-A_PAGAR', 'cartao-pagas')
    expect(v).toContain('data-tom="ros"')
    expect(v.replace(/<[^>]+>/g, '')).toContain('2 contas · ver')
    expect(v).toContain('data-testid="vencidas-ver"')
    for (const c of [v, ho, av]) {
      expect(c).not.toContain('data-kmini')
      for (const morto of ['ABATEDOURO', 'desde', 'resolvid', 'amanhã', 'próxima', 'pico', 'semana']) expect(c, morto).not.toContain(morto)
      // o cartão da lei v2: .kh (rótulo + ícone) · .kn (número) · .km (UMA linha) · .bar
      expect((c.match(/class="(kh|kn disp|km|bar)"/g) ?? []).length).toBe(4)
    }
    expect(ho.replace(/<[^>]+>/g, '')).toContain('11 contas · ver')
    expect(av.replace(/<[^>]+>/g, '')).toContain('77 contas · ver')
    expect(h).not.toContain('data-soma-nao-fecha')
  })
  it('PELE ⑤ — zerada: verde-calmo "R$ 0,00" · "0 contas ✓", sem porta; hoje sem conta: "R$ 0,00" · "0 contas" e nada de "ver"', () => {
    const h0 = cartoes(medidas({ n: 0, v: 0 }, { n: 0, v: 0 }), W.aVencer.v, pagas)
    const v0 = fatia(h0, 'cartao-escopo-VENCIDA', 'cartao-escopo-VENCE_HOJE')
    expect(v0).toContain('data-tom="verde"'); expect(v0).toContain('R$ 0,00'); expect(v0).toContain('0 contas ✓')
    expect(v0).not.toContain('vencidas-ver')
    const ho0 = fatia(h0, 'cartao-escopo-VENCE_HOJE', 'cartao-escopo-A_PAGAR')
    expect(ho0).toContain('R$ 0,00'); expect(ho0).toContain('0 contas'); expect(ho0).not.toContain('>ver<'); expect(ho0).not.toContain('próxima')
  })
  it('v2 (R197 ④): "ver" do card VENCIDAS e a coluna VENCIDAS abrem a ABA vencidas já ordenada por valor, maior primeiro (o painel das vencidas morreu)', () => {
    const PAGINA = ler('app/(dashboard)/contas-a-pagar/page.tsx')
    expect(PAGINA).toContain('onVerVencidas={abrirVencidas}')
    expect(PAGINA).toContain('onVencidas={abrirVencidas}')
    expect(PAGINA).toMatch(/const abrirVencidas = \(\) => \{[\s\S]*?escopo: 'VENCIDA'[\s\S]*?setColuna\(\{ c: 'valor', dir: 'desc' \}\)[\s\S]*?irParaALista\(\)/)
    for (const f of ['app/(dashboard)/contas-a-pagar/page.tsx', 'components/contas-pagar/lei/MesaViva.tsx', 'components/contas-pagar/v2/Painel.tsx']) expect(ler(f), f).not.toMatch(/PainelDoDia|painel-do-dia/)
  })
  it('a morte do TAMBÉM VENCE é inteira: nem a página, nem componente, nem rota, nem lib sobram (o fluxo segue com o motor dele)', () => {
    const { existsSync } = require('node:fs') as typeof import('node:fs')
    expect(existsSync(join(RAIZ, 'lib/contas-pagar/de-outras-telas.ts'))).toBe(false)
    expect(existsSync(join(RAIZ, 'app/api/empresas/[id]/contas-pagar/de-outras-telas/route.ts'))).toBe(false)
    expect(ler('components/contas-pagar/lei/PecasDaLei.tsx')).not.toMatch(/DeOutrasTelas|de-outras-telas/)
    expect(ler('lib/fluxo-caixa/radar-de-tudo.ts')).toContain('db.loanInstallment.findMany')
  })
})

describe('8 · R159 — O MEIO DA CONTA (emenda v1.5), no motor e na tela', () => {
  type R159 = { meios: string[]; nasceComPergunta: string[]; caixaEDinheiroFato: { n: number; total: number }; estadoInicial: { semMeio: { n: number; total: number }; cadaMeioZerado: string } }
  const L = LEI_CTX.get<R159>('R159')
  const ESTADO = montarComoVamosPagar(Array.from({ length: L.estadoInicial.semMeio.n }, (_, i) => ({ amount: i === 0 ? r2(L.estadoInicial.semMeio.total - (L.estadoInicial.semMeio.n - 1)) : 1, meioPlanejado: null })),
    { mes: '2026-12', n: L.caixaEDinheiroFato.n, v: L.caixaEDinheiroFato.total })
  const faixa = painel({ meios: ESTADO }) // v2 (R197 ④): a zona 3 do painel
  const caixa = (id: string) => { const i = faixa.indexOf(`data-caixa-do-meio="${id}"`); return faixa.slice(i, faixa.indexOf('</i></i>', i)) }

  it('os 4 meios da lei são os da lib (boleto · pix · dinheiro · cartão), e o sem meio é estado próprio', () => {
    expect(L.meios).toEqual(['boleto', 'pix', 'dinheiro', 'cartão'])
    expect(MEIOS).toEqual(['boleto', 'pix', 'dinheiro', 'cartao'])
    expect(L.nasceComPergunta).toHaveLength(4)
  })

  it('⑤ ESTADO INICIAL HONESTO: "COMO VAMOS PAGAR"; sem meio 163.317,55 · 90 · definir; os 4 em 0,00 · 0', () => {
    expect(faixa).toContain('COMO VAMOS PAGAR')
    expect(faixa.replace(/<[^>]+>/g, ' ')).toMatch(/sem meio\s+90/) // o número-chave no título (celular, REGRA 12)
    expect(caixa('sem')).toContain('sem meio')
    expect(caixa('sem')).toContain('163.317,55')
    expect(caixa('sem')).toContain('class="c">90<')
    expect(caixa('sem')).toContain('data-testid="meio-definir"')
    for (const m of MEIOS) {
      expect(caixa(m), m).toContain('class="m">')
      expect(caixa(m), m).toContain('0,00')
      expect(caixa(m), m).toContain('class="c">0<')
    }
    expect(faixa).not.toContain('data-meio-nao-fecha') // Σ fecha
  })
  it('④ o FATO: "no caixa em dez · 24 · 12.165,37" (o número da lei, o mesmo do card PAGAS)', () => {
    expect(faixa).toContain('no caixa em dez · 24 · 12.165,37')
    expect(L.caixaEDinheiroFato.total).toBe(OURO.pagas.caixa.total)
  })
  it('o chip da LINHA: aberta sem meio = "meio ⌄" âmbar; com meio = o chip da cor; paga no caixa = "dinheiro ✓" (sem dropdown)', () => {
    const sem = renderToStaticMarkup(<MeioNaLinha meio={null} fato={false} onEscolher={NADA} />)
    expect(sem).toContain('>meio ⌄</option>')
    expect(sem).toContain('background:var(--pm-sem-bg);color:var(--pm-sem)')
    const pix = renderToStaticMarkup(<MeioNaLinha meio="pix" fato={false} onEscolher={NADA} />)
    expect(pix).toContain('var(--pm-pix-bg)'); expect(pix).not.toContain('meio ⌄')
    const fato = renderToStaticMarkup(<MeioNaLinha meio={null} fato onEscolher={NADA} />)
    expect(fato).toContain('dinheiro ✓'); expect(fato).not.toContain('<select')
    expect(meioDaLinha({ meioPlanejado: 'pix', paymentDate: '2026-12-07', bankAccount: { accountType: 'CASH' } })).toEqual({ meio: 'dinheiro', fato: true })
    expect(meioDaLinha({ meioPlanejado: 'pix', paymentDate: '2026-12-07', bankAccount: { accountType: 'CHECKING' } })).toEqual({ meio: 'pix', fato: false })
    expect(meioDaLinha({ meioPlanejado: 'qualquer', paymentDate: null, bankAccount: null })).toEqual({ meio: null, fato: false })
    expect(renderToStaticMarkup(<ChipDoMeio meio={null} />)).toContain('sem meio ⚠')
  })

  it('v2 (R198 ⑤): a LINHA leva o meio na coluna PAGAMENTO — sem meio = o fantasma (que abre o MESMO seletor); a paga no cofre "dinheiro ✓" (fato)', () => {
    const props = { empresaId: 'e', grupos: [], paramsBase: () => new URLSearchParams(), status: 'PENDING', coluna: null, onColuna: NADA, versao: 0, fechados: new Set(), onAlternar: NADA, selection: {}, onSelection: NADA, onValores: NADA, onLinhas: NADA, onTotal: NADA, pagasMeta: { mes: '2026-12', triade: { conciliadas: 0, noCaixa: 0, aguardando: 0 } }, categorias: [], contas: [], abrirLinha: null, onAbrirLinha: NADA, onEdit: NADA, onMarkPaid: NADA, onMarkUnpaid: NADA, onEfetivar: NADA, onAgendarRepeticao: NADA, onDuplicate: NADA, onDelete: NADA, onCategoria: NADA, onDeclarar: NADA, onMeio: NADA, selecaoDoFiltro: { estado: 'NENHUMA', marcarTodas: NADA, limpar: NADA } } as unknown as ListaDaLeiProps
    const base = { description: 'x', amount: 1002.98, status: 'PENDING', category: null, supplier: { razaoSocial: 'ABATEDOURO GALLAS LTDA', nomeFantasia: null }, employee: null }
    const aberta = renderToStaticMarkup(<LinhaDaLeiView {...props} row={{ ...base, id: 'a', dueDate: '2026-12-09T00:00:00.000Z', paymentDate: null, bankAccount: null, meioPlanejado: null } as never} />)
    const pag = aberta.slice(aberta.indexOf('data-pagamento'), aberta.indexOf('</select>') + 9)
    expect(pag).toContain('class="vz" data-inv="D-meio"')
    expect(pag).not.toMatch(/meio ⌄|⚠/)
    expect(aberta).toContain('data-testid="row-meio-a"')
    const cofre = renderToStaticMarkup(<LinhaDaLeiView {...props} row={{ ...base, id: 'c', status: 'RECONCILED', dueDate: '2026-12-07T00:00:00.000Z', paymentDate: '2026-12-07T00:00:00.000Z', bankAccount: { id: 'b', name: 'caixa loja/cofre', accountType: 'CASH' }, meioPlanejado: null } as never} />)
    expect(cofre).toMatch(/class="pm din"[^>]*data-meio-fato="true"/)
    expect(cofre).not.toContain('data-testid="row-meio-c"')
  })
  it('③ o FILTRO "meio ⌄" está na mesa e oferece os 4 + sem meio; a página manda `meio` pra lista, pro export e pra URL', () => {
    const mesa = renderToStaticMarkup(<FiltroDaMesa aba="TODAS" contagens={{ TODAS: null, VENCIDA: 2, VENCE_HOJE: 11, A_PAGAR: 77, PAGA: 142 }} onAba={NADA} mesCurto="dez" q="" onQ={NADA}
      dataDe="" dataAte="" onPeriodo={NADA} status="PENDING" onStatus={NADA} onRecorte={NADA} onMeio={NADA} visoes={[]} visaoAtiva={null} onVisao={NADA}
      onNovaVisao={NADA} onRenomearVisao={NADA} onDuplicarVisao={NADA} onApagarVisao={NADA} ativo={false} onLimpar={NADA} todosRecolhidos={false} onRecolher={NADA} total={{ n: 90, v: 163317.55 }} />)
    expect(mesa).toMatch(/data-testid="filter-meio"[^>]*>meio<svg/)
    expect(ler('components/contas-pagar/lei/FiltroDaMesa.tsx')).toContain('FILTROS_DE_MEIO.map((m) =>')
    const PAGINA = ler('app/(dashboard)/contas-a-pagar/page.tsx')
    expect(PAGINA).toContain("if (filters.meio) qs.set('meio', filters.meio)")
    expect(PAGINA).toContain("if (filters.meio) sp.set('meio', filters.meio)")
    expect(PAGINA).toContain('onMeio={darMeioNaLinha}')
    // v2 (R197 ④): a zona dos meios vem depois da das semanas, dentro do painel
    const P = ler('components/contas-pagar/v2/Painel.tsx')
    expect(P.indexOf('<ZonaDoMeio')).toBeGreaterThan(P.indexOf('<ZonaDaSemana'))
  })
  it('① a ENTRADA pergunta: avulsa (4 chips + vazio; regra/sugestão MARCADAS), folha (1× pro lote), revisão do import (por linha)', () => {
    const e = renderToStaticMarkup(<EscolhaDoMeio valor="pix" onEscolher={NADA} sugestao={{ meio: 'pix', vezes: 3 }} />)
    expect(e.match(/data-escolha=/g)).toHaveLength(5)
    expect(e).toContain('sugestão · visto 3×')
    expect(renderToStaticMarkup(<EscolhaDoMeio valor={null} onEscolher={NADA} regra="boleto" />)).toContain('pela regra · boleto')
    expect(renderToStaticMarkup(<EscolhaDoMeio valor={null} onEscolher={NADA} />)).not.toMatch(/sugestão|pela regra/)
    // ⭐ R161 (lei docs/criar-referencia-v1-2.html, 10/12 23:35) — a AVULSA ganhou a PELE v1.2 (chips com ponto de cor,
    // ativo cheio); o CONTRATO da R159 continua: os 4 meios, a regra e a sugestão MARCADAS, o meio no corpo do POST.
    const avulsa = ler('app/(dashboard)/contas-a-pagar/nova/page.tsx')
    for (const m of ["id: 'boleto'", "id: 'pix'", "id: 'dinheiro'", "id: 'cartao'"]) expect(avulsa).toContain(m)
    expect(avulsa).toContain('data-testid="porta-meio-pela-regra">pela regra · {')
    expect(avulsa).toContain('data-sugestao-de-meio={e.meio}>sugestão · visto {sugestaoMeio.vezes}×')
    expect(ler('lib/contas-pagar/porta-form.ts')).toContain('meioPlanejado: e.meio,')
    expect(ler('components/contas-pagar/lei/PecasDaLei.tsx')).toMatch(/<EscolhaDoMeio valor=\{meio\} onEscolher=\{setMeio\} testid="meio-da-folha"/)
    expect(ler('components/contas-pagar/lei/PecasDaLei.tsx')).toContain("itens, meio })")
    expect(ler('app/(dashboard)/empresas/[id]/contas-pagar/import/import-excel-client.tsx')).toMatch(/<MeioNaLinha meio=\{meios\[r\.id\] \?\? /)
  })

  it('① o ARQUIVO: a coluna se acha pelo NOME do cabeçalho; a célula só vira meio quando É um dos 4 (senão a revisão pergunta)', () => {
    expect(colunaDoMeio(['Favorecido', 'Valor', 'Forma de Pagamento'])).toBe(2)
    expect(colunaDoMeio(['Favorecido', 'Valor', 'Pagamento'])).toBeNull() // "Pagamento" é a DATA da baixa
    expect(['Boleto', 'PIX', 'Espécie', 'Cartão de Crédito', 'débito'].map(meioDoTexto)).toEqual(['boleto', 'pix', 'dinheiro', 'cartao', 'cartao'])
    expect(['TED', 'transferência', '', null, 42, 'boleto/pix'].map(meioDoTexto)).toEqual([null, null, null, null, null, null])
  })

  it('o VARRER: categoria + meio na MESMA passada; "definir →" abre o VARRER no foco do meio', () => {
    // v2 (R204 ③): o varrer mora em `v2/Varrer.tsx` — a FUNÇÃO é a da R157 1:1 (os mesmos POSTs)
    const MV = ler('components/contas-pagar/v2/Varrer.tsx')
    expect(MV).toContain("acao: 'dar-meio'")
    expect(MV).toContain("acao: 'aplicar-outras-meio'")
    expect(MV).toContain("acao: f.campo === 'meio' ? 'desfazer-meio' : 'desfazer'")
    expect(MV).toMatch(/<MeioDoVarrer l=\{l\} ocupado=\{ocupado\} onMeio=\{darMeio\} \/>/)
    const PAGINA = ler('app/(dashboard)/contas-a-pagar/page.tsx')
    expect(PAGINA).toContain("onDefinirMeio={() => abrirVarrer('meio')}")
    expect(PAGINA).toMatch(/const abrirVarrer = \(f: 'nome' \| 'meio'\) => \{\s*setFocoDoVarrer\(f\); setVarrerAberto\(true\)/)
  })
})

describe('9 · R160 + PELE ⑤ — a semana do CALENDÁRIO e os cards SOBERANOS (o V16 da lei, print 10/12 21:07)', () => {
  type V16 = {
    hoje: { v: number; n: number }; amanha: number; sab12: number; dom13: number
    jan: { v: number; n: number }; sigma: { v: number; n: number }; semCivil0713: { v: number; n: number }
    resto14a31: { v: number; n: number }; aVencer: { v: number; n: number }; pagasAuditavel: { v: number; n: number }; caixaDez: { n: number; v: number }
  }
  const W = LEI_CTX.get<V16>('V16')
  const MORTOS = LEI_CTX.get<{ mortosDoCard: string[] }>('PELE5').mortosDoCard
  const AGORA = new Date('2026-12-10T15:00:00Z')
  /** as abertas do print 21:07: qui 10 (9) · sex 11 (4) · sáb 12 · dom 13 · o resto 14→31 (72) em 3 semanas · janeiro (16) */
  function abertasDoPrint() {
    const out: Array<{ dueDate: Date | null; amount: number; categoryId: string | null }> = []
    const poe = (iso: string, n: number, v: number) => { for (let k = 0; k < n; k++) out.push({ dueDate: new Date(`${iso}T00:00:00Z`), amount: k === 0 ? r2(v - (n - 1)) : 1, categoryId: 'c' }) }
    poe('2026-12-10', W.hoje.n, W.hoje.v); poe('2026-12-11', 4, W.amanha); poe('2026-12-12', 1, W.sab12); poe('2026-12-13', 1, W.dom13)
    poe('2026-12-14', 30, 60000); poe('2026-12-21', 30, 50000); poe('2026-12-28', W.resto14a31.n - 60, r2(W.resto14a31.v - 110000))
    poe('2027-01-05', W.jan.n, W.jan.v)
    return out
  }

  it('① a semana é seg → dom, recortada nas SEGUNDAS: dez/2026 = 01–06 · 07–13 · 14–20 · 21–27 · 28–31 (e os meses-borda)', () => {
    expect(semanasCivisDoMes(2026, 12)).toEqual([[1, 6], [7, 13], [14, 20], [21, 27], [28, 31]])
    expect(semanasCivisDoMes(2027, 2), 'fev/2027 começa na segunda').toEqual([[1, 7], [8, 14], [15, 21], [22, 28]])
    expect(semanasCivisDoMes(2026, 11), 'nov/2026 começa no domingo: 6 caixas').toEqual([[1, 1], [2, 8], [9, 15], [16, 22], [23, 29], [30, 30]])
    expect(semanaCivilDe('2026-12-10')).toEqual({ de: '2026-12-07', ate: '2026-12-13' })
    expect(semanaCivilDe('2026-12-13'), 'domingo fecha a semana').toEqual({ de: '2026-12-07', ate: '2026-12-13' })
    expect(semanaCivilDe('2026-12-14'), 'segunda abre a outra').toEqual({ de: '2026-12-14', ate: '2026-12-20' })
  })

  it('P20 — QUANDO VENCE civil: seg 07–dom 13 = 24.220,93 · 15 (HOJE); 14→31 = 138.357,93 · 72; JANEIRO → 35.744,64 · 16; Σ = 198.323,50 · 103 AO CENTAVO', () => {
    expect(r2(W.hoje.v + W.amanha + W.sab12 + W.dom13)).toBe(W.semCivil0713.v)
    const q = montarQuandoVence(abertasDoPrint(), '2026-12-10')
    expect(q.caixas.map((c) => c.rotulo)).toEqual(['TER 01 – DOM 06', 'SEG 07 – DOM 13', 'SEG 14 – DOM 20', 'SEG 21 – DOM 27', 'SEG 28 – QUI 31', 'JANEIRO →'])
    const s = Object.fromEntries(q.caixas.map((c) => [c.id, c]))
    expect([s.S1.n, s.S1.v, s.S1.passada]).toEqual([0, 0, true])
    expect([s.S2.n, s.S2.v, s.S2.temHoje]).toEqual([W.semCivil0713.n, W.semCivil0713.v, true])
    expect([s.S3.n + s.S4.n + s.S5.n, r2(s.S3.v + s.S4.v + s.S5.v)]).toEqual([W.resto14a31.n, W.resto14a31.v])
    expect([s.PROXIMOS.n, s.PROXIMOS.v]).toEqual([W.jan.n, W.jan.v])
    expect(q.total).toEqual(W.sigma)
    // a tela abre TODAS as caixas, cada uma clicável (a "14→31" agregada do mock é retrato)
    // v2 (R197 ④): a zona POR SEMANA do painel — 6 linhas clicáveis, a de hoje marcada; o Σ confere no HERÓI (R197 ②)
    const html = painel({ q })
    expect(html.match(/data-caixa="/g)).toHaveLength(6)
    expect(html).not.toMatch(/data-caixa="[^"]*"[^>]*disabled/)
    expect(html).toContain('POR SEMANA · SEG → DOM')
    // v2.1 (R196 ⑤): o "· hoje" é <span class="hj"> — a zona apertada o tira sem o rótulo cruzar o número
    expect(html).toContain('seg 07 – dom 13<span class="hj"> · hoje</span>')
    expect(r2(q.caixas.reduce((t, c) => t + c.v, 0))).toBe(W.sigma.v)
  })

  it('② MORRE A ROLANTE: a semana de hoje é a CIVIL seg 07 – dom 13 · 15 · 24.220,93 — do motor, na zona POR SEMANA', () => {
    const r = montarRadar(abertasDoPrint(), '2026-12-10')
    expect(r.semana).toEqual({ de: '2026-12-07', ate: '2026-12-13', ...W.semCivil0713 })
    expect(LEI).toContain('esta semana · seg 07 – dom 13 · 15 · 24.220,93')
    const html = painel({ q: montarQuandoVence(abertasDoPrint(), '2026-12-10') })
    const hoje = html.slice(html.indexOf('seg 07 – dom 13<span class="hj"> · hoje</span>'))
    expect(hoje.slice(0, 200)).toMatch(/class="c">15<[\s\S]*24\.220,93/)
    for (const f of ['components/contas-pagar/v2/Painel.tsx', 'lib/contas-pagar/radar.ts']) expect(ler(f), f).not.toMatch(/slice\(1, 7\)|semana \{resto/)
  })
  const EMP = 'cmq17yapb00gnrndlh33sctbo'
  it('③ SOBERANIA: a base dos cards com período/status/busca/sem-categoria/meio/recorte ≡ a base SEM nada (lista BRANCA)', () => {
    const limpa = baseSoberanaDosCards({ empresaId: EMP, mes: '2026-12' })
    const suja = listPayableSchema.parse({ empresaId: EMP, mes: '2026-12', dataDe: '2026-12-11', dataAte: '2026-12-14', dataField: 'dueDate', status: 'PENDING', q: 'box', semCategoria: 'true', meio: 'pix', escopo: 'A_PAGAR' })
    expect(buildPayableListWhere(suja, AGORA)).not.toEqual(buildPayableListWhere(limpa, AGORA))
    expect(baseSoberanaDosCards(suja)).toEqual(limpa)
    expect(JSON.stringify(buildPayableListWhere(baseSoberanaDosCards(suja), AGORA))).toBe(JSON.stringify(buildPayableListWhere(limpa, AGORA)))
    // a rota USA a porta (sem comentário): a base dos cards é a soberana, e a janela do filtro não chega ao rótulo
    const rota = ler('app/api/contas-a-pagar/route.ts')
    expect(rota).toMatch(/const kpiBaseInput = baseSoberanaDosCards\(\{ empresaId, mes: mesDoRecorte \}\)/)
    expect(rota).toContain('rotulo: rotuloDoCard(escopo, now)')
    expect(rota).not.toMatch(/janelaDeVencimento|rotuloDoEscopo/)
  })

  it('③ o RÓTULO do card é FIXO e é o da lei: "VENCIDAS" · "VENCE HOJE · QUI 10/12" · "A VENCER · A PARTIR DE AMANHÃ" — "11 A 14/12" morreu', () => {
    for (const e of ['VENCIDA', 'VENCE_HOJE', 'A_PAGAR'] as const) {
      const kl = rotuloDoCard(e, AGORA).toUpperCase()
      expect(LEI, kl).toContain(`<div class="kl">${kl}</div>`)
      expect(kl).not.toMatch(/\d+ A \d+\/\d+/)
    }
  })

  it('④ + PELE ⑤ — os cards do print: A VENCER soberano = Σ − hoje − vencidas = 185.192,77 · 94; PAGAS 144 com a tríade; a trava QUIETA; os 4 mortos não voltam', () => {
    expect([r2(W.sigma.v - W.hoje.v - 0), W.sigma.n - W.hoje.n]).toEqual([W.aVencer.v, W.aVencer.n])
    const medidas = {
      VENCIDA: { contagem: 0, total: 0, rotulo: rotuloDoCard('VENCIDA', AGORA) },
      VENCE_HOJE: { contagem: W.hoje.n, total: W.hoje.v, rotulo: rotuloDoCard('VENCE_HOJE', AGORA) },
      A_PAGAR: { contagem: W.aVencer.n, total: W.aVencer.v, rotulo: rotuloDoCard('A_PAGAR', AGORA) },
    }
    const pagas = { total: W.pagasAuditavel.v, contagem: W.pagasAuditavel.n, triade: { conciliadas: 118, noCaixa: W.caixaDez.n, aguardando: 0 } }
    const h = cartoes(medidas, W.sigma.v, pagas)
    const txt = h.replace(/<[^>]+>/g, '')
    expect(h).toContain('R$ 185.192,77'); expect(txt).toContain('94 contas · ver'); expect(h).toContain('R$ 13.130,73'); expect(txt).toContain('9 contas · ver')
    // v2 (R197 ③): a tríade no cartão PAGAS, sem o ✓ por item ("banco 118 · caixa 26 · aguard. 0")
    expect(txt).toContain('banco 118 · caixa 26 · aguard. 0')
    expect(LEI).toContain('<div class="ks">144 · banco 118 ✓ · caixa 26 ✓ · aguard. 0</div>')
    expect(h).not.toContain('data-soma-nao-fecha')
    for (const m of MORTOS) expect(h, m).not.toContain(m.split(' · ')[0].replace(/^2 /, ''))
    // o componente nem tem onde pôr chip: a função dos cards não fala de radar
    const MESA = ler('components/contas-pagar/v2/Topo.tsx')
    const CARTOES = MESA.slice(MESA.indexOf('export function CartoesDasContas'))
    expect(CARTOES).not.toMatch(/kmini|mini\b|radar|pico|amanhã|esta semana|resolvid|proximoDia/)
    expect(existsSyncRaiz('lib/contas-pagar/radar.ts') && ler('lib/contas-pagar/radar.ts')).not.toMatch(/picoDosProximos|proximoDiaComConta/)
  })
})

function existsSyncRaiz(p: string) {
  return (require('node:fs') as typeof import('node:fs')).existsSync(join(RAIZ, p))
}
