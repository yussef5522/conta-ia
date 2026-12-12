/**
 * ⭐⭐⭐ A LEI DA TELA DE VENDAS (R142–R146, 08/12/2026) — o guard ABRE `docs/vendas-referencia-v1.html`.
 *
 * *"Enquanto o mock vive no Downloads, 'igual ao mock' é memória minha — e memória é o que falha."*
 * Aqui a lei é lida do arquivo versionado: os tokens POR VALOR (extraídos do CSS dela), a prosa
 * (só o que a lei escreveu, ou dentro do ⓘ), os órgãos (R95: os 8 atuais atravessam) e as portas.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { semComentarios } from '../regras-ui/_leitura-de-fonte'

const R = (p: string) => join(process.cwd(), p)
const LEI = readFileSync(R('docs/vendas-referencia-v1.html'), 'utf8')
const CSS_LEI = LEI.match(/<style>([\s\S]*?)<\/style>/)![1]
const GLOBALS = readFileSync(R('app/globals.css'), 'utf8')
const MODULO = readFileSync(R('app/(dashboard)/empresas/[id]/vendas/vendas.module.css'), 'utf8')
const TELA = semComentarios(readFileSync(R('app/(dashboard)/empresas/[id]/vendas/page.tsx'), 'utf8'))

/** a regra CSS da lei para um seletor exato (ex.: `.k.hero`) */
const regraDaLei = (sel: string) => {
  const i = CSS_LEI.indexOf(`${sel}{`)
  expect(i, `a lei tem o seletor ${sel}`).toBeGreaterThan(-1)
  return CSS_LEI.slice(i, CSS_LEI.indexOf('}', i))
}
const hexes = (s: string) => [...s.matchAll(/#[0-9A-Fa-f]{6}\b/g)].map((m) => m[0].toUpperCase())
const varDaLei = (nome: string) => CSS_LEI.match(new RegExp(`${nome}:(#[0-9A-Fa-f]{6})`))![1].toUpperCase()
/** o valor CLARO de um token `--vnd-*` no globals.css (o 1º `:root` que o declara) */
const token = (nome: string) => {
  const m = GLOBALS.match(new RegExp(`:root \\{[^}]*?${nome}: (#[0-9A-Fa-f]{6})`))
  expect(m, `o token ${nome} existe no :root`).toBeTruthy()
  return m![1].toUpperCase()
}

describe('a lei é a lei (PASSO 0-A)', () => {
  it('título exato e os 14 pinos executam verdes (v1.1)', () => {
    expect(LEI).toContain('<title>VENDAS (um número só) — referência v1 APROVADA</title>')
    const scripts = [...LEI.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
    const saida: string[] = []
    vm.runInNewContext(scripts[scripts.length - 1][1], { console: { log: (...a: unknown[]) => saida.push(a.join(' ')) } })
    expect(saida.join('\n')).toContain('PINOS OK — 14/14')
  })
})

describe('⭐⭐ R143 — a pele viva POR VALOR (tokens = a lei, verbatim)', () => {
  it.each([
    ['--vnd-tinta', () => varDaLei('--ink')], ['--vnd-tinta2', () => varDaLei('--ink2')], ['--vnd-tinta3', () => varDaLei('--ink3')],
    ['--vnd-linha', () => varDaLei('--line')],
    ['--vnd-sobe', () => varDaLei('--ver')], ['--vnd-sobe-bg', () => varDaLei('--verbg')],
    ['--vnd-prazo', () => varDaLei('--amb')], ['--vnd-prazo-bg', () => varDaLei('--ambbg')],
    ['--vnd-queda', () => varDaLei('--ros')], ['--vnd-queda-bg', () => varDaLei('--rosbg')],
    ['--vnd-venda', () => varDaLei('--ind')], ['--vnd-venda-bg', () => varDaLei('--indbg')],
    ['--vnd-hero-de', () => hexes(regraDaLei('.k.hero'))[0]], ['--vnd-hero-ate', () => hexes(regraDaLei('.k.hero'))[1]],
    ['--vnd-hero-rotulo', () => hexes(regraDaLei('.k.hero .kl'))[0]], ['--vnd-hero-sub', () => hexes(regraDaLei('.k.hero .ks'))[0]],
    ['--vnd-banco-de', () => hexes(regraDaLei('.k.verde'))[0]], ['--vnd-banco-ate', () => hexes(regraDaLei('.k.verde'))[1]],
    ['--vnd-banco-borda', () => hexes(regraDaLei('.k.verde'))[2]], ['--vnd-banco-ink', () => hexes(regraDaLei('.k.verde .kv'))[0]],
    ['--vnd-ouro-de', () => hexes(regraDaLei('.k.ouro'))[0]], ['--vnd-ouro-ate', () => hexes(regraDaLei('.k.ouro'))[1]],
    ['--vnd-ouro-borda', () => hexes(regraDaLei('.k.ouro'))[2]], ['--vnd-ouro-ink', () => hexes(regraDaLei('.k.ouro .kv'))[0]],
    ['--vnd-hoje-de', () => hexes(regraDaLei('.hoje'))[0]], ['--vnd-hoje-ate', () => hexes(regraDaLei('.hoje'))[1]],
    ['--vnd-hoje-rotulo', () => hexes(regraDaLei('.hoje .hl'))[0]], ['--vnd-hoje-m', () => hexes(regraDaLei('.hoje .m'))[0]],
    ['--vnd-pulso', () => hexes(regraDaLei('.pulse'))[0]],
    // v1.1 (08/12 21:24): o `.mb` #C9D2F2 do mock é a barra LAVADA que a emenda proibiu — o token morreu
    // v1.4: o dia COMUM é o gradiente #8EA0F0→#4F46E5 e o fds virou violeta #7C3AED→#4C1D95
    ['--vnd-barra-fds', () => hexes(regraDaLei('.mb'))[0]],
    ['--vnd-fds-de', () => hexes(regraDaLei('.mb.fds'))[0]], ['--vnd-fds-ate', () => hexes(regraDaLei('.mb.fds'))[1]],
    ['--vnd-recorde', () => hexes(regraDaLei('.mb.best'))[0]],
    ['--vnd-barra-hov-de', () => hexes(regraDaLei('.mb.hov'))[0]], ['--vnd-barra-hov-ate', () => hexes(regraDaLei('.mb.hov'))[1]],
    ['--vnd-fato', () => hexes(regraDaLei('.fact'))[0]],
  ])('%s = o valor da lei', (nome, daLei) => {
    expect(token(nome)).toBe((daLei as () => string)())
  })

  it('⛔ zero hex no CSS da tela — toda cor é `var(--vnd-*)` (os dois temas)', () => {
    expect(hexes(MODULO)).toEqual([])
    for (const sel of ['.hero {', '.verde {', '.ouro {', '.hoje {']) {
      const i = MODULO.indexOf(sel)
      expect(i, sel).toBeGreaterThan(-1)
      expect(MODULO.slice(i, MODULO.indexOf('}', i)), `${sel} com gradiente de token`).toMatch(/linear-gradient\(135deg, var\(--vnd-[a-z-]+\), var\(--vnd-[a-z-]+\)\)/)
    }
  })

  it('⛔ o escuro redefine os mesmos tokens (nenhum token só no claro)', () => {
    const claros = [...GLOBALS.matchAll(/:root \{([^}]*--vnd-[^}]*)\}/g)].flatMap((m) => [...m[1].matchAll(/(--vnd-[a-z0-9-]+):/g)].map((x) => x[1]))
    const escuros = new Set([...GLOBALS.matchAll(/\.dark \{([^}]*--vnd-[^}]*)\}/g)].flatMap((m) => [...m[1].matchAll(/(--vnd-[a-z0-9-]+):/g)].map((x) => x[1])))
    expect(claros.length).toBeGreaterThan(30)
    expect(claros.filter((t) => !escuros.has(t))).toEqual([])
  })
})

describe('⛔⛔ R143 — ZERO PROSA (rótulo curto; explicação só no ⓘ)', () => {
  it('todo texto visível com mais de 6 palavras está no ⓘ ou é verbatim da lei', () => {
    // fora do ⓘ: tira o corpo do <Info>…</Info> e dos <span className={s.infPop}>…</span>
    const visivel = TELA
      .replace(/<Info>[\s\S]*?<\/Info>/g, '')
      .replace(/<span className=\{s\.infPop\}>[\s\S]*?<\/span>/g, '')
      .replace(/function Info[\s\S]*$/, '')
    // ⭐ ADAPTADO pela lei v2 (`docs/vendas-referencia-v2.html`, R167, 12/12): a frase verbatim da lei VIGENTE
    //    também vale — a conferência ao centavo nasceu com as frases dela (o guard continua: prosa minha é vermelha)
    const LEI_V2 = readFileSync(R('docs/vendas-referencia-v2.html'), 'utf8')
    const textoDaLei = (LEI + ' ' + LEI_V2).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').toLowerCase()
    const longos: string[] = []
    // texto de JSX: entre o fim de uma tag (`>` que não é `=>`) e o começo de outra (`<` + letra ou `/`)
    for (const m of visivel.matchAll(/(?<![=-])>([^<>{}]*[a-zà-ú][^<>{}]*)<(?=[/A-Za-z])/gi)) {
      const t = m[1].replace(/\s+/g, ' ').trim()
      if (/\bconst\b|\breturn\b|=>|===|useState/.test(t)) continue // é código (genérico TS), não texto
      if (t.split(' ').length > 6 && !textoDaLei.includes(t.toLowerCase())) longos.push(t)
    }
    expect(longos).toEqual([])
  })
})

describe('⭐⭐ R95 — os 8 órgãos atuais atravessam, e os novos existem', () => {
  it.each(['mes-ate-agora', 'no-ritmo', 'melhor-dia', 'semana', 'vendido-recebido', 'calendario', 'como-entrou', 'dia-tipico'])(
    'órgão atual: %s', (o) => expect(TELA).toContain(`data-orgao="${o}"`),
  )
  it.each(['hoje-por-hora', 'top-produtos', 'banco-x-pdv', 'perfil'])('órgão novo: %s', (o) => expect(TELA).toContain(`data-orgao="${o}"`))
  it.each(['hoje-ao-vivo', 'caiu-no-banco', 'recibo', 'dia-aberto', 'porta-pdv', 'extrato-atrasado', 'form-regra', 'form-lancar', 'excluir-lancamento'])(
    'peça nova: %s', (t) => expect(TELA).toContain(`data-testid="${t}"`),
  )

  it('⭐ P-9 — os links pro ao-vivo da Suit e o "fechar o dia" continuam vivos (e a rota existe)', () => {
    expect(TELA).toContain('`/empresas/${id}/estoque/vendas/suit`')
    expect(TELA).toContain('ao vivo ›')
    expect(TELA).toContain('fechar o dia ›')
    expect(existsSync(R('app/(dashboard)/empresas/[id]/estoque/vendas/suit/page.tsx'))).toBe(true)
  })

  /** ⛔⛔ v1.2 (08/12 21:51): três desenhos da ponte reprovados — o painel MORRE da tela, em QUALQUER forma */
  it('⛔⛔ a ponte em equação MORREU: nem fixa, nem no clique, nem o CSS dela', () => {
    for (const morta of ['PonteDoBalcao', 'data-testid="ponte"', 'ponteAberta', 's.ponte', 's.pn', 'do balcão ao banco']) {
      expect(TELA, `a ponte voltou: ${morta}`).not.toContain(morta)
    }
    expect(MODULO).not.toMatch(/\.ponte \{|\.pn \{|\.px \{/)
  })

  it('⭐ o dia aberto usa o detalhe-dia que nenhuma tela chamava', () => {
    expect(TELA).toContain('/vendas/dia?de=')
  })
})

describe('⛔⛔ R144 — UM mapa de rótulo do meio', () => {
  it('a tela usa `rotuloDoMeio`, e o `toLowerCase` do meio morreu', () => {
    expect(TELA).toContain('rotuloDoMeio(')
    expect(TELA).not.toMatch(/meio\.toLowerCase\(\)/)
  })
  it('o 3º mapa (FORMA_META) não existe em lugar nenhum do código', () => {
    const achados: string[] = []
    const varrer = (dir: string) => {
      for (const f of readdirSync(R(dir))) {
        const p = join(dir, f)
        if (statSync(R(p)).isDirectory()) { if (!['node_modules', '.next', '__tests__'].includes(f)) varrer(p); continue }
        if (/\.(ts|tsx)$/.test(f) && semComentarios(readFileSync(R(p), 'utf8')).includes('FORMA_META')) achados.push(p)
      }
    }
    for (const d of ['lib', 'app', 'components']) varrer(d)
    expect(achados).toEqual([])
  })
})

describe('⛔⛔ v1.1 ② — BARRA LAVADA É PROIBIDA (o guard de cor cobre o gráfico)', () => {
  /** os tokens VIVOS que uma barra pode usar — cor por significado (venda · fds · recorde · hoje · foco) */
  const VIVOS = new Set(['--vnd-venda', '--vnd-venda-ink', '--vnd-barra-fds', '--vnd-fds-de', '--vnd-fds-ate', '--vnd-recorde', '--vnd-prazo', '--vnd-pulso', '--vnd-sobe', '--vnd-barra-hov-de', '--vnd-barra-hov-ate'])
  const regrasDaBarra = [...MODULO.matchAll(/(^|\n)(\.mb[^{]*)\{([^}]*)\}/g)].map((m) => ({ sel: m[2].trim(), corpo: m[3] }))

  it('toda cor de FUNDO de barra é token vivo (nenhum lavado, trilho, cinza ou hex)', () => {
    expect(regrasDaBarra.length).toBeGreaterThan(5)
    const fora: string[] = []
    for (const r of regrasDaBarra) {
      const fundo = r.corpo.match(/background[^:]*:([^;]*)/)
      if (!fundo) continue
      for (const t of fundo[1].matchAll(/var\((--[a-z0-9-]+)\)/g)) if (!VIVOS.has(t[1])) fora.push(`${r.sel}: ${t[1]}`)
      if (/#[0-9a-f]{3,8}|rgba?\(|transparent/i.test(fundo[1])) fora.push(`${r.sel}: cor solta`)
    }
    expect(fora).toEqual([])
  })

  it('nenhum tom "morto": nada de opacity/filter nas barras, e o componente não pinta barra por fora do CSS', () => {
    for (const r of regrasDaBarra) expect(r.corpo, r.sel).not.toMatch(/opacity|filter|saturate/)
    const comp = semComentarios(readFileSync(R('components/vendas/barras-do-periodo.tsx'), 'utf8'))
    expect(comp).not.toMatch(/background|opacity/)
    for (const pele of ['s.comum', 's.fds', 's.best', 's.hojeb']) expect(comp, pele).toContain(pele)
  })
})

describe('⭐ v1.1 ① + v1.3 — o cartão do banco: os deltas QUE EXISTEM (do recibo), sem seta %', () => {
  it('o sub lê `deAntes`/`praDepois` do RECIBO (no mês corrente o "pra depois" não existe); a seta morreu', () => {
    const i = TELA.indexOf('function OsQuatroCartoes(')
    const c = TELA.slice(i, TELA.indexOf('\nfunction ', i + 1))
    expect(c).toContain("d.recibo?.linhas.find((l) => l.qual === 'deAntes')")
    expect(c).toContain("d.recibo?.linhas.find((l) => l.qual === 'praDepois')")
    expect(c).toContain('<ReciboDoBanco r={d.recibo} />')
    expect(c).toContain('data-testid="deltas-do-banco"')
    expect(c, 'a % do banco (pctCaiu) não volta').not.toContain('pctCaiu')
  })
})
