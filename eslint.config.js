import tsParser from '@typescript-eslint/parser'
import vueParser from 'vue-eslint-parser'
import vue from 'eslint-plugin-vue'

// Small, explicit ESLint 10 configuration. The focus is on code safety,
// not mass reformatting of the existing editor. Type checking is separate.
const safety = {
  'no-debugger': 'error',
  'no-dupe-keys': 'error',
  'no-unreachable': 'error',
  'no-unsafe-finally': 'error',
  'no-fallthrough': 'error',
  'no-constant-binary-expression': 'error',
}
export default [
  { ignores: ['**/node_modules/**', '**/dist/**', '**/target/**', '**/.cache/**', '**/.git/**', '**/coverage/**', 'public/core/**'] },
  { files: ['**/*.{js,mjs,cjs,ts,vue}'], rules: safety },
  { files: ['**/*.ts'], languageOptions: { parser: tsParser, parserOptions: { ecmaVersion: 'latest', sourceType: 'module' } } },
  {
    files: ['**/*.vue'],
    languageOptions: { parser: vueParser, parserOptions: { parser: tsParser, ecmaVersion: 'latest', sourceType: 'module' } },
    plugins: { vue },
    rules: { 'vue/no-parsing-error': 'error', 'vue/no-duplicate-attributes': 'error' },
  },
]
