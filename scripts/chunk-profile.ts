import type { Plugin } from 'vite'
import { gzipSync } from 'node:zlib'

type ProfileChunk = { fileName: string; code: string; imports: readonly string[]; isEntry?: boolean; moduleIds: readonly string[]; viteMetadata?: { importedCss?: ReadonlySet<string> } }
type ProfileCss = { fileName: string; source: string | Uint8Array }

/** Estimated static resources for the default editor route, excluding lazy user actions. */
export function defaultEditorResources(chunks: readonly ProfileChunk[], css: readonly ProfileCss[]) {
  const required = ['src/app/install.ts', 'src/app/Shell.vue', 'src/workspace/ClassicWorkspace.vue']
  const containsModule = (chunk: ProfileChunk, module: string) => chunk.moduleIds.some(id => id.replaceAll('\\', '/').split('?')[0].endsWith('/' + module))
  const selected = new Set<string>(), pending: string[] = []
  const missing = required.filter(module => !chunks.some(chunk => containsModule(chunk, module)))
  for (const chunk of chunks) if (chunk.isEntry || required.some(module => containsModule(chunk, module))) pending.push(chunk.fileName)
  const byFile = new Map(chunks.map(chunk => [chunk.fileName, chunk]))
  while (pending.length) {
    const name = pending.pop()!
    if (selected.has(name)) continue
    const chunk = byFile.get(name)
    if (!chunk) continue
    selected.add(name)
    pending.push(...chunk.imports)
  }
  const included = chunks.filter(chunk => selected.has(chunk.fileName))
  const cssNames = new Set(included.flatMap(chunk => [...(chunk.viteMetadata?.importedCss ?? [])]))
  const styles = css.filter(asset => cssNames.has(asset.fileName))
  return {
    missingRequiredModules: missing,
    jsFiles: included.map(chunk => chunk.fileName).sort(),
    jsBytes: included.reduce((sum, chunk) => sum + Buffer.byteLength(chunk.code), 0),
    jsGzipBytes: included.reduce((sum, chunk) => sum + gzipSync(chunk.code).byteLength, 0),
    cssFiles: styles.map(asset => asset.fileName).sort(),
    cssBytes: styles.reduce((sum, asset) => sum + (typeof asset.source === 'string' ? Buffer.byteLength(asset.source) : asset.source.byteLength), 0),
    cssGzipBytes: styles.reduce((sum, asset) => sum + gzipSync(asset.source).byteLength, 0),
  }
}

/** Opt-in diagnostics: actual Rollup module sizes, not source estimates.
 * Does not change the chunk structure or warning threshold. */
export function chunkProfile(): Plugin {
  return {
    name: 'clu-chunk-profile',
    apply: 'build',
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter(chunk => chunk.type === 'chunk')
      const root = process.cwd().replaceAll('\\', '/') + '/'
      const rows = chunks.map(chunk => ({
        file: chunk.fileName,
        bytes: Buffer.byteLength(chunk.code),
        imports: chunk.imports,
        dynamicImports: chunk.dynamicImports,
        largestModules: Object.entries(chunk.modules)
          .map(([id, info]) => ({ id: id.replaceAll('\\', '/').replace(root, ''), renderedBytes: info.renderedLength }))
          .sort((a, b) => b.renderedBytes - a.renderedBytes)
          .slice(0, 12),
      })).sort((a, b) => b.bytes - a.bytes)
      const cssAssets = Object.values(bundle).filter(asset => asset.type === 'asset' && asset.fileName.endsWith('.css'))
      const css = cssAssets.map(asset => ({ file: asset.fileName, bytes: typeof asset.source === 'string' ? Buffer.byteLength(asset.source) : asset.source.byteLength })).sort((a, b) => b.bytes - a.bytes)
      console.log('\n[CLU] Profil de compilation (octets, avant gzip)')
      console.log(JSON.stringify({ defaultEditorResources: defaultEditorResources(chunks, cssAssets), largestJavaScriptChunks: rows.slice(0, 12), css }, null, 2))
    },
  }
}
