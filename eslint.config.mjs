/**
 * eslint.config.mjs — konfigurasi ESLint (flat config, ESLint 9).
 * Dibuat oleh: PT Solusi Inovasi Bangsa (https://ide.asia)
 *
 * Basis: aturan resmi Next.js (core-web-vitals + TypeScript).
 * Jalankan: pnpm lint
 */
import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __dirname = dirname(fileURLToPath(import.meta.url));
const compat = new FlatCompat({ baseDirectory: __dirname });

const eslintConfig = [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "public/**",
      "uploads/**",
      // File hasil generate Payload — bukan ditulis tangan.
      "src/payload-types.ts",
      "src/migrations/**",
      "src/app/(payload)/**",
      "next-env.d.ts",
    ],
  },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      // Data dari Payload/webhook pihak ketiga sering tak bertipe; `any` dipakai
      // sadar di batas sistem. Tetap ditandai agar tidak menyebar.
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
];

export default eslintConfig;
