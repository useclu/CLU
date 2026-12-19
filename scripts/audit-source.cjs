const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const ignored = new Set(['node_modules', 'dist', '.git', 'target'])
function* walk(dir) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignored.has(item.name)) continue
    const filename = path.join(dir, item.name)
    if (item.isDirectory()) yield* walk(filename)
    else if (item.isFile()) yield filename
  }
}
function resolveLocal(specifier, file, root) {
  let target
  if (specifier.startsWith('~/')) target = path.join(root, specifier.slice(2))
  else if (specifier.startsWith('assets/')) target = path.join(root, specifier)
  else if (specifier.startsWith('.')) target = path.resolve(path.dirname(file), specifier)
  else return null
  target = target.split('?')[0]
  return [target, ...['.ts', '.js', '.mjs', '.cjs', '.vue', '.json', '.css', '.scss'].map(ext => target + ext), ...['index.ts', 'index.js', 'index.vue'].map(name => path.join(target, name))].some(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile())
}
function auditSources(root = path.resolve(__dirname, '..')) {
  const issues = []
  let sources = 0, imports = 0, jsonFiles = 0
  for (const filename of walk(root)) {
    const relative = path.relative(root, filename)
    const ext = path.extname(filename)
    if (ext === '.json') {
      jsonFiles++
      try { JSON.parse(fs.readFileSync(filename, 'utf8')) } catch (error) { issues.push(`${relative}: ${error.message}`) }
      continue
    }
    if (!['.ts', '.js', '.mjs', '.cjs', '.vue'].includes(ext)) continue
    sources++
    const source = fs.readFileSync(filename, 'utf8')
    const scripts = ext === '.vue' ? [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(match => ({ text: match[1], offset: source.slice(0, match.index + match[0].indexOf('>') + 1).split('\n').length - 1 })) : [{ text: source, offset: 0 }]
    for (const { text: script, offset } of scripts) {
      const ast = ts.createSourceFile(filename, script, ts.ScriptTarget.Latest, true, ext === '.vue' || ext === '.ts' ? ts.ScriptKind.TS : ts.ScriptKind.JS)
      for (const diagnostic of ast.parseDiagnostics) issues.push(`${relative}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`)
      function check(node) {
        if (!node || !ts.isStringLiteralLike(node)) return
        imports++
        if (resolveLocal(node.text, filename, root) === false) issues.push(`${relative}: unresolved ${node.text}`)
        if (relative.startsWith(`core${path.sep}`)) {
          const specifier = node.text
          const target = specifier.startsWith('.') ? path.resolve(path.dirname(filename), specifier) : specifier.startsWith('~/') ? path.resolve(root, specifier.slice(2)) : null
          const coreDir = path.join(root, 'core')
          if (!target || !target.startsWith(coreDir + path.sep)) report(node, `Core dependency must stay within core/: ${specifier}`)
        }
      }
      function report(node, message) {
        const location = ast.getLineAndCharacterOfPosition(node.getStart(ast))
        issues.push(`${relative}:${location.line + 1 + offset}:${location.character + 1}: ${message}`)
      }
      function visit(node) {
        if (ts.isObjectLiteralExpression(node)) {
          const seen = new Map()
          for (const property of node.properties) {
            const name = property.name
            if (!name || !(ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name))) continue
            const key = name.text
            const previous = seen.get(key)
            const accessorPair = previous && ((ts.isGetAccessor(previous) && ts.isSetAccessor(property)) || (ts.isSetAccessor(previous) && ts.isGetAccessor(property)))
            if (previous && !accessorPair) report(property, `duplicate object property ${key}`)
            seen.set(key, property)
          }
        }
        if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) {
          let left = node.left
          while (ts.isParenthesizedExpression(left)) left = left.expression
          if (ts.isBinaryExpression(left) && [ts.SyntaxKind.PlusToken, ts.SyntaxKind.MinusToken, ts.SyntaxKind.AsteriskToken, ts.SyntaxKind.SlashToken, ts.SyntaxKind.PercentToken, ts.SyntaxKind.AsteriskAsteriskToken].includes(left.operatorToken.kind)) report(node, 'nullish fallback after arithmetic cannot handle a missing operand; coalesce the operand instead')
        }
        if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) check(node.moduleSpecifier)
        if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || ts.isIdentifier(node.expression) && node.expression.text === 'require')) check(node.arguments[0])
        ts.forEachChild(node, visit)
      }
      visit(ast)
    }
  }
  return { sources, jsonFiles, imports, issues }
}
module.exports = { auditSources }
if (require.main === module) {
  const result = auditSources()
  console.log(JSON.stringify(result, null, 2))
  process.exitCode = result.issues.length ? 1 : 0
}
