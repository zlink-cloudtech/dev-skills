export function maskToken(token: string): string {
  if (!token) return "(not set)";
  if (token.length <= 3) return "***";
  return token.slice(0, 3) + "*".repeat(token.length - 3);
}

export const config = {
  port: parseInt(process.env.PORT ?? "3000", 10),
  registryToken: process.env.REGISTRY_TOKEN ?? "",
  publicRead: process.env.REGISTRY_PUBLIC_READ !== "false",
  storageDir: process.env.STORAGE_DIR ?? "./storage",
} as const;
