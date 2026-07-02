/** CSV header row the upload pipeline requires, in canonical order. */
export const EXPECTED_HEADERS = ['postId', 'id', 'name', 'email', 'body'] as const;

export type ExpectedHeader = (typeof EXPECTED_HEADERS)[number];
