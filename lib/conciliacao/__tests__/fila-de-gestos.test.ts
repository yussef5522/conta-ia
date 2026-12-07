import { describe, it, expect } from 'vitest'
import { criarFilaSerial, podarSaidas } from '../fila-de-gestos'

const adiado = () => { let ok!: () => void; let falha!: (e: Error) => void; const p = new Promise<void>((a, b) => { ok = a; falha = b }); return { p, ok, falha } }

describe('⭐⭐⭐ R128 ③ — a fila serial dos gestos (o caso das 3 travadas, P-1)', () => {
  it('3 cliques seguidos em 3 linhas: os 3 entram, rodam UM POR VEZ na ordem, nenhum se perde', async () => {
    const f = criarFilaSerial()
    const ordem: string[] = []
    const g = ['94,00', '510,85', '1.144,51'].map(() => adiado())
    const ids = ['a', 'b', 'c']
    ids.forEach((id, i) => expect(f.enfileirar(id, async () => { ordem.push(`ini ${id}`); await g[i].p; ordem.push(`fim ${id}`) })).toBe(true))
    expect([...f.emVoo]).toEqual(['a', 'b', 'c']) // os 3 marcados NA HORA
    await Promise.resolve(); await Promise.resolve()
    expect(ordem).toEqual(['ini a']) // a B espera a A — nunca se atropelam
    g[0].ok(); await new Promise((r) => setTimeout(r, 0))
    expect(ordem).toEqual(['ini a', 'fim a', 'ini b'])
    expect(f.emVoo.has('a')).toBe(false) // a A liberou; B e C seguem marcadas
    expect(f.emVoo.has('b') && f.emVoo.has('c')).toBe(true)
    g[1].ok(); g[2].ok(); await f.ate()
    expect(ordem).toEqual(['ini a', 'fim a', 'ini b', 'fim b', 'ini c', 'fim c'])
    expect(f.emVoo.size).toBe(0)
  })

  it('⛔ a falha de um gesto NÃO trava os outros (o defeito do "uma a uma também falha")', async () => {
    const f = criarFilaSerial()
    const feitos: string[] = []
    f.enfileirar('a', async () => { throw new Error('500') })
    f.enfileirar('b', async () => { feitos.push('b') })
    await f.ate()
    expect(feitos).toEqual(['b'])
    expect(f.emVoo.size).toBe(0)
    expect(f.enfileirar('a', async () => { feitos.push('a de novo') })).toBe(true) // a linha que falhou tenta de novo
    await f.ate()
    expect(feitos).toEqual(['b', 'a de novo'])
  })

  it('⛔ clique duplo na MESMA linha nunca grava duas vezes', async () => {
    const f = criarFilaSerial()
    let n = 0
    expect(f.enfileirar('a', async () => { n++ })).toBe(true)
    expect(f.enfileirar('a', async () => { n++ })).toBe(false)
    await f.ate()
    expect(n).toBe(1)
  })

  it('o aviso de mudança leva o conjunto vivo (o "…" por linha na tela)', async () => {
    const vistos: string[][] = []
    const f = criarFilaSerial((s) => vistos.push([...s]))
    f.enfileirar('a', async () => {}); f.enfileirar('b', async () => {})
    await f.ate()
    expect(vistos[0]).toEqual(['a']); expect(vistos[1]).toEqual(['a', 'b']); expect(vistos.at(-1)).toEqual([])
  })
})

describe('⭐⭐ R128 ④ — a saída otimista e a recarga em fundo', () => {
  it('a recarga esquece as saídas de ANTES dela; a que terminou durante a viagem continua fora', () => {
    const s = new Map([['velha', 1000], ['durante', 2500]])
    expect([...podarSaidas(s, 2000).keys()]).toEqual(['durante'])
  })
  it('sem saídas, nada muda (a mesma referência — sem re-render à toa)', () => {
    const s = new Map<string, number>()
    expect(podarSaidas(s, 1)).toBe(s)
  })
})
