// ESTOQUE FASE 0 item 2 — envelope SOAP da NFeDistribuicaoDFe (consulta por NSU).
// Puro (string in → string out), testável. Não fala com a SEFAZ.

// UF sigla → cUF IBGE (cUFAutor da consulta).
const UF_CODE: Record<string, string> = {
  RO: '11', AC: '12', AM: '13', RR: '14', PA: '15', AP: '16', TO: '17',
  MA: '21', PI: '22', CE: '23', RN: '24', PB: '25', PE: '26', AL: '27', SE: '28', BA: '29',
  MG: '31', ES: '32', RJ: '33', SP: '35',
  PR: '41', SC: '42', RS: '43',
  MS: '50', MT: '51', GO: '52', DF: '53',
}

export function ufToCodigo(uf: string | null | undefined): string | null {
  if (!uf) return null
  return UF_CODE[uf.trim().toUpperCase()] ?? null
}

const NSU15 = (nsu: string) => nsu.replace(/\D/g, '').padStart(15, '0').slice(-15)

// ⭐ A PORTA ÚNICA do corpo da NFeDistribuicaoDFe — o leiaute é o mesmo nos 3 tipos (distDFeInt_v1.01.xsd):
// tpAmb · cUFAutor · CNPJ · e UM de { distNSU/ultNSU · consNSU/NSU · consChNFe/chNFe } (TNSU = [0-9]{15}).
// ⚠️ VERSÃO: o XSD aceita só versao="1.01" (TVerDistDFe, tiposDistDFe_v1.01.xsd; os exemplos da NT 2014.002 v1.40
// usam 1.01). O distNSU vai com "1.35" desde 20/08 e a SEFAZ aceita (meses de 137/138 em prod) — NÃO mexo no que
// funciona. As consultas PONTUAIS vão com "1.01": a única consChNFe da história (03/11) voltou 215 "Falha no schema".
function envelopeDistDFe(input: { cnpj: string; cUFAutor: string; tpAmb?: '1' | '2'; versao: '1.35' | '1.01'; consulta: string }): string {
  const cnpj = input.cnpj.replace(/\D/g, '')
  const tpAmb = input.tpAmb ?? '1'
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">` +
    `<soap12:Body>` +
    `<nfeDistDFeInteresse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe">` +
    `<nfeDadosMsg>` +
    `<distDFeInt versao="${input.versao}" xmlns="http://www.portalfiscal.inf.br/nfe">` +
    `<tpAmb>${tpAmb}</tpAmb>` +
    `<cUFAutor>${input.cUFAutor}</cUFAutor>` +
    `<CNPJ>${cnpj}</CNPJ>` +
    input.consulta +
    `</distDFeInt>` +
    `</nfeDadosMsg>` +
    `</nfeDistDFeInteresse>` +
    `</soap12:Body>` +
    `</soap12:Envelope>`
  )
}

/** Envelope da consulta por ÚLTIMO NSU (distNSU). tpAmb: '1' produção, '2' homolog. */
export function buildDistDFeEnvelope(input: { cnpj: string; cUFAutor: string; ultNSU: string; tpAmb?: '1' | '2' }): string {
  return envelopeDistDFe({ ...input, versao: '1.35', consulta: `<distNSU><ultNSU>${NSU15(input.ultNSU)}</ultNSU></distNSU>` })
}

/** ⭐ B1 (22/12) — Envelope da consulta por NSU ESPECÍFICO (consNSU): UM documento (NF-e ou evento) por consulta;
 * 137 = o Ambiente Nacional não gerou o NSU (a norma manda desconsiderar). NT 2014.002 §3.11.3. */
export function buildDistDFeConsNSUEnvelope(input: { cnpj: string; cUFAutor: string; nsu: string; tpAmb?: '1' | '2' }): string {
  return envelopeDistDFe({ ...input, versao: '1.01', consulta: `<consNSU><NSU>${NSU15(input.nsu)}</NSU></consNSU>` })
}

/** Envelope da consulta por CHAVE (consChNFe) — "chegou sem aparecer na fila". A SEFAZ
 * devolve o doc da chave se a empresa é destinatária. tpAmb: '1' produção, '2' homolog. */
export function buildDistDFeConsChNFeEnvelope(input: { cnpj: string; cUFAutor: string; chave: string; tpAmb?: '1' | '2' }): string {
  return envelopeDistDFe({ ...input, versao: '1.01', consulta: `<consChNFe><chNFe>${input.chave.replace(/\D/g, '')}</chNFe></consChNFe>` })
}

// Ambiente Nacional (AN) — produção. Homologação via env se precisar testar assinatura.
export const SEFAZ_DIST_URL_PROD = 'https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx'
export const SEFAZ_DIST_URL_HOMOLOG = 'https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx'
export const SEFAZ_DIST_ACTION = 'http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse'
