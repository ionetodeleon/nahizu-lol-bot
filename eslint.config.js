// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/dist/**',
      'apps/web/out/**',
      'apps/site/out/**',
      'apps/web/public/sw.js',
      'apps/desktop/src-tauri/target/**',
      'apps/desktop/src-tauri/resources/**',
      'apps/desktop/src-tauri/gen/**',
      'data/**',
      'fixtures/**',
      'assets/**',
      'scripts/*.cjs',
      '**/next-env.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  { files: ['**/*.config.{js,ts,mjs}', '**/scripts/**'], rules: { 'no-console': 'off' } },
  prettier,
);
