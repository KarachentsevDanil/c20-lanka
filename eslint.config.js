import tseslint from "typescript-eslint";

export default [
  { ignores: ["node_modules/", "coverage/", "packages/db/migrations/"] },
  ...tseslint.configs.recommended,
];
