import type { PrismaClient } from '@prisma/client';

/**
 * Explicit column list for every entry read. Keeps the wire format stable
 * and the "no implicit all-columns reads" discipline visible at the query.
 */
const ENTRY_SELECT = {
  id: true,
  postId: true,
  name: true,
  email: true,
  body: true,
  version: true,
  updatedAt: true,
} as const;

export interface ListEntriesInput {
  /** 1-based page number. */
  page: number;
  /** Page size, already clamped by the route layer. */
  limit: number;
}

export interface ListEntriesResult {
  entries: Array<{
    id: number;
    postId: number;
    name: string;
    email: string;
    body: string;
    version: number;
    updatedAt: Date;
  }>;
  total: number;
}

export const listEntries = async (
  db: PrismaClient,
  { page, limit }: ListEntriesInput,
): Promise<ListEntriesResult> => {
  const [entries, total] = await Promise.all([
    db.entry.findMany({
      select: ENTRY_SELECT,
      orderBy: { id: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.entry.count(),
  ]);

  return { entries, total };
};
