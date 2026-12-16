const quote = (file) => JSON.stringify(file);

export default {
  'backend/**/*.ts': (files) => [
    `npx --no-install prettier --config backend/.prettierrc --write ${files.map(quote).join(' ')}`,
    'npm --prefix backend run lint',
  ],
  'backend/**/*.{json,md}': (files) =>
    `npx --no-install prettier --config backend/.prettierrc --write ${files.map(quote).join(' ')}`,
  'frontend/**/*.{ts,tsx}': (files) => [
    `npx --no-install prettier --config frontend/.prettierrc --write ${files.map(quote).join(' ')}`,
    'npm --prefix frontend run lint',
  ],
  'frontend/**/*.{css,json,md}': (files) =>
    `npx --no-install prettier --config frontend/.prettierrc --write ${files.map(quote).join(' ')}`,
};
