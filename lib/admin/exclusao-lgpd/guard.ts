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

// ⭐⭐ R164⑦ — GUARD v2 (Sprint Admin v5, 11/12/2026). Funções PURAS sobre o DMMF (o teste roda com o DMMF real E com
// um fake — a prova de que morde). Duas regras que o v1 não via:
//   (a) TODA FK direta pro usuário tem destino PRÓPRIO (PELO_USUARIO) e ele bate com o onDelete do schema;
//   (b) CASCADE "via X" só vale com caminho REAL: FK pra X, onDelete Cascade, OBRIGATÓRIA.
export interface CampoDmmf {
  name: string
  kind: string
  type: string
  isRequired: boolean
  relationFromFields?: readonly string[]
  relationOnDelete?: string
}
export interface ModeloDmmf {
  name: string
  dbName: string | null
  fields: readonly CampoDmmf[]
}

/** o onDelete efetivo: o explícito, senão o padrão do Prisma (opcional → SetNull · obrigatória → Restrict) */
export function onDeleteEfetivo(f: CampoDmmf): string {
  return f.relationOnDelete ?? (f.isRequired ? 'Restrict' : 'SetNull')
}

export interface VereditoPeloUsuario {
  semDestinoProprio: string[] // FK pro usuário que o mapa não decide → VERMELHO
  divergente: string[] // o mapa diz uma coisa, o schema faz outra → VERMELHO
  destinoSemFk: string[] // o mapa fala de FK que não existe → VERMELHO (mapa velho)
}

export function conferirPeloUsuario(
  modelos: readonly ModeloDmmf[],
  peloUsuario: Readonly<Record<string, { efeito: 'MORRE' | 'AUTORIA_ANONIMA' }>>,
): VereditoPeloUsuario {
  const v: VereditoPeloUsuario = { semDestinoProprio: [], divergente: [], destinoSemFk: [] }
  const vistas = new Set<string>()
  for (const m of modelos) {
    for (const f of m.fields) {
      if (f.kind !== 'object' || f.type !== 'User' || !f.relationFromFields?.length) continue
      const chave = `${m.dbName ?? m.name}.${f.relationFromFields[0]}`
      vistas.add(chave)
      const d = peloUsuario[chave]
      if (!d) { v.semDestinoProprio.push(chave); continue }
      const od = onDeleteEfetivo(f)
      const ok = d.efeito === 'MORRE' ? od === 'Cascade' : od === 'SetNull' && !f.isRequired
      if (!ok) v.divergente.push(`${chave}: mapa diz ${d.efeito}, schema faz ${od}${f.isRequired ? ' (obrigatória)' : ''}`)
    }
  }
  v.destinoSemFk = Object.keys(peloUsuario).filter((k) => !vistas.has(k))
  for (const k of Object.keys(v) as (keyof VereditoPeloUsuario)[]) v[k].sort()
  return v
}

/** (b) toda CASCADE "via X" tem caminho REAL: FK pra X, Cascade, obrigatória (exceto as globais declaradas) */
export function conferirCascatas(
  modelos: readonly ModeloDmmf[],
  mapa: Readonly<Record<string, { destino: string; via?: string }>>,
  opcionalGlobal: ReadonlySet<string> = new Set(),
): string[] {
  const porTabela = new Map(modelos.map((m) => [m.dbName ?? m.name, m]))
  const tabelaDo = new Map(modelos.map((m) => [m.name, m.dbName ?? m.name]))
  const erros: string[] = []
  for (const [t, d] of Object.entries(mapa)) {
    if (d.destino !== 'CASCADE' || !porTabela.has(t)) continue
    const fks = porTabela.get(t)!.fields.filter((x) => x.kind === 'object' && x.relationFromFields?.length && tabelaDo.get(x.type) === d.via)
    if (!fks.length) { erros.push(`${t}: não tem FK pra ${d.via}`); continue }
    const f = fks.find((x) => onDeleteEfetivo(x) === 'Cascade')
    if (!f) erros.push(`${t}: a FK pra ${d.via} não é Cascade (${fks.map(onDeleteEfetivo).join('/')}) — "via ${d.via}" é mentira`)
    else if (!f.isRequired && !opcionalGlobal.has(t)) erros.push(`${t}: a FK pra ${d.via} é OPCIONAL — linha com null escapa da cascata`)
    const mae = mapa[d.via!]
    if (!mae || (mae.destino !== 'DELETE' && mae.destino !== 'CASCADE')) erros.push(`${t}: a mãe ${d.via} não morre`)
  }
  return erros.sort()
}
