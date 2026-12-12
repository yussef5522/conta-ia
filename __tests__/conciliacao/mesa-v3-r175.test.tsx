/**
 * ⭐⭐⭐ R175 — A FEITA SAI DE CENA SOZINHA (12/12/2026, lei `docs/mesa-emenda-referencia-v3.html`).
 * Provas 2–4 do mini-sprint. ⚠️ A suíte roda em `node` (sem DOM): o relógio da despedida é PURO (o `agora` vem
 * de fora) e a mesa o USA — os guards de USO leem a fonte SEM comentário. O "suave, sem pulo" de verdade só se
 * vê no navegador (é do dono); aqui se prova o prazo, a pausa, o J, o U no MESMO índice, o contador e a régua.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { semComentarios } from '../regras-ui/_leitura-de-fonte'
import {
  ordemQueNaoFoge, armarFeitas, segurarFeita, soltarFeita, feitasVencidas, proximoVencimento, duracaoDoColapso,
  desenhoSemAsQueForam, ativaDepoisDoColapso, PRAZO_DA_FEITA_MS, COLAPSO_DA_FEITA_MS, type RelogioDasFeitas,
} from '@/lib/conciliacao/regua-da-mesa'

const MESA = semComentarios(readFileSync(join(process.cwd(), 'components/conciliacao/mesa/mesa-de-dois-livros.tsx'), 'utf8'))
/** o corpo de um `const nome = useCallback(...)` até o fecho dele */
const corpo = (inicio: string) => { const i = MESA.indexOf(inicio); expect(i, inicio).toBeGreaterThan(-1); return MESA.slice(i, MESA.indexOf('\n  }, [', i)) }
const VAZIO: RelogioDasFeitas = new Map()

describe('⭐⭐ prova 2 — R175 ① o prazo: ~5s no lugar, depois a despedida', () => {
  it('o prazo é ~5s e o colapso é curto (R158)', () => {
    expect(PRAZO_DA_FEITA_MS).toBe(5_000)
    expect(COLAPSO_DA_FEITA_MS).toBeGreaterThan(0)
    expect(COLAPSO_DA_FEITA_MS).toBeLessThanOrEqual(500)
  })
  it('armada em t=0: viva em 4.999, vence em 5.000 — e o próximo vencimento é o único timer', () => {
    const m = armarFeitas(VAZIO, ['b'], 0)
    expect(feitasVencidas(m, 4_999)).toEqual([])
    expect(feitasVencidas(m, 5_000)).toEqual(['b'])
    expect(proximoVencimento(m, 1_000)).toBe(4_000)
    expect(proximoVencimento(VAZIO, 0)).toBeNull()
  })
})

describe('⭐⭐ prova 2 — R175 ② mouse OU foco SEGURA; saiu, retoma do que restava', () => {
  it('mouse em cima em t=2s: nunca vence enquanto segura; soltou em t=10s → vence em t=13s (restavam 3s)', () => {
    let m = armarFeitas(VAZIO, ['b'], 0)
    m = segurarFeita(m, 'b', 'mouse', 2_000)
    expect(feitasVencidas(m, 60_000)).toEqual([])
    expect(proximoVencimento(m, 60_000)).toBeNull()
    m = soltarFeita(m, 'b', 'mouse', 10_000)
    expect(feitasVencidas(m, 12_999)).toEqual([])
    expect(feitasVencidas(m, 13_000)).toEqual(['b'])
  })
  it('mouse E foco: tirar só o mouse ainda segura (o foco do teclado está nela)', () => {
    let m = armarFeitas(VAZIO, ['b'], 0)
    m = segurarFeita(m, 'b', 'mouse', 1_000)
    m = segurarFeita(m, 'b', 'foco', 1_500)
    m = soltarFeita(m, 'b', 'mouse', 2_000)
    expect(feitasVencidas(m, 60_000)).toEqual([])
    m = soltarFeita(m, 'b', 'foco', 60_000)
    expect(feitasVencidas(m, 64_000)).toEqual(['b'])
  })
  it('a mesa USA: a FEITA segura no mouseenter/focus e solta no mouseleave/blur (fora dela)', () => {
    expect(MESA).toContain("onMouseEnter={() => segurar(l.id, 'mouse')} onMouseLeave={() => largar(l.id, 'mouse')}")
    expect(MESA).toContain("onFocus={() => segurar(l.id, 'foco')}")
    expect(MESA).toContain("largar(l.id, 'foco')")
    const timer = MESA.slice(MESA.indexOf('const ms = proximoVencimento(relogio, Date.now())'))
    expect(timer).toMatch(/^const ms = proximoVencimento\(relogio, Date\.now\(\)\)[\s\S]*?const v = feitasVencidas\(relogio, Date\.now\(\)\)\s*if \(v\.length\) despedir\(v\)/)
  })
})

describe('⭐⭐ prova 2 — R175 ①③④ nada reordena · J despede já · U ressuscita no MESMO índice · contador no colapso', () => {
  it('o buraco fecha sem reordenar: o desenho é a MESMA ordem, só sem a que foi', () => {
    const ids = ['z', 'b', 'm', 'a']
    expect(desenhoSemAsQueForam(ids, new Set(['b']))).toEqual(['z', 'm', 'a'])
    expect(desenhoSemAsQueForam(ids, new Set())).toEqual(ids)
  })
  it('a ativa continua sendo a MESMA linha quando o buraco acima fecha (e a que saiu cede o lugar à de baixo)', () => {
    const ids = ['a', 'b', 'c', 'd']
    expect(ativaDepoisDoColapso(ids, 3, new Set(['b']))).toBe(2)  // era d, segue d
    expect(ativaDepoisDoColapso(ids, 0, new Set(['b']))).toBe(0)  // acima do buraco: não mexe
    expect(ativaDepoisDoColapso(ids, 1, new Set(['b']))).toBe(1)  // a ativa saiu → a de baixo (c) toma o lugar
    expect(ativaDepoisDoColapso(ids, 3, new Set(['d']))).toBe(2)  // a última saiu → a de cima
  })
  it('U ressuscita no MESMO índice: a que se despediu segue na ordem guardada e volta viva onde estava', () => {
    const inicio = ordemQueNaoFoge({ anterior: null, vivas: ['a', 'b', 'c', 'd'], feitas: new Set() })
    // b resolvida: sai da caixa (recarga não a traz), fica FEITA; depois se despede
    const comB = ordemQueNaoFoge({ anterior: inicio, vivas: ['a', 'c', 'd'], feitas: new Set(['b']) })
    expect(desenhoSemAsQueForam(comB, new Set(['b']))).toEqual(['a', 'c', 'd'])
    // uma recarga em fundo NOUTRA ordem enquanto ela está fora do desenho: ela não perde o lugar
    const recarga = ordemQueNaoFoge({ anterior: comB, vivas: ['d', 'c', 'a'], feitas: new Set(['b']) })
    // U: a recarga a traz viva e SÓ DEPOIS ela deixa de ser FEITA
    const desfeita = ordemQueNaoFoge({ anterior: recarga, vivas: ['d', 'b', 'c', 'a'], feitas: new Set() })
    expect(desfeita.indexOf('b')).toBe(inicio.indexOf('b'))
    expect(desfeita).toEqual(['a', 'b', 'c', 'd'])
  })
  it('a mesa USA: o desenho tira só as que FORAM; a despedida as põe em `foram` (nunca apaga a FEITA da ordem)', () => {
    expect(MESA).toContain('return desenhoSemAsQueForam(ids, foram).flatMap((id) => {')
    const embora = corpo('const irEmbora = useCallback(')
    expect(embora).toContain('setForam((f) => new Set([...f, ...saem]))')
    expect(embora).toContain('setAtiva((a) => ativaDepoisDoColapso(desenho, a, saem))')
    expect(embora).not.toContain('setFeitasNoLugar')
  })
  it('U: a FEITA só deixa de ser FEITA DEPOIS da recarga (senão cairia fora da ordem e voltaria no FIM) e volta ABERTA', () => {
    const d = corpo('const desfazerFeito = useCallback(')
    const recarga = d.indexOf('await carregar()')
    expect(recarga).toBeGreaterThan(-1)
    for (const depois of ['setFeitasNoLugar((m) => { const n = new Map(m); n.delete(f.linhaId); return n })', 'setForam((s) => { const n = new Set(s); n.delete(f.linhaId); return n })', 'ressuscitar.current = f.linhaId']) {
      expect(d.indexOf(depois), depois).toBeGreaterThan(recarga)
    }
    expect(MESA).toMatch(/const i = naTela\.findIndex\(\(x\) => x\.l\.id === id && !x\.feita\)\s*if \(i >= 0\) \{ ressuscitar\.current = null; setAtiva\(i\) \}/)
  })
  it('J despede as FEITAS na hora (a esteira limpa atrás) e só então anda', () => {
    const j = corpo('const irParaProxima = useCallback(')
    expect(j.indexOf('despedir([...relogio.keys()])')).toBeGreaterThan(-1)
    expect(j.indexOf('despedir([...relogio.keys()])')).toBeLessThan(j.indexOf('setAtiva(k)'))
  })
  it('o contador "conciliadas · N" sobe NO colapso — nunca no gesto, no lote nem na marcação da FEITA', () => {
    expect(corpo('const irEmbora = useCallback(')).toContain('void contarConciliadas()')
    for (const fn of ['const executarAgora = useCallback(', 'const sairDaTela = useCallback(', 'const marcarFeita = useCallback(', 'const gravarLote = useCallback(', 'const despedir = useCallback(']) {
      expect(corpo(fn), fn).not.toContain('contarConciliadas')
    }
    // os únicos que releem: a abertura da mesa, a despedida, o U (que a traz de volta) e a vista das conciliadas
    // quando ELA mudou a mesa (desfazer lá — R114, pré-existente)
    expect(MESA.split('void contarConciliadas()').length - 1).toBe(4)
    expect(MESA).toContain('onMudouAMesa={() => { void carregar(); void contarConciliadas() }}')
  })
})

describe('⭐⭐ prova 3 — R175 ⑤ SÓ a FEITA-COMPLETA se despede; o estado intermediário FICA', () => {
  it('a intermediária nunca entra no relógio: nada a despede, por mais tempo que passe', () => {
    // a b é completa (saiu da caixa); a c foi "categorizada, mas sem vínculo" — o servidor disse que FICA
    // (`ok-nunca-mente.integration.test.ts`: CATEGORIA sem vínculo → saiuDaCaixa=false, AVISO_CATEGORIZADA_SEM_VINCULO)
    const m = armarFeitas(VAZIO, ['b'], 0)
    expect(feitasVencidas(m, 1e9)).toEqual(['b'])
    expect(m.has('c')).toBe(false)
  })
  it('a mesa USA: o relógio só arma com `completa`; "gravou, mas fica" não vira FEITA; a ponte pulada é intermediária', () => {
    expect(corpo('const marcarFeita = useCallback(')).toContain('if (completa) setRelogio((m) => armarFeitas(m, ls.map((l) => l.id), Date.now()))')
    expect(MESA).toMatch(/else if \(r\.saiuDaCaixa\) sairDaTela\(\[l\.id\], l\)\s*else setErros\(\(x\) => \(\{ \.\.\.x, \[l\.id\]: `gravou ✓ — mas a linha fica:/)
    expect(MESA).toContain("marcarFeita([ponte.linha], false)")
    expect(MESA.split('armarFeitas(').length - 1).toBe(1) // ninguém arma por fora da marcação
  })
  it('R175 ⑦ o lote se despede pela MESMA régua (marcarFeita completa, sem caminho próprio)', () => {
    const l = corpo('const gravarLote = useCallback(')
    expect(l).toMatch(/marcarFeita\(ids\.filter\(\(id\) => !pediram\.has\(id\)\)[^\n]*\)\) \}/)
    expect(l).not.toContain(', false)')
  })
})

describe('⭐ prova 4 — reduced-motion: a despedida é INSTANTÂNEA', () => {
  it('a régua: com a preferência, 0ms; sem ela, o colapso suave', () => {
    expect(duracaoDoColapso(true)).toBe(0)
    expect(duracaoDoColapso(false)).toBe(COLAPSO_DA_FEITA_MS)
  })
  it('a mesa USA: lê a preferência do sistema e, em 0ms, vai embora sem passar por `saindo` (sem animação)', () => {
    expect(MESA).toContain("window.matchMedia?.('(prefers-reduced-motion: reduce)').matches")
    const d = corpo('const despedir = useCallback(')
    expect(d).toContain('const ms = duracaoDoColapso(prefereMenosMovimento())')
    expect(d).toMatch(/if \(ms === 0\) \{ irEmbora\(ids\); return \}\s*setSaindo/)
    expect(MESA).toContain('motion-reduce:transition-none')
  })
  it('o colapso é altura → 0 com opacity/transform, e o gap da lista fecha junto (nada pula no fim)', () => {
    expect(MESA).toContain("gridTemplateRows: sai ? '0fr' : '1fr', opacity: sai ? 0 : 1, transform: sai ? 'scale(.98)' : 'none', marginBottom: sai ? -12 : 0")
    expect(MESA).toContain('data-linhas-da-mesa')
    expect(MESA).toMatch(/className="flex flex-col gap-3" data-linhas-da-mesa/) // gap-3 = 12px = o margin negativo
  })
})
