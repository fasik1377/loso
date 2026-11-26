import "server-only";
import { PrismaClient } from "@/lib/generated/prisma";

function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not configured. Set it to your MongoDB connection string (.env locally, Project Settings → Environment Variables on Vercel).");
  if (!/^mongodb(\+srv)?:\/\//.test(url)) throw new Error("DATABASE_URL must be a MongoDB connection string (mongodb:// or mongodb+srv://).");
  // Atlas round trips can be slow on high-latency links; Prisma's 5s default would abort
  // multi-step transactions (e.g. registration) midway. All writes inside still commit atomically.
  const base = new PrismaClient({ transactionOptions: { maxWait: 10_000, timeout: 30_000 } });
  // A dropped internet/DNS link to Atlas ("No such host", "Server selection timeout", "forcibly
  // closed") would otherwise fail the whole page. Reads are safe to repeat, so retry them twice
  // after a short pause. Writes are never retried (they could be applied twice).
  return base.$extends({
    query: {
      async $allOperations({ operation, args, query }) {
        if (!READ_OPERATIONS.has(operation)) return query(args);
        for (let attempt = 0; ; attempt++) {
          try {
            return await query(args);
          } catch (e) {
            if (attempt >= 2 || !isTransientDbError(e)) throw e;
            await new Promise((r) => setTimeout(r, attempt === 0 ? 400 : 1200));
          }
        }
      },
    },
  }) as unknown as PrismaClient;
}

const READ_OPERATIONS = new Set(["findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany", "count", "aggregate", "groupBy", "findRaw", "aggregateRaw"]);

export function isTransientDbError(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return /Server selection timeout|No such host|No available servers|forcibly closed|ReplicaSetNoPrimary|connection (?:reset|refused|closed)|I\/O error|timed out/i.test(msg);
}

// Reuse one client across hot reloads in development.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function client(): PrismaClient {
  if (!globalForPrisma.prisma) globalForPrisma.prisma = createClient();
  return globalForPrisma.prisma;
}

/**
 * Lazily-created Prisma client. The connection is only opened on first use, so importing this
 * module never fails — `next build` (e.g. on Vercel) succeeds even before env vars are read.
 */
export const db = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const c = client();
    const value = Reflect.get(c, prop, c);
    return typeof value === "function" ? value.bind(c) : value;
  },
});

export type Db = PrismaClient;
export type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];
