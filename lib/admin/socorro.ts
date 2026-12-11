// ⭐⭐ R108 — SOCORRO COM CRACHÁ (Sprint Admin 2, 02/12/2026; lei docs/admin-referencia-v5.html, pino P11).
//
// As 4 ferramentas da ficha, cada uma com rastro na MESMA transação da mudança (R109):
//   1. ENTRAR COMO — sessão de 30 min COMO o usuário (o poder é o dele; nunca o do admin). O admin
//      recebe um link de USO ÚNICO (vale 2 min, só o hash mora no banco); o app troca o link por um
//      auth_token do usuário com `imp` e exp = 30 min. Faixa roxa na tela, rastro na entrada e na saída.
//   2. RESET COM SENHA DE USO ÚNICO — temporária mostrada UMA vez ao admin, obriga troca no 1º login, a
//      senha anterior morre (hash novo), as sessões abertas morrem, e um 2º login com a temporária é
//      recusado. ⛔ A senha nunca entra no rastro (a porta do rastro recusa a chave).
//   3. TROCAR EMAIL — aviso ao email ANTIGO (lei v5: o socorro NÃO pede re-auth — só o machado pede).
//   4. ENCERRAR SESSÕES — todo token emitido antes de agora morre (inclusive o entrar-como aberto).

import { createHash, randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import type { Db } from './rastro'
import { ACAO, gravarRastro } from './rastro'
import type { Autor, Resultado } from './acoes'
import { generateTempPassword } from '@/lib/admin-clientes/generate-temp-password'
import { empresasDoUsuario } from '@/lib/subscription/por-empresa'
import { esquecerCacheDaSessao } from '@/lib/auth/sessao-viva'
import { lerVinculos } from './vinculo'
import type { PrismaClient } from '@prisma/client'

export const ENTRAR_COMO_MINUTOS = 30
export const LINK_DE_PASSAGEM_SEGUNDOS = 120

const motivoValido = (m: string | undefined | null) => (m ?? '').trim().length >= 5
const recusa = (status: number, erro: string) => ({ ok: false as const, status, erro })
export const hashDoToken = (t: string) => createHash('sha256').update(t).digest('hex')

async function naTransacao<T>(db: Db, fn: (tx: Db) => Promise<T>): Promise<T> {
  const c = db as PrismaClient
  return typeof c.$transaction === 'function' ? c.$transaction((tx) => fn(tx)) : fn(db)
}

// ─────────────────────────────────────────────── 1. ENTRAR COMO

export async function abrirEntrarComo(
  db: Db, autor: Autor, e: { userId: string; companyId: string; motivo: string }, agora: Date = new Date(),
): Promise<Resultado<{ token: string; sessaoId: string; expiraEm: Date }>> {
  if (!motivoValido(e.motivo)) return recusa(400, 'Motivo obrigatório (mínimo 5 caracteres) — fica gravado no rastro.')
  const user = await db.user.findUnique({ where: { id: e.userId }, select: { id: true, name: true } })
  if (!user) return recusa(404, 'Usuário não encontrado.')
  // ⛔ só se entra como alguém DENTRO da empresa da ficha (nunca um usuário qualquer pelo id)
  const empresas = await empresasDoUsuario(user.id, db as PrismaClient)
  if (!empresas.includes(e.companyId)) return recusa(409, 'Este usuário não pertence a esta empresa.')
  const token = randomBytes(32).toString('base64url')
  const expiraEm = new Date(agora.getTime() + ENTRAR_COMO_MINUTOS * 60_000)
  const sessao = await naTransacao(db, async (tx) => {
    const s = await tx.sessaoEntrarComo.create({
      data: { gerenciadorId: autor.gerenciadorId, userId: user.id, companyId: e.companyId, tokenHash: hashDoToken(token), criadaEm: agora, expiraEm },
      select: { id: true },
    })
    await gravarRastro(tx, {
      gerenciadorId: autor.gerenciadorId, acao: ACAO.IMPERSONATE_INICIO, entidade: { tipo: 'User', id: user.id },
      metadata: { sessaoId: s.id, alvo: user.name, companyId: e.companyId, duracaoMin: ENTRAR_COMO_MINUTOS, expiraEm: expiraEm.toISOString(), motivo: e.motivo.trim() },
      origem: autor.origem,
    })
    return s
  })
  return { ok: true, token, sessaoId: sessao.id, expiraEm }
}

/** o app troca o link de passagem pela sessão. Uso único, 2 minutos, sessão não encerrada. */
export async function resgatarEntrarComo(
  db: Db, token: string, agora: Date = new Date(),
): Promise<{ ok: true; sessaoId: string; userId: string; companyId: string; expiraEm: Date; por: string } | { ok: false; erro: string }> {
  if (!token || token.length < 20) return { ok: false, erro: 'link inválido' }
  const s = await db.sessaoEntrarComo.findUnique({ where: { tokenHash: hashDoToken(token) } })
  if (!s) return { ok: false, erro: 'link inválido' }
  if (s.resgatadaEm) return { ok: false, erro: 'link já usado' }
  if (s.encerradaEm || s.expiraEm <= agora) return { ok: false, erro: 'sessão encerrada' }
  if (agora.getTime() - s.criadaEm.getTime() > LINK_DE_PASSAGEM_SEGUNDOS * 1000) return { ok: false, erro: 'link vencido (2 min)' }
  const r = await db.sessaoEntrarComo.updateMany({ where: { id: s.id, resgatadaEm: null }, data: { resgatadaEm: agora } })
  if (r.count !== 1) return { ok: false, erro: 'link já usado' }
  const g = await db.gerenciador.findUnique({ where: { id: s.gerenciadorId }, select: { name: true } })
  return { ok: true, sessaoId: s.id, userId: s.userId, companyId: s.companyId, expiraEm: s.expiraEm, por: g?.name ?? 'admin' }
}

/** sair da sessão de socorro (pelo botão da faixa) — rastro com a duração REAL */
export async function encerrarEntrarComo(
  db: Db, sessaoId: string, motivoFim: 'SAIU' | 'ADMIN_ENCERROU', agora: Date = new Date(),
): Promise<boolean> {
  const s = await db.sessaoEntrarComo.findUnique({ where: { id: sessaoId } })
  if (!s || s.encerradaEm) return false
  const fim = s.expiraEm < agora ? s.expiraEm : agora
  await naTransacao(db, async (tx) => {
    const r = await tx.sessaoEntrarComo.updateMany({ where: { id: s.id, encerradaEm: null }, data: { encerradaEm: agora, motivoFim } })
    if (r.count !== 1) return
    await gravarRastro(tx, {
      gerenciadorId: s.gerenciadorId, acao: ACAO.IMPERSONATE_FIM, entidade: { tipo: 'User', id: s.userId },
      metadata: { sessaoId: s.id, companyId: s.companyId, motivoFim, duracaoSeg: Math.max(0, Math.round((fim.getTime() - s.criadaEm.getTime()) / 1000)) },
    })
  })
  esquecerCacheDaSessao()
  return true
}

// ─────────────────────────────────────────────── 2. RESET COM SENHA DE USO ÚNICO

export async function resetUsoUnico(
  db: Db, autor: Autor, e: { userId: string; identidadeConferida: string }, agora: Date = new Date(),
): Promise<Resultado<{ senhaTemporaria: string; email: string; nome: string }>> {
  // a lei: "identidade conferida DECLARADA" — como o admin conferiu que é a pessoa (fica no rastro)
  if (!motivoValido(e.identidadeConferida)) return recusa(400, 'Declare como a identidade foi conferida (mínimo 5 caracteres).')
  const user = await db.user.findUnique({ where: { id: e.userId }, select: { id: true, email: true, name: true } })
  if (!user) return recusa(404, 'Usuário não encontrado.')
  const temporaria = generateTempPassword(16)
  const hash = await bcrypt.hash(temporaria, 12)
  await naTransacao(db, async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { password: hash, mustChangePassword: true, senhaUsoUnico: 'PENDENTE', sessoesValidasDesde: agora },
    })
    await tx.passwordResetCode.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: agora } })
    await tx.sessaoEntrarComo.updateMany({ where: { userId: user.id, encerradaEm: null }, data: { encerradaEm: agora, motivoFim: 'ADMIN_ENCERROU' } })
    await gravarRastro(tx, {
      gerenciadorId: autor.gerenciadorId, acao: ACAO.RESET_USO_UNICO, entidade: { tipo: 'User', id: user.id },
      metadata: { userEmail: user.email, userName: user.name, usoUnico: true, trocaObrigatoria: true, sessoesEncerradas: true, identidadeConferida: e.identidadeConferida.trim() },
      origem: autor.origem,
    })
  })
  esquecerCacheDaSessao()
  return { ok: true, senhaTemporaria: temporaria, email: user.email, nome: user.name }
}

/**
 * A régua do LOGIN pra senha de uso único (chamada pelo /api/auth/login DEPOIS de a senha bater).
 * PENDENTE → vira CONSUMIDA e o login segue (com troca obrigatória); CONSUMIDA → recusado.
 */
export async function consumirSenhaDeUsoUnico(db: Db, userId: string, estado: string | null): Promise<'LIVRE' | 'CONSUMIU' | 'RECUSADA'> {
  if (estado === null) return 'LIVRE'
  if (estado === 'CONSUMIDA') return 'RECUSADA'
  const r = await db.user.updateMany({ where: { id: userId, senhaUsoUnico: 'PENDENTE' }, data: { senhaUsoUnico: 'CONSUMIDA' } })
  return r.count === 1 ? 'CONSUMIU' : 'RECUSADA'
}

// ─────────────────────────────────────────────── 3. TROCAR EMAIL (sem re-auth — lei v5)

export async function trocarEmail(
  db: Db, autor: Autor, e: { userId: string; emailNovo: string; motivo: string },
): Promise<Resultado<{ emailAntigo: string; emailNovo: string; nome: string }>> {
  if (!motivoValido(e.motivo)) return recusa(400, 'Motivo obrigatório (mínimo 5 caracteres).')
  const novo = e.emailNovo.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(novo)) return recusa(400, 'Email novo inválido.')
  const user = await db.user.findUnique({ where: { id: e.userId }, select: { id: true, email: true, name: true } })
  if (!user) return recusa(404, 'Usuário não encontrado.')
  if (user.email.toLowerCase() === novo) return recusa(409, 'É o mesmo email.')
  const dono = await db.user.findUnique({ where: { email: novo }, select: { id: true } })
  if (dono) return recusa(409, 'Este email já é de outro usuário.')
  await naTransacao(db, async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { email: novo } })
    await gravarRastro(tx, {
      gerenciadorId: autor.gerenciadorId, acao: ACAO.TROCAR_EMAIL, entidade: { tipo: 'User', id: user.id },
      metadata: { de: user.email, para: novo, userName: user.name, avisoAoAntigo: 'enviado depois do commit', motivo: e.motivo.trim() },
      origem: autor.origem,
    })
  })
  return { ok: true, emailAntigo: user.email, emailNovo: novo, nome: user.name }
}

// ─────────────────────────────────────────────── 4. ENCERRAR SESSÕES

export async function encerrarSessoes(
  db: Db, autor: Autor, e: { userId: string; motivo: string }, agora: Date = new Date(),
): Promise<Resultado> {
  if (!motivoValido(e.motivo)) return recusa(400, 'Motivo obrigatório (mínimo 5 caracteres).')
  const user = await db.user.findUnique({ where: { id: e.userId }, select: { id: true, name: true } })
  if (!user) return recusa(404, 'Usuário não encontrado.')
  await naTransacao(db, async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { sessoesValidasDesde: agora } })
    const imp = await tx.sessaoEntrarComo.updateMany({ where: { userId: user.id, encerradaEm: null }, data: { encerradaEm: agora, motivoFim: 'ADMIN_ENCERROU' } })
    await gravarRastro(tx, {
      gerenciadorId: autor.gerenciadorId, acao: ACAO.ENCERRAR_SESSOES, entidade: { tipo: 'User', id: user.id },
      metadata: { userName: user.name, validasDesde: agora.toISOString(), entrarComoEncerradas: imp.count, motivo: e.motivo.trim() },
      origem: autor.origem,
    })
  })
  esquecerCacheDaSessao()
  return { ok: true }
}

// ⭐ R164⑧ — REMOVER DA EQUIPE (Sprint Admin v5, 11/12/2026; lei docs/admin-referencia-v5.html, a ficha).
// Tira SÓ o vínculo da pessoa com ESTA empresa — as DUAS tabelas (user_companies + user_company_roles) — e encerra a
// sessão "entrar como" aberta nela. A CONTA continua viva (é ato diferente de EXCLUIR, o machado R163).
// ⛔ Dono (OWNER/ADMIN) não sai por aqui: tirar o dono é decisão de posse, não de equipe.
export async function removerDaEquipe(
  db: Db, autor: Autor, e: { userId: string; companyId: string; motivo: string }, agora: Date = new Date(),
): Promise<Resultado> {
  if (!motivoValido(e.motivo)) return recusa(400, 'Motivo obrigatório (mínimo 5 caracteres).')
  const [v] = await lerVinculos(db, { userIds: [e.userId], companyIds: [e.companyId] })
  if (!v) return recusa(404, 'Essa pessoa não é da equipe desta empresa.')
  if (v.dono) return recusa(409, 'É DONO desta empresa (OWNER/ADMIN) — remover da equipe é só pra equipe.')
  const user = await db.user.findUnique({ where: { id: e.userId }, select: { id: true, name: true } })
  if (!user) return recusa(404, 'Usuário não encontrado.')
  await naTransacao(db, async (tx) => {
    const antiga = await tx.userCompany.deleteMany({ where: { userId: user.id, companyId: e.companyId } })
    const nova = await tx.userCompanyRole.deleteMany({ where: { userId: user.id, companyId: e.companyId } })
    const imp = await tx.sessaoEntrarComo.updateMany({ where: { userId: user.id, companyId: e.companyId, encerradaEm: null }, data: { encerradaEm: agora, motivoFim: 'ADMIN_ENCERROU' } })
    await gravarRastro(tx, {
      gerenciadorId: autor.gerenciadorId, acao: ACAO.REMOVER_DA_EQUIPE, entidade: { tipo: 'Company', id: e.companyId }, // mora na fita DA EMPRESA (a pessoa já não é dela)
      metadata: { userId: user.id, userName: user.name, papel: v.papel, ehAparelho: v.ehAparelho, vinculosRemovidos: antiga.count + nova.count, entrarComoEncerradas: imp.count, motivo: e.motivo.trim() },
      origem: autor.origem,
    })
  })
  esquecerCacheDaSessao()
  return { ok: true }
}
