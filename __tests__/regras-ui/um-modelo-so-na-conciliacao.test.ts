/**
 * ⭐⭐⭐ UM MODELO SÓ, E O PALPITE MOSTRA A CONTA INTEIRA (23/09/2026).
 *
 * Três regras do dono, no mesmo arquivo porque são a mesma tela:
 *
 * **1. UM MODELO SÓ** — *"nenhuma decisão fora do chassi ≍"*. O card do lote (PRONTOS PRA
 * CONFIRMAR) era a última superfície com visual próprio; o N:M já tinha entrado em 20/09.
 *
 * **3. O PALPITE MOSTRA A CONTA INTEIRA** — *"eu confiro valor e data ANTES de confirmar,
 * não depois"*. Mostrar só o nome da empresa é pedir assinatura no escuro.
 *
 * **4. "NÃO É ESSA"** — quando o palpite erra, trocar a conta não podia exigir abandonar o
 * palpite. É a porta que os cards de CASO têm desde 07/09 e o 1↔1 nunca ganhou.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const raiz = process.cwd()
const ler = (p: string) => readFileSync(join(raiz, p), 'utf-8')
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

// ⛔ FAXINA FASE 1 (07/12/2026): a tela que este guard vigiava (a caixa de entrada, o lote sugerido, a página
// `/conciliacao/antiga` e o `vencimento-na-tela`) MORREU — 0 abertura real em 01–07/12. Os blocos 1, 3 (tela) e 4
// saíram com ela. FICA a única asserção sobre código VIVO: o palpite carrega a MESMA conta que o matcher escolheu.
describe('⭐⭐ 3. O PALPITE MOSTRA A CONTA INTEIRA', () => {
  it('⭐ e o dado sai da MESMA conta que o matcher escolheu — nunca de 2ª leitura', () => {
    const p = semComentario(ler('lib/conciliacao/palpites-da-caixa.ts'))
    // ⚠️ `conta` é o objeto que o `sugerirVinculos` apontou; reconsultar poderia mostrar
    // um valor e conciliar outro
    expect(p).toMatch(/alvoDetalhe: conta \? \{/)
    expect(p, 'o vencimento virou a data de emissão').toContain('conta.dueDate ?? conta.date')
  })
})
