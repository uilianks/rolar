// Applies pending migrations to DATABASE_URL (run during the Vercel build and locally).
import { createDb } from "./client";
import { loadEnv } from "../env";

async function main() {
  // shortcut: a preview is built on the production database, so its build must not migrate it (pushing a
  // branch would change production). Drop this once every preview has its own Neon branch.
  if (process.env.VERCEL_ENV === "preview") return console.info("Preview: migrações não aplicadas (o banco é o de produção)");
  const handle = await createDb(loadEnv().DATABASE_URL);
  await handle.migrate();
  await handle.close();
  console.info("Migrações aplicadas");
}

void main();
