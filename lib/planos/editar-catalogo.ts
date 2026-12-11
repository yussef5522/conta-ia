// ⭐⭐ R105 — O CATÁLOGO EDITÁVEL NA TELA (Sprint Admin 3, 07/12/2026; lei docs/admin-referencia-v5.html, SALA 4).
//
// A porta ÚNICA de mudar o catálogo. Contrato:
//   - mudar = INSERIR versão nova (`validFrom` = agora) — nunca UPDATE de uma versão: o histórico é a prova;
//   - assinatura existente NÃO é tocada: ela guarda o contratado (`precoContratado` + `planoCatalogoId`).
//     A versão nova vale para checkout NOVO. Migrar as antigas (aviso + data) é fluxo próprio, ainda não existe;
//   - o desconto anual é UM só para a escada (o chip da lei): "N meses grátis" → anual = mensal × (12 − N);
//   - um "salvar" = uma vigência: todos os planos que mudaram ganham versão com o MESMO `validFrom`;
//   - rastro (quem, quando, de → para, impacto) na MESMA transação da versão (R109).

import type { PrismaClient } from '@prisma/client'
import { ORDEM_DOS_PLANOS, ehPlanoId, type PlanoId } from './config'
import { gravarRastro, type Db } from '@/lib/admin/rastro'
import type { Autor, Resultado } from '@/lib/admin/acoes'
import { anualDe, type PlanoEditavel, type VersaoDoPlano } from './catalogo-puro'

export { anualDe, mesesGratisDe, type PlanoEditavel, type VersaoDoPlano } from './catalogo-puro'

export const ACAO_CATALOGO = 'CATALOGO_NOVA_VERSAO'
/** status em que a assinatura ainda "mora" no plano (a que a mudança NÃO alcança) */
export const STATUS_QUE_MORAM_NO_PLANO = ['TRIAL', 'ACTIVE', 'PAST_DUE', 'GRANTED'] as const

const r2 = (n: number) => Math.round(n * 100) / 100
const num = (d: { toString(): string }) => r2(Number(d.toString()))

/** A versão MAIS NOVA de cada plano com `validFrom` <= agora — inclusive a inativa (é ela que diz "fora de venda"). */
export async function lerCatalogoEditavel(db: Db, agora: Date = new Date()): Promise<VersaoDoPlano[]> {
  const linhas = await (db as PrismaClient).planoCatalogo.findMany({
    where: { validFrom: { lte: agora } },
    orderBy: [{ codigo: 'asc' }, { validFrom: 'desc' }],
  })
  const m = new Map<string, VersaoDoPlano>()
  for (const l of linhas) {
    if (!ehPlanoId(l.codigo) || m.has(l.codigo)) continue
    m.set(l.codigo, {
      versaoId: l.id, codigo: l.codigo, nome: l.nome, precoMensal: num(l.precoMensal), precoAnual: num(l.precoAnual),
      limiteEmpresas: l.limiteEmpresas, temIA: l.temIA, ativo: l.ativo, validFrom: l.validFrom.toISOString(),
    })
  }
  return ORDEM_DOS_PLANOS.flatMap((c) => (m.has(c) ? [m.get(c)!] : []))
}

/** "N assinaturas neste plano" — o que a lei manda mostrar ANTES de salvar. */
export async function impactoPorPlano(db: Db): Promise<Record<PlanoId, number>> {
  const g = await (db as PrismaClient).subscription.groupBy({
    by: ['planId'], where: { status: { in: [...STATUS_QUE_MORAM_NO_PLANO] } }, _count: { _all: true },
  })
  const r = Object.fromEntries(ORDEM_DOS_PLANOS.map((c) => [c, 0])) as Record<PlanoId, number>
  for (const x of g) if (ehPlanoId(x.planId)) r[x.planId] = x._count._all
  return r
}

export interface PedidoDeMudanca {
  planos: PlanoEditavel[]
  mesesGratisNoAnual: number
  motivo?: string | null
}

const igual = (a: PlanoEditavel & { precoAnual: number }, b: PlanoEditavel & { precoAnual: number }) =>
  a.nome === b.nome && a.precoMensal === b.precoMensal && a.precoAnual === b.precoAnual &&
  a.limiteEmpresas === b.limiteEmpresas && a.temIA === b.temIA && a.ativo === b.ativo

/** valida a forma de um plano (o CHECK do banco é a última trava; aqui o erro tem nome) */
function recusaDoPlano(p: PlanoEditavel): string | null {
  if (!ehPlanoId(p.codigo)) return `plano desconhecido: ${String(p.codigo)}`
  if (p.nome.trim().length < 2) return `nome do plano ${p.codigo} vazio`
  if (!(p.precoMensal > 0) || r2(p.precoMensal) !== p.precoMensal) return `preço mensal do ${p.nome} tem de ser > 0, em centavos`
  if (p.limiteEmpresas !== null && !(Number.isInteger(p.limiteEmpresas) && p.limiteEmpresas > 0)) return `limite de empresas do ${p.nome}: inteiro > 0 ou ilimitado`
  return null
}

export async function mudarCatalogo(
  db: PrismaClient,
  autor: Autor,
  pedido: PedidoDeMudanca,
  agora: Date = new Date(),
): Promise<Resultado<{ versoes: Array<{ codigo: string; versaoId: string }> }>> {
  const n = pedido.mesesGratisNoAnual
  if (!Number.isInteger(n) || n < 0 || n > 11) return { ok: false, status: 400, erro: 'meses grátis no anual: inteiro de 0 a 11' }
  for (const p of pedido.planos) {
    const e = recusaDoPlano(p)
    if (e) return { ok: false, status: 400, erro: e }
  }
  return db.$transaction(async (tx) => {
    const atuais = new Map((await lerCatalogoEditavel(tx, agora)).map((v) => [v.codigo, v]))
    const mudancas = pedido.planos
      .map((p) => ({ novo: { ...p, nome: p.nome.trim(), precoAnual: anualDe(p.precoMensal, n) }, antes: atuais.get(p.codigo) ?? null }))
      .filter((x) => !x.antes || !igual(x.novo, x.antes))
    if (mudancas.length === 0) return { ok: false as const, status: 400, erro: 'nada mudou — nenhuma versão nova' }
    const impacto = await impactoPorPlano(tx)
    const versoes: Array<{ codigo: string; versaoId: string }> = []
    for (const { novo, antes } of mudancas) {
      const v = await tx.planoCatalogo.create({
        data: {
          codigo: novo.codigo, nome: novo.nome, precoMensal: novo.precoMensal, precoAnual: novo.precoAnual,
          limiteEmpresas: novo.limiteEmpresas, temIA: novo.temIA, ativo: novo.ativo, validFrom: agora,
        },
      })
      versoes.push({ codigo: novo.codigo, versaoId: v.id })
      const campos = (x: (PlanoEditavel & { precoAnual: number }) | null) =>
        x && { nome: x.nome, precoMensal: x.precoMensal, precoAnual: x.precoAnual, limiteEmpresas: x.limiteEmpresas, temIA: x.temIA, ativo: x.ativo }
      await gravarRastro(tx, {
        gerenciadorId: autor.gerenciadorId,
        acao: ACAO_CATALOGO,
        entidade: { tipo: 'PLANO_CATALOGO', id: v.id },
        origem: autor.origem,
        metadata: {
          quem: autor.nome, codigo: novo.codigo, versaoAnterior: antes?.versaoId ?? null, versaoNova: v.id,
          vigenteDesde: agora.toISOString(), de: campos(antes), para: campos(novo),
          impacto: { assinaturasNoPlano: impacto[novo.codigo], alcancadas: 0, regra: 'vale para checkout NOVO; as antigas mantêm o contratado' },
          motivo: pedido.motivo?.trim() || null,
        },
      })
    }
    return { ok: true as const, versoes }
  })
}
