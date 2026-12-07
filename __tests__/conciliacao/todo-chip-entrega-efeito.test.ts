// ⛔⛔⛔ O GUARD DE FAMÍLIA DOS CHIPS DO CARTÃO ≍ (17/09/2026)
//
// **A ordem do dono, depois de o "casar com conta a pagar" ficar mudo em prod:** *"o guard
// de família: TODO chip do menu do cartão ≍ tem teste navegando que prova o EFEITO — não
// só o casar, os 6 gestos — nos 2 viewports."*
//
// ⭐⭐ **A LEI QUE ESTE ARQUIVO IMPÕE, chip a chip:**
//
//   todo chip ou (a) EFETIVA no servidor com o alvo que a TELA consegue fornecer,
//                ou (b) LEVA a uma rota que EXISTE e que CONSOME o parâmetro.
//
// ⛔ Não existe terceira saída. Chip que manda a ação sem o alvo e leva 422 é **mudo**;
// chip que aponta pra rota inexistente é **porta pintada**. Os dois casos existiam:
//
// | chip | o que acontecia antes de 17/09 |
// |---|---|
// | casar com conta a pagar | `window.location` recarregava a PRÓPRIA tela: o cartão ≍ fechava, o scroll ia pro topo, o painel ficava abaixo da dobra |
// | casar com conta a receber | deep-link pra `/empresas/<id>/contas-a-receber` — **rota que não existe**, 404 |
// | parcela de empréstimo | botão sem seletor → 422 *"Escolha o contrato e a parcela"* |
// | estorno | botão sem seletor → 422 *"Escolha a categoria do estorno"* |
// | é despesa: categoria · recebimento de venda · aporte | `<select>` alimentado por `/api/categorias` — **rota que não existe**: menu VAZIO |
// | transferência enviada/recebida | levava ao `/parear`, que **ignorava** o `?abrir=` |
//
// **Dez dos doze chips não entregavam o efeito.** Este guard é o que impede a volta.

import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { TODAS_AS_ACOES, acoesDoSentido, type AcaoDoBalcao, type SentidoDaLinha, ACOES_ACEITAS } from '@/lib/conciliacao/caixa-de-entrada'
import { destinoDaAcao } from '@/lib/conciliacao/resolver-linha'

const raiz = process.cwd()
const fonte = (arq: string) =>
  readFileSync(join(raiz, arq), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const SENTIDOS: SentidoDaLinha[] = ['SAIDA', 'ENTRADA']

/**
 * as que gravam direto, sem alvo nenhum.
 *
 * ⭐ 25/09 — `AVULSA_CONFIRMADA` entrou: o gesto É a resposta (*"não tem nota"*), então não
 * há alvo a escolher. Ele grava a decisão com autor e data, e a linha arquiva com selo
 * PRÓPRIO (*"avulsa confirmada"*) — nunca reusando o *"categorizada"*, que é justamente a
 * mistura que escondeu R$ 16.201,01 de pagamento de fornecedor.
 */
const EFETIVAM_SOZINHAS: AcaoDoBalcao[] = ['IGNORAR', 'AVULSA_CONFIRMADA']

describe('⭐⭐⭐ os 12 chips do cartão ≍ — nenhum é mudo', () => {
  it('⭐ o menu de cada sentido tem o tamanho que o mock desenha', () => {
    /**
     * ⚠️ 25/09 — a SAÍDA ganhou o 7º gesto (*"é despesa avulsa — não tem nota"*), a porta da
     * linha de fornecedor que deixou de arquivar só com categoria. A ENTRADA fica em 6:
     * crédito não paga nota, então a pergunta *"tem nota?"* não existe do outro lado.
     */
    /**
     * ⚠️ 25/09 — a SAÍDA foi a 8: entrou o **📈 aporte em investimento**, o espelho do
     * empréstimo do lado do ativo (*"lá a parcela reduz dívida, aqui aumenta ativo"*).
     * ⭐ A ENTRADA fica em 6: aporte é dinheiro que SAI, e a lei do sentido é checada no
     * servidor — a tela não oferece o que o servidor recusaria.
     */
    expect(acoesDoSentido('SAIDA')).toHaveLength(8)
    expect(acoesDoSentido('ENTRADA')).toHaveLength(6)
  })

  for (const sentido of SENTIDOS) {
    for (const a of acoesDoSentido(sentido)) {
      it(`⭐ ${sentido} · «${a.rotulo}» entrega efeito (nunca cala, nunca aponta pro vazio)`, () => {
        // (a) efetiva sozinha
        if (EFETIVAM_SOZINHAS.includes(a.acao)) {
          expect(a.pedeAlvo, `${a.acao} não devia pedir alvo`).toBeNull()
          return
        }
        // toda a que não efetiva sozinha PRECISA declarar o alvo
        expect(a.pedeAlvo, `«${a.rotulo}» não efetiva sozinha e não declara pedeAlvo — é o chip mudo`).not.toBeNull()
        // ⚠️ faxina fase 1 (07/12): o mapa "como a TELA desenha cada alvo" lia a
        // caixa-de-entrada.tsx (tela antiga, morta) e saiu com ela; o contrato da LIB fica.
      })
    }
  }
})

describe('⛔⛔ todo deep-link aponta pra rota que EXISTE e que CONSOME o alvo', () => {
  const comDestino = SENTIDOS.flatMap((s) => acoesDoSentido(s).map((a) => a.acao))
    .filter((acao, i, arr) => arr.indexOf(acao) === i)
    .map((acao) => ({ acao, href: destinoDaAcao(acao, 'emp-1', 'tx-1') }))
    .filter((d): d is { acao: AcaoDoBalcao; href: string } => d.href != null)

  it('⭐ só as transferências levam pra outra tela (as duas de casar resolvem na caixa)', () => {
    expect(comDestino.map((d) => d.acao).sort()).toEqual(['TRANSFERENCIA_ENVIADA', 'TRANSFERENCIA_RECEBIDA'])
  })

  for (const { acao, href } of comDestino) {
    it(`⭐ ${acao} → ${href.split('?')[0]} existe como página`, () => {
      const caminho = href.split('?')[0]
        .replace(/^\//, '')
        .replace(/emp-1/, '[id]')
      const alvo = join(raiz, 'app/(dashboard)', caminho, 'page.tsx')
      expect(existsSync(alvo), `a rota ${caminho} NÃO existe — é a porta pintada de novo`).toBe(true)
    })

    it(`⭐ ${acao} → a tela de destino CONSOME o parâmetro`, () => {
      const caminho = href.split('?')[0].replace(/^\//, '').replace(/emp-1/, '[id]')
      const param = href.split('?')[1].split('=')[0]
      const tela = fonte(join('app/(dashboard)', caminho, 'page.tsx'))
      expect(tela, `a tela lê o "${param}"? sem isso o deep-link abre a tela SEM o alvo`)
        .toMatch(new RegExp(`searchParams\\.get\\(['"]${param}['"]\\)`))
    })
  }
})

describe('⛔⛔⛔ O SCHEMA DA ROTA COBRE TODO GESTO — senão o gesto novo nasce quebrado', () => {
  /**
   * ⚠️⚠️ **DOIS GESTOS NASCERAM QUEBRADOS EM PROD por causa disto, e só a prova navegando
   * pegou.** O `z.enum` da rota `/resolver` repetia a lista de ações **à mão**:
   * ```
   * AVULSA_CONFIRMADA   (25/09) → 400 "Gesto inválido"   ⛔ nunca funcionou
   * APORTE_INVESTIMENTO (25/09) → 400 "Gesto inválido"   ⛔ idem
   * IGNORAR (no enum)           → 422 "linha não encontrada"  ⭐ chega na lib
   * ```
   * ⛔ **E os testes não pegavam porque chamam `resolverLinha` DIRETO**, passando por cima do
   * zod — *"testar a lib não prova o encaixe da rota"* (23/09), a 3ª vez desta classe.
   *
   * ⭐ Agora o enum é DERIVADO de `TODAS_AS_ACOES`. Este guard trava que ele continue sendo.
   */
  it('⭐ o enum da rota é DERIVADO, não uma segunda lista digitada', () => {
    const rota = fonte('lib/conciliacao/schema-do-resolver.ts') + fonte('app/api/conciliacao/resolver/route.ts')
    /**
     * ⭐ 30/09 — o conjunto cresceu: além dos chips de desfecho (`TODAS_AS_ACOES`), a rota
     * aceita os gestos de VOLTA (`ACOES_DE_VOLTA`). `ACOES_ACEITAS` é a união **derivada**,
     * e é ela que o enum consome — exatamente a mesma régua, com o conjunto certo.
     */
    expect(rota, 'a lista de ações voltou a ser digitada à mão na rota — gesto novo nasce quebrado')
      .toContain('z.enum(ACOES_ACEITAS)')
    expect(rota).not.toMatch(/acao: z\.enum\(\[/)
    // ⛔ e o conjunto aceito é a UNIÃO derivada, nunca uma 3ª lista digitada
    const caixa = fonte('lib/conciliacao/caixa-de-entrada.ts')
    expect(caixa, 'ACOES_ACEITAS deixou de derivar das duas listas').toMatch(
      // ⭐ R129 (v12): a união ganhou as RECUSAS ("não são par") — segue derivada, nunca à mão
      /ACOES_ACEITAS\s*=\s*\[\.\.\.TODAS_AS_ACOES,\s*\.\.\.ACOES_DE_VOLTA,\s*\.\.\.ACOES_DE_RECUSA\]/,
    )
    // ⭐ o gesto de volta entra pela rota — era ele que levava 400 "Gesto inválido"
    expect(ACOES_ACEITAS as readonly string[]).toContain('DESFAZER_AVULSA')
  })

  it('⭐⭐ e TODA ação dos dois sentidos está no conjunto derivado', () => {
    const todas = new Set(TODAS_AS_ACOES)
    for (const s of SENTIDOS) {
      for (const a of acoesDoSentido(s)) {
        expect(todas.has(a.acao), `«${a.rotulo}» (${a.acao}) ficou fora do schema da rota`).toBe(true)
      }
    }
    // ⭐ e os dois que quebraram estão lá, nomeados — o guard não passa por cegueira
    expect(todas.has('AVULSA_CONFIRMADA')).toBe(true)
    expect(todas.has('APORTE_INVESTIMENTO')).toBe(true)
  })
})
