/**
 * ⭐⭐⭐ CONTAS A PAGAR v1.3 "A MESA VIVA" BATE COM A LEI — hoje a v1.4 (`docs/cap-referencia-v1-4.html`, aprovada 10/12 13:52:
 *   R153⑤ vencidas na régua · morte do TAMBÉM VENCE aqui (ponte pro fluxo) · PELE ④ os 3 de aberto grandes)
 *   e a v1.5 (`docs/cap-referencia-v1-5.html`, aprovada 10/12 14:17: R159 O MEIO DA CONTA — seção 8).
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
import { FaixaComoVamosPagar, MeioNaLinha, ChipDoMeio, EscolhaDoMeio } from '@/components/contas-pagar/lei/MeioDaConta'
import { LinhaDaLeiView, type ListaDaLeiProps } from '@/components/contas-pagar/lei/ListaDaLei'
import { FiltroDaMesa } from '@/components/contas-pagar/lei/FiltroDaMesa'
import { montarComoVamosPagar, meioDaLinha, MEIOS } from '@/lib/contas-pagar/meio'
import { meioDoTexto, colunaDoMeio } from '@/lib/contas-pagar/meio-do-arquivo'
import { CartoesDoTopo, RadarDasContas, QuandoVenceCard, BannerVarrer, PorFornecedorCard, Conta, PainelDoDia, diaDasVencidas } from '@/components/contas-pagar/lei/MesaViva'

const RAIZ = join(__dirname, '..', '..')
const LEI_PATH = join(RAIZ, 'docs/cap-referencia-v1-5.html')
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
  it('título EXATO + md5 + "PINOS OK — 19/19"', () => {
    expect(LEI).toContain('<title>CONTAS A PAGAR (a mesa viva) — referência v1.5 APROVADA</title>')
    expect(createHash('md5').update(readFileSync(LEI_PATH)).digest('hex')).toBe('705135dec64b5ee7a5422e4ab3c17f42')
    expect(LEI_CTX.saida[LEI_CTX.saida.length - 1]).toBe('PINOS OK — 19/19')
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
    expect(r.vencido).toMatchObject({ n: 0, v: 0, desde: null, maiores: [] })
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
  /**
   * ⚠️ FORA DA LEI, declarados: o fio da linha vencida e a listra (sintaxe longa) são os do fluxo v1.1.
   * ⭐ v1.4 — o card rose (`.k.rosv`), os chips `.kmini` e o painel das vencidas AGORA estão na lei, por valor.
   */
  const FORA_DA_LEI: Record<string, string> = { '--cap-fio-v': '--flx-fio', '--cap-venc-listra': '--flx-venc-listra' }
  const SEM_PAR = ['--cap-zebra-v', '--cap-valor-v', '--cap-gh-v']
  it('cada token --cap-* claro está no <style> da lei, por VALOR', () => {
    const t = tokens(ROOT_CAP)
    expect(Object.keys(t).length).toBeGreaterThan(60)
    for (const [k, v] of Object.entries(t)) {
      if (k in FORA_DA_LEI || SEM_PAR.includes(k)) continue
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
  const TELAS = ['components/contas-pagar/lei/MesaViva.tsx', 'components/contas-pagar/lei/MeioDaConta.tsx', 'components/contas-pagar/lei/ListaDaLei.tsx', 'components/contas-pagar/lei/FiltroDaMesa.tsx', 'components/contas-pagar/lei/PecasDaLei.tsx', 'app/(dashboard)/contas-a-pagar/page.tsx', 'components/contas-pagar/PayableEmptyState.tsx']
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
    const h = renderToStaticMarkup(<CartoesDoTopo medidas={medidas(0)} totalEmAberto={OURO.abertas.total} onEscolherEscopo={NADA} pagas={pagas} radar={montarRadar(abertasDoDossie(), '2026-12-09')} onResolver={NADA} />)
    const venc = h.slice(h.indexOf('data-testid="cartao-escopo-VENCIDA"'), h.indexOf('data-testid="cartao-escopo-VENCE_HOJE"'))
    expect(venc).toContain('data-tom="verde"')
    expect(venc).toContain('R$ 0,00')
    expect(venc).toContain('0 contas ✓')
    expect(h).toContain('142 · banco 118 ✓ · caixa 24 ✓ · aguard. 0')
    expect(h).toMatch(/semana 33 · <span[^>]*>45\.416,65<\/span>/)
    expect(h).toContain('R$ 162.114,57')
    // ③ a trava fica de pé: só aparece quando NÃO fecha
    expect(h).not.toContain('data-soma-nao-fecha')
    const torto = renderToStaticMarkup(<CartoesDoTopo medidas={medidas(0)} totalEmAberto={1} onEscolherEscopo={NADA} pagas={pagas} radar={null} onResolver={NADA} />)
    expect(torto).toContain('data-soma-nao-fecha')
    // com vencida: rose (o tom muda, o número continua)
    const comVenc = renderToStaticMarkup(<CartoesDoTopo medidas={medidas(500)} totalEmAberto={OURO.abertas.total + 500} onEscolherEscopo={NADA} pagas={pagas} radar={null} onResolver={NADA} />)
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
    // ⛔ R153⑤ (v1.4) — VENCIDAS na MESMA régua dos dias: 400 ao lado do maior dia (13.879,05 = 112px) = 3px
    // (o piso do gabarito), nunca o teto; o além (116 mil) NÃO puxa a régua e fica no teto fixo (116)
    const alturas = [...html.matchAll(/data-altura="(\d+)"|data-sem-barra/g)].map((m) => (m[1] ? Number(m[1]) : 0))
    expect(alturas).toHaveLength(16)
    expect(alturas[0]).toBe(3)
    expect(Math.max(...alturas.slice(1, 15))).toBe(112)
    expect(alturas[alturas.length - 1]).toBe(116)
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
      // ⭐ v1.4 — a TROCA autorizada pelo dono: a seção sai, a PONTE entra (a casa das faturas/parcelas é o fluxo)
      'ponte "tudo que vence" → fluxo de caixa (a seção DeOutrasTelas morre aqui — a casa é o fluxo)': () => {
        expect(PAGINA).not.toMatch(/DeOutrasTelas/)
        expect(PAGINA).toMatch(/href=\{`\/empresas\/\$\{empresaId\}\/fluxo-caixa`\}[^>]*data-testid="ponte-fluxo-de-caixa"/)
        expect(PAGINA).toContain('tudo que vence (faturas + empréstimos) → fluxo de caixa')
      },
      'cards ver →': () => expect(MV).toContain('ver →'),
      'banner sem categoria': () => expect(PAGINA).toMatch(/<BannerVarrer\b/),
      'empty state com números': () => expect(PAGINA).toContain('<PayableEmptyState kind="zerada"'),
    }
    expect(LEI_MANTIDOS).toHaveLength(36)
    expect(Object.keys(PROVA).sort()).toEqual([...LEI_MANTIDOS].sort())
    for (const m of LEI_MANTIDOS) PROVA[m]()
  })
  it('R157 — o banner É porta (abre o VARRER inline) e mostra o número e a maior', () => {
    const b = renderToStaticMarkup(<BannerVarrer total={{ n: OURO.semCategoria.n, v: OURO.semCategoria.total }} maior={{ id: 'x', nome: 'BOX PAPER EMBALAGENS LTDA', semDono: false, supplierId: 's', vencimento: '2027-01-29', valor: OURO.semCategoria.maior, outras: 3, sugestao: null, semCategoria: true, categoryId: null, meio: null, outrasSemMeio: 0, sugestaoMeio: null }} onAbrir={NADA} aberto={false} />)
    expect(b).toContain('62 contas sem categoria · R$ 117.476,84 · maior: BOX PAPER EMBALAGENS LTDA 5.975,72')
    expect(b).toContain('varrer as 62 →')
    expect(renderToStaticMarkup(<BannerVarrer total={{ n: 0, v: 0 }} maior={null} onAbrir={NADA} aberto={false} />)).toBe('')
    expect(PAGINA).toMatch(/<PainelVarrer\b/)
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
  const html = renderToStaticMarkup(<RadarDasContas radar={R} diaAberto={null} onDia={NADA} onVencidas={NADA} onAlem={NADA} painel={null} />)
  const colunas = [...html.matchAll(/data-altura="(\d+)"|data-sem-barra/g)].map((m) => (m[1] ? Number(m[1]) : 0))

  it('P18 no motor: as 5 peças (vencidas · hoje · semana sex→qua · qui17→qua23 · além) = 163.317,55 · 90 ao centavo', () => {
    expect(R.vencido).toMatchObject({ n: W.vencidas.n, v: W.vencidas.total, desde: '2026-12-09' })
    expect([R.dias[0].n, R.dias[0].v]).toEqual([W.hoje.n, W.hoje.v])
    expect(R.semana).toEqual({ n: W.semanaSexQua.n, v: W.semanaSexQua.v })
    const resto = R.dias.slice(7)
    expect([resto.reduce((t, x) => t + x.n, 0), r2(resto.reduce((t, x) => t + x.v, 0))]).toEqual([W.restoQui17aQua23.n, W.restoQui17aQua23.v])
    expect({ n: R.alem.n, v: R.alem.v }).toEqual(W.alem2412)
    expect(R.total).toEqual({ n: W.nAberto, v: W.totalAberto })
  })

  it('R153⑤ PROVA DE PIXEL: altura(vencidas)/altura(hoje) ≈ 1.202,98/13.879,05 (±1px) — e as 16 colunas = o gabarito da lei (±1px)', () => {
    const hv = Number(html.match(/data-coluna-vencidas="true"[\s\S]*?height:(\d+)px/)![1])
    const hh = Number(html.match(/data-hoje="true"[\s\S]*?height:(\d+)px/)![1])
    expect(Math.abs(hv - hh * (W.vencidas.total / W.hoje.v))).toBeLessThanOrEqual(1)
    expect(hv).toBeLessThan(hh / 5) // 1.203 fica BAIXINHA ao lado de 13.879 — a listra destaca, nunca o tamanho
    expect(GABARITO).toHaveLength(16)
    expect(colunas).toHaveLength(16)
    GABARITO.forEach((g, i) => expect(Math.abs(colunas[i] - g.h), `${g.rl}: tela ${colunas[i]} × lei ${g.h}`).toBeLessThanOrEqual(1))
    // a cor destaca: rose + listra + rótulo
    const venc = html.slice(html.indexOf('data-coluna-vencidas'), html.indexOf('data-dia-radar'))
    expect(venc).toContain('var(--cap-venc-listra)')
    expect(venc).toContain('VENCIDAS')
    expect(venc).toContain('color:var(--cap-ros)')
  })

  it('R152 — dom 20 (R$ 0): mostra "0" em cima e NENHUMA barra', () => {
    const dom = html.slice(html.indexOf('data-dia-radar="2026-12-20"'))
    const col = dom.slice(0, dom.indexOf('</button>'))
    expect(col).toContain('>0<')
    expect(col).toContain('data-sem-barra')
    expect(col).not.toContain('data-altura')
    expect(col).not.toContain('cap-rbar')
  })

  const medidas = (venc: { n: number; v: number }, hoje: { n: number; v: number }) => ({
    VENCIDA: { contagem: venc.n, total: venc.v, rotulo: 'VENCIDAS · até 09/12' },
    VENCE_HOJE: { contagem: hoje.n, total: hoje.v, rotulo: 'VENCE HOJE · qui 10/12' },
    A_PAGAR: { contagem: W.aVencer.n, total: W.aVencer.v, rotulo: 'A VENCER · a partir de 11/12' },
  })
  const pagas = { label: 'Pagas · dezembro', total: 153812.34, contagem: 142, triade: { conciliadas: 118, noCaixa: 24, aguardando: 0 }, ativo: false, onEscolher: NADA }
  const fatia = (h: string, de: string, ate: string) => h.slice(h.indexOf(`data-testid="${de}"`), ate ? h.indexOf(`data-testid="${ate}"`) : undefined)

  it('PELE ④ — os 3 de aberto GRANDES (152px, 30px, hero 34px) com dado vivo do motor; PAGAS na régua normal', () => {
    const h = renderToStaticMarkup(<CartoesDoTopo medidas={medidas({ n: W.vencidas.n, v: W.vencidas.total }, W.hoje)} totalEmAberto={W.totalAberto} onEscolherEscopo={NADA} pagas={pagas} radar={R} onResolver={NADA} />)
    const v = fatia(h, 'cartao-escopo-VENCIDA', 'cartao-escopo-VENCE_HOJE')
    const ho = fatia(h, 'cartao-escopo-VENCE_HOJE', 'cartao-escopo-A_PAGAR')
    const av = fatia(h, 'cartao-escopo-A_PAGAR', 'cartao-pagas')
    const pg = fatia(h, 'cartao-pagas', '')
    for (const c of [v, ho, av]) { expect(c).toContain('data-big="true"'); expect(c).toContain('min-h-[152px]') }
    expect(v).toContain('md:text-[30px]'); expect(ho).toContain('md:text-[30px]'); expect(av).toContain('md:text-[34px]')
    expect(pg).not.toContain('data-big'); expect(pg).toContain('min-h-[118px]')
    // VENCIDAS: rose VIVO, as contas DENTRO, "desde", a porta
    expect(v).toContain('data-tom="ros"')
    expect(v).toContain('inset 0 3px 0 var(--cap-k-ros-fio)')
    expect(v).toContain('ABATEDOURO GALLAS LTDA · <span class="tabular-nums" data-conta="1002.98">1.002,98</span>')
    expect(v).toContain('&quot;manutenção&quot; · <span class="tabular-nums" data-conta="200">200,00</span>')
    expect(v).toContain('2 contas · desde qua 09 · ')
    expect(v).toContain('data-testid="vencidas-resolver"')
    expect(v).not.toContain('data-vencidas-mais')
    // VENCE HOJE: amanhã · sex 11 · 7.268,36
    expect(ho).toMatch(/amanhã · sex 11 · <span[^>]*>7\.268,36<\/span>/)
    expect(R.dias[1].v).toBe(W.amanha.v)
    expect(ho).toContain('11 contas · ')
    // A VENCER: pico · sex 18 · 18.041 + a semana sex→qua
    expect(av).toMatch(/pico · sex 18 · <span[^>]*>18\.041<\/span>/)
    expect(av).toMatch(/semana 28 · <span[^>]*>44\.883,45<\/span>/)
    expect(av).toContain('77 contas · ')
    // a Σ fecha → a trava fica quieta
    expect(h).not.toContain('data-soma-nao-fecha')
  })

  it('PELE ④ — 3+ vencidas: as 2 MAIORES + "+N contas"; zerada: verde-calmo SEM chips; hoje sem conta: "próxima"', () => {
    const tres = montarRadar([...abertasDe1012(), { dueDate: new Date('2026-12-02T00:00:00Z'), amount: 50, categoryId: 'c', nome: 'PEQUENA' }, { dueDate: new Date('2026-12-05T00:00:00Z'), amount: 5000, categoryId: 'c', nome: 'GRANDE' }], '2026-12-10')
    const h3 = renderToStaticMarkup(<CartoesDoTopo medidas={medidas({ n: 4, v: r2(W.vencidas.total + 5050) }, W.hoje)} totalEmAberto={r2(W.totalAberto + 5050)} onEscolherEscopo={NADA} pagas={pagas} radar={tres} onResolver={NADA} />)
    const v3 = fatia(h3, 'cartao-escopo-VENCIDA', 'cartao-escopo-VENCE_HOJE')
    expect(v3.match(/data-vencida-no-card=/g)).toHaveLength(2)
    expect(v3).toContain('GRANDE · ')
    expect(v3).toContain('ABATEDOURO GALLAS LTDA · ')
    expect(v3).not.toContain('PEQUENA')
    expect(v3).toContain('+2 contas')
    expect(v3).toContain('desde qua 02')
    // zerada
    const semVenc = montarRadar(abertasDe1012().filter((a) => a.dueDate && a.dueDate.toISOString() >= '2026-12-10'), '2026-12-10')
    const h0 = renderToStaticMarkup(<CartoesDoTopo medidas={medidas({ n: 0, v: 0 }, W.hoje)} totalEmAberto={r2(W.totalAberto - W.vencidas.total)} onEscolherEscopo={NADA} pagas={pagas} radar={semVenc} onResolver={NADA} />)
    const v0 = fatia(h0, 'cartao-escopo-VENCIDA', 'cartao-escopo-VENCE_HOJE')
    expect(v0).toContain('data-tom="verde"'); expect(v0).toContain('R$ 0,00'); expect(v0).toContain('0 contas ✓')
    expect(v0).not.toContain('data-kmini'); expect(v0).not.toContain('resolver')
    // hoje sem conta: R$ 0,00 · 0 e o chip vira "próxima"
    const semHoje = montarRadar(abertasDe1012().filter((a) => a.dueDate?.toISOString().slice(0, 10) !== '2026-12-10'), '2026-12-10')
    const hh = renderToStaticMarkup(<CartoesDoTopo medidas={medidas({ n: W.vencidas.n, v: W.vencidas.total }, { n: 0, v: 0 })} totalEmAberto={r2(W.totalAberto - W.hoje.v)} onEscolherEscopo={NADA} pagas={pagas} radar={semHoje} onResolver={NADA} />)
    const ho0 = fatia(hh, 'cartao-escopo-VENCE_HOJE', 'cartao-escopo-A_PAGAR')
    expect(ho0).toContain('R$ 0,00'); expect(ho0).toContain('0 contas')
    expect(ho0).toMatch(/próxima · sex 11 · <span[^>]*>7\.268,36<\/span>/)
    expect(ho0).not.toContain('amanhã')
  })

  it('"resolver →" abre o painel das VENCIDAS no radar (rose, as contas com "vencida"), e a página rola até ele', () => {
    const p = renderToStaticMarkup(<PainelDoDia dia={diaDasVencidas(R)} linhas={[{ id: 'a', favorecido: 'ABATEDOURO GALLAS LTDA', semNome: false, valor: 1002.98 }, { id: 'b', favorecido: 'manutenção', semNome: true, valor: 200 }]} carregando={false} onFechar={NADA} acoes={() => null} />)
    expect(p).toContain('data-painel-do-dia="vencidas"')
    expect(p).toContain('VENCIDAS · R$ 1.202,98 · 2 contas')
    expect(p).toContain('var(--cap-dia-venc)')
    expect(p.match(/>vencida</g)).toHaveLength(2)
    const PAGINA = ler('app/(dashboard)/contas-a-pagar/page.tsx')
    expect(PAGINA).toContain('onResolver={abrirVencidas}')
    expect(PAGINA).toContain("escopo: 'VENCIDA', limit: '100'")
    expect(PAGINA).toMatch(/const abrirVencidas = \(\) => \{[^}]*setDiaAberto\(diaDasVencidas\(radar\)\)[^}]*scrollIntoView/)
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
  const faixa = renderToStaticMarkup(<FaixaComoVamosPagar dados={ESTADO} ativo={null} onDefinir={NADA} onMeio={NADA} />)
  const caixa = (id: string) => { const i = faixa.indexOf(`data-caixa-do-meio="${id}"`); return faixa.slice(i, faixa.indexOf('</button>', i)) }

  it('os 4 meios da lei são os da lib (boleto · pix · dinheiro · cartão), e o sem meio é estado próprio', () => {
    expect(L.meios).toEqual(['boleto', 'pix', 'dinheiro', 'cartão'])
    expect(MEIOS).toEqual(['boleto', 'pix', 'dinheiro', 'cartao'])
    expect(L.nasceComPergunta).toHaveLength(4)
  })

  it('⑤ ESTADO INICIAL HONESTO: "COMO VAMOS PAGAR · AS 90 ABERTAS"; sem meio ⚠ 163.317,55 · 90 contas · definir →; os 4 em R$ 0,00 · 0 contas', () => {
    expect(faixa).toContain('COMO VAMOS PAGAR · AS 90 ABERTAS')
    expect(caixa('sem')).toContain('sem meio ⚠')
    expect(caixa('sem')).toContain('163.317,55')
    expect(caixa('sem')).toContain('90 contas · <span class="font-extrabold">definir →</span>')
    for (const m of MEIOS) {
      expect(caixa(m), m).toContain('R$ 0,00')
      expect(caixa(m), m).toContain('>0 contas<')
    }
    expect(faixa).not.toContain('data-meio-nao-fecha') // Σ fecha
  })

  it('④ o FATO: "pagas no caixa dez = dinheiro ✓ · 24 · 12.165,37" (o número da lei, o mesmo do card PAGAS)', () => {
    expect(faixa).toMatch(/pagas no caixa dez = dinheiro ✓ · 24 · <span[^>]*>12\.165,37<\/span>/)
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

  it('a LINHA da mesa leva o chip na coluna PAGAMENTO ("aberta" + "meio ⌄"; a paga no cofre "dinheiro ✓")', () => {
    const props = { empresaId: 'e', grupos: [], paramsBase: () => new URLSearchParams(), status: 'PENDING', coluna: null, onColuna: NADA, versao: 0, fechados: new Set(), onAlternar: NADA, selection: {}, onSelection: NADA, onValores: NADA, onLinhas: NADA, onTotal: NADA, pagasMeta: { mes: '2026-12', triade: { conciliadas: 0, noCaixa: 0, aguardando: 0 } }, categorias: [], contas: [], abrirLinha: null, onAbrirLinha: NADA, onEdit: NADA, onMarkPaid: NADA, onMarkUnpaid: NADA, onEfetivar: NADA, onAgendarRepeticao: NADA, onDuplicate: NADA, onDelete: NADA, onCategoria: NADA, onDeclarar: NADA, onMeio: NADA } as unknown as ListaDaLeiProps
    const base = { description: 'x', amount: 1002.98, status: 'PENDING', category: null, supplier: { razaoSocial: 'ABATEDOURO GALLAS LTDA', nomeFantasia: null }, employee: null }
    const aberta = renderToStaticMarkup(<LinhaDaLeiView {...props} row={{ ...base, id: 'a', dueDate: '2026-12-09T00:00:00.000Z', paymentDate: null, bankAccount: null, meioPlanejado: null } as never} />)
    const pag = aberta.slice(aberta.indexOf('data-pagamento'))
    expect(pag.slice(0, pag.indexOf('data-meio-da-linha') + 400)).toMatch(/aberta[\s\S]*meio ⌄/)
    expect(aberta).toContain('data-testid="row-meio-a"')
    const cofre = renderToStaticMarkup(<LinhaDaLeiView {...props} row={{ ...base, id: 'c', status: 'RECONCILED', dueDate: '2026-12-07T00:00:00.000Z', paymentDate: '2026-12-07T00:00:00.000Z', bankAccount: { id: 'b', name: 'caixa loja/cofre', accountType: 'CASH' }, meioPlanejado: null } as never} />)
    expect(cofre).toContain('dinheiro ✓')
    expect(cofre).not.toContain('data-testid="row-meio-c"')
  })

  it('③ o FILTRO "meio: todos ⌄" está na mesa e oferece os 4 + sem meio; a página manda `meio` pra lista E pro export', () => {
    const mesa = renderToStaticMarkup(<FiltroDaMesa aba="TODAS" contagens={{ TODAS: null, VENCIDA: 2, VENCE_HOJE: 11, A_PAGAR: 77, PAGA: 142 }} onAba={NADA} q="" onQ={NADA}
      dataDe="" dataAte="" onPeriodo={NADA} status="PENDING" onStatus={NADA} onRecorte={NADA} onMeio={NADA} visoes={[]} visaoAtiva={null} onVisao={NADA}
      onNovaVisao={NADA} onRenomearVisao={NADA} onDuplicarVisao={NADA} onApagarVisao={NADA} ativo={false} onLimpar={NADA} todosRecolhidos={false} onRecolher={NADA} total={{ n: 90, v: 163317.55 }} />)
    expect(mesa).toMatch(/data-testid="filter-meio"[^>]*>meio: <b[^>]*>todos<\/b> ⌄/)
    const PAGINA = ler('app/(dashboard)/contas-a-pagar/page.tsx')
    expect(PAGINA).toContain("if (filters.meio) qs.set('meio', filters.meio)")
    expect(PAGINA).toContain("if (filters.meio) sp.set('meio', filters.meio)")
    expect(PAGINA).toContain('onMeio={darMeioNaLinha}')
    // ordem da lei: a faixa logo depois do QUANDO VENCE e antes do banner
    expect(PAGINA.indexOf('<FaixaComoVamosPagar')).toBeGreaterThan(PAGINA.indexOf('<QuandoVenceCard'))
    expect(PAGINA.indexOf('<FaixaComoVamosPagar')).toBeLessThan(PAGINA.indexOf('<BannerVarrer'))
  })

  it('① a ENTRADA pergunta: avulsa (4 chips + vazio; regra/sugestão MARCADAS), folha (1× pro lote), revisão do import (por linha)', () => {
    const e = renderToStaticMarkup(<EscolhaDoMeio valor="pix" onEscolher={NADA} sugestao={{ meio: 'pix', vezes: 3 }} />)
    expect(e.match(/data-escolha=/g)).toHaveLength(5)
    expect(e).toContain('sugestão · visto 3×')
    expect(renderToStaticMarkup(<EscolhaDoMeio valor={null} onEscolher={NADA} regra="boleto" />)).toContain('pela regra · boleto')
    expect(renderToStaticMarkup(<EscolhaDoMeio valor={null} onEscolher={NADA} />)).not.toMatch(/sugestão|pela regra/)
    expect(ler('app/(dashboard)/contas-a-pagar/nova/page.tsx')).toContain('sugestao={baseDoMeio.sugestao} regra={baseDoMeio.regra} />')
    expect(ler('app/(dashboard)/contas-a-pagar/nova/page.tsx')).toContain('meioPlanejado: meio,')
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
    const MV = ler('components/contas-pagar/lei/MesaViva.tsx')
    expect(MV).toContain("acao: 'dar-meio'")
    expect(MV).toContain("acao: 'aplicar-outras-meio'")
    expect(MV).toContain("acao: f.campo === 'meio' ? 'desfazer-meio' : 'desfazer'")
    expect(MV).toMatch(/<MeioNaLinha meio=\{l\.meio\} fato=\{false\} onEscolher=\{\(m\) => void darMeioAqui\(l, m\)\}/)
    const PAGINA = ler('app/(dashboard)/contas-a-pagar/page.tsx')
    expect(PAGINA).toMatch(/onDefinir=\{\(\) => \{ setFocoDoVarrer\('meio'\); setVarrerAberto\(true\)/)
  })
})
