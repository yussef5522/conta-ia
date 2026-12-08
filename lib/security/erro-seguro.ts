// lib/security/erro-seguro.ts
//
// ⛔ PORTA ÚNICA (REGRA 4) do texto de erro que vai pra LOG. Mensagem de erro de banco
// (Prisma, child_process de pg_dump/psql, driver) pode carregar a connection string
// inteira — endereço + usuário + senha. Log é arquivo que fica: segredo que entra nele
// não sai mais. Toda saída de erro de código de servidor passa por aqui.
//
// O que morre (vira ***):
//   - URI de banco inteira (postgres/mysql/mongodb/redis/sqlserver/prisma), com ou sem senha;
//   - credencial dentro de QUALQUER URI (`esquema://usuario:senha@`);
//   - par chave=valor de segredo (password/senha/token/secret/api_key/DATABASE_URL/*_KEY…);
//   - `Bearer <token>`, chaves sk-…, chave do Asaas ($aact_…), JWT (eyJ….….…);
//   - o endereço do servidor na mensagem do Prisma ("database server at `host:porta`").
//
// ⚠️ NUNCA lança: um mascarador que quebra dentro de um `catch` derruba justamente o
// caminho que existe pra não derrubar nada.

const M = '***'

/** dígito verificador de cartão (Luhn): só sequência que PASSA vira máscara — CNPJ, timestamp e id longo seguem legíveis no log */
function passaNoLuhn(d: string): boolean {
  if (d.length < 13 || d.length > 19) return false
  let soma = 0
  for (let i = 0; i < d.length; i++) {
    let n = Number(d[d.length - 1 - i])
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9 }
    soma += n
  }
  return soma % 10 === 0
}

const REGRAS: Array<[RegExp, string | ((...a: string[]) => string)]> = [
  // URI de banco: some INTEIRA (o host também é endereço do banco).
  [/\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|sqlserver|prisma(?:\+postgres)?):\/\/[^\s'"`<>]+/gi, M],
  // credencial em qualquer outra URI: esquema://usuario:senha@host → esquema://***@host
  [/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@'"`:]+:[^\s/@'"`]+@/gi, (_m, esquema) => `${esquema}${M}@`],
  // Bearer ANTES do chave=valor (senão "Authorization: Bearer x" mata só a palavra Bearer)
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/g, `Bearer ${M}`],
  // chave=valor / chave: valor de segredo (mantém a chave, mata o valor)
  [
    /\b((?:[A-Z0-9_]*(?:PASSWORD|SECRET|TOKEN|API_?KEY|_KEY|DATABASE_URL|_URL))|password|passwd|pwd|senha|secret|token|api[_-]?key|access[_-]?token|authorization)(\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s,;&)}\]]+)/gi,
    (_m, chave, sep) => `${chave}${sep}${M}`,
  ],
  [/\bsk-[A-Za-z0-9_-]{12,}/g, M],
  [/\$aact_[A-Za-z0-9_$:.-]+/g, M],
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, M],
  // Prisma P1001: "Can't reach database server at `host:5432`"
  [/(database server at\s*)`[^`]*`/gi, (_m, pre) => `${pre}\`${M}\``],
  // ⭐ Sprint Admin v2 (08/12/2026, R134) — o Asaas ECOA o token na descrição do erro (medido: "CreditCardToken <tok> não
  // encontrado"); e número de cartão (13–19 dígitos, com ou sem separador) nunca pode chegar a log nenhum.
  [/\b(creditCardToken|cartaoToken|tok_[A-Za-z0-9]*)(\s+)[^\s,;)]+/gi, (_m, chave, sep) => `${chave}${sep}${M}`],
  [/\b\d(?:[ .-]?\d){12,18}\b/g, (m) => (passaNoLuhn(m.replace(/\D/g, '')) ? '[cartão ***]' : m)],
]

/** Mascara segredo dentro de um TEXTO qualquer. */
export function mascararSegredos(texto: string): string {
  try {
    let s = String(texto)
    for (const [re, sub] of REGRAS) s = s.replace(re, sub as never)
    return s
  } catch {
    return '[erro sem mensagem segura]'
  }
}

/** O texto SEGURO de um erro qualquer (Error, string, objeto) — `Nome[código]: mensagem`,
 *  mascarado. É o único jeito de um erro de código de servidor chegar ao log. */
export function mensagemSegura(e: unknown): string {
  try {
    if (e instanceof Error) {
      const code = (e as { code?: unknown }).code
      const cab = `${e.name}${typeof code === 'string' || typeof code === 'number' ? `[${code}]` : ''}`
      return mascararSegredos(`${cab}: ${e.message}`)
    }
    if (typeof e === 'string') return mascararSegredos(e)
    if (e && typeof e === 'object' && 'message' in e) {
      return mascararSegredos(String((e as { message: unknown }).message))
    }
    return mascararSegredos(String(e))
  } catch {
    return '[erro sem mensagem segura]'
  }
}
