// ⭐⭐ R135 — O MAPA DE RECUSAS, DECLARADO (Sprint Admin v2, 08/12/2026; lei docs/admin-referencia-v5.html v2).
//
// "Recusa definitiva não re-tenta" (lei do Stripe). O gateway devolve um CÓDIGO genérico (o Asaas manda quase tudo como
// `invalid_creditCard`) + um TEXTO; a classificação é por regra DETERMINÍSTICA sobre esses dois campos declarados — nunca
// palpite. Cada entrada: a chave, o rótulo traduzido que a central mostra, e o tipo.
//
//   DEFINITIVA  → zero retries, pede cartão novo NA HORA (R136)
//   PASSAGEIRA  → segue a régua (D+1 · D+3 · D+7 por padrão)
//   ⛔ código/texto FORA do mapa → PASSAGEIRA + `listar: true` (vai pro relatório e pra central como "fora do mapa")
//
// Medido no sandbox (08/12): token inexistente → 400 `invalid_creditCard` "CreditCardToken … não encontrado." — os cartões
// "de recusa" da doc do Asaas APROVAM nesta conta (o sandbox não simula recusa); o resto do mapa vem da tabela de recusas
// das bandeiras (motivos que o Asaas repassa no texto). Cartão VENCIDO é DEFINITIVA desde a R170 ④d (era passageira e
// re-tentava pra sempre).

export type TipoDeRecusa = 'DEFINITIVA' | 'PASSAGEIRA'

export interface Recusa {
  chave: string
  rotulo: string
  tipo: TipoDeRecusa
  /** o token do cartão não serve mais: a linha cai pro trilho de lembrete (R134) */
  invalidaToken: boolean
  /** fora do mapa — conta como passageira e é LISTADA */
  listar: boolean
}

interface Regra { chave: string; rotulo: string; tipo: TipoDeRecusa; invalidaToken?: boolean; codigo?: RegExp; texto?: RegExp }

/** ⛔ ORDEM IMPORTA: a 1ª regra que casa vence (o token inexistente antes do "inválido" genérico). */
export const MAPA_DE_RECUSAS: readonly Regra[] = [
  // ── definitivas ──
  { chave: 'TOKEN_INVALIDO', rotulo: 'cartão guardado não vale mais', tipo: 'DEFINITIVA', invalidaToken: true, texto: /creditcardtoken.*n[aã]o encontrad|token.*inv[aá]lid/i },
  { chave: 'CANCELADO', rotulo: 'cartão cancelado', tipo: 'DEFINITIVA', invalidaToken: true, texto: /cancelad/i },
  { chave: 'ROUBADO', rotulo: 'cartão bloqueado (perda/roubo)', tipo: 'DEFINITIVA', invalidaToken: true, texto: /roubad|furtad|perdid|extraviad/i },
  { chave: 'CONTA_ENCERRADA', rotulo: 'conta do cartão encerrada', tipo: 'DEFINITIVA', invalidaToken: true, texto: /conta encerrad|encerrad[ao]/i },
  { chave: 'CARTAO_INVALIDO', rotulo: 'cartão inválido', tipo: 'DEFINITIVA', invalidaToken: true, texto: /cart[aã]o inv[aá]lid|n[uú]mero.*inv[aá]lid|inexistente/i },
  // ⛔ R170 ④d — cartão VENCIDO não volta a valer amanhã: re-tentar é cobrar um cartão morto pra sempre (era PASSAGEIRA e
  // re-tentava até esgotar a régua). Agora para, invalida o cartão guardado (o mesmo trilho do TOKEN_INVALIDO) e o aviso
  // da falha pede cartão novo. O texto exige "cartão"/"validade" junto do vencido — "cobrança vencida" NÃO é cartão vencido
  // (matar o token por isso seria pior que o defeito).
  { chave: 'CARTAO_VENCIDO', rotulo: 'cartão vencido', tipo: 'DEFINITIVA', invalidaToken: true, texto: /cart[aã]o[^.;]*\b(vencid|expirad)|validade[^.;]*\b(vencid|expirad|inv[aá]lid)|(vencid|expirad)[^.;]*\bcart[aã]o|expired card|card expired/i },
  { chave: 'NAO_AUTORIZA_SEMPRE', rotulo: 'banco não autoriza (não tente de novo)', tipo: 'DEFINITIVA', invalidaToken: true, texto: /n[aã]o (tente|refa[cç]a) novamente|transa[cç][aã]o n[aã]o permitida/i },
  // ── passageiras ──
  { chave: 'SEM_LIMITE', rotulo: 'sem limite', tipo: 'PASSAGEIRA', texto: /limite|saldo insuficiente|insuficiente/i },
  { chave: 'INDISPONIVEL', rotulo: 'banco indisponível', tipo: 'PASSAGEIRA', texto: /indispon[ií]vel|tente novamente em|instabilidade|momento/i },
  { chave: 'TIMEOUT', rotulo: 'sem resposta do gateway', tipo: 'PASSAGEIRA', codigo: /^ASAAS_REDE$/ },
  { chave: 'NAO_AUTORIZADA', rotulo: 'recusada pelo banco', tipo: 'PASSAGEIRA', texto: /n[aã]o autorizad/i },
]

const FORA_DO_MAPA = (codigo: string): Recusa => ({ chave: 'FORA_DO_MAPA', rotulo: `recusa não mapeada (${codigo})`, tipo: 'PASSAGEIRA', invalidaToken: false, listar: true })

export function classificarRecusa(codigo: string, texto: string | null | undefined): Recusa {
  const t = (texto ?? '').normalize('NFC')
  for (const r of MAPA_DE_RECUSAS) {
    const casaCodigo = r.codigo ? r.codigo.test(codigo) : true
    const casaTexto = r.texto ? r.texto.test(t) : true
    if ((r.codigo || r.texto) && casaCodigo && casaTexto) {
      return { chave: r.chave, rotulo: r.rotulo, tipo: r.tipo, invalidaToken: !!r.invalidaToken, listar: false }
    }
  }
  return FORA_DO_MAPA(codigo)
}

/** o rótulo de uma chave já gravada (a central traduz o que mora em `ultimaRecusa`) */
export function rotuloDaRecusa(chave: string | null | undefined): { rotulo: string; tipo: TipoDeRecusa } | null {
  if (!chave) return null
  const r = MAPA_DE_RECUSAS.find((x) => x.chave === chave)
  return r ? { rotulo: r.rotulo, tipo: r.tipo } : { rotulo: 'recusa não mapeada', tipo: 'PASSAGEIRA' }
}
