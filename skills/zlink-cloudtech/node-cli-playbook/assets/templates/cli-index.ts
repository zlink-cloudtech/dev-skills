import { Command } from "commander";
import { readConfig } from "./lib/config-file.js";
import { registerConfig } from "./commands/config.js";

// Inject env vars from ~/.{{RC_NAME}}rc.json into process.env BEFORE any command
// action runs. Shell/system env always takes priority over config-file env.
// Without this early call, `env` entries in the rc file would have no effect.
await readConfig();

const program = new Command();

program.name("{{BIN_NAME}}").description("{{NAME}} CLI").version("1.0.27-dev-6e0cda44");

registerConfig(program);

await program.parseAsync(process.argv);
