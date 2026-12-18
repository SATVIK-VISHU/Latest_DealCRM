import { PrismaClient } from '@prisma/client'
const globalDb = globalThis as unknown as { dealPrisma?: PrismaClient }
export const prisma = globalDb.dealPrisma ?? new PrismaClient()
if (process.env.NODE_ENV !== 'production') globalDb.dealPrisma = prisma
