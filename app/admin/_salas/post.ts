// POST JSON das salas — devolve o corpo ou o erro legível (nunca engole: a tela mostra)
export async function postar<T = Record<string, unknown>>(url: string, corpo: unknown): Promise<{ ok: true; dados: T } | { ok: false; erro: string }> {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) return { ok: false, erro: j.erro ?? `HTTP ${r.status}` }
    return { ok: true, dados: j as T }
  } catch {
    return { ok: false, erro: 'sem resposta do servidor — nada confirmado' }
  }
}
