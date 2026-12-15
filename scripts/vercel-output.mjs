// Assembles the deployment in Vercel's Build Output API format (.vercel/output):
//   static/            the web app built by Vite (dist/)
//   functions/api.func one ESM bundle of the API, so ESM-only packages (better-auth) load as ESM
//   config.json        security headers; /api/* → the function, files as they are, everything else → the SPA
//                      (an academy's public page, for link-preview robots only → the function)
// Vercel's own TypeScript compile emitted CommonJS for the API, which cannot require() better-auth.
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";

const OUT = ".vercel/output";
rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/functions/api.func`, { recursive: true });

cpSync("dist", `${OUT}/static`, { recursive: true });

await build({
  entryPoints: ["server/vercel.ts"],
  outfile: `${OUT}/functions/api.func/index.mjs`,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  sourcemap: "linked",
  // Production uses Neon; the PGlite driver is development-only.
  // drizzle-orm/pglite stays external too: bundled, its static import of PGlite would load at start-up.
  external: ["@electric-sql/pglite", "@electric-sql/pglite/*", "drizzle-orm/pglite", "drizzle-orm/pglite/*"],
  // Some bundled CommonJS dependencies call require() for Node built-ins.
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: "warning",
});

writeFileSync(
  `${OUT}/functions/api.func/.vc-config.json`,
  JSON.stringify({ runtime: "nodejs24.x", handler: "index.mjs", launcherType: "Nodejs", maxDuration: 10, supportsResponseStreaming: true }, null, 2),
);

writeFileSync(
  `${OUT}/config.json`,
  JSON.stringify(
    {
      version: 3,
      routes: [
        // Security headers on everything: no framing (clickjacking), no MIME sniffing, no full URLs
        // leaked to other sites; the camera only for this site's own QR reader.
        {
          src: "^/.*$",
          headers: {
            "Content-Security-Policy": "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
            "X-Frame-Options": "DENY",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "strict-origin-when-cross-origin",
            "Permissions-Policy": "camera=(self), microphone=(), geolocation=(), payment=()",
          },
          continue: true,
        },
        { src: "^/api(/.*)?$", dest: "/api" },
        // An academy's public page shared in a chat: the robot that builds the link's preview does not run the
        // web app, so it is sent to the API, which answers with the page's title and description
        // (`routed` in server/app.ts). People, and every other robot, get the app below.
        {
          src: "^/a/[^/]+/?$",
          has: [{ type: "header", key: "user-agent", value: ".*(facebookexternalhit|Facebot|WhatsApp|Twitterbot|TelegramBot|LinkedInBot|Slackbot|Discordbot).*" }],
          dest: "/api",
        },
        { handle: "filesystem" },
        { src: "^/.*$", dest: "/index.html" },
      ],
    },
    null,
    2,
  ),
);

console.log("Vercel output ready:", OUT);
