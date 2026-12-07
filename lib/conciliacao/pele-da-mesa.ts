/**
 * ⭐ R84 — A PELE PRÓPRIA DA MESA (liberação do dono, 29/11: "não precisa seguir o modelo das
 * outras telas"). ÚNICA tela fora dos tokens da casa — e por isso os valores moram AQUI, copiados
 * do `:root` de `docs/conciliacao-referencia.html` (o guard compara valor por valor).
 * ⛔ Nenhum hex fora deste arquivo: `app/` e `components/` seguem sem cor cravada.
 */
export const PELE = {
  mesa: '#0D1424', mesa2: '#111A30', tinta: '#E8ECF6', tinta2: '#93A0BC', tinta3: '#5E6B8C',
  linha: '#1E2A47', banco: '#FFFFFF', papel: '#FBF6EC', papelb: '#EFE5D2',
  ink: '#101728', ink2: '#5A6578', ink3: '#8D96A8',
  ok: '#10B981', ok2: '#059669', okglow: 'rgba(16,185,129,.35)',
  rox: '#8B5CF6', rox2: '#7C3AED', amb: '#F59E0B', ros: '#F43F5E', ros2: '#E11D48',
  sh: '0 2px 6px rgba(0,0,0,.25),0 14px 34px rgba(0,0,0,.35)',
  shc: '0 1px 2px rgba(10,15,30,.06),0 8px 22px rgba(10,15,30,.10)',
} as const

/** os acabamentos do arquivo-lei (gradientes e selos), também por valor */
export const ACABAMENTO = {
  fundoDaMesa: `radial-gradient(1200px 500px at 70% -10%,rgba(139,92,246,.10),transparent 60%),radial-gradient(900px 400px at 10% 110%,rgba(16,185,129,.07),transparent 60%),linear-gradient(180deg,${PELE.mesa2},${PELE.mesa})`,
  fundoDoTurbo: `radial-gradient(1000px 420px at 50% -20%,rgba(16,185,129,.12),transparent 60%),linear-gradient(180deg,#0F1830,${PELE.mesa})`,
  // ⭐ v3 (UP DE VIDA) — o OK é FAROL: radial com brilho de canto + glow de 34px
  okGo: 'radial-gradient(circle at 32% 28%,#6EE7B7,#10B981 55%,#047857)', okGoTinta: '#04110B', okGoSombra: `0 0 0 7px rgba(16,185,129,.14),0 0 34px rgba(16,185,129,.5),0 12px 30px ${PELE.okglow}`,
  okRox: 'linear-gradient(135deg,#A78BFA,#7C3AED)', okRoxTinta: '#160B2E', okRoxSombra: '0 0 0 6px rgba(139,92,246,.14),0 10px 26px rgba(139,92,246,.35)',
  barraFeitas: 'linear-gradient(90deg,#34D399,#059669)', barraFeitasGlow: '0 0 14px rgba(16,185,129,.55)',
  barraPares: 'linear-gradient(90deg,#A78BFA,#7C3AED)', barraParesGlow: '0 0 12px rgba(139,92,246,.5)',
  trilho: 'rgba(255,255,255,.07)', trilhoInset: 'inset 0 1px 3px rgba(0,0,0,.35)',
  btnLote: 'linear-gradient(135deg,#10B981,#059669)', btnLoteSombra: '0 8px 24px rgba(16,185,129,.35)',
  btnTurboFundo: 'linear-gradient(135deg,#8B5CF6,#6D28D9)', btnTurboSombra: '0 8px 24px rgba(139,92,246,.4)', btnTurboTinta: '#C4B5FD',
  // ⭐ v3 — os selos de evidência com gradiente
  ev: { bg: 'linear-gradient(135deg,#E7F6EF,#CFEFDF)', cor: '#047857' }, evAmb: { bg: 'linear-gradient(135deg,#FDF1DC,#FAE5BC)', cor: '#92610A' },
  evRox: { bg: 'linear-gradient(135deg,#F1EAFE,#E3D5FD)', cor: '#6D28D9' }, evRos: { bg: 'linear-gradient(135deg,#FDE7EC,#FBD3DD)', cor: '#BE123C' },
  pos: '#047857', faixaFundo: 'linear-gradient(90deg,rgba(16,185,129,.2),rgba(16,185,129,.08))', faixaBorda: '1px solid rgba(16,185,129,.3)', faixaTinta: '#6EE7B7', vidro: 'rgba(255,255,255,.07)', vidro2: 'rgba(255,255,255,.05)',
  branco: '#fff', cbBorda: '#CBD5E1',
  banco_: {
    banrisul: 'linear-gradient(135deg,#0E2A66,#2E6BE0)', sicredi: 'linear-gradient(135deg,#0A3D2C,#1E8F63)',
    stone: 'linear-gradient(135deg,#111827,#4B5563)', caixa: 'linear-gradient(135deg,#3C4654,#7A8699)',
  },
  /** ⭐ v3 — o glow de cada chip de banco (a cor dele) */
  bancoGlow: {
    banrisul: '0 3px 10px rgba(46,107,224,.45)', sicredi: '0 3px 10px rgba(30,143,99,.45)',
    stone: '0 3px 10px rgba(75,85,99,.5)', caixa: '0 3px 10px rgba(122,134,153,.4)',
  },
} as const

type Banco = keyof typeof ACABAMENTO.banco_
function bancoDe(nome: string | null): Banco {
  const n = (nome ?? '').toLowerCase()
  if (n.includes('banrisul')) return 'banrisul'
  if (n.includes('sicredi')) return 'sicredi'
  if (n.includes('stone')) return 'stone'
  return 'caixa'
}
/** o selo do banco pelo NOME da conta (o que o dono reconhece de longe) */
export function seloDoBanco(nome: string | null): string { return ACABAMENTO.banco_[bancoDe(nome)] }
/** ⭐ v3 — o glow da cor do banco embaixo do chip */
export function brilhoDoBanco(nome: string | null): string { return ACABAMENTO.bancoGlow[bancoDe(nome)] }

/**
 * ⭐⭐ v3 — UP DE VIDA + CLAREZA DE LEITURA (pentes de 30/11 21h02 e 21h06). A pele própria FICA
 * (R84); estes são os valores do <style> da lei v3, copiados (o guard compara um por um).
 */
export const VIDA = {
  /** os cartões dos livros FLUTUAM: gradiente + sombra funda + topo claro */
  bancoFundo: 'linear-gradient(180deg,#FFFFFF,#F4F7FC)',
  papelFundo: `linear-gradient(180deg,#FDF9F0,${PELE.papel})`,
  cartaoSombra: '0 2px 5px rgba(0,0,0,.3),0 16px 36px rgba(0,0,0,.35),inset 0 1px 0 #fff',
  /** o brilho que corre no chip do banco */
  sheen: 'linear-gradient(115deg,transparent 30%,rgba(255,255,255,.35) 45%,transparent 60%)',
  /** o FEIXE que liga o banco à resposta passando pelo OK */
  feixe: 'linear-gradient(90deg,rgba(255,255,255,.05),rgba(16,185,129,.4),rgba(255,255,255,.05))',
  /** a legenda debaixo do OK */
  mk: '#AEB8D4',
  /** as teclas do rodapé (legíveis, 12px) */
  tecla: { fundo: 'rgba(255,255,255,.1)', borda: '#2A3A60', tinta: '#E8ECF6' },
  /** as CAIXAS BRANCAS tituladas das portas, dentro do papel */
  porta: { fundo: '#fff', sombra: '0 1px 3px rgba(10,15,30,.06)' },
  tituloDaPorta: { ver: '#0F766E', amb: '#92400E', rox: '#6D28D9' },
  /** a ETIQUETA DE MODO (a cor diz o TIPO da resposta num golpe) */
  modo: {
    ver: { fundo: 'linear-gradient(135deg,#34D399,#0F766E)', sombra: '0 3px 9px rgba(15,118,110,.35)' },
    amb: { fundo: 'linear-gradient(135deg,#F59E0B,#B45309)', sombra: '0 3px 9px rgba(180,83,9,.35)' },
    rox: { fundo: 'linear-gradient(135deg,#A78BFA,#7C3AED)', sombra: '0 3px 9px rgba(124,58,237,.35)' },
    ros: { fundo: 'linear-gradient(135deg,#F43F5E,#BE123C)', sombra: '0 3px 9px rgba(190,18,60,.35)' },
    ind: { fundo: 'linear-gradient(135deg,#6366F1,#4F46E5)', sombra: '0 3px 9px rgba(79,70,229,.35)' },
  },
  /** o porquê do quase-palpite (verde-azulado, à direita) */
  porque: '#0F766E',
  /** as MEDIDAS da leitura (px) — número contra número */
  px: {
    valorDoBanco: 26, valorNoPalco: 30, valorNoCelular: 24, descricaoDoBanco: 16,
    alvo: 18, dinheiro: 20, sub: 13, farol: 66, farolNoPalco: 84, farolNoCelular: 64,
    livros: 13, tecla: 12, teclas: 12.5, etiqueta: 10, chip: 20, chipTexto: 9.5, legenda: 11,
  },
} as const

/**
 * ⭐⭐ v4 — UMA GRAMÁTICA SÓ (R102) + PORTA FECHADA (R100) + SUB-TELA INLINE (R101), pente de 30/11 22h01.
 * Toda escolha é a MESMA linha-opção (.opt: bolinha · texto · número/Δ); as portas são as últimas
 * opções da lista (.opt.mais, tracejadas). Valores do <style> da lei v4, copiados (o guard compara).
 */
export const GRAMATICA = {
  opt: { borda: '#EDE4D0', bordaFoco: '#0F766E', fundo: '#fff', bolinha: '#C9BFA8', maisTinta: '#5A6578' },
  phead: '#5A6578', voltar: '#6D28D9',
  placar: { tinta: '#5A6578', valor: '#101728', disponivel: '#047857' },
  pend: { fundo: 'linear-gradient(135deg,#FDF1DC,#FAE5BC)', tinta: '#92400E' },
  tpill: { fundo: '#F3F1EA', tinta: '#5A6578', onFundo: 'linear-gradient(135deg,#34D399,#0F766E)', onSombra: '0 3px 9px rgba(15,118,110,.35)' },
  sel: { borda: '#E3D9C4' },
  confirmar: { fundo: 'linear-gradient(135deg,#34D399,#0E9F6E)', tinta: '#04281C', sombra: '0 5px 16px rgba(16,185,129,.4)' },
  px: { opt: 13, optValor: 13.5, bolinha: 18, phead: 10.5, voltar: 11.5, listaMax: 240, placar: 11, placarValor: 14.5, pend: 11.5, tpill: 11, sel: 12, confirmar: 12.5 },
} as const

/**
 * ⭐⭐ v5 — ESCOLHEU, ESCOLHIDO (R112) + A CATEGORIA NO CASAMENTO (R113), pente de 01/12 14h40.
 * O cartão único verde da conta escolhida, a soma tracejada, o "por que pagou" e o DAR NOME âmbar.
 * Valores do render da lei v5 (estado `casamento` da linha DIVINE), copiados (o guard compara).
 */
export const CASAMENTO = {
  cartao: { borda: '1.5px solid #10B981', fundo: 'linear-gradient(135deg,#F2FBF7,#E7F6EF)' },
  visto: { fundo: 'linear-gradient(135deg,#34D399,#0F766E)', tamanho: 20, fonte: 11 },
  soma: { borda: '1px dashed #BFE6D5', diferenca: '#92400E' },
  porque: '#92400E',
  destino: '#0F766E',
  darNome: { borda: '#F2D9A4', fundo: 'linear-gradient(135deg,#FFFDF6,#FDF6E3)' },
  px: { nome: 13.5, valor: 14.5, trocar: 14, soma: 12.5, destino: 12, pt: 10.5 },
} as const

/**
 * ⭐⭐ v6 — AS CONCILIADAS NA MESA (R114) + O DESFAZER NA LINHA (R115), pente de 01/12 20h29.
 * A mesa virada pra trás: porta "✓ conciliadas · N", ferramentas, linha-golpe-de-olho, o par aberto
 * inline e a confirmação na linha. Valores do <style> da lei v6, copiados (o guard compara um por um).
 */
export const CONCILIADAS = {
  porta: { borda: '1px solid rgba(16,185,129,.45)', fundo: 'rgba(16,185,129,.12)', tinta: '#6EE7B7' },
  per: { fundo: 'rgba(255,255,255,.07)' },
  volta: { fundo: 'rgba(255,255,255,.06)' },
  chip: { fundo: 'rgba(255,255,255,.055)', on: 'linear-gradient(135deg,#34D399,#0F766E)', onSombra: '0 3px 10px rgba(15,118,110,.4)' },
  linha: { fundo: 'rgba(255,255,255,.045)', fundoOn: 'rgba(255,255,255,.075)', bordaOn: 'rgba(16,185,129,.45)' },
  valor: '#FDA4AF', seta: '#34D399',
  cat: { fundo: 'rgba(139,92,246,.16)', tinta: '#C4B5FD' },
  dif: { fundo: 'rgba(245,158,11,.16)', tinta: '#FCD34D' },
  difZero: { fundo: 'rgba(16,185,129,.13)', tinta: '#6EE7B7' },
  desfazer: { tinta: '#FDA4AF', borda: '1px solid rgba(244,63,94,.4)', hover: 'rgba(244,63,94,.14)' },
  confirma: { fundo: 'linear-gradient(90deg,rgba(244,63,94,.18),rgba(244,63,94,.06))', borda: '1px solid rgba(244,63,94,.35)', tinta: '#FDA4AF', sim: 'linear-gradient(135deg,#F43F5E,#BE123C)' },
  /** as colunas da linha (desktop) e a pilha do celular — o guard lê a regra `.crow` da lei */
  colunas: '88px 1.05fr 104px 26px 1.2fr 224px 108px 118px',
  colunasCelular: '1fr 100px',
  px: { porta: 13, count: 12, countB: 15, per: 12.5, volta: 12.5, chip: 11.5, linha: 12.5, data: 11, sub: 11, cat: 10, dif: 10, quem: 10.5, desfazer: 11, confirma: 12, rodape: 11.5, tipo: 9 },
  /** ⭐ v7 R118 — a etiqueta do TIPO na linha (`.ctp` + `.tt-*` da lei v7) */
  tipo: {
    PARCELA: { fundo: 'rgba(59,130,246,.2)', tinta: '#93C5FD' },
    FATURA: { fundo: 'rgba(6,182,212,.2)', tinta: '#67E8F9' },
    APORTE: { fundo: 'rgba(20,184,166,.2)', tinta: '#5EEAD4' },
    TRANSF: { fundo: 'rgba(139,92,246,.2)', tinta: '#C4B5FD' },
    CATEGORIA: { fundo: 'rgba(148,163,184,.2)', tinta: '#CBD5E1' },
  },
} as const

/**
 * ⭐⭐ v7 R116/R117 — AS PONTES (lei v7 · TELA 1C, pente de 01/12 23h06). As etiquetas novas têm cor
 * própria (FATURA ciano · PARCELA azul · APORTE teal · CONTA GARANTIDA índigo — `.m-fat/.m-parc/
 * .m-apo/.m-c61`, sem sombra na lei); os pedaços da conta garantida (`.pped/.psum`); a soma da
 * fatura paga a maior (`.soma2`); os selos curtos (`.selo2`); o seletor contido (`.selet`).
 */
export const PONTES = {
  modo: {
    fat: { fundo: 'linear-gradient(135deg,#06B6D4,#0E7490)', sombra: 'none' },
    parc: { fundo: 'linear-gradient(135deg,#3B82F6,#1D4ED8)', sombra: 'none' },
    apo: { fundo: 'linear-gradient(135deg,#14B8A6,#0F766E)', sombra: 'none' },
    c61: { fundo: 'linear-gradient(135deg,#6366F1,#4338CA)', sombra: 'none' },
  },
  pedaco: { tinta: '#BE123C', soma: '1.5px dashed #E3D9C4' },
  soma2: { borda: '1px solid #EDE4D0', mais: '#92610A' },
  selo: {
    ok: { fundo: 'rgba(16,185,129,.14)', tinta: '#047857', borda: '1px solid rgba(16,185,129,.3)' },
    ng: { fundo: 'rgba(99,102,241,.1)', tinta: '#4338CA', borda: '1px solid rgba(99,102,241,.3)' },
    ros: { fundo: 'rgba(244,63,94,.08)', tinta: '#BE123C', borda: '1px solid rgba(244,63,94,.3)' },
  },
  selet: { borda: '2.5px dashed #D8CDB4', recuo: 24 },
  /** a ponte ABERTA no rádio (a lei pinta a do aporte com #0F766E; as outras, o fim do gradiente delas) */
  aberta: { FATURA: '#0E7490', PARCELA: '#1D4ED8', APORTE: '#0F766E' },
  px: { pedaco: 13, soma: 13.5, soma2: 12.5, selo: 9, seletOpt: 12.5 },
} as const

/**
 * ⭐⭐ v8 — A CATEGORIA NA COLUNA DA RESPOSTA (R119), pente de 02/12 23h08. A pílula de cada conta
 * (roxa = tem nome · âmbar tracejada = "dar nome ⌄"), a fileira de chips das frequentes do credor e o
 * texto da conta que encolhe com reticências. Valores do <style> da lei v8 (`.lcat` · `.lcat.falta` ·
 * `.freqrow` · `.fchip` · `.fchip.on`), copiados (o guard compara um por um).
 */
export const PILULA = {
  tem: { fundo: 'rgba(139,92,246,.12)', tinta: '#6D28D9' },
  falta: { fundo: 'rgba(245,158,11,.14)', tinta: '#92400E', borda: '1px dashed rgba(180,83,9,.5)' },
  chip: { borda: '1px solid #E3D9C4', fundo: '#fff', tinta: '#4B5565' },
  chipOn: { fundo: 'linear-gradient(135deg,#F59E0B,#B45309)', tinta: '#fff', sombra: '0 2px 8px rgba(180,83,9,.3)' },
  px: { fonte: 9.5, padY: 3, padX: 9, max: 170, chip: 10.5, chipY: 5, chipX: 11, gap: 6, recuo: 29, abaixo: 8, acima: 2 },
} as const

/**
 * ⭐⭐ v9 R120/R122 (03/12) — a FAIXA "⚙ aprendi" e a PRÉVIA DO L, por VALOR da lei (TELA 1E:
 * `.previa .pvh .pgrp .pgh .pline .pline.out .pmais .pfoot .pok .cb`). O guard abre a lei e compara.
 */
export const PREVIA = {
  caixa: { fundo: '#FBF6EC', raio: 18, padY: 16, padX: 18, sombra: '0 18px 50px rgba(4,10,24,.45)' },
  cabeca: { borda: '1.5px solid #EDE4D0', tinta: '#101728', tinta2: '#5A6578', px: 13, pxNum: 12 },
  grupo: { borda: '1.5px solid #EDE4D0', raio: 14, padY: 10, padX: 12, fundo: '#FFFDF8', divisor: '1px dashed #EDE4D0', pxN: 11, pxSoma: 14 },
  linha: { divisor: '1px solid #F5EFE2', px: 12.5, padY: 7, padX: 4 },
  fora: { fundo: 'rgba(245,158,11,.07)', borda: '1px dashed rgba(180,83,9,.45)', raio: 9, tinta: '#92400E' },
  mais: { px: 11.5, tinta: '#6D28D9' },
  rodape: { borda: '1.5px solid #EDE4D0', px: 13, pxB: 16 },
  ok: { fundo: 'linear-gradient(135deg,#34D399,#0F766E)', tinta: '#fff', raio: 11, padY: 10, padX: 20, px: 13.5, sombra: '0 6px 18px rgba(15,118,110,.4)' },
  cb: { lado: 18, borda: '2px solid #D8CDB4', raio: 6, fundo: '#fff', on: '#10B981' },
  categoria: { fundo: 'rgba(139,92,246,.12)', tinta: '#6D28D9', fundoTransf: 'rgba(139,92,246,.16)' },
  /** a faixa: "⚙ aprendi" + "N parecidas na caixa" + "revisar as N" / "agora não" */
  faixa: { parecidas: '#C4B5FD', revisarBorda: 'rgba(139,92,246,.5)', agoraNao: '#6D28D9' },
} as const

/**
 * ⭐⭐⭐ v11 — O BOLSO DO CDB (R125–R127), TELA 1G `#w1g` da lei v11. Valores do <style> da lei,
 * copiados POR VALOR (o guard compara um por um): a etiqueta `.m-cdb`, os selos `.selo2.ng`
 * (NÃO AFETA DRE) e `.selo2.ros` (NUNCA É VENDA), a trava rosa `.cconf` com o VOLTAR verde (o
 * caminho fácil, `style` inline da lei) e o "sim, é venda" (`.cconf .nao`), e o título roxo da
 * seção TRANSFERÊNCIAS E APLICAÇÕES do menu.
 */
export const CDB = {
  modo: { fundo: 'linear-gradient(135deg,#14B8A6,#4338CA)', sombra: 'none' },
  seloNg: { fundo: 'rgba(99,102,241,.1)', tinta: '#4338CA', borda: '1px solid rgba(99,102,241,.3)' },
  seloRos: { fundo: 'rgba(244,63,94,.08)', tinta: '#BE123C', borda: '1px solid rgba(244,63,94,.3)' },
  trava: {
    fundo: 'linear-gradient(90deg,rgba(244,63,94,.18),rgba(244,63,94,.06))', borda: '1px solid rgba(244,63,94,.35)',
    tinta: '#FDA4AF', raio: 11, padY: 9, padX: 14, px: 12,
    voltar: { fundo: 'linear-gradient(135deg,#34D399,#0F766E)', tinta: '#fff', raio: 9 },
    venda: { borda: '1px solid #1E2A47', tinta: '#93A0BC', raio: 9 },
  },
  secao: { tinta: '#6D28D9', px: 11 },
  bolso: { link: '#6D28D9' },
  px: { selo: 9 },
} as const

/**
 * ⭐⭐ R133 (v12) — o ESPELHO DA RESPOSTA no card do banco: tokens POR VALOR da lei
 * (`docs/conciliacao-referencia-v12.html`, `.esp/.esph/.espl/.espx/.espsoma`).
 */
export const ESPELHO = {
  caixa: { borda: '1.5px solid #D9E2F2', raio: 13, fundo: 'linear-gradient(135deg,#F7FAFF,#EFF4FD)', padY: 10, padX: 12, mt: 12 },
  titulo: { tinta: '#64748B', px: 10, peso: 900, tracking: '.09em' },
  linha: { px: 12.5, padY: 5, gap: 9 },
  tirar: { lado: 20, raio: 7, borda: '1px solid #E2E8F0', tinta: '#94A3B8', px: 11 },
  soma: { borda: '1px dashed #C9D6EC', mt: 7, pt: 8, px: 12.5, falta: '#92400E' },
} as const
