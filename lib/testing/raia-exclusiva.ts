/**
 * ⭐⭐ ESTABILIZAR (10/12/2026) — A RAIA EXCLUSIVA (código SÓ DE TESTE).
 *
 * Os crons da cobrança (`vencer`, `lembrar`, `suspender`, `cobrarCartoes`, `avisarValidade`, `lerCentral`, o
 * `emitir` sem escopo) são GLOBAIS POR DESENHO: em prod um cron só cuida de TODAS as assinaturas. Dois arquivos de
 * teste que os chamam ao mesmo tempo mexem um no dado do outro — medido 10/12: o `admin-v2` emitindo em 2093 gerava
 * as faturas atrasadas do `regua` (2091) com o gateway DELE (`pay_v2-…` onde se esperava `pay_regua-…`), e o
 * `vencer`/`suspender` de um andavam a régua do outro. Escopar o cron seria mudar o PRODUTO; a cura de teste é
 * que esses arquivos nunca rodem JUNTOS: cada um entra na raia, roda inteiro, e sai.
 *
 * A trava é um diretório (`mkdir` é atômico) com o pid do dono; dono morto (processo que caiu no meio) = trava
 * tomada. Vale entre workers E entre rodadas simultâneas.
 *
 * ⛔ USO: `raiaExclusiva('cron-da-cobranca')` no TOPO do arquivo (antes de qualquer outro hook) — o guard
 * `teardown-escopado.test.ts` exige isso de todo arquivo que chama um cron global.
 */
import { beforeAll, afterAll } from 'vitest'
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ESPERA_MAXIMA_MS = 15 * 60_000

const vivo = (pid: number) => {
  try { process.kill(pid, 0); return true } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM' }
}

export async function entrarNaRaia(nome: string): Promise<() => void> {
  const dir = join(tmpdir(), `conta-ia-raia-${nome}`)
  const t0 = performance.now() // o relógio de parede pode estar simulado (RELOGIO_DA_SUITE): a espera mede no monotônico
  for (;;) {
    try {
      mkdirSync(dir)
      writeFileSync(join(dir, 'pid'), String(process.pid))
      return () => rmSync(dir, { recursive: true, force: true })
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      let dono = NaN
      try { dono = Number(readFileSync(join(dir, 'pid'), 'utf8')) } catch { /* nascendo agora: espera */ }
      if (Number.isFinite(dono) && dono !== process.pid && !vivo(dono)) { rmSync(dir, { recursive: true, force: true }); continue }
      if (performance.now() - t0 > ESPERA_MAXIMA_MS) throw new Error(`raia "${nome}" ocupada por mais de 15 min (pid ${dono})`)
      await new Promise((r) => setTimeout(r, 150))
    }
  }
}

/** registra a entrada (beforeAll) e a saída (afterAll) — chamar no TOPO do arquivo */
export function raiaExclusiva(nome: string): void {
  let sair: (() => void) | null = null
  beforeAll(async () => { sair = await entrarNaRaia(nome) }, ESPERA_MAXIMA_MS + 60_000)
  afterAll(() => { sair?.() })
}
