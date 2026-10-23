import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = dirname(fileURLToPath(import.meta.url));
const contractRoot = join(root, "..");
const cli = join(contractRoot, "node_modules", "@redocly", "cli", "bin", "cli.js");
const documents = ["openapi/v1.yaml", "openapi/access-delegation.yaml", "openapi/company-verification-recovery.yaml", "openapi/first-administrator.yaml", "openapi/phases/design.yaml", "openapi/phases/tender.yaml", "openapi/phases/contracts-phase.yaml", "openapi/phases/site.yaml", "openapi/phases/payments-closeout.yaml"];

for (const document of documents) execFileSync(process.execPath, [cli, "lint", document], { cwd: contractRoot, stdio: "inherit" });
console.log(`OpenAPI lint passed for ${documents.length} public contract documents.`);
