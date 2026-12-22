// ⭐ A CONEXÃO DA EMPRESA COM A NFeDistribuicaoDFe (22/12/2026) — UM lugar abre o certificado e monta o pedido,
// pros 3 tipos de consulta (distNSU · consNSU · consChNFe). Antes o download e a busca por chave tinham cada um a
// sua cópia (REGRA 4). A rede continua passando só por postSefazSoap (R181 ①: fora de prod, nada sai).
import type { PrismaClient, Prisma } from '@prisma/client'
import { decryptSecret, decryptSecretToString } from '../crypto'
import { pfxToPem } from '../certificate'
import { buildDistDFeEnvelope, buildDistDFeConsNSUEnvelope, buildDistDFeConsChNFeEnvelope, ufToCodigo, SEFAZ_DIST_URL_PROD, SEFAZ_DIST_URL_HOMOLOG, SEFAZ_DIST_ACTION } from './envelope'
import { postSefazSoap, SefazHttpError } from './client'
import { parseSefazResponse, type SefazResponse } from './parse-response'

type Db = PrismaClient | Prisma.TransactionClient

export type PedidoDistDFe = { distNSU: string } | { consNSU: string } | { consChNFe: string }

export interface ConexaoSefaz {
  certificadoId: string
  consultar: (pedido: PedidoDistDFe) => Promise<SefazResponse>
}

export class SemConexaoSefazError extends Error {
  constructor(message: string) { super(message); this.name = 'SemConexaoSefazError' }
}

export async function conexaoDaEmpresa(db: Db, companyId: string): Promise<ConexaoSefaz> {
  const cert = await db.stockCertificate.findFirst({ where: { companyId, status: 'ATIVO' } })
  if (!cert) throw new SemConexaoSefazError('Sem certificado ATIVO — suba o .pfx antes de consultar a SEFAZ.')
  const company = await db.company.findUnique({ where: { id: companyId }, select: { cnpj: true, state: true } })
  const cUF = ufToCodigo(company?.state)
  if (!company?.cnpj || !cUF) throw new SemConexaoSefazError(`Empresa sem CNPJ/UF válidos (UF="${company?.state ?? ''}") — não dá pra montar a consulta SEFAZ.`)

  // pfx → PEM (node-forge lê o A1 legado; o TLS recebe key+cert, nunca o pkcs12 cru).
  const pem = pfxToPem(decryptSecret(cert.pfxCipher), decryptSecretToString(cert.senhaCipher))
  const clientCert = [pem.cert, ...pem.ca].join('\n') // folha + intermediários
  const homolog = process.env.SEFAZ_HOMOLOG === 'true'
  const url = homolog ? SEFAZ_DIST_URL_HOMOLOG : SEFAZ_DIST_URL_PROD
  const tpAmb = homolog ? '2' : '1'
  const base = { cnpj: company.cnpj, cUFAutor: cUF, tpAmb } as const

  const consultar = async (pedido: PedidoDistDFe): Promise<SefazResponse> => {
    const envelope = 'distNSU' in pedido ? buildDistDFeEnvelope({ ...base, ultNSU: pedido.distNSU })
      : 'consNSU' in pedido ? buildDistDFeConsNSUEnvelope({ ...base, nsu: pedido.consNSU })
      : buildDistDFeConsChNFeEnvelope({ ...base, chave: pedido.consChNFe })
    const r = await postSefazSoap({ url, action: SEFAZ_DIST_ACTION, envelope, key: pem.key, cert: clientCert })
    // a SEFAZ às vezes devolve o SOAP fault com 500 + corpo útil; parseia mesmo assim. HTTP ≠ 200 ilegível = REDE.
    if (r.status !== 200) {
      try { return parseSefazResponse(r.body) } catch { throw new SefazHttpError(`SEFAZ HTTP ${r.status}`, r.status, 'REDE') }
    }
    return parseSefazResponse(r.body)
  }
  return { certificadoId: cert.id, consultar }
}
