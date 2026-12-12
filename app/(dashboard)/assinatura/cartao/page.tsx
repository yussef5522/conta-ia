// ⭐ R134 · R136 — a porta de atualizar o cartão (Sprint Admin v2, 08/12/2026; lei SALA 7). Os dois avisos levam pra cá.
// Com fatura aberta: pagar com Pix agora OU com cartão na página do Asaas (o número nunca passa por nós).
// Sem fatura: trocar o cartão SEM cobrar (tokenização — o número passa só em memória, decisão do dono 08/12).
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { verifyToken, COOKIE_NAME } from '@/lib/auth'
import { CURRENT_EMPRESA_COOKIE } from '@/lib/auth/current-empresa-cookie'
import { lerCobrancaDoCliente } from '@/lib/cobranca/cliente'
import s from '@/components/cobranca/cliente.module.css'
import { PortasDoCartao } from './portas'

export const dynamic = 'force-dynamic'

export default async function CartaoDaAssinaturaPage() {
  const jar = await cookies()
  const token = jar.get(COOKIE_NAME)?.value
  if (!token) redirect('/login')
  let user
  try { user = await verifyToken(token) } catch { redirect('/login') }
  const c = await lerCobrancaDoCliente(user.sub, jar.get(CURRENT_EMPRESA_COOKIE)?.value ?? null)
  return (
    <div className={`${s.raiz} ${s.pagina}`}>
      {!c ? (
        <div className={s.card}>Nenhuma assinatura nesta empresa.</div>
      ) : (
        <>
          <div className={s.card}>
            <div className={s.ah2}>CARTÃO DA ASSINATURA</div>
            <div className={s.cardc} data-testid="cartao-guardado">
              {c.cartao ? (
                <>cartão guardado: <b>{c.cartao.bandeira ?? 'cartão'} ·••• {c.cartao.ultimos4 ?? '????'}{c.cartao.validade ? ` · válido ${c.cartao.validade}` : ''}</b>
                  {/* R170 ④a — validade DESCONHECIDA (o checkout do Asaas não a devolve): diz isso, nunca finge "em dia" */}
                  {!c.cartao.validade && <span data-testid="validade-desconhecida"> · validade não informada pelo meio de pagamento — trocando o cartão aqui, avisamos antes de vencer</span>}
                  {c.cartao.invalido && <b className={s.erroClaro}> · recusado — troque</b>}</>
              ) : <>nenhum cartão guardado</>}
            </div>
          </div>
          <PortasDoCartao c={c} />
        </>
      )}
    </div>
  )
}
