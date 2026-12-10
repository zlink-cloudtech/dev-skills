import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

export interface CliConfig {
  token?: string;
  registry?: string;
  releaseToken?: string;
  checkUpdates?: boolean;
  updateProtocol?: string;
  env?: Record<string, string>;
}

const RC_PATH = join(homedir(), ".{{RC_NAME}}rc.json");

const DEFAULTS: Required<CliConfig> = {
  token: "",
  registry: "http://localhost:3000",
  releaseToken: "",
  checkUpdates: true,
  updateProtocol: "github-release",
  env: {},
};

export function readConfig(): Required<CliConfig> {
  let fileConfig: Partial<CliConfig> = {};
  if (existsSync(RC_PATH)) {
    try {
      fileConfig = JSON.parse(readFileSync(RC_PATH, "utf8")) as Partial<CliConfig>;
    } catch {
      // ignore corrupt file
    }
  }

  // Inject env vars defined in rc file without overriding existing env
  if (fileConfig.env) {
    for (const [k, v] of Object.entries(fileConfig.env)) {
      if (!process.env[k]) process.env[k] = v;
    }
  }

  return {
    token:          process.env.{{ENV_PREFIX}}_TOKEN          ?? fileConfig.token          ?? DEFAULTS.token,
    registry:       process.env.{{ENV_PREFIX}}_REGISTRY       ?? fileConfig.registry       ?? DEFAULTS.registry,
    releaseToken:   process.env.{{ENV_PREFIX}}_RELEASE_TOKEN  ?? fileConfig.releaseToken   ?? DEFAULTS.releaseToken,
    checkUpdates:   fileConfig.checkUpdates                                                ?? DEFAULTS.checkUpdates,
    updateProtocol: fileConfig.updateProtocol                                              ?? DEFAULTS.updateProtocol,
    env:            fileConfig.env                                                         ?? DEFAULTS.env,
  };
}

export function writeConfig(patch: Partial<CliConfig>): void {
  let existing: Partial<CliConfig> = {};
  if (existsSync(RC_PATH)) {
    try {
      existing = JSON.parse(readFileSync(RC_PATH, "utf8")) as Partial<CliConfig>;
    } catch {
      // ignore
    }
  }
  const merged = { ...existing, ...patch };
  writeFileSync(RC_PATH, JSON.stringify(merged, null, 2) + "\n", { mode: 0o600 });
}
