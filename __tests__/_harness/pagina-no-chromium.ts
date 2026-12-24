/**
 * ⭐ R189 — o harness das provas de tela "a busca não pula": a PÁGINA REAL (e tudo que ela importa) empacotada por
 * esbuild pra rodar num Chromium de verdade. Só o `next/*` vira dublê — o roteador CONTA toda navegação em
 * `window.__nav` — e o CSS é o REAL do app (Tailwind + `app/globals.css`).
 * Usado por `__tests__/contas-pagar/r189-busca-nao-pula.test.ts` e `__tests__/transacoes/r189-busca-nao-pula-transacoes-clientes.test.ts`.
 */
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()

/**
 * ⭐ (18/12) o mesmo empacote, pra um COMPONENTE de cliente (a Mesa do Dashboard, as Retiradas concluídas): `modulo`
 * é o caminho a partir da raiz (`components/…`), `nome` o export, e as props vão em `window.__props`.
 */
export async function empacotarComponente(dir: string, modulo: string, nome: string): Promise<string> {
  return empacotar(dir, `${modulo.replace(/\W/g, '_')}_${nome}`,
    `import React from 'react';import {createRoot} from 'react-dom/client';import {${nome} as C} from './${modulo}';createRoot(document.getElementById('r')).render(React.createElement(C,window.__props||{}));`)
}

/** empacota `app/(dashboard)/<rota>/page.tsx` num IIFE que monta a página em `#r`.
 *  ⭐ (16/12) `comEmpresa`: monta dentro do `EmpresaProvider` REAL (o que o layout dá em prod) — a página que lê
 *  `useEmpresa()` explode sem ele. O provider busca `/api/empresas`: o teste responde. */
export async function empacotarPagina(dir: string, rota: string, opts: { comEmpresa?: boolean; seletorDeTeste?: boolean } = {}): Promise<string> {
  // ⭐ (16/12, R203 ⑥) `seletorDeTeste`: um botão `#trocar-empresa` que faz o MESMO gesto do seletor global
  //   (`setCurrentEmpresa(window.__trocarPara)`) — troca o contexto sem trocar a URL.
  const seletor = `function Seletor(){const e=useEmpresa();return React.createElement('button',{id:'trocar-empresa',onClick:()=>e.setCurrentEmpresa(window.__trocarPara)},'trocar')}`
  const raiz = opts.seletorDeTeste
    ? `import {EmpresaProvider,useEmpresa} from './lib/contexts/empresa-context';${seletor};createRoot(document.getElementById('r')).render(React.createElement(EmpresaProvider,null,React.createElement(Seletor),React.createElement(Page)));`
    : opts.comEmpresa
    ? `import {EmpresaProvider} from './lib/contexts/empresa-context';createRoot(document.getElementById('r')).render(React.createElement(EmpresaProvider,null,React.createElement(Page)));`
    : `createRoot(document.getElementById('r')).render(React.createElement(Page));`
  return empacotar(dir, rota.replace(/\W/g, '_'),
    `import React from 'react';import {createRoot} from 'react-dom/client';import Page from './app/(dashboard)/${rota}/page';${raiz}`)
}

async function empacotar(dir: string, nomeArquivo: string, contents: string): Promise<string> {
  const { build } = createRequire(join(ROOT, 'package.json'))('esbuild') as typeof import('esbuild')
  const out = join(dir, `${nomeArquivo}.js`)
  await build({
    stdin: { contents, resolveDir: ROOT, loader: 'tsx' },
    bundle: true, outfile: out, format: 'iife', jsx: 'automatic', loader: { '.css': 'empty' }, logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' },
    // ⭐ (18/12) o Next troca `process.env.X` por valor no bundle do cliente; aqui um `process` mínimo evita o
    //   "process is not defined" de módulo que lê env no topo (a Conciliação puxa um)
    banner: { js: 'var process=globalThis.process||{env:{NODE_ENV:"production"}};' },
    plugins: [{
      name: 'dubles-do-next',
      setup(b) {
        b.onResolve({ filter: /^next\/(navigation|link|dynamic|image)$/ }, (a) => ({ path: a.path, namespace: 'duble' }))
        b.onLoad({ filter: /.*/, namespace: 'duble' }, (a) => ({
          loader: 'tsx', resolveDir: ROOT,
          contents: ({
            // ⭐ (16/12) o useSearchParams é ESTÁVEL enquanto a URL não muda (como no Next): um objeto novo a cada
            //   render fazia efeito com [searchParams] rodar sempre — comportamento que o app real não tem
            'next/navigation': `let __s=null,__sp=null;export const useSearchParams=()=>{if(window.location.search!==__s){__s=window.location.search;__sp=new URLSearchParams(__s)}return __sp};export const usePathname=()=>window.location.pathname;export const useParams=()=>(window.__params||{});export const useRouter=()=>({push:(u)=>window.__nav.push(['push',u]),replace:(u)=>window.__nav.push(['replace',u]),refresh:()=>window.__nav.push(['refresh']),back(){},forward(){},prefetch(){}});export const redirect=()=>{};export const notFound=()=>{};`,
            'next/link': `import React from 'react';export default React.forwardRef(function L({href,children,prefetch,scroll,replace,...p},r){return React.createElement('a',{href:typeof href==='string'?href:'#',ref:r,...p},children)})`,
            'next/dynamic': `import React from 'react';export default function d(f){const C=React.lazy(()=>f().then(m=>({default:m.default??m})));return (p)=>React.createElement(React.Suspense,{fallback:null},React.createElement(C,p))}`,
            'next/image': `import React from 'react';export default (p)=>React.createElement('img',p)`,
          } as Record<string, string>)[a.path],
        }))
        b.onResolve({ filter: /^@\// }, (a) => b.resolve('./' + a.path.slice(2), { resolveDir: ROOT, kind: a.kind }))
        // ⭐ (18/12) módulo do Node puxado por um import de servidor no grafo da página (ex.: `crypto` do cache da IA na
        //   Conciliação): o Next o deixa fora do bundle do cliente; aqui vira um dublê que EXPLODE se for usado de verdade
        b.onResolve({ filter: /^(node:)?(crypto|fs|path|os)$/ }, (a) => ({ path: a.path, namespace: 'node-duble' }))
        b.onLoad({ filter: /.*/, namespace: 'node-duble' }, (a) => ({
          loader: 'js', contents: `const x=new Proxy({}, {get:(_,k)=>k==='__esModule'?false:()=>{throw new Error('${a.path} no navegador: '+String(k))}});module.exports=x;`,
        }))
      },
    }],
  })
  return readFileSync(out, 'utf8')
}

/** o CSS REAL do app — sem ele nada pinta e a altura/contraste mediriam o nada */
export async function compilarCssDoApp(): Promise<string> {
  const req = createRequire(join(ROOT, 'package.json'))
  const postcss = req('postcss') as typeof import('postcss').default
  const tailwind = req('tailwindcss') as (c: { config: string }) => import('postcss').AcceptedPlugin
  const de = join(ROOT, 'app/globals.css')
  const r = await postcss([tailwind({ config: join(ROOT, 'tailwind.config.ts') })]).process(readFileSync(de, 'utf8'), { from: de })
  return r.css
}

/** o HTML mínimo que carrega o CSS e o pacote (o `__nav` nasce antes da página).
 *  ⭐ (14/12, v3.1) o `<body>` leva a fonte do app: em prod quem a põe é o `inter.className` do `app/layout.tsx`
 *  (next/font) — sem ela o navegador caía no serifado padrão e a FOTO mentia (o "recibo serifado" era só do ambiente).
 *  ⭐ (15/12) a meta viewport do app (o Next a põe em toda página): sem ela, a emulação de TOQUE desenhava a 980 px. */
export const htmlDaPagina = (js: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"><script>window.__nav=[]</script><style>body{font-family:Inter,-apple-system,system-ui,sans-serif}</style></head><body><div id="r"></div><script src="/${js}"></script></body></html>`

/**
 * ⭐ (v2.1, 16/12) A LETRA DE VERDADE. O harness não roda o `next/font`, então a página cairia numa fonte de sistema
 * bem mais estreita que a Inter — e prova de "o texto cabe" passaria com a letra errada (o E4 da busca passou verde
 * com o defeito reposto, 159 px contra os ~210 px reais). Esta função carrega a MESMA Inter do app (o subset latino
 * que o `next/font` baixa, OFL, versionado em `__tests__/_harness/fontes/`) e ESPERA ela estar pronta — falha alto
 * se não carregar.
 */
export async function vestirInter(page: { addStyleTag: (o: { content: string }) => Promise<unknown>; evaluate: <T>(f: () => Promise<T> | T) => Promise<T> }) {
  const b64 = readFileSync(join(ROOT, '__tests__/_harness/fontes/inter-latin.woff2')).toString('base64')
  await page.addStyleTag({ content: `@font-face{font-family:'Inter';font-style:normal;font-weight:100 900;src:url(data:font/woff2;base64,${b64}) format('woff2')}:root{--font-sans:'Inter';--font-display:'Inter'}` })
  const ok = await page.evaluate(async () => { await document.fonts.load("500 12.5px 'Inter'"); await document.fonts.ready; return document.fonts.check("500 12.5px 'Inter'") && [...document.fonts].some((f) => f.family.replace(/['"]/g, '') === 'Inter' && f.status === 'loaded') })
  if (!ok) throw new Error('a Inter não carregou na página de teste — a medida de texto seria com a letra errada')
}

/**
 * ⭐ (24/12, v4 parte 2) A FOTO ESPERA A TELA PARAR. As barras entram com animação (0,45 s de espera + 0,8 s); um print de
 * página inteira tirado com ela ainda correndo REINICIA a animação no Chromium e a barra sai na espera, em scaleX(0) — as
 * 9 barras do painel saíram só com o trilho nas fotos de 24/12 (a tela real estava cheia). Espera toda animação FINITA
 * terminar (as infinitas — brilho, pulso — ficam de fora) e então mais um quadro.
 */
export async function animacoesTerminadas(page: { waitForFunction: (f: () => boolean, a?: unknown, o?: { timeout?: number }) => Promise<unknown>; evaluate: <T>(f: () => Promise<T> | T) => Promise<T> }) {
  await page.waitForFunction(() => document.getAnimations().every((a) => {
    const t = a.effect?.getComputedTiming()
    return a.playState === 'finished' || t?.iterations === Infinity || t?.endTime === Infinity
  }), undefined, { timeout: 15_000 })
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
}

/**
 * ⭐ (24/12) A FOTO INTEIRA SEM O `fullPage`. Medido: o `screenshot({ fullPage: true })` do Chromium passa, no meio da
 * captura, por uma largura estreita — as consultas `(max-width:1023px)` e `(max-width:640px)` disparam `change` — e a regra
 * do celular recolhe ESPERA e BOLETOS (`.tb{display:none}`): a animação da barra é cancelada e recomeça na espera, em
 * scaleX(0). Foi isso que tirou o preenchimento das 9 barras nas fotos (a tela real estava cheia). Aqui a janela cresce
 * até a altura da página NA MESMA LARGURA, a tela para (`animacoesTerminadas`) e o print é da janela — depois volta.
 */
export async function fotoInteira(page: import('playwright').Page, path?: string): Promise<Buffer> {
  const vp = page.viewportSize()!
  await animacoesTerminadas(page)
  const h = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight))
  await page.setViewportSize({ width: vp.width, height: Math.max(vp.height, h) })
  await animacoesTerminadas(page)
  const png = await page.screenshot({ path })
  await page.setViewportSize(vp)
  return png
}
