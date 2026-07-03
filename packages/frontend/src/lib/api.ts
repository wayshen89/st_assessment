export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ApiErrorBody {
  error?: { code?: string; message?: string };
}

async function parseErrorBody(res: Response): Promise<ApiError> {
  try {
    const body = (await res.json()) as ApiErrorBody;
    const code = body.error?.code ?? 'UNKNOWN';
    const message = body.error?.message ?? res.statusText;
    return new ApiError(res.status, code, message);
  } catch {
    return new ApiError(res.status, 'UNKNOWN', res.statusText);
  }
}

export async function apiFetch<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (init?.body) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`/api${path}`, {
    ...init,
    headers: {
      ...headers,
      ...init?.headers,
    },
  });

  if (!res.ok) {
    throw await parseErrorBody(res);
  }

  return res.json() as Promise<T>;
}
