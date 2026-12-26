/**
 * ⭐ (v4 · parte 4 · D, 25/12/2026) — O TOKEN DO MESMO MILISSEGUNDO DO RESET MORRE; O DO MILISSEGUNDO SEGUINTE VIVE.
 *
 * `tokenRevogado` prometia no comentário "no empate, morre" e comparava com `<` — comentário que promete ser a trava sem
 * ser a trava. O `__tests__/admin/salas-2` ("senha antiga morre") falhava às vezes: o token velho nascia no MESMO ms do
 * reset e passava. Os dois horários são de milissegundo (`iatMs: Date.now()` no token; `DateTime` com ms no banco).
 * Os 2 lados: empate morre · 1 ms depois vive (quem entra logo depois do reset não é derrubado).
 */
import { describe, it, expect } from 'vitest'
import { tokenRevogado } from '@/lib/auth/sessao-viva'

const RESET = new Date('2026-12-24T18:15:25.123Z')

describe('tokenRevogado — o empate morre, o depois vive', () => {
  it('⛔ token emitido no MESMO milissegundo do reset: morto', () => {
    expect(tokenRevogado({ iatMs: RESET.getTime() }, RESET)).toBe(true)
  })
  it('token emitido 1 ms ANTES: morto', () => {
    expect(tokenRevogado({ iatMs: RESET.getTime() - 1 }, RESET)).toBe(true)
  })
  it('✅ quem entra 1 ms DEPOIS do reset: vivo (não é derrubado)', () => {
    expect(tokenRevogado({ iatMs: RESET.getTime() + 1 }, RESET)).toBe(false)
  })
  it('token antigo só com `iat` (segundos): conta como o INÍCIO do segundo — no segundo do reset, morre; no seguinte, vive', () => {
    const seg = Math.floor(RESET.getTime() / 1000)
    expect(tokenRevogado({ iat: seg }, RESET)).toBe(true)
    expect(tokenRevogado({ iat: seg + 1 }, RESET)).toBe(false)
  })
  it('sem revogação, nada morre; sem data de emissão, morre', () => {
    expect(tokenRevogado({ iatMs: 1 }, null)).toBe(false)
    expect(tokenRevogado({}, RESET)).toBe(true)
  })
})
