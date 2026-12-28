import { PrismaClient } from '@prisma/client'

// Guard direct requests too, including the legacy sync and debug routes.
export const archiveDisabled = process.env.VERCEL_ENV === "preview"
  || process.env.NEXT_PUBLIC_CS2_LOCAL_ONLY === "1"

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: ['query'],
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db