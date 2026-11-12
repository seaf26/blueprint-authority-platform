import { spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const FONT_LOADER_PARSE_FAILURE = /An error occurred in `next\/font`\.[\s\S]*?Cannot read properties of null \(reading ['"]1['"]\)/i;

export function isRetryableFontLoaderParseFailure(output) {
  return FONT_LOADER_PARSE_FAILURE.test(output);
}

export async function runProductionBuildWithFontRetry(runBuild, wait = () => delay(1500)) {
  const first = runBuild();
  if (first.status === 0) return 0;
  if (!isRetryableFontLoaderParseFailure(first.output)) return first.status;

  await wait();
  const retry = runBuild();
  return retry.status;
}

function runBuild() {
  const nextBin = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url));
  const result = spawnSync(process.execPath, [nextBin, "build", "--webpack"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    encoding: "utf8",
    maxBuffer: 50 * 1024 * 1024,
    env: process.env,
  });

  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;

  return {
    status: result.status ?? 1,
    output: `${result.stdout ?? ""}\n${result.stderr ?? ""}`,
  };
}

async function main() {
  let attempts = 0;
  const status = await runProductionBuildWithFontRetry(() => {
    if (attempts === 1) {
      process.stderr.write("Next.js Google Font loader parse failure detected; retrying the production build once.\n");
    }
    attempts += 1;
    return runBuild();
  });
  if (status !== 0) process.exitCode = status;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : "Production build failed."}\n`);
    process.exitCode = 1;
  });
}
