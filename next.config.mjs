/**
 * ⭐ CABEÇALHOS DE SEGURANÇA DO HOST ADMIN (Sprint Admin 2, 02/12/2026 — sobra do sprint 1; lei
 * docs/admin-referencia.html, "CURAS DE FERRO": "headers de segurança entram no host admin").
 * Só no host `admin.*` (o app comum segue como está). O guard `__tests__/admin/cabecalhos-admin.test.ts`
 * importa ESTE arquivo e confere os 4 + o escopo por host.
 * ⚠️ 'unsafe-inline' em script/style: o App Router injeta script inline de hidratação e o tema; sem
 * nonce no pipeline, tirar isto quebra a tela. 'unsafe-eval' só fora de produção (o dev do Next usa).
 */
export const CSP_DO_ADMIN = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'production' ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

export const CABECALHOS_DO_ADMIN = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'Content-Security-Policy', value: CSP_DO_ADMIN },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  // ⭐ 10/12/2026 — o type-check do BUILD lê `tsconfig.build.json`: o mesmo tsconfig SEM os testes e SEM `scripts/` (ops/sondas, fora do app).
  // Medido: o projeto inteiro pesa 3.177 MB no `tsc` (a v1.4 já pesava 3.153) e o teto do V8 no deploy é 3.072
  // ("3072 e não mais", scripts/deploy.sh) — o build de 10/12 14:42 morreu de heap no "Running TypeScript".
  // Sem eles: ~2.46 GB. Nada disso vai pra prod; segue checado pelo `tsc --noEmit` do projeto inteiro (TS 0) e pelo vitest.
  typescript: { tsconfigPath: 'tsconfig.build.json' },
  async headers() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'admin\\..*' }],
        headers: CABECALHOS_DO_ADMIN,
      },
    ]
  },
  // ⚠️ `NEXT_DIST_DIR` fica como escape hatch, mas o deploy NÃO o usa (26/08).
  // Tentei buildar com distDir customizado pra não tocar no `.next` vivo e não
  // funciona: o `tsconfig.json` inclui `.next/types/**/*.ts`, então o TypeScript lê o
  // `validator.ts` VELHO do build anterior e o build morre. O deploy blue-green
  // resolve buildando numa CÓPIA do repo (`/opt/conta-ia-build`), onde o `.next`
  // padrão é o certo — ver `scripts/deploy.sh`.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Hotfix Export CSV+PDF (29/05/2026): MANTIDO serverExternalPackages
  // pra @react-pdf/renderer (necessário pra evitar bundling do Yoga
  // WASM). Outros sub-pacotes saem implícitos via deps tree.
  serverExternalPackages: ['@react-pdf/renderer'],
  async redirects() {
    return [
      // Hotfix 5.0.4.0a-fix — DRE migrado pra /relatorios. 301 permanent
      // pra atualizar bookmarks / histórico de browser.
      {
        source: '/empresas/:id/dre',
        destination: '/empresas/:id/relatorios/dre-gerencial',
        statusCode: 301,
      },
      {
        source: '/empresas/:id/dre-gerencial',
        destination: '/empresas/:id/relatorios/dre-gerencial',
        statusCode: 301,
      },
      // Sprint Unificar Sócios (03/06/2026) — /pessoas-vinculadas e
      // /empresas/:id/pontes viraram /empresas/:id/socios.
      // 301 permanent pra atualizar bookmarks.
      // Mantemos /pontes/[id] (detalhe global) e /pontes/nova (legacy) sem redirect.
      // /pessoas-vinculadas vai pra rota global /socios que resolve empresa do cookie.
      {
        source: '/pessoas-vinculadas',
        destination: '/socios',
        statusCode: 301,
      },
      {
        source: '/empresas/:id/pontes',
        destination: '/empresas/:id/socios',
        statusCode: 301,
      },
      // Faxina fase 1 (07/12/2026) — as telas antigas morreram; link salvo nunca vira 404.
      // A query (`?empresaId=`) segue junto: o Next a preserva no redirect.
      // ⚠️ /conciliacao/antiga: 0 abertura real em 01–07/12 (os 162 hits eram o prefetch `_rsc`
      // do link da mesa; 0 requisição com referer da tela antiga). /contas-a-pagar/antiga: 0 hit.
      {
        source: '/conciliacao/antiga',
        destination: '/conciliacao',
        statusCode: 301,
      },
      {
        source: '/contas-a-pagar/antiga',
        destination: '/contas-a-pagar',
        statusCode: 301,
      },
      // /onboarding: os 18 acessos de 14 dias vieram de 2 scanners (varrem .env, .git/config,
      // index.php, graphql) — nunca um 200, nunca uma API autenticada. Sem link no código.
      {
        source: '/onboarding',
        destination: '/',
        statusCode: 301,
      },
    ]
  },
}

export default nextConfig
