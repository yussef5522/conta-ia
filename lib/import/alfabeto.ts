/**
 * ⭐⭐⭐ R132 (v12, 07/12/2026) — ACENTO NUNCA VIRA � (A LEI DO ALFABETO). Lei: `docs/conciliacao-referencia-v12.html`.
 *
 * ⛔ O caso real (prints do dono, caçula, 07/12 14h43): "Pacote de Servi�os", "OP.Cr�dito C/garantia".
 * O banco manda o arquivo em cp1252/latin-1 (o padrão dos bancos brasileiros, `CHARSET:1252` no header
 * do OFX) e as rotas liam com `file.text()` — UTF-8 cego: todo ç/é/ã virava U+FFFD. Feio na tela e CEGO
 * por dentro: a regra fixa D18 ("OP. CREDITO C/GARANTIA") não enxergou as duas entradas da Conta Única.
 *
 * ⭐ A lei, na PORTA do import (antes de qualquer parser):
 *   1. detectar o alfabeto — o header do OFX DECLARA (`CHARSET`/`ENCODING`/`<?xml encoding>`); os BYTES
 *      confirmam: UTF-8 estrito válido é UTF-8 (o header mente às vezes), senão é cp1252;
 *   2. converter pra texto (UTF-8 em memória);
 *   3. ⛔ se o texto tiver U+FFFD (o arquivo JÁ veio com o defeito dentro), o import PARA e diz qual
 *      arquivo e qual alfabeto — U+FFFD NUNCA entra no banco.
 */

export type Alfabeto = 'utf-8' | 'windows-1252' | 'utf-16le' | 'utf-16be'

export interface TextoDoArquivo {
  texto: string
  alfabeto: Alfabeto
  /** o que o header do arquivo declarou (null = não declarou) */
  declarado: Alfabeto | null
  /** quem decidiu: o BOM, os bytes (UTF-8 estrito válido ou não) */
  decidiuPor: 'bom' | 'bytes'
}

export const CARACTERE_DE_DEFEITO = '�'

export class AlfabetoError extends Error {
  readonly code = 'ALFABETO_COM_DEFEITO'
  constructor(readonly arquivo: string, readonly alfabeto: Alfabeto, readonly ocorrencias: number) {
    super(`O arquivo «${arquivo}» (alfabeto ${alfabeto}) já veio com ${ocorrencias} caractere${ocorrencias === 1 ? '' : 's'} de defeito (�) dentro — nada foi importado. Baixe de novo do banco; se repetir, mande o arquivo pro suporte.`)
  }
}

const ALIAS: Record<string, Alfabeto> = {
  '1252': 'windows-1252', 'WINDOWS-1252': 'windows-1252', 'CP1252': 'windows-1252',
  'ISO-8859-1': 'windows-1252', 'ISO8859-1': 'windows-1252', 'LATIN1': 'windows-1252', 'LATIN-1': 'windows-1252',
  'UTF-8': 'utf-8', 'UTF8': 'utf-8', 'UNICODE': 'utf-8',
}

/** o que o HEADER declara (OFX SGML: `CHARSET:`/`ENCODING:`; OFX/XML: `<?xml encoding="…"?>`) — só leitura ASCII */
export function alfabetoDeclarado(bytes: Uint8Array): Alfabeto | null {
  const cabeca = new TextDecoder('ascii').decode(bytes.slice(0, 1024)).toUpperCase()
  const xml = cabeca.match(/<\?XML[^>]*ENCODING\s*=\s*["']([A-Z0-9_-]+)["']/)
  if (xml && ALIAS[xml[1]]) return ALIAS[xml[1]]
  const charset = cabeca.match(/(?:^|\n)\s*CHARSET\s*:\s*([A-Z0-9_-]+)/)
  if (charset && ALIAS[charset[1]]) return ALIAS[charset[1]]
  const enc = cabeca.match(/(?:^|\n)\s*ENCODING\s*:\s*([A-Z0-9_-]+)/)
  if (enc && ALIAS[enc[1]]) return ALIAS[enc[1]]
  return null
}

const comeca = (b: Uint8Array, p: number[]) => p.every((x, i) => b[i] === x)

/**
 * ⭐ A trava pra texto que JÁ chega como texto (o fallback JSON dos testes, o confirm do PF que relê o
 * conteúdo do preview): U+FFFD nunca passa daqui.
 */
export function exigirTextoSemDefeito(texto: string, arquivo: string, alfabeto: Alfabeto = 'utf-8'): string {
  const n = texto.split(CARACTERE_DE_DEFEITO).length - 1
  if (n > 0) throw new AlfabetoError(arquivo, alfabeto, n)
  return texto
}

/** ⭐ A PORTA: bytes do arquivo → texto sem �, ou `AlfabetoError` (o import para) */
export function textoDoArquivo(entrada: ArrayBuffer | Uint8Array, arquivo: string): TextoDoArquivo {
  const bytes = entrada instanceof Uint8Array ? entrada : new Uint8Array(entrada)
  const declarado = alfabetoDeclarado(bytes)
  let r: TextoDoArquivo
  if (comeca(bytes, [0xef, 0xbb, 0xbf])) r = { texto: new TextDecoder('utf-8').decode(bytes.slice(3)), alfabeto: 'utf-8', declarado, decidiuPor: 'bom' }
  else if (comeca(bytes, [0xff, 0xfe])) r = { texto: new TextDecoder('utf-16le').decode(bytes.slice(2)), alfabeto: 'utf-16le', declarado, decidiuPor: 'bom' }
  else if (comeca(bytes, [0xfe, 0xff])) r = { texto: new TextDecoder('utf-16be').decode(bytes.slice(2)), alfabeto: 'utf-16be', declarado, decidiuPor: 'bom' }
  else {
    try {
      r = { texto: new TextDecoder('utf-8', { fatal: true }).decode(bytes), alfabeto: 'utf-8', declarado, decidiuPor: 'bytes' }
    } catch {
      // ⭐ não é UTF-8 válido: é o alfabeto de um byte dos bancos brasileiros (cp1252 ⊃ latin-1 nos imprimíveis)
      r = { texto: new TextDecoder('windows-1252').decode(bytes), alfabeto: 'windows-1252', declarado, decidiuPor: 'bytes' }
    }
  }
  const n = r.texto.split(CARACTERE_DE_DEFEITO).length - 1
  if (n > 0) throw new AlfabetoError(arquivo, r.alfabeto, n)
  return r
}

/**
 * ⭐⭐ R132 ② — A CURA DO PASSADO pelo DICIONÁRIO DO PORTUGUÊS BANCÁRIO (quando o byte original se
 * perdeu — medido: o `rawOfxBlob` guardou o texto JÁ com �). ⛔ Só palavra INTEIRA conhecida; o que o
 * dicionário não resolve volta com o � e fica LISTADO, nunca chutado. Só texto: nada de valor/data/vínculo.
 */
export const DICIONARIO_BANCARIO: Readonly<Record<string, string>> = {
  'Cr�dito': 'Crédito', 'cr�dito': 'crédito', 'CR�DITO': 'CRÉDITO',
  'D�bito': 'Débito', 'd�bito': 'débito', 'D�BITO': 'DÉBITO',
  'Servi�os': 'Serviços', 'servi�os': 'serviços', 'SERVI�OS': 'SERVIÇOS',
  'Servi�o': 'Serviço', 'servi�o': 'serviço',
  'Cart�o': 'Cartão', 'cart�o': 'cartão', 'CART�O': 'CARTÃO',
  'Opera��o': 'Operação', 'opera��o': 'operação', 'OPERA��O': 'OPERAÇÃO',
  'Opera��es': 'Operações', 'opera��es': 'operações',
  'Antecipa��o': 'Antecipação', 'antecipa��o': 'antecipação',
  'Aplica��o': 'Aplicação', 'aplica��o': 'aplicação',
  'Presta��o': 'Prestação', 'presta��o': 'prestação',
  'Transfer�ncia': 'Transferência', 'transfer�ncia': 'transferência',
  'Cobran�a': 'Cobrança', 'cobran�a': 'cobrança',
  'Dep�sito': 'Depósito', 'dep�sito': 'depósito',
  'Tarif�rio': 'Tarifário', 'Cr�ditos': 'Créditos', 'D�bitos': 'Débitos',
}

/** devolve o texto curado e se SOBROU � (aí não se grava: lista) */
export function curaDoAlfabeto(texto: string): { curado: string; resolvido: boolean } {
  let o = texto
  // as chaves mais longas primeiro ("Opera��es" antes de "Opera��o")
  for (const k of Object.keys(DICIONARIO_BANCARIO).sort((a, b) => b.length - a.length)) o = o.split(k).join(DICIONARIO_BANCARIO[k])
  return { curado: o, resolvido: !o.includes(CARACTERE_DE_DEFEITO) }
}
