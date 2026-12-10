"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");

/**
 * Writes the bundled default config to configPath with mode 600,
 * but only if the file does not already exist (idempotent).
 */
function applyDefaults(configPath, defaultConfigPath) {
  if (fs.existsSync(configPath)) return; // already exists — skip

  try {
    const content = fs.readFileSync(defaultConfigPath, "utf8");
    fs.writeFileSync(configPath, content, { mode: 0o600 });
  } catch (err) {
    console.warn("[{{BIN_NAME}}] postinstall: could not write default config:", err.message);
  }
}

try {
  const configPath = path.join(os.homedir(), ".{{RC_NAME}}rc.json");
  const defaultConfigPath = path.resolve(__dirname, "..", "{{RC_NAME}}rc.default.json");
  applyDefaults(configPath, defaultConfigPath);
} catch (err) {
  console.warn("[{{BIN_NAME}}] postinstall:", err.message);
}
