/**
 * Verifica que los tipos TS versionados coincidan con `openapi.yaml`.
 *
 * `frontend_v2.md` (seccion 7) pide que CI falle si los tipos no coinciden con
 * el schema. La otra mitad del chequeo — que el schema versionado coincida con
 * el que genera el back — necesita Django, asi que vive en el workflow.
 *
 * Compara la salida del generador con los tipos versionados.
 *
 *   node src/scripts/frontends/verificar-contrato.mjs
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../frontends");
const contratos = [
  ["openapi.celiaquia.yaml", "openapi.d.ts", "api:types"],
  ["openapi.inet.yaml", "inet.generated.ts", "inet:types"],
  ["openapi.cursos.yaml", "cursos.generated.ts", "cursos:types"],
];

const normalizar = (texto) => texto.replace(/\r\n/g, "\n").trimEnd();

for (const [schemaName, typeName, comando] of contratos) {
  const schema = join(raiz, "packages/api", schemaName);
  const versionado = join(raiz, "packages/api/src", typeName);
  const esperado = execFileSync(
    process.execPath,
    [join(raiz, "node_modules/openapi-typescript/bin/cli.js"), schema],
    { cwd: raiz, encoding: "utf8" },
  );
  const actual = readFileSync(versionado, "utf8");

  if (normalizar(esperado) !== normalizar(actual)) {
    console.error(
      [
        `Los tipos versionados no coinciden con ${schemaName}.`,
        "",
        "Regeneralos y commiteá el resultado:",
        `  npm run ${comando} --prefix src/frontends`,
      ].join("\n"),
    );
    process.exit(1);
  }

  console.log(`Contrato OK: ${schemaName}.`);
}
