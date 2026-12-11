// Corre los tests en TypeScript con ts-node, en CommonJS y sin chequeo de tipos
// (eso lo hace `npm run typecheck`).
process.env.TS_NODE_TRANSPILE_ONLY = "true";
process.env.TS_NODE_COMPILER_OPTIONS = JSON.stringify({ module: "commonjs", moduleResolution: "node" });
require("ts-node/register");
