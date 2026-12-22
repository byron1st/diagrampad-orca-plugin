import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/** Orca serves the plugin from a custom scheme; `crossorigin` on tags only adds CORS failures. */
function stripCrossorigin(): Plugin {
  return {
    name: 'strip-crossorigin',
    enforce: 'post',
    transformIndexHtml: (html) => html.replace(/\s+crossorigin(=("[^"]*"|'[^']*'))?/g, '')
  }
}

const PERMISSIVE = /^(\(?(MIT|ISC|BSD-[23]-Clause|Apache-2\.0|0BSD|BlueOak-1\.0\.0|Unlicense|CC0-1\.0|Zlib|Python-2\.0|CC-BY-4\.0|MIT-0)\)?(\s+(OR|AND)\s+)?)+$/

type PkgInfo = { name: string; version: string; license: string; text: string }

function licenseOf(pkg: Record<string, unknown>): string {
  const l = pkg.license ?? pkg.licenses
  if (typeof l === 'string') return l
  if (l && typeof l === 'object' && !Array.isArray(l)) return String((l as { type?: string }).type ?? 'UNKNOWN')
  if (Array.isArray(l)) return l.map((x) => (typeof x === 'string' ? x : x?.type)).join(' OR ')
  return 'UNKNOWN'
}

/** Emits THIRD_PARTY_NOTICES.md for every node_modules package that ends up in the bundle. */
function thirdPartyNotices(rootCopy: string): Plugin {
  return {
    name: 'third-party-notices',
    generateBundle(_o, bundle) {
      const pkgs = new Map<string, PkgInfo>()
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue
        for (const raw of chunk.moduleIds) {
          const id = raw.split('?')[0].replace(/^\0/, '')
          const m = /^(.*[\\/]node_modules(?:\.nosync)?[\\/](?:@[^\\/]+[\\/])?[^\\/]+)/.exec(id)
          if (!m || pkgs.has(m[1])) continue
          const pj = join(m[1], 'package.json')
          if (!existsSync(pj)) continue
          const pkg = JSON.parse(readFileSync(pj, 'utf8'))
          const files = readdirSync(m[1])
          const file = files.find((f) => /^(licen[sc]e|copying|notice)(\.|$)/i.test(f))
          let text = file ? readFileSync(join(m[1], file), 'utf8').trim() : '(no license file shipped; see the package repository)'
          // Code a package bundles from others (plugin-math's MathJax, say) is covered by its own notices file.
          if (files.includes('THIRD_PARTY_NOTICES')) text += `\n\n${readFileSync(join(m[1], 'THIRD_PARTY_NOTICES'), 'utf8').trim()}`
          let license = licenseOf(pkg)
          // Some packages omit the manifest field; fall back to the license text header.
          if (license === 'UNKNOWN' && /^\s*(The )?MIT License/i.test(text)) license = 'MIT'
          pkgs.set(m[1], { name: pkg.name, version: pkg.version, license, text })
        }
      }
      const list = [...pkgs.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version))
      const flagged = list.filter((p) => !PERMISSIVE.test(p.license))
      const out = [
        '# Third-party notices',
        '',
        `DiagramPad bundles ${list.length} third-party packages in \`editor/\`. Generated at build time from the bundle contents.`,
        '',
        '## Licenses that need attention',
        '',
        flagged.length
          ? '| Package | Version | License |\n| --- | --- | --- |\n' +
            flagged.map((p) => `| ${p.name} | ${p.version} | ${p.license} |`).join('\n')
          : 'None: every bundled package is under a permissive license.',
        '',
        '## Copied source code',
        '',
        'Parts of `src/doc/`, `src/host/`, `src/styles/search.css`, `scripts/check-plugin-size.mjs` and `vite.config.ts` are copied from dungnt95/mermaid-studio-orca (see docs/VENDORED.md).',
        '',
        '```text',
        readFileSync(resolve(import.meta.dirname, 'docs/licenses/mermaid-studio-orca.txt'), 'utf8').trim(),
        '```',
        '',
        '## All packages',
        '',
        '| Package | Version | License |',
        '| --- | --- | --- |',
        ...list.map((p) => `| ${p.name} | ${p.version} | ${p.license} |`),
        '',
        '## License texts',
        '',
        ...list.flatMap((p) => [`### ${p.name}@${p.version} (${p.license})`, '', '```text', p.text, '```', ''])
      ].join('\n')
      this.emitFile({ type: 'asset', fileName: 'THIRD_PARTY_NOTICES.md', source: out })
      writeFileSync(rootCopy, out)
    }
  }
}

const root = import.meta.dirname

export default defineConfig({
  root: resolve(root, 'src/entries'),
  base: './',
  publicDir: false,
  plugins: [react(), stripCrossorigin(), thirdPartyNotices(resolve(root, 'THIRD_PARTY_NOTICES.md'))],
  server: { host: 'localhost', port: 5173, strictPort: true },
  build: {
    outDir: resolve(root, 'editor'),
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 4000,
    rolldownOptions: {
      input: {
        mermaid: resolve(root, 'src/entries/mermaid.html'),
        plantuml: resolve(root, 'src/entries/plantuml.html'),
        markdown: resolve(root, 'src/entries/markdown.html'),
        cnc: resolve(root, 'src/entries/cnc.html')
      },
      // Keep license notices (/*! … */, @license): the bundled Viz.js carries Graphviz (EPL-1.0) and Expat (MIT) object code.
      output: { comments: { legal: true } }
    }
  },
  resolve: {
    alias: process.env.VITEST ? { 'orca/testing': resolve(root, 'test/orcaTesting.ts') } : {}
  },
  test: {
    root,
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/testSetup.ts'],
    restoreMocks: true
  }
})
