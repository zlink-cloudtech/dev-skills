# Private Registry (Backend Storage)

## Contents

- [When to Use](#when-to-use)
- [Tech Stack](#tech-stack)
- [REST API](#rest-api)
- [Auth Middleware (timing-safe)](#auth-middleware-timing-safe)
- [Token Masking (for logs)](#token-masking-for-logs)
- [Storage Layout](#storage-layout)
- [Tarball Pack & Verify](#tarball-pack--verify)
- [Local Metadata Tracking](#local-metadata-tracking)
- [Dockerfile (multi-stage)](#dockerfile-multi-stage)

## When to Use

When you need a self-hosted package/resource distribution system independent of npm/GitHub.

## Tech Stack

| Component | Choice |
|-----------|--------|
| HTTP framework | Express `^4.19` |
| File upload | multer `^1.4.5-lts` (10 MB limit) |
| Version sort | semver `^7.6` |
| Packaging | tar `^7.4` |

## REST API

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/items` | Optional* | List all; `?search=` filter |
| `POST` | `/items` | **Required** | Upload new version (multipart) |
| `GET` | `/items/:author/:name` | Optional* | List versions (semver desc) |
| `GET` | `/items/:author/:name/:version` | Optional* | Metadata + sha256 |
| `GET` | `/items/:author/:name/:version/download` | Optional* | Stream tarball |

> *Auth required when `REGISTRY_PUBLIC_READ=false`.

## Auth Middleware (timing-safe)

```typescript
import crypto from "node:crypto";

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = process.env.REGISTRY_TOKEN;
  if (!token) { next(); return; } // dev mode

  const authHeader = req.headers.authorization ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const provided = Buffer.from(authHeader.slice("Bearer ".length));
  const expected = Buffer.from(token);
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  next();
}
```

## Token Masking (for logs)

```typescript
export function maskToken(token: string): string {
  if (!token) return "(not set)";
  if (token.length <= 3) return token;
  return token.slice(0, 3) + "*".repeat(token.length - 3);
}
```

## Storage Layout

```
storage/
└── <author>/
    └── <name>/
        ├── downloads.json            ← { "<version>": count }
        └── <version>/
            ├── manifest.json         ← StoredManifest (sha256, publishedAt)
            └── package.tgz           ← tarball
```

## Tarball Pack & Verify

```typescript
export async function pack(dir: string): Promise<string> {
  const manifest = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
  validateManifest(manifest);

  const tempFile = join(os.tmpdir(), `pkg-${crypto.randomBytes(8).toString("hex")}.tgz`);
  const fileList = manifest.files?.length ? manifest.files : await defaultFileList(dir);
  await tar.c({ gzip: true, file: tempFile, cwd: dir }, fileList);
  return tempFile;
}

export async function extract(tarball: string, dest: string, expectedSha?: string): Promise<void> {
  if (expectedSha) {
    const actual = await sha256File(tarball);
    if (actual !== expectedSha) {
      await rm(dest, { recursive: true, force: true }).catch(() => {});
      throw new Error(`Checksum mismatch: expected ${expectedSha}, got ${actual}`);
    }
  }
  await mkdir(dest, { recursive: true });
  await tar.x({ cwd: dest, file: tarball });
}
```

## Local Metadata Tracking

```typescript
export interface MetaEntry {
  ref: string;                     // "author/name" or "local:name"
  version: string;
  installedAt: string;             // ISO 8601
  source?: "registry" | "local";
  localPath?: string;              // only for local
}

export interface MetaStore {
  version: 1;
  items: Record<string, MetaEntry>;
}
```

## Dockerfile (multi-stage)

```dockerfile
# Stage 1: Build
FROM node:20-alpine AS builder
RUN corepack enable
WORKDIR /workspace
COPY pnpm-workspace.yaml pnpm-lock.yaml ./
COPY backend/package.json backend/
COPY tsconfig.base.json ./
RUN pnpm install --frozen-lockfile --filter=<backend>
COPY backend/ backend/
RUN pnpm --filter=<backend> build

# Stage 2: Production
FROM node:20-alpine
WORKDIR /app
COPY --from=builder /workspace/backend/dist ./dist
COPY --from=builder /workspace/backend/package.json ./
RUN npm install --omit=dev
RUN mkdir -p /data && chown node:node /data
ENV PORT=3000 STORAGE_DIR=/data NODE_ENV=production
USER node
VOLUME ["/data"]
EXPOSE 3000
CMD ["node", "dist/index.js"]
```
