// Formatação PURA da Sala 2 (sem banco): o componente cliente importa daqui sem arrastar o Prisma pro bundle.
/** "mai/26" — o mês/ano do cadastro, no fuso do Brasil */
export function mesAnoDoCadastro(iso: string): string {
  const d = new Date(iso)
  const mes = d.toLocaleDateString('pt-BR', { month: 'short', timeZone: 'America/Sao_Paulo' }).replace('.', '')
  const ano = d.toLocaleDateString('pt-BR', { year: '2-digit', timeZone: 'America/Sao_Paulo' })
  return `${mes}/${ano}`
}
