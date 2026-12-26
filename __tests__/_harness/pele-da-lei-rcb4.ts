/**
 * ⭐⭐ R230 — A PELE DA FILA v4 SAI DA LEI POR TRANSFORMAÇÃO MECÂNICA (24/12/2026, Recebimentos v4 · parte 2).
 *
 * A MESMA fábrica do Contas a Pagar v2.1 (`cssDaLei`): lê o <style> de `docs/recebimentos-referencia-v4.html` e devolve
 * o bloco que mora em `app/globals.css` entre `RCB4-LEI-INICIO` / `RCB4-LEI-FIM`. O guard
 * (`__tests__/recebimentos/v4-p2-pele-da-fila.test.ts`) roda ESTA função de novo e exige o bloco idêntico.
 *
 * O que muda em relação ao CAP é só o que a tela pede:
 *  · escopo `[data-tela="recebimentos"][data-fila="v4"]` — a fila nova. Mora DENTRO da família v3: os diálogos de hoje
 *    (recusar, buscar pela chave) e as linhas das abas recebidas/arquivadas (B6) seguem com a pele deles, e a v4 ganha
 *    onde as duas falam da mesma classe (especificidade 0,3,0 > 0,2,0 — não depende da ordem no arquivo). A nota aberta,
 *    o recibo e a entrada manual não levam `data-fila` e não mudam neste bloco (B7);
 *  · os estados do arquivo que a fila usa viram ATRIBUTO de clique na raiz da tela: `#selecao` → `[data-selecao]`,
 *    `#menu` → `[data-menu]`, `#sefaz` → `[data-sefaz]`. Os outros estados (nota, recibo, varrer…) são de outras telas: saem;
 *  · as animações ganham o prefixo `rc4-`; os tokens nascidos das regras escuras, `--rcb4-` (não colidem com os do CAP).
 *
 * ⭐ (v4 · parte 3, 24/12) A NOTA ABERTA ENTRA NA MESMA PELE: o escopo passa a ser `:is([data-fila="v4"],[data-nota="v4"])`
 * (mesma especificidade — o `:is` pesa o argumento mais forte, um atributo) e a seção da nota leva `data-nota="v4"`. O
 * estado `#produto` da lei (o "Que produto é este?" aberto NA LINHA) vira `[data-produto]` na seção. Recibo e entrada
 * manual seguem fora (partes 4 e 6).
 *
 * ⭐ (v4 · parte 4, 25/12) O RECIBO ENTRA: `[data-recibo="v4"]` no invólucro do recibo (NF-e e entrada manual) — mesma
 * especificidade. As linhas das abas recebidas e arquivadas passam a ser `.crow` (já cobertas pelo escopo da fila).
 */
import { cssDaLei, type OpcoesDaPele } from './pele-da-lei-cap'

export const OPCOES_RCB4: OpcoesDaPele = {
  escopo: '[data-tela="recebimentos"]:is([data-fila="v4"],[data-nota="v4"],[data-recibo="v4"])',
  anim: 'rc4-',
  token: '--rcb4-',
  estados: ['selecao', 'menu', 'sefaz', 'produto'],
  // o que não é da fila: as páginas do arquivo (.pg-*), os estados de outras telas, e a linha `.row`/`.th` das abas
  // recebidas e arquivadas — B6: elas entram na mesa nova com as linhas de HOJE (pele v3); a pele nova delas é da parte 4
  fora: [/(^|[\s,])\.pg[\w-]*/, /data-estado/, /\.(row|th)(?![\w-])/],
}

export const cssDaLeiRcb4 = (html: string) => cssDaLei(html, OPCOES_RCB4)

export const MARCA_INICIO_RCB4 = '/* RCB4-LEI-INICIO — gerado de docs/recebimentos-referencia-v4.html por __tests__/_harness/pele-da-lei-rcb4.ts; NÃO editar à mão */'
export const MARCA_FIM_RCB4 = '/* RCB4-LEI-FIM */'
