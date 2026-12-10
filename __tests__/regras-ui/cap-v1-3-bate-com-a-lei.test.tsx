/**
 * ⭐⭐⭐ CONTAS A PAGAR v1.3 "A MESA VIVA" BATE COM A LEI (`docs/cap-referencia-v1-3.html`, aprovada 09/12 20:58).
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
import { montarQuandoVence } from '@/lib/contas-pagar/quando-vence'
import { montarPorFornecedor } from '@/lib/contas-pagar/por-fornecedor'
import { textoDaTriade, comoFoiPaga, placarDoGrupo } from '@/lib/contas-pagar/lista-da-lei'
import { ROTULO_RECORTE } from '@/lib/contas-pagar/rotulos'
import { CartoesDoTopo, RadarDasContas, QuandoVenceCard, BannerVarrer, PorFornecedorCard, Conta } from '@/components/contas-pagar/lei/MesaViva'

const RAIZ = join(__dirname, '..', '..')
const LEI_PATH = join(RAIZ, 'docs/cap-referencia-v1-3.html')
const LEI = readFileSync(LEI_PATH, 'utf8')
const SCRIPTS = [...LEI.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])
const PINOS = SCRIPTS[SCRIPTS.length - 1]
const COUNTUP = SCRIPTS[SCRIPTS.length - 2]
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
  it('título EXATO + md5 + "PINOS OK — 17/17"', () => {
    expect(LEI).toContain('<title>CONTAS A PAGAR (a mesa viva) — referência v1.3 APROVADA</title>')
    expect(createHash('md5').update(readFileSync(LEI_PATH)).digest('hex')).toBe('c94da45414cbc2113c8d4db9d57da3c4')
    expect(LEI_CTX.saida[LEI_CTX.saida.length - 1]).toBe('PINOS OK — 17/17')
  })
})

describe('2 · o OURO da lei roda nos MOTORES da lib', () => {
  it('R153 — radar de 14 dias (o MESMO número do fluxo): hoje 2 · 1.202,98; semana qui→ter 33 · 45.416,65; Σ = 90 · 163.317,55', () => {
    expect(DIAS_DO_RADAR_DAS_CONTAS).toBe(14)
    expect(DIAS_DO_RADAR).toBe(DIAS_DO_RADAR_DAS_CONTAS)
    const r = montarRadar(abertasDoDossie(), '2026-12-09')
    expect(r.dias).toHaveLength(14)
    expect([r.dias[0].n, r.dias[0].v]).toEqual([OURO.hoje.n, OURO.hoje.total])
    expect(r.semana).toEqual({ n: OURO.radar.semana.n, v: OURO.radar.semana.v })
    expect(r.total).toEqual({ n: OURO.abertas.n, v: OURO.abertas.total })
    expect(r.vencido).toEqual({ n: 0, v: 0 })
  })

  it('R154 / P16 — QUANDO VENCE: sem 1 = R$ 0,00 · 0 ✓; sem 2 (08–14) = 36.036,44 · 30; Σ das caixas = 163.317,55 · 90 AO CENTAVO', () => {
    const q = montarQuandoVence(abertasDoDossie(), '2026-12-09')
    const s = Object.fromEntries(q.caixas.map((c) => [c.id, c]))
    expect([s.S1.n, s.S1.v, s.S1.passada]).toEqual([0, 0, true])
    expect([s.S2.n, s.S2.v, s.S2.temHoje]).toEqual([30, 36036.44, true])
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
  /** ⚠️ FORA DA LEI, declarados: o mock não tem vencida (Caçula 0) — a família ROSE é a do fluxo v1.1 */
  const FORA_DA_LEI: Record<string, string> = {
    '--cap-k-ros': '--flx-rosa', '--cap-k-ros-borda': '--flx-rosa-borda', '--cap-k-ros-ks': '--flx-rosa-ks',
    '--cap-fio-v': '--flx-fio', '--cap-venc-listra': '--flx-venc-listra',
  }
  const SEM_PAR = ['--cap-zebra-v', '--cap-valor-v', '--cap-gh-v']
  it('cada token --cap-* claro está no <style> da lei, por VALOR', () => {
    const t = tokens(ROOT_CAP)
    expect(Object.keys(t).length).toBeGreaterThan(60)
    for (const [k, v] of Object.entries(t)) {
      if (k in FORA_DA_LEI || SEM_PAR.includes(k)) continue
      expect(STYLE, `${k}: ${v}`).toContain(v.replace(/\s+/g, ''))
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
    expect(ler('components/contas-pagar/lei/MesaViva.tsx')).not.toMatch(/#[0-9A-Fa-f]{3,8}\b/)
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
  const TELAS = ['components/contas-pagar/lei/MesaViva.tsx', 'components/contas-pagar/lei/ListaDaLei.tsx', 'components/contas-pagar/lei/FiltroDaMesa.tsx', 'components/contas-pagar/lei/PecasDaLei.tsx', 'app/(dashboard)/contas-a-pagar/page.tsx', 'components/contas-pagar/PayableEmptyState.tsx']
  const BANIDAS: Array<[string, RegExp]> = [
    ["'nada'", /'nada'|>nada</], ["'—' no topo da barra", /'—'/], ["'…' nos totais", /'…'/],
    ['nenhuma conta aqui neste filtro', /nenhuma conta aqui neste filtro/], ['nenhuma com esse nome/ainda', /nenhuma com esse nome|nenhuma ainda/],
    ['nada se repete por enquanto', /nada se repete/],
  ]
  it('as 6 famílias = 0 nas telas (sem comentário) — o "sem vínculo ⚠" morreu junto (R156②)', () => {
    for (const f of TELAS) {
      const s = ler(f)
      for (const [nome, re] of BANIDAS) expect(s, `${f} · ${nome}`).not.toMatch(re)
      expect(s, f).not.toMatch(/sem vínculo/)
    }
  })
  const medidas = (venc: number) => ({
    VENCIDA: { contagem: venc ? 3 : 0, total: venc, rotulo: 'VENCIDAS · até 08/12' },
    VENCE_HOJE: { contagem: OURO.hoje.n, total: OURO.hoje.total, rotulo: 'VENCE HOJE · qua 09/12' },
    A_PAGAR: { contagem: OURO.aVencer.n, total: OURO.aVencer.total, rotulo: 'A VENCER · a partir de 10/12' },
  })
  const pagas = { label: 'Pagas · dezembro', total: OURO.pagas.total, contagem: OURO.pagas.n, triade: { conciliadas: 118, noCaixa: 24, aguardando: 0 }, ativo: false, onEscolher: NADA }
  it('② VENCIDAS ZERADA é VITÓRIA: verde-calmo, "R$ 0,00" e "0 contas ✓" — nunca vermelho, nunca palavra', () => {
    const h = renderToStaticMarkup(<CartoesDoTopo medidas={medidas(0)} totalEmAberto={OURO.abertas.total} onEscolherEscopo={NADA} pagas={pagas} semana={OURO.radar.semana} />)
    const venc = h.slice(h.indexOf('data-testid="cartao-escopo-VENCIDA"'), h.indexOf('data-testid="cartao-escopo-VENCE_HOJE"'))
    expect(venc).toContain('data-tom="verde"')
    expect(venc).toContain('R$ 0,00')
    expect(venc).toContain('0 contas ✓')
    expect(h).toContain('142 · banco 118 ✓ · caixa 24 ✓ · aguard. 0')
    expect(h).toContain('semana 33 · 45.416,65')
    expect(h).toContain('R$ 162.114,57')
    // ③ a trava fica de pé: só aparece quando NÃO fecha
    expect(h).not.toContain('data-soma-nao-fecha')
    const torto = renderToStaticMarkup(<CartoesDoTopo medidas={medidas(0)} totalEmAberto={1} onEscolherEscopo={NADA} pagas={pagas} semana={null} />)
    expect(torto).toContain('data-soma-nao-fecha')
    // com vencida: rose (o tom muda, o número continua)
    const comVenc = renderToStaticMarkup(<CartoesDoTopo medidas={medidas(500)} totalEmAberto={OURO.abertas.total + 500} onEscolherEscopo={NADA} pagas={pagas} semana={null} />)
    expect(comVenc).toContain('data-tom="ros"')
  })
  it('zero no radar, nas semanas e nos fornecedores é número ("0" e "R$ 0,00 · 0"), e a empresa zerada diz "0 contas · R$ 0,00"', () => {
    const r = renderToStaticMarkup(<RadarDasContas radar={montarRadar([], '2026-12-09')} diaAberto={null} onDia={NADA} onVencidas={NADA} onAlem={NADA} painel={null} />)
    expect(r).not.toMatch(/—/)
    expect(r.match(/>0 contas</g)?.length).toBeGreaterThanOrEqual(14)
    const q = renderToStaticMarkup(<QuandoVenceCard q={montarQuandoVence([], '2026-12-09')} totalEmAberto={0} onCaixa={NADA} ativa={null} />)
    expect(q).toContain('0 contas ✓')
    expect(q).toContain('Σ 0,00 · 0 contas ✓')
    expect(renderToStaticMarkup(<PorFornecedorCard linhas={[]} mes="2026-12" onBuscar={NADA} />)).toContain('0 fornecedores · R$ 0,00')
    expect(ler('components/contas-pagar/PayableEmptyState.tsx')).toContain('0 contas · R$ 0,00')
  })
})

describe('R153 — o radar renderizado', () => {
  const r = montarRadar([...abertasDoDossie(), { dueDate: new Date('2026-12-01T00:00:00Z'), amount: 400, categoryId: null }], '2026-12-09')
  const html = renderToStaticMarkup(<RadarDasContas radar={r} diaAberto={null} onDia={NADA} onVencidas={NADA} onAlem={NADA} painel={null} />)
  it('14 dias clicáveis com tooltip nome-do-dia · valor; HOJE com a pílula; a semana na legenda', () => {
    expect(html.match(/data-dia-radar=/g)).toHaveLength(14)
    expect(html).toContain('title="quarta 09/12 · R$ 1.202,98"')
    expect(html).toContain('data-pilula-hoje')
    expect(html).toContain('semana qui→ter · 33 · 45.416,65')
  })
  it('VENCIDAS rose listrada só quando há; ALÉM agregado com número, tracejado, teto fixo FORA da régua e o ⓘ "soma de N dias"', () => {
    expect(html).toContain('data-coluna-vencidas')
    expect(renderToStaticMarkup(<RadarDasContas radar={montarRadar(abertasDoDossie(), '2026-12-09')} diaAberto={null} onDia={NADA} onVencidas={NADA} onAlem={NADA} painel={null} />)).not.toContain('data-coluna-vencidas')
    expect(html).toMatch(/data-coluna-alem="true"[^>]*>|title="além · soma de 1 dia · R\$ 116\.697,92"/)
    expect(html).toContain('title="além · soma de 1 dia · R$ 116.697,92"')
    expect(html).toContain('1.5px dashed var(--cap-rbar-alem-borda)')
    // ⛔ a proporção é SÓ entre os dias: o maior dia (qui 10 · 13.879,05) = 96px; o além (116 mil) NÃO puxa a régua
    const alturas = [...html.matchAll(/data-altura="(\d+)"/g)].map((m) => Number(m[1]))
    expect(alturas[0]).toBe(118) // vencidas: teto fixo
    expect(Math.max(...alturas.slice(1, 15))).toBe(96)
    expect(alturas[alturas.length - 1]).toBe(118) // além: teto fixo
  })
})

describe('6 · a ORDEM da emenda v1.2 e os 36 MANTIDOS (R95), no USO', () => {
  const PAGINA = ler('app/(dashboard)/contas-a-pagar/page.tsx')
  const LISTA = ler('components/contas-pagar/lei/ListaDaLei.tsx')
  const MESA = ler('components/contas-pagar/lei/FiltroDaMesa.tsx')
  const BARRA = ler('components/contas-pagar/BulkActionsBar.tsx')
  const MV = ler('components/contas-pagar/lei/MesaViva.tsx')
  it('cartões → radar → quando vence → banner+varrer → AS CONTAS → por fornecedor → recorrência/folha', () => {
    const ordem = ['<CartoesDoTopo', '<RadarDasContas', '<QuandoVenceCard', '<BannerVarrer', '<FiltroDaMesa', '<ListaDaLei', '<PorFornecedorCard', '<RecorrenciaEFolha']
    const pos = ordem.map((t) => PAGINA.indexOf(t))
    for (const [i, p] of pos.entries()) expect(p, ordem[i]).toBeGreaterThan(-1)
    expect([...pos].sort((a, b) => a - b)).toEqual(pos)
    expect(PAGINA).toContain('cap-cascata')
    expect(PAGINA).toContain("background: 'var(--cap-sky)'")
    expect(PAGINA).toContain("background: 'var(--flx-band)'")
    expect(PAGINA).toContain('/contas-pagar/aging`') // R154③ — a rota aging não é mais órfã
    expect(PAGINA).not.toMatch(/className="[^"]*\bmax-w-\[(1[0-9]{3})px\]/) // S24
  })
  it('R95 — os 36 mantidos atravessam vivos, um a um', () => {
    const LEI_MANTIDOS = LEI_CTX.get<string[]>('MANTIDOS')
    const PROVA: Record<string, () => void> = {
      'contas removidas/lixeira': () => expect(PAGINA).toContain('href="/contas-a-pagar/removidas"'),
      'exportar CSV': () => expect(PAGINA).toMatch(/<ExportButton\b[^>]*selectedIds=/),
      'imprimir': () => expect(PAGINA).toMatch(/<PrintButton\b/),
      'importar excel': () => expect(PAGINA).toContain('/contas-pagar/import'),
      'nova avulsa': () => expect(PAGINA).toContain('data-testid="nova-avulsa"'),
      'folha em lote': () => expect(PAGINA).toMatch(/<FolhaEmLote\b/),
      'recorrente': () => expect(PAGINA).toContain('data-testid="nova-recorrente"'),
      'dar nome agora': () => expect(MV).toContain('`varrer as ${total.n} →`'),
      'busca': () => expect(MESA).toContain('data-testid="filter-q"'),
      'período popover': () => expect(MESA).toContain('periodoDoAtalho(a)'),
      'status Pendentes/Pagas/Ignoradas/Todos': () => expect(MESA).toContain('Pendentes'),
      'sub-status de pagas': () => expect(MESA).toContain("'PAGA', 'PAGA_CONCILIADA', 'PAGA_NO_CAIXA', 'PAGA_AGUARDANDO'"),
      'visões salvas': () => expect(PAGINA).toContain('visoes={savedViewsApi.views}'),
      'filtro custom': () => expect(PAGINA).toContain('onNovaVisao={() => setNewViewOpen(true)}'),
      'limpar filtros': () => expect(PAGINA).toMatch(/onLimpar=\{\(\) => \{ setCaixaAtiva\(null\); clearFilters\(\) \}\}/),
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
      'chips dar nome/conta de saída': () => { expect(LISTA).toContain('data-dar-nome'); expect(LISTA).toContain('declarar conta de saída') },
      'bulk 6 ações': () => { for (const t of ['bulk-mark-paid', 'bulk-delete', 'bulk-clear', 'bulk-declarar-conta', 'bulk-mudar-categoria', 'bulk-exportar']) expect(BARRA, t).toContain(`data-testid="${t}"`) },
      'régua saldo→pagando': () => expect(BARRA).toContain('data-testid="regua-do-caixa"'),
      'trava ⛔': () => expect(MV).toContain('data-soma-nao-fecha'),
      'DeOutrasTelas leitura': () => expect(PAGINA).toMatch(/<DeOutrasTelas\b/),
      'cards ver →': () => expect(MV).toContain('ver →'),
      'banner sem categoria': () => expect(PAGINA).toMatch(/<BannerVarrer\b/),
      'empty state com números': () => expect(PAGINA).toContain('<PayableEmptyState kind="zerada"'),
    }
    expect(LEI_MANTIDOS).toHaveLength(36)
    expect(Object.keys(PROVA).sort()).toEqual([...LEI_MANTIDOS].sort())
    for (const m of LEI_MANTIDOS) PROVA[m]()
  })
  it('R157 — o banner É porta (abre o VARRER inline) e mostra o número e a maior', () => {
    const b = renderToStaticMarkup(<BannerVarrer total={{ n: OURO.semCategoria.n, v: OURO.semCategoria.total }} maior={{ id: 'x', nome: 'BOX PAPER EMBALAGENS LTDA', semDono: false, supplierId: 's', vencimento: '2027-01-29', valor: OURO.semCategoria.maior, outras: 3, sugestao: null }} onAbrir={NADA} aberto={false} />)
    expect(b).toContain('62 contas sem categoria · R$ 117.476,84 · maior: BOX PAPER EMBALAGENS LTDA 5.975,72')
    expect(b).toContain('varrer as 62 →')
    expect(renderToStaticMarkup(<BannerVarrer total={{ n: 0, v: 0 }} maior={null} onAbrir={NADA} aberto={false} />)).toBe('')
    expect(PAGINA).toMatch(/<PainelVarrer\b/)
  })
})
