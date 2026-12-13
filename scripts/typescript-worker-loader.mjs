import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { extname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

function sourceCandidates(candidate) {
  const extension = extname(candidate);
  if (!extension) return [candidate + ".ts", candidate + ".tsx", candidate + "/index.ts"];
  if (extension === ".js") return [candidate.slice(0, -3) + ".ts", candidate.slice(0, -3) + ".tsx"];
  if (extension === ".jsx") return [candidate.slice(0, -4) + ".tsx"];
  return [];
}

function sourceUrl(candidate) {
  for (const path of sourceCandidates(candidate)) {
    if (existsSync(path)) return pathToFileURL(path).href;
  }
  return null;
}

// Node's type stripper executes .ts but does not infer extensions or tsconfig
// aliases. Resolve the single-mode @/ source root plus relative TypeScript
// siblings; package exports continue through Node's default resolver.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const url = sourceUrl(resolve(process.cwd(), "src", specifier.slice(2)));
      if (url) return { url, shortCircuit: true };
    }
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file:")
    ) {
      const candidate = fileURLToPath(new URL(specifier, context.parentURL));
      const url = sourceUrl(candidate);
      if (url) return { url, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
