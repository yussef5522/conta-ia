// Middleware do Next.js — Sprint 1.3 + 1.6 (host-aware admin gate).
// Responsabilidades:
//   1. Subdomain routing: admin.caixaos.com.br/* → /admin/* (rewrite, Sprint 1.3)
//   2. Bloqueio: /admin/* via outros hosts → 404 (Sprint 1.3)
//   3. App auth gate: páginas/rotas protegidas exigem ci_session (existente)
//   4. Admin auth gate: /admin/* (em admin.*) exige admin_session (Sprint 1.6)
//
// COOKIES ISOLADOS:
//   - ci_session: cookie do app, host-only em app.caixaos.com.br
//   - admin_session: cookie do admin, Domain=admin.caixaos.com.br LITERAL
//   - Nunca cross-leak por design (host-only OR domain literal).
//
// IMPORTANTE: arquivo se chama "proxy.ts" (legado), mas a função exportada
// é o middleware do Next.js. Não renomear sem testar runtime.

import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { verifyToken, COOKIE_NAME } from '@/lib/auth'
import { resolveSubdomainAction, isAdminHost } from '@/lib/middleware/subdomain'
import {
  ADMIN_COOKIE_NAME,
  verifyAdminToken,
} from '@/lib/admin-auth/jwt'
import { assinaturaBloqueadaAgora } from '@/lib/subscription/relogio'
import { sessaoMorta } from '@/lib/auth/sessao-viva'
import { escritaEmEmpresaSuspensa } from '@/lib/admin/suspensao'
import { CURRENT_EMPRESA_COOKIE } from '@/lib/auth/current-empresa-cookie'
import { gravarRastro, ACAO, origemDoPedido } from '@/lib/admin/rastro'
import { destinoDaRotaMorta } from '@/lib/admin/rotas-mortas'
import { prisma } from '@/lib/db'

/**
 * ⭐ R108 — o que a sessão de ENTRAR COMO NUNCA faz (Sprint Admin 2, 02/12/2026). O admin vê e usa o
 * sistema como o usuário, mas não troca a senha/perfil dele, não paga e não resgata cupom em nome dele.
 */
const PROIBIDO_NO_ENTRAR_COMO = ['/api/auth/me/change-password', '/api/auth/me/perfil', '/api/subscription/checkout', '/api/coupons', '/trocar-senha']

/**
 * ⭐⭐ R111 — BLOQUEIO SEM ESPERAR RE-LOGIN (Sprint Admin 1, 02/12/2026; lei docs/admin-referencia.html).
 * Antes, o "trial vencido" vivia SÓ no JWT (`subscriptionExpired`, calculado no login, 24h de vida):
 * quem vencia logado seguia usando até o token morrer, e quem ganhava cortesia seguia bloqueado.
 * Agora a pergunta é ao VIVO (o estado da assinatura DA EMPRESA no banco, cache de 30s). Banco fora →
 * cai no flag do JWT (o comportamento antigo), nunca libera nem bloqueia no escuro.
 */
async function assinaturaExpirada(userId: string, flagDoJwt: boolean | undefined): Promise<boolean> {
  const aoVivo = await assinaturaBloqueadaAgora(userId)
  return aoVivo ?? !!flagDoJwt
}

const PUBLIC_PAGES = [
  '/',
  '/planos',
  '/termos',
  '/privacidade',
  '/login',
  '/cadastro',
  '/esqueci-senha',
  '/aceitar-convite',
]

/**
 * ⛔⛔⛔ AS PÁGINAS PÚBLICAS QUE **NÃO** PODEM MANDAR O LOGADO PRO DASHBOARD (06/09/2026).
 *
 * **INCIDENTE MEDIDO:** o dono criou um convite pro gerente novo, clicou no link pra
 * conferir e **caiu no próprio dashboard, com tudo liberado** — três vezes, e ele entendeu
 * (com razão) que o convite estava entregando a sessão dele. Reproduzido em produção com o
 * token real: sem sessão o link devolve **200** e a página abre; com sessão devolve
 * **307 → /dashboard**, e o token do convite é **descartado**.
 *
 * ⭐ A CAUSA É UMA REGRA CERTA APLICADA NO LUGAR ERRADO: "já está logado? não precisa ver o
 * login" vale pra `/login`, `/cadastro` e `/esqueci-senha`. O **convite é o oposto** — ele
 * existe pra ser aberto por alguém **DIFERENTE** de quem está logado naquele navegador.
 * Engolir o token ali não é só perder o convite: num aparelho COMPARTILHADO (o tablet da
 * cozinha), quem clica cai dentro da conta que estiver aberta.
 *
 * ⚠️ ISTO É UMA ALLOWLIST INVERTIDA E É DE PROPÓSITO: página pública nova entra no
 * comportamento SEGURO por default (não redireciona), e quem quiser o atalho declara aqui.
 * O contrário — lista de exceções ao redirect — deixaria a próxima página nascer com o
 * defeito, que é exatamente como esta nasceu.
 */
const PAGINAS_QUE_REDIRECIONAM_LOGADO = ['/login', '/cadastro', '/esqueci-senha']
const PUBLIC_API = [
  '/api/auth/login',
  '/api/auth/cadastro',
  '/api/aceitar-convite',
  // Sprint 1.5 — Esqueci senha (3 endpoints sem auth)
  '/api/auth/forgot-password',
  '/api/auth/verify-reset-code',
  '/api/auth/reset-password',
  // Sprint 1.7 — Validação pública de cupom (rate-limited)
  '/api/coupons/validate',
  // Sprint Asaas 3C (02/06/2026) — webhook autenticado por
  // asaas-access-token (NÃO por JWT de user).
  '/api/webhooks/asaas',
  // Sprint 15 — endpoint de telemetria de erro client-side.
  // SEM auth (queremos capturar erros mesmo se sessao expirou).
  // Protegido por body limit 8KB + cap implicito do nginx.
  '/api/client-error-report',
  // ⭐ AGENTE DE IMPRESSÃO (30/08/2026) — autenticado por TOKEN próprio, não por JWT de
  // sessão: ele roda num PC/Raspberry da cozinha e não tem cookie de navegador. Mesmo
  // padrão do webhook do Asaas (que também é "público" aqui e valida o próprio segredo).
  // ⚠️ A rota valida o token na 1ª linha e devolve 401 seco; e o escopo dela é mínimo de
  // propósito (pega ZPL da fila e diz se imprimiu — não lê estoque, nota nem dinheiro).
  '/api/estoque/agente-impressao',
  // ⭐ Sprint Admin 2 (R108): o link de passagem do ENTRAR COMO chega SEM sessão (é ele que cria a
  // sessão). A rota valida o token de uso único (hash, 2 min) na 1ª linha e devolve 410 seco.
  '/api/entrar-como/resgatar',
]

// Rotas /admin/* que NÃO exigem admin_session:
//   - /admin/login (a tela de login em si)
//   - /admin/api/admin/login (action de submeter)
//   - Robots, favicon (já excluídos via matcher)
const ADMIN_PUBLIC_PATHS = ['/admin/login']
const ADMIN_PUBLIC_API_AT_REWRITE = [
  // Após o rewrite, /api/admin/login fica em /admin/api/admin/login? Não:
  // o rewrite só altera path pra prefixar /admin em rotas PÁGINA. APIs
  // (/api/admin/*) NÃO são reescritas (resolveSubdomainAction.allow pra /api).
  '/api/admin/login',
  '/api/admin/logout',
]

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const host = request.headers.get('host')
  const admin = isAdminHost(host)

  // ============================================================
  // 1. Subdomain routing (admin.* → /admin/* + bloqueio /admin via app)
  // ============================================================
  const subAction = resolveSubdomainAction(host, pathname)

  // ⛔ rotas mortas do Gerenciador antigo (mini 08/12): redirect PERMANENTE, anônimo ou logado, decidido
  // ANTES do rewrite (o rewrite não reentra no proxy). Fora do host do admin o block-admin segue mandando.
  if (admin && subAction.kind !== 'block-admin') {
    const alvo = subAction.kind === 'rewrite-to-admin' ? subAction.newPathname : pathname
    const destino = destinoDaRotaMorta(alvo)
    if (destino) return NextResponse.redirect(new URL(destino, request.url), 308)
  }

  if (subAction.kind === 'rewrite-to-admin') {
    const url = request.nextUrl.clone()
    url.pathname = subAction.newPathname
    return NextResponse.rewrite(url)
  }

  if (subAction.kind === 'block-admin') {
    return new NextResponse('Not Found', { status: 404 })
  }

  // ============================================================
  // 2. /api/admin/* — só acessível via admin host (defesa em profundidade,
  //    o endpoint também checka, mas bloqueamos antes)
  // ============================================================
  if (pathname.startsWith('/api/admin')) {
    if (!admin) {
      return new NextResponse('Not Found', { status: 404 })
    }
    // Endpoints públicos do admin (login/logout): seguem direto
    if (ADMIN_PUBLIC_API_AT_REWRITE.some((p) => pathname.startsWith(p))) {
      return NextResponse.next()
    }
    // Endpoints protegidos (/api/admin/me, futuros): exigem admin_session
    const adminToken = request.cookies.get(ADMIN_COOKIE_NAME)?.value
    if (!adminToken) {
      // ⭐ Sprint Admin 2: usuário COMUM (sessão do app válida) batendo na API do admin → 403 + rastro
      // gravado ANTES da resposta. Sem credencial nenhuma → 401 seco (não há quem atribuir).
      const tokenDoApp = request.cookies.get(COOKIE_NAME)?.value
      if (tokenDoApp) {
        try {
          const comum = await verifyToken(tokenDoApp)
          await gravarRastro(prisma, {
            gerenciadorId: null,
            acao: ACAO.ACESSO_NEGADO,
            entidade: { tipo: 'User', id: comum.sub },
            metadata: { rota: pathname, metodo: request.method, quem: 'usuário comum do app' },
            origem: origemDoPedido(request),
          })
          return NextResponse.json({ erro: 'Acesso negado.' }, { status: 403 })
        } catch {
          // token do app inválido: segue como sem credencial
        }
      }
      return NextResponse.json({ erro: 'Não autenticado' }, { status: 401 })
    }
    try {
      await verifyAdminToken(adminToken)
      return NextResponse.next()
    } catch {
      return NextResponse.json({ erro: 'Sessão inválida' }, { status: 401 })
    }
  }

  // ============================================================
  // 3. Páginas /admin/* — Sprint 1.6 protege com admin_session
  // ============================================================
  if (pathname.startsWith('/admin')) {
    // Páginas públicas do admin (login)
    if (ADMIN_PUBLIC_PATHS.some((p) => pathname === p)) {
      // Se já está autenticado, redireciona pra dashboard
      const adminToken = request.cookies.get(ADMIN_COOKIE_NAME)?.value
      if (adminToken) {
        try {
          await verifyAdminToken(adminToken)
          return NextResponse.redirect(new URL('/admin/visao', request.url))
        } catch {
          // Token inválido — deixa acessar o login
        }
      }
      return NextResponse.next()
    }

    // Demais páginas /admin/* exigem auth
    const adminToken = request.cookies.get(ADMIN_COOKIE_NAME)?.value
    if (!adminToken) {
      return NextResponse.redirect(new URL('/admin/login', request.url))
    }
    try {
      await verifyAdminToken(adminToken)
      return NextResponse.next()
    } catch {
      const response = NextResponse.redirect(
        new URL('/admin/login', request.url),
      )
      response.cookies.set(ADMIN_COOKIE_NAME, '', { maxAge: 0, path: '/' })
      return response
    }
  }

  // ============================================================
  // 4. App cliente — auth gate normal (Sprints anteriores)
  // ============================================================
  const token = request.cookies.get(COOKIE_NAME)?.value

  // Rotas de API públicas
  if (PUBLIC_API.some((route) => pathname.startsWith(route))) {
    return NextResponse.next()
  }

  // Páginas de autenticação
  if (PUBLIC_PAGES.some((page) => pathname === page)) {
    // ⛔ o convite (e qualquer pública que não esteja na lista) NUNCA é engolido: abre a
    // página, com sessão ou sem. Quem trata "você está logado como outra pessoa" é a
    // PRÓPRIA página, que sabe pra quem o convite é — o proxy não sabe e não deve chutar.
    if (token && PAGINAS_QUE_REDIRECIONAM_LOGADO.includes(pathname)) {
      try {
        const payload = await verifyToken(token)
        // Sprint Gestão de Conta: se precisa trocar senha, força /trocar-senha
        if (payload.mustChangePassword) {
          return NextResponse.redirect(new URL('/trocar-senha', request.url))
        }
        // Sprint Engine de Assinatura FATIA 1: trial expirou → /assinar (R111: ao vivo)
        if (await assinaturaExpirada(payload.sub, payload.subscriptionExpired)) {
          return NextResponse.redirect(new URL('/assinar', request.url))
        }
        return NextResponse.redirect(new URL('/dashboard', request.url))
      } catch {
        // Token inválido — deixa acessar o login
      }
    }
    return NextResponse.next()
  }

  // Sprint 3.0.1 — Safari ITP fix.
  // Pra rotas de API protegidas: retorna 401 JSON em vez de 307 → /login.
  // Razão: fetch JS com redirect:'follow' transformaria 307 em request pra /login,
  // que retorna 200 (HTML) ou 405 (se método inválido) — confunde o front e gera
  // bug "ação aparenta sucesso mas DB não muda". 401 JSON é claro pra UI.
  // Páginas (não API) continuam com redirect 307 → /login (preserva UX humana).
  const isApiPath = pathname.startsWith('/api')

  if (!token) {
    if (isApiPath) {
      return NextResponse.json(
        { erro: 'Sessão expirada ou não autenticado', code: 'AUTH_REQUIRED' },
        { status: 401 },
      )
    }
    return NextResponse.redirect(new URL('/login', request.url))
  }

  let payload: Awaited<ReturnType<typeof verifyToken>>
  try {
    payload = await verifyToken(token)
  } catch {
    return sessaoInvalida(request, isApiPath)
  }

  // ⭐ R108 (Sprint Admin 2): sessão encerrada pelo admin (ou entrar-como encerrado) morre AGORA,
  // não quando o JWT de 24h vencer. `null` (banco fora) → segue: nunca derruba no escuro.
  if ((await sessaoMorta({ userId: payload.sub, iat: payload.iat, iatMs: payload.iatMs, impSid: payload.imp?.sid ?? null })) === true) {
    return sessaoInvalida(request, isApiPath)
  }

  // ⭐ R108: a sessão de socorro não troca senha/perfil, não paga, não resgata cupom.
  if (payload.imp && PROIBIDO_NO_ENTRAR_COMO.some((p) => pathname === p || pathname.startsWith(p + '/'))) {
    if (isApiPath && !(pathname.startsWith('/api/auth/me/perfil') && !ehEscritaHttp(request.method))) {
      return NextResponse.json({ erro: 'Proibido durante o "entrar como" (sessão de suporte).', code: 'PROIBIDO_NO_ENTRAR_COMO' }, { status: 403 })
    }
    if (!isApiPath) return NextResponse.redirect(new URL('/dashboard', request.url))
  }

  {
    // Sprint Gestão de Conta: força troca de senha no 1º login após reset.
    // Permite SÓ: /trocar-senha (página) + change-password endpoint + logout.
    // Tudo o resto redireciona (página) ou 403 (API).
    if (payload.mustChangePassword) {
      const FORCE_CHANGE_ALLOWED = [
        '/trocar-senha',
        '/api/auth/me/change-password',
        '/api/auth/logout',
        '/api/auth/me',
      ]
      const isAllowed = FORCE_CHANGE_ALLOWED.some(
        (p) => pathname === p || pathname.startsWith(p + '/'),
      )
      if (!isAllowed) {
        if (isApiPath) {
          return NextResponse.json(
            {
              erro: 'Defina uma nova senha antes de continuar.',
              code: 'MUST_CHANGE_PASSWORD',
            },
            { status: 403 },
          )
        }
        return NextResponse.redirect(new URL('/trocar-senha', request.url))
      }
    }

    // Sprint Engine de Assinatura FATIA 1 (31/05/2026) — trial expirado.
    // Permite SÓ: /assinar (placeholder), /api/subscription/*, logout, me.
    // Tudo o resto: redirect /assinar (página) ou 403 SUBSCRIPTION_EXPIRED.
    // ⭐ R111 (02/12/2026): o estado vem do BANCO a cada pedido (cache 30s), não só do JWT de 24h.
    const EXPIRED_ALLOWED_PREFIXOS = ['/assinar', '/api/subscription', '/api/auth/logout', '/api/auth/me']
    const naListaDoExpirado = EXPIRED_ALLOWED_PREFIXOS.some(
      (p) => pathname === p || pathname.startsWith(p + '/'),
    )
    if (!naListaDoExpirado && (await assinaturaExpirada(payload.sub, payload.subscriptionExpired))) {
      if (isApiPath) {
        return NextResponse.json(
          {
            erro:
              'Seu período de teste acabou. Assine um plano pra continuar.',
            code: 'SUBSCRIPTION_EXPIRED',
          },
          { status: 403 },
        )
      }
      return NextResponse.redirect(new URL('/assinar', request.url))
    }

    // ⭐ R110 (Sprint Admin 2): empresa SUSPENSA pelo admin = SÓ-LEITURA. Escrita na API → 403;
    // leitura passa (o aviso mora na tela). `undefined` (banco fora) → segue.
    const suspensa = await escritaEmEmpresaSuspensa({
      userId: payload.sub,
      pathname,
      metodo: request.method,
      empresaDoCookie: request.cookies.get(CURRENT_EMPRESA_COOKIE)?.value ?? null,
    })
    if (suspensa) {
      return NextResponse.json(
        { erro: 'Esta empresa está suspensa — modo só-leitura. Nada foi gravado. Fale com o suporte.', code: 'EMPRESA_SUSPENSA' },
        { status: 403 },
      )
    }

    return NextResponse.next()
  }
}

function ehEscritaHttp(metodo: string): boolean {
  return !['GET', 'HEAD', 'OPTIONS'].includes(metodo.toUpperCase())
}

function sessaoInvalida(request: NextRequest, isApiPath: boolean): NextResponse {
  if (isApiPath) {
    const response = NextResponse.json(
      { erro: 'Sessão inválida — faça login de novo', code: 'AUTH_INVALID' },
      { status: 401 },
    )
    response.cookies.delete(COOKIE_NAME)
    return response
  }
  const response = NextResponse.redirect(new URL('/login', request.url))
  response.cookies.delete(COOKIE_NAME)
  return response
}

export const config = {
  // Excluir do middleware:
  //   - Assets internos do Next (_next/static, _next/image)
  //   - Favicon e arquivos públicos servidos diretamente (robots.txt, sitemap.xml)
  //   - Extensões binárias (imagens, fontes, txt/xml)
  matcher: [
    // Sprint 4.0.5.c — incluído manifest.json (PWA) + json na lista de exts ignoradas
    // ⭐ `zip` entrou em 30/08: o pacote do agente da Zebra (`public/agente-zebra-windows.zip`)
    // é baixado NO PC DA COZINHA, que não tem sessão do Conta IA — sem isto o download
    // cai em /login e quem está com a impressora na mão trava. É arquivo estático como os
    // outros da lista; não há nada sob autenticação servido com esta extensão.
    '/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|manifest.json|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|json|zip|woff|woff2|ttf|otf)$).*)',
  ],
}
