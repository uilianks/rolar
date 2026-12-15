import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", ".vercel", "video", "server/db/migrations"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  // Tests read the API's JSON answers as they come.
  { files: ["tests/**"], rules: { "@typescript-eslint/no-explicit-any": "off" } },
);
