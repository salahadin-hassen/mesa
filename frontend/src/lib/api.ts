export type ApiErrorDetail = { field?: string | null; message: string; index?: number; code?: string }

export class ApiError extends Error {
  status: number
  code: string
  details: unknown

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

type Options = Omit<RequestInit, 'body'> & { body?: unknown; params?: Record<string, unknown> }

function buildUrl(path: string, params?: Record<string, unknown>) {
  const url = new URL(`/api${path}`, window.location.origin)
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === undefined || value === null || value === '') continue
    if (Array.isArray(value)) value.forEach((v) => url.searchParams.append(key, String(v)))
    else url.searchParams.set(key, String(value))
  }
  return url.pathname + url.search
}

export async function api<T>(path: string, { body, params, headers, ...init }: Options = {}): Promise<T> {
  const isForm = body instanceof FormData
  let res: Response
  try {
    res = await fetch(buildUrl(path, params), {
      credentials: 'same-origin',
      ...init,
      headers: {
        Accept: 'application/json',
        // Required by the API on authenticated writes (CSRF defence).
        'X-MESA-Client': 'web',
        ...(body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'network', 'Could not reach MESA. Check your connection and try again.')
  }
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const detail = data?.detail
    if (detail && typeof detail === 'object' && 'message' in detail) {
      throw new ApiError(res.status, detail.code ?? 'error', detail.message, detail.details)
    }
    throw new ApiError(res.status, 'error', typeof detail === 'string' ? detail : 'Something went wrong')
  }
  return data as T
}

export function newIdempotencyKey() {
  return crypto.randomUUID().replaceAll('-', '')
}
