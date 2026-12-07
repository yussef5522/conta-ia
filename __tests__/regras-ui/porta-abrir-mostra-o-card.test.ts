// ⭐⭐⭐ `?abrir=` SEMPRE MOSTRA O CARD DAQUELA LINHA (13/09/2026) — contrato do dono.
//
// **O relato, medido com os dois ids dele:** clicar "casar conta" no PJBANK 183,65 abria
// a Conciliação **sem o card** — *"só o Casper de sempre"*. A ROTA devolvia o card certo
// (medido em prod: 3 cards, o do PJBANK entre eles); **quem o perdia era a TELA**.
//
// ⛔⛔ **A CAUSA ERA MINHA, de hoje de manhã:** eu dei `fornecedorId: ''` pro card da linha
// sem fornecedor reconhecido, e a fila usa o id do grupo como *"quem está aberto"* —
// com `a && …`, string vazia é **falsy**: o grupo abria e **se fechava no mesmo render**.
//
// ⭐ *"Deep-link que abre a tela sem o alvo é porta pintada na parede."*

import { describe, it, expect } from 'vitest'
import { identidadeDoCard } from '@/lib/conciliacao/escolher-na-mao'

// ⚠️⚠️ A REGRA 11 ME PEGOU AQUI e o bloco abaixo é a correção.
//
// A 1ª versão deste guard montava os cards À MÃO e testava só a `agruparDTO` — repondo o
// `fornecedorId: ''` NA ROTA, ele continuava **VERDE**. *Guard que pergunta pro fixture
// em vez de perguntar a quem decide não prova nada.* A decisão saiu pra `identidadeDoCard`
// e é ELA que responde aqui.
describe('⛔⛔⛔ quem decide a identidade do card — a função que a rota chama', () => {
  const linha = { id: 'l1', descricao: 'PJBANK PAGAMENTOS S.A. - Transferência | Pix' }

  it('⭐⭐ sem fornecedor reconhecido: id NÃO-VAZIO e único por linha', () => {
    const r = identidadeDoCard(null, null, linha)
    expect(r.fornecedorId, 'id vazio volta a fechar o grupo no mesmo render').not.toBe('')
    expect(r.fornecedorId).toBe('linha:l1')
  })

  it('⭐⭐ e o NOME é o que o banco escreveu — cabeçalho em branco não se procura', () => {
    expect(identidadeDoCard(null, null, linha).fornecedorNome)
      .toBe('PJBANK PAGAMENTOS S.A. - Transferência | Pix')
  })

  it('⭐ com fornecedor reconhecido, nada muda — o nome dele manda', () => {
    const r = identidadeDoCard('f1', 'FOCATTO DISTRIBUIDORA', linha)
    expect(r).toEqual({ fornecedorId: 'f1', fornecedorNome: 'FOCATTO DISTRIBUIDORA' })
  })

  it('⚠️ fornecedor com nome VAZIO cai pro texto da linha — nunca cabeçalho mudo', () => {
    expect(identidadeDoCard('f1', '  ', linha).fornecedorNome).toBe(linha.descricao)
  })

  it('⭐ duas linhas não reconhecidas são DOIS grupos — não têm nada em comum', () => {
    const a = identidadeDoCard(null, null, linha)
    const b = identidadeDoCard(null, null, { id: 'l2', descricao: 'MIXX PLAY - Pagamento' })
    expect(a.fornecedorId).not.toBe(b.fornecedorId)
  })
})

// ⛔ FAXINA FASE 1 (07/12/2026): o 2º bloco (a redução `agruparDTO` da fila do "escolher na mão") saiu
// com a fila — o componente morreu junto da tela antiga. FICA quem DECIDE a identidade (`identidadeDoCard`),
// que a lib viva `cards-de-escolha.ts` chama.
