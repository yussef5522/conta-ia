/**
 * ⭐⭐⭐ A API DA TELA DE VENDAS — v4 (10/10/2026). SÓ LEITURA.
 *
 * **Duas fontes, uma escolha por dia** (ordem do dono): o **PDV** (a central de importação)
 * é a verdade LISA; a **`VendaDiaria`** (derivada de `Transaction` por competência) é o
 * fallback com `~`. Quem escolhe é `montarDias` — esta rota só junta as duas e traduz.
 *
 * ⛔⛔ **O RELÓGIO NÃO DECIDE DADO** (a régua da casa): ele entra como `hoje` pra marcar a
 * célula, cobrar o import de dia que JÁ ACABOU e projetar o resto do mês. ⚠️ E é o dia do
 * **BRASIL**: o servidor roda em UTC, e às 21h de São Paulo o `toISOString()` já diz amanhã —
 * a tela abriria no mês errado na virada e cobraria import de um dia que ainda está vendendo.
 *
 * ⚠️ O recorte aceita `?mes=YYYY-MM` **ou** `?de=&ate=` (o 📅 datas livres). Default = **mês
 * corrente**, nunca o último mês com dado — ver o guard em `__tests__/vendas/`.
 */
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { mesCorrente, janelaDoMes, hojeBrasil } from '@/lib/periodo/mes-corrente'
import { segundaDaSemana } from '@/lib/vendas/dia-a-dia'
import { lerTelaDeVendas } from '@/lib/vendas/tela-de-vendas'

interface Params {
  params: Promise<{ id: string }>
}

const dia = (d: Date) => d.toISOString().slice(0, 10)
const dt = (s: string) => new Date(`${s}T00:00:00.000Z`)
const DIA_MS = 86_400_000
const ISO = /^\d{4}-\d{2}-\d{2}$/

/**
 * ⭐ O RECORTE — `mes` ou `de`/`ate`, com o mês CORRENTE como default.
 *
 * ⛔⛔ O default é o mês de HOJE, **SEMPRE**. A tela antiga tinha `useState('2026-08')` —
 * um mês LITERAL cravado, com o comentário *"o do início do sistema (agosto)"* — que
 * envelheceu e passou a abrir dois meses no passado. É a mesma classe da **data fixa no
 * futuro** (REGRA 12 de 01/09): *data fixa não é default, é uma data que o calendário alcança.*
 */
export function resolverRecorte(
  p: URLSearchParams,
  agora: Date,
): { de: string; ate: string; mes: string | null; ehMesInteiro: boolean } {
  const hoje = hojeBrasil(agora)

  // ── 📅 DATAS LIVRES: o dono apontou as duas pontas (e `de == ate` é 1 dia, legítimo)
  const de = p.get('de')
  const ate = p.get('ate')
  if (de && ISO.test(de) && ate && ISO.test(ate) && de <= ate) {
    return { de, ate, mes: null, ehMesInteiro: false }
  }

  /**
   * ⭐⭐ DIA e SEMANA são resolvidos AQUI, não no cliente — **um relógio só manda**.
   *
   * ⛔ Se a tela mandasse `de=<hoje do navegador>`, um aparelho com a hora torta pediria um
   * dia e o servidor marcaria outro como `hoje`: a célula "hoje" acenderia num dia e o
   * recorte seria de outro. É a régua da casa (*"o cronômetro é da tela, o instante é do
   * servidor"*), e o tablet com hora atrasada já custou um cronômetro parado em 00:00 (08/09).
   */
  const periodo = p.get('periodo')
  if (periodo === 'DIA') return { de: hoje, ate: hoje, mes: null, ehMesInteiro: false }
  if (periodo === 'SEMANA') {
    return { de: segundaDaSemana(hoje), ate: hoje, mes: null, ehMesInteiro: false }
  }

  const m = p.get('mes')
  const mes = m && /^\d{4}-\d{2}$/.test(m) ? m : mesCorrente(agora)
  const j = janelaDoMes(mes)
  return {
    de: dia(j.de),
    // ⚠️ `ate` é INCLUSIVO aqui (o último dia do mês), porque é o que a tela desenha
    ate: dia(new Date(j.ate.getTime() - DIA_MS)),
    mes,
    ehMesInteiro: true,
  }
}

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.view')
    const agora = new Date()
    const hoje = hojeBrasil(agora)
    const r = resolverRecorte(request.nextUrl.searchParams, agora)
    /**
     * ⭐⭐⭐ R142/R143 (08/12) — a tela inteira sai de UMA função (`lerTelaDeVendas`), que lê a
     * DONA ÚNICA (VendaDiaria) e as portas de cada órgão. Nada de soma por fora aqui.
     */
    return NextResponse.json(await lerTelaDeVendas(prisma, companyId, r, hoje, agora), { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    return handleApiError(e)
  }
}
