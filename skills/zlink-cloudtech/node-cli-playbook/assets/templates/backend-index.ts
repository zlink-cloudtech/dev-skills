import "dotenv/config";
import { createApp } from "./app.js";
import { config } from "./config.js";

const app = createApp();
const server = app.listen(config.port, () => {
  process.stdout.write(`Server listening on port ${config.port}\n`);
});

process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
});
