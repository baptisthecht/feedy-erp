import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // SWC garde les métadonnées des décorateurs, dont NestJS a besoin pour l'injection.
  plugins: [swc.vite({ jsc: { parser: { syntax: "typescript", decorators: true }, transform: { legacyDecorator: true, decoratorMetadata: true }, target: "es2022" } })],
  test: { globalSetup: ["./test/preparer.ts"], setupFiles: ["./test/file-vide.ts"], fileParallelism: false, testTimeout: 20000, hookTimeout: 30000 },
});
