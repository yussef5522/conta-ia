// ⭐⭐ R163③ — GUARD ANTI-ESQUECIMENTO do mapa único da exclusão LGPD (Sprint Admin v4, 11/12/2026).
// Tabela nova sem destino declarado em lib/admin/exclusao-lgpd/mapa.ts → ESTE TESTE FICA VERMELHO. Pra sempre.
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { Prisma } from '@prisma/client'
import { describe, it, expect } from 'vitest'
import { MAPA_DA_EXCLUSAO, SO_NO_SQL, BASES_LEGAIS_DE_RETENCAO, PELO_USUARIO } from '@/lib/admin/exclusao-lgpd/mapa'
import { conferirMapa, tabelasDasMigrations, tabelasDoSchema, conferirPeloUsuario, conferirCascatas, type ModeloDmmf } from '@/lib/admin/exclusao-lgpd/guard'
import { ordemDasSoltas } from '@/lib/admin/exclusao-lgpd/porta'

const RAIZ = join(__dirname, '..', '..')
const schema = readFileSync(join(RAIZ, 'prisma', 'schema.prisma'), 'utf8')
const dirMig = join(RAIZ, 'prisma', 'migrations')
const sqls = readdirSync(dirMig)
  .filter((d) => existsSync(join(dirMig, d, 'migration.sql')))
  .sort()
  .map((d) => readFileSync(join(dirMig, d, 'migration.sql'), 'utf8'))

const doSchema = tabelasDoSchema(schema)
const soNoSql = tabelasDasMigrations(sqls).filter((t) => !doSchema.includes(t))

describe('R163③ — o mapa único cobre CADA tabela do banco', () => {
  it('lê o schema inteiro (215 models) e acha as tabelas só-SQL das migrations', () => {
    expect(doSchema.length).toBeGreaterThanOrEqual(215)
    // as tabelas criadas por SQL cru e vivas no banco são as declaradas em SO_NO_SQL (+ a do próprio Prisma)
    expect([...soNoSql, '_prisma_migrations'].sort()).toEqual([...SO_NO_SQL].sort())
  })

  it('nenhuma tabela sem destino · nenhum destino de tabela inexistente', () => {
    const v = conferirMapa(doSchema, MAPA_DA_EXCLUSAO, SO_NO_SQL)
    expect(v.semDestino).toEqual([])
    expect(v.destinoSemTabela).toEqual([])
    expect(Object.keys(MAPA_DA_EXCLUSAO)).toHaveLength(227) // 22/12 robô que não para calado: + stock_sefaz_nsu_pulado + stock_sefaz_evento_recebido = 227 · 15/12 v3.1 fecho: + stock_custo_confirmado (B) = 225 · 14/12 v3.1: + stock_nfe_nao_e_par (R191 ③) = 224 · 11/12: 218 · 12/12 Vendas 2 (R167): + taxas_do_contrato = 219 · 13/12 Recebimentos v3: + stock_nfe_arquivamento (R178) + stock_embalagem + stock_nota_corrigida (R179) + stock_nfe_classificacao (R184) = 223
  })

  it('PROVA DE QUE O GUARD MORDE: tabela-fake sem destino → vermelho; com destino → verde (schema de TESTE)', () => {
    const fake = `${schema}\nmodel TabelaFake {\n  id String @id\n  companyId String\n  @@map("tabela_fake_lgpd")\n}\n`
    const vermelho = conferirMapa(tabelasDoSchema(fake), MAPA_DA_EXCLUSAO, SO_NO_SQL)
    expect(vermelho.semDestino).toEqual(['tabela_fake_lgpd'])
    const comDestino = { ...MAPA_DA_EXCLUSAO, tabela_fake_lgpd: { destino: 'DELETE', chaves: ['companyId'] } }
    expect(conferirMapa(tabelasDoSchema(fake), comDestino, SO_NO_SQL).semDestino).toEqual([])
    // e a tabela criada só por SQL numa migration nova também morde
    const sqlNovo = [...sqls, 'CREATE TABLE "tabela_sql_fake" ("id" TEXT NOT NULL);']
    const extras = tabelasDasMigrations(sqlNovo).filter((t) => !doSchema.includes(t))
    expect(conferirMapa(doSchema, MAPA_DA_EXCLUSAO, [...extras, '_prisma_migrations']).semDestino).toEqual(['tabela_sql_fake'])
  })
})

const DMMF = Prisma.dmmf.datamodel.models as unknown as ModeloDmmf[]
// FK opcional cuja linha NULA é da plataforma (papel/categoria/regra/métrica GLOBAL), não de um cliente
const OPCIONAL_GLOBAL = new Set(['ai_learning_rules', 'roles', 'personal_categories', 'monitor_metrics'])

describe('R163③ — cada destino é VERDADE no schema (estrutural, nunca por nome)', () => {
  const models = new Map(Prisma.dmmf.datamodel.models.map((m) => [m.dbName ?? m.name, m]))
  const tabelaDo = new Map(Prisma.dmmf.datamodel.models.map((m) => [m.name, m.dbName ?? m.name]))

  it('CASCADE: a tabela tem FK Cascade pra `via` — e OBRIGATÓRIA (guard v2: o onDelete EFETIVO, nunca o nome)', () => {
    expect(conferirCascatas(DMMF, MAPA_DA_EXCLUSAO, OPCIONAL_GLOBAL)).toEqual([])
  })

  it('DELETE: toda chave declarada existe como coluna da tabela', () => {
    const ESPECIAIS = new Set(['id', 'empresaPorRelacao'])
    const erros: string[] = []
    for (const [t, d] of Object.entries(MAPA_DA_EXCLUSAO)) {
      if (d.destino !== 'DELETE' || !models.has(t)) continue
      const cols = new Set(models.get(t)!.fields.filter((f) => f.kind === 'scalar').map((f) => f.name))
      for (const k of d.chaves) if (!ESPECIAIS.has(k) && !cols.has(k)) erros.push(`${t}.${k}`)
    }
    expect(erros).toEqual([])
  })

  it('a ordem das soltas existe (sem ciclo) e respeita toda FK que trava', () => {
    const ordem = ordemDasSoltas()
    const pos = new Map(ordem.map((t, i) => [t, i]))
    for (const t of ordem) {
      for (const f of models.get(t)?.fields ?? []) {
        const alvo = tabelaDo.get(f.type)
        if (f.kind !== 'object' || !f.relationFromFields?.length || !alvo || alvo === t || !pos.has(alvo)) continue
        if (f.relationOnDelete === 'Cascade' || f.relationOnDelete === 'SetNull') continue
        expect(pos.get(t)!).toBeLessThan(pos.get(alvo)!)
      }
    }
  })

  it('nenhuma FK que TRAVA aponta de tabela que fica pra tabela que morre (senão o delete falha em prod)', () => {
    const morre = new Set(Object.entries(MAPA_DA_EXCLUSAO).filter(([, d]) => d.destino === 'DELETE' || d.destino === 'CASCADE').map(([t]) => t))
    const erros: string[] = []
    for (const [t, m] of models) {
      if (morre.has(t)) continue
      for (const f of m.fields) {
        const alvo = tabelaDo.get(f.type)
        if (f.kind !== 'object' || !f.relationFromFields?.length || !alvo || !morre.has(alvo)) continue
        if (f.relationOnDelete === 'Cascade' || f.relationOnDelete === 'SetNull' || !f.isRequired) continue
        erros.push(`${t}.${f.name} → ${alvo} (${f.relationOnDelete ?? 'padrão'})`)
      }
    }
    expect(erros).toEqual([])
  })

  it('RETEM: exatamente as 3 retenções da lei, cada uma com base legal escrita', () => {
    expect(BASES_LEGAIS_DE_RETENCAO.map((r) => r.tabela).sort()).toEqual(['faturas_plataforma', 'faturas_plataforma_eventos', 'gerenciador_audit_log'])
    for (const r of BASES_LEGAIS_DE_RETENCAO) expect(r.base.length).toBeGreaterThan(20)
  })

  it('R164⑤ (lei v5 — substitui o R163④ "Cascade"): as 4 FKs de AUTORIA são SET NULL; preferência pessoal segue Cascade', () => {
    const fk = (t: string, campo: string) => models.get(t)!.fields.find((f) => f.relationFromFields?.includes(campo))!.relationOnDelete
    expect(fk('recurring_schedules', 'createdById')).toBe('SetNull')
    expect(fk('category_restore_log', 'userId')).toBe('SetNull')
    expect(fk('pj_to_pf_bridges', 'createdById')).toBe('SetNull')
    expect(fk('ofx_imports', 'userId')).toBe('SetNull')
    expect(fk('custo_fixo_chips', 'userId')).toBe('Cascade')
    expect(fk('saved_views', 'userId')).toBe('Cascade')
  })
})

describe('R164⑦ — GUARD v2: toda FK direta pro usuário tem destino PRÓPRIO', () => {
  it('o schema real: nenhuma FK sem destino, nenhuma divergência, nenhum destino velho', () => {
    const v = conferirPeloUsuario(DMMF, PELO_USUARIO)
    expect(v).toEqual({ semDestinoProprio: [], divergente: [], destinoSemFk: [] })
    expect(Object.keys(PELO_USUARIO).length).toBeGreaterThanOrEqual(26)
  })

  it('PROVA 5a: FK direta pro usuário SEM destino próprio → vermelho', () => {
    const fake: ModeloDmmf = { name: 'Fake', dbName: 'tabela_fake_autoria', fields: [
      { name: 'id', kind: 'scalar', type: 'String', isRequired: true },
      { name: 'autor', kind: 'object', type: 'User', isRequired: true, relationFromFields: ['autorId'], relationOnDelete: 'Cascade' },
    ] }
    expect(conferirPeloUsuario([...DMMF, fake], PELO_USUARIO).semDestinoProprio).toEqual(['tabela_fake_autoria.autorId'])
    // declarar "AUTORIA_ANONIMA" quando o schema faz Cascade também morde (o mapa não pode mentir)
    const mentira = { ...PELO_USUARIO, 'tabela_fake_autoria.autorId': { efeito: 'AUTORIA_ANONIMA' as const, porque: 'x' } }
    expect(conferirPeloUsuario([...DMMF, fake], mentira).divergente).toEqual(['tabela_fake_autoria.autorId: mapa diz AUTORIA_ANONIMA, schema faz Cascade (obrigatória)'])
  })

  it('PROVA 5b: "via companies" com caminho OPCIONAL → vermelho; "via X" sem Cascade → vermelho', () => {
    const fake: ModeloDmmf = { name: 'Fake2', dbName: 'tabela_fake_via', fields: [
      { name: 'company', kind: 'object', type: 'Company', isRequired: false, relationFromFields: ['companyId'], relationOnDelete: 'Cascade' },
      { name: 'user', kind: 'object', type: 'User', isRequired: false, relationFromFields: ['userId'], relationOnDelete: 'SetNull' },
    ] }
    const mapa = { ...MAPA_DA_EXCLUSAO, tabela_fake_via: { destino: 'CASCADE' as const, via: 'companies' } }
    expect(conferirCascatas([...DMMF, fake], mapa, OPCIONAL_GLOBAL)).toEqual(['tabela_fake_via: a FK pra companies é OPCIONAL — linha com null escapa da cascata'])
    // e o defeito REAL do v1: declarar a tabela "via users" quando a FK de autor é SetNull
    const viaUsers = { ...MAPA_DA_EXCLUSAO, ofx_imports: { destino: 'CASCADE' as const, via: 'users' } }
    expect(conferirCascatas(DMMF, viaUsers, OPCIONAL_GLOBAL)).toEqual(['ofx_imports: a FK pra users não é Cascade (SetNull/SetNull) — "via users" é mentira'])
  })
})
