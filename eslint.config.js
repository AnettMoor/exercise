import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

// Clean architecture: dependencies point inward only.
// domain <- application <- interfaces, infrastructure implements application ports.
const layer = (name) => ({ regex: `(^|/)${name}(/|$)`, message: `This layer must not import from ${name}/.` });

const layerRules = [
  { files: ['Backend/src/domain/**'], forbidden: ['application', 'infrastructure', 'interfaces'] },
  { files: ['Backend/src/application/**'], forbidden: ['infrastructure', 'interfaces'] },
  { files: ['Backend/src/infrastructure/**'], forbidden: ['interfaces'] },
  { files: ['Backend/src/interfaces/**'], forbidden: ['infrastructure'] },
].map(({ files, forbidden }) => ({
  files,
  rules: { 'no-restricted-imports': ['error', { patterns: forbidden.map(layer) }] },
}));

export default tseslint.config(
  { ignores: ['**/dist/', '**/node_modules/'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['Backend/**/*.ts', 'scripts/**/*.mjs', 'eslint.config.js'],
    languageOptions: { globals: globals.node },
  },
  ...layerRules,
  {
    files: ['Frontend/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // The data contains script payloads. All text goes through JSX escaping.
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: 'dangerouslySetInnerHTML is banned. Render data as text.',
        },
      ],
    },
  },
);
