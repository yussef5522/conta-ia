// ⭐⭐ R163③ — O GUARD ANTI-ESQUECIMENTO do mapa da exclusão (Sprint Admin v4, 11/12/2026).
// Funções PURAS sobre o TEXTO do schema e das migrations — o teste roda com o schema real E com um schema
// fake (a prova de que o guard morde: tabela sem destino → vermelho).

/** as tabelas que o schema.prisma cria: @@map do model, senão o nome do model */
export function tabelasDoSchema(schema: string): string[] {
  const out: string[] = []
  const re = /^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm
  for (const m of schema.matchAll(re)) {
    const map = m[2]!.match(/@@map\("([^"]+)"\)/)
    out.push(map ? map[1]! : m[1]!)
  }
  return out
}

/** as tabelas criadas por SQL cru nas migrations (CREATE TABLE) e não derrubadas depois (DROP TABLE) */
export function tabelasDasMigrations(sqls: readonly string[]): string[] {
  const vivas = new Set<string>()
  for (const sql of sqls) {
    const semComentario = sql.replace(/--.*$/gm, '')
    for (const m of semComentario.matchAll(/(CREATE|DROP)\s+TABLE\s+(?:IF\s+(?:NOT\s+)?EXISTS\s+)?"?(\w+)"?/gi)) {
      if (m[1]!.toUpperCase() === 'CREATE') vivas.add(m[2]!)
      else vivas.delete(m[2]!)
    }
  }
  return [...vivas]
}

export interface VereditoDoMapa {
  semDestino: string[] // tabela existe, mapa não decide → VERMELHO
  destinoSemTabela: string[] // mapa fala de tabela que não existe → VERMELHO (mapa velho)
}

export function conferirMapa(tabelas: readonly string[], mapa: Readonly<Record<string, unknown>>, extrasDoBanco: readonly string[] = []): VereditoDoMapa {
  const todas = new Set([...tabelas, ...extrasDoBanco])
  return {
    semDestino: [...todas].filter((t) => !(t in mapa)).sort(),
    destinoSemTabela: Object.keys(mapa).filter((t) => !todas.has(t)).sort(),
  }
}
