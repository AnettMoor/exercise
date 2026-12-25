import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

// Clean architecture: dependencies point inward only.
// domain <- application <- interfaces, infrastructure implements application ports.
const layer = (name) => ({ regex: `(^|/)${name}(/|$)`, message: `This layer must not import from ${name}/.` });

const layerRules = [
  { files: ['backend/src/domain/**'], forbidden: ['application', 'infrastructure', 'interfaces'] },
  { files: ['backend/src/application/**'], forbidden: ['infrastructure', 'interfaces'] },
  { files: ['backend/src/infrastructure/**'], forbidden: ['interfaces'] },
  { files: ['backend/src/interfaces/**'], forbidden: ['infrastructure'] },
  // What REST and MCP both use lives in interfaces/shared/.
  { files: ['backend/src/interfaces/mcp/**'], forbidden: ['infrastructure', 'http'] },
].map(({ files, forbidden }) => ({
  files,
  rules: { 'no-restricted-imports': ['error', { patterns: forbidden.map(layer) }] },
}));

const noDangerousHtml = {
  selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
  message: 'dangerouslySetInnerHTML is banned. Render data as text.',
};

// No URL from the data may ever become clickable: sources can be malicious.
// In-app navigation goes through InternalLink, the only file allowed a computed href, and a
// source opens only through OpenSourceButton, the only file allowed window.open.
const noDataLinks = [
  {
    selector: "JSXAttribute[name.name=/^(href|formAction|action)$/] > JSXExpressionContainer",
    message: 'Computed links are banned: source URLs must never be clickable. Use <InternalLink> for app routes.',
  },
  {
    selector: "CallExpression[callee.object.name='window'][callee.property.name='open']",
    message: 'window.open is banned. Sources open through <OpenSourceButton>, after a warning.',
  },
  {
    selector: "AssignmentExpression[left.property.name='href']",
    message: 'Setting location.href is banned. Use the hash router.',
  },
];

export default tseslint.config(
  { ignores: ['**/dist/', '**/node_modules/'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['backend/**/*.ts', 'scripts/**/*.mjs', 'eslint.config.js'],
    languageOptions: { globals: globals.node },
  },
  ...layerRules,
  {
    files: ['frontend/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // The data contains script payloads. All text goes through JSX escaping.
      'no-restricted-syntax': ['error', noDangerousHtml, ...noDataLinks],
    },
  },
  {
    files: ['frontend/src/components/InternalLink.tsx'],
    rules: { 'no-restricted-syntax': ['error', noDangerousHtml] },
  },
  {
    files: ['frontend/src/components/OpenSourceButton.tsx'],
    rules: { 'no-restricted-syntax': ['error', noDangerousHtml, ...noDataLinks.filter((rule) => !rule.selector.includes("'open'"))] },
  },
);
