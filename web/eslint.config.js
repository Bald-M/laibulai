import js from '@eslint/js'
import ts from 'typescript-eslint'
import vue from 'eslint-plugin-vue'
export default [
js.configs.recommended,...ts.configs.recommended,...vue.configs['flat/essential'],
{files:['**/*.vue'],languageOptions:{parserOptions:{parser:ts.parser}}},
// 未定义的名字由类型检查负责，ESLint 不认识浏览器全局类型。
{files:['**/*.ts','**/*.vue'],rules:{'no-undef':'off'}}
]
