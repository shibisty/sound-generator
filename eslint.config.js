import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

// Interface text must go through tr() (src/i18n): a literal with letters in textContent / title /
// placeholder / aria-label is reported in the app code.
const UI_PROP = '/^(textContent|innerText|title|placeholder|ariaLabel)$/';
const HAS_LETTERS = '/\\p{L}{2,}/u';

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'playwright-report', 'test-results', 'node_modules', '.tmp'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-control-regex': 'off',
    },
  },
  {
    // Node definitions (nodes.ts) and examples hold English source texts that the dictionaries translate by key.
    files: ['src/app/**/*.ts', 'src/main.ts'],
    rules: {
      'no-alert': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector: `AssignmentExpression[left.property.name=${UI_PROP}] > Literal[value=${HAS_LETTERS}]`,
          message: 'Interface text: use tr() with a key from src/i18n/en.json.',
        },
        {
          selector: `Property[key.name=${UI_PROP}] > Literal[value=${HAS_LETTERS}]`,
          message: 'Interface text: use tr() with a key from src/i18n/en.json.',
        },
      ],
    },
  },
);
