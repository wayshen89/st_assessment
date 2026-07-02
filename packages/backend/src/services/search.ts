import { PG_INT_MAX } from '@app/shared';
import { Prisma, type PrismaClient } from '@prisma/client';
import type { EntryRecord, ListEntriesResult } from './record.js';

/**
 * Splits a query into whitespace-separated terms. Bodies store real
 * newlines, so a single-phrase pattern like '%tempora quo%' would never
 * match across a line break — independent per-term matching is what makes
 * multi-line search work.
 */
export const splitSearchTerms = (query: string): string[] =>
  query.trim().split(/\s+/).filter(Boolean);

/** Escapes LIKE metacharacters so user input matches literally. */
const escapeLikePattern = (term: string): string => term.replace(/[\\%_]/g, (ch) => `\\${ch}`);

const termCondition = (term: string): Prisma.Sql => {
  const pattern = `%${escapeLikePattern(term)}%`;
  return Prisma.sql`(name ILIKE ${pattern} OR email ILIKE ${pattern} OR body ILIKE ${pattern})`;
};

/**
 * Search contract: every term must match at least one text field
 * (AND across terms, OR across fields); if the whole query is an integer,
 * exact id/postId matches are unioned in. Everything is bound parameters —
 * the raw SQL exists to keep the shape explicit, not to interpolate input.
 */
export interface SearchEntriesInput {
  query: string;
  page: number;
  limit: number;
}

export const searchEntries = async (
  db: PrismaClient,
  { query, page, limit }: SearchEntriesInput,
): Promise<ListEntriesResult> => {
  const normalized = query.trim();
  const terms = splitSearchTerms(normalized);
  const textMatch = Prisma.join(terms.map(termCondition), ' AND ');

  const asInteger = /^\d+$/.test(normalized) ? Number(normalized) : undefined;
  const numericValue = asInteger !== undefined && asInteger <= PG_INT_MAX ? asInteger : undefined;
  const whereClause =
    numericValue === undefined
      ? Prisma.sql`(${textMatch})`
      : Prisma.sql`((${textMatch}) OR id = ${numericValue} OR post_id = ${numericValue})`;

  const [entries, counts] = await Promise.all([
    db.$queryRaw<EntryRecord[]>`
      SELECT id, post_id AS "postId", name, email, body, version, updated_at AS "updatedAt"
      FROM entries
      WHERE ${whereClause}
      ORDER BY id ASC
      LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    db.$queryRaw<Array<{ count: number }>>`
      SELECT COUNT(*)::int AS count FROM entries WHERE ${whereClause}`,
  ]);

  return { entries, total: counts[0]?.count ?? 0 };
};
