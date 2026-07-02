const SOCKET_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export const sanitizeSocketId = (raw: string | undefined): string | undefined =>
  raw !== undefined && SOCKET_ID_PATTERN.test(raw) ? raw : undefined;
