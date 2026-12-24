// ⭐ RECEBIMENTOS v4 · parte 1 (B5 · R245 ⑤, 23/12/2026) — "Cadastrar fornecedor" CADASTRA.
//
// Antes o botão do cabeçalho da nota só escondia o selo "fornecedor novo" (nada se gravava). Agora ele passa pela
// PORTA QUE JÁ EXISTE do cadastro de fornecedor (POST /api/empresas/[id]/fornecedores — a mesma da tela Fornecedores),
// com o nome e o CNPJ da nota. Essa porta já é quem garante "sem duplicar CNPJ" (409 + o id do que existe; e o
// @@unique([companyId, cnpj]) no banco) e "sem duplicar nome" (409 NOME_DUPLICADO — matriz/filial é o dono quem decide,
// na tela Fornecedores; daqui nunca se força).
//   201                         → cadastrou
//   409 com supplierId, sem code → o CNPJ já estava cadastrado: usa esse (nada nasce)
//   409 NOME_DUPLICADO / outro   → não cadastra; a frase da porta vai pra tela
export type ResultadoDoCadastro =
  | { ok: true; supplierId: string; criou: boolean }
  | { ok: false; erro: string }

type Fetcher = (url: string, init: { method: 'POST'; headers: Record<string, string>; body: string }) => Promise<{ status: number; json: () => Promise<unknown> }>

export async function cadastrarFornecedorDaNota(
  companyId: string,
  fornecedor: { nome: string; cnpj: string },
  fetcher: Fetcher = (u, i) => fetch(u, i),
): Promise<ResultadoDoCadastro> {
  let res: Awaited<ReturnType<Fetcher>>
  try {
    res = await fetcher(`/api/empresas/${companyId}/fornecedores`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ razaoSocial: fornecedor.nome, cnpj: fornecedor.cnpj || null }),
    })
  } catch {
    return { ok: false, erro: 'Falha de rede ao cadastrar o fornecedor.' }
  }
  const j = (await res.json().catch(() => ({}))) as { fornecedor?: { id?: string }; supplierId?: string; code?: string; erro?: string }
  if (res.status === 201 && j.fornecedor?.id) return { ok: true, supplierId: j.fornecedor.id, criou: true }
  if (res.status === 409 && j.supplierId && !j.code) return { ok: true, supplierId: j.supplierId, criou: false }
  return { ok: false, erro: j.erro ?? 'Não deu pra cadastrar o fornecedor.' }
}
