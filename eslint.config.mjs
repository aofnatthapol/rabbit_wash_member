import tseslint from "typescript-eslint";

export default [
  { ignores: ["dist/**", ".wrangler/**", "worker-configuration.d.ts"] },
  ...tseslint.configs.recommended,
];
