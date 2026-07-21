// GNOME Shell 扩展 ESLint 配置（自包含，零外部依赖）
// 用法：npx --yes eslint@latest extension.js
//       或：npm run lint
export default [
    {
        languageOptions: {
            ecmaVersion: 'latest',
            sourceType: 'module',
            globals: {
                // GJS 运行时内建全局
                imports: 'readonly',
                pkg: 'readonly',
                ARGV: 'readonly',
                print: 'readonly',
                printerr: 'readonly',
                log: 'readonly',
                logError: 'readonly',
                console: 'readonly',
                setTimeout: 'readonly',
                clearTimeout: 'readonly',
                setInterval: 'readonly',
                clearInterval: 'readonly',
                TextEncoder: 'readonly',
                TextDecoder: 'readonly',
            },
        },
        rules: {
            'no-undef': 'error',
            'no-unused-vars': ['warn', {args: 'none', ignoreRestSiblings: true}],
            'no-redeclare': 'error',
            'no-cond-assign': 'error',
            'no-dupe-keys': 'error',
            'no-unreachable': 'warn',
            'no-constant-condition': 'warn',
            'prefer-const': 'warn',
            eqeqeq: ['warn', 'always'],
        },
    },
    {
        ignores: ['node_modules/**'],
    },
];
