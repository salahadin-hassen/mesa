import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'

type Handler = (url: URL, init: RequestInit) => unknown | Promise<unknown>

/** Route fetch calls to handlers keyed by "METHOD /api/path". Unmatched calls fail the test loudly. */
export function mockApi(routes: Record<string, Handler | unknown>) {
  const calls: { method: string; path: string; body: unknown; headers: Record<string, string> }[] = []
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init = {}) => {
    const url = new URL(String(input), 'http://localhost')
    const method = (init.method ?? 'GET').toUpperCase()
    const key = `${method} ${url.pathname}`
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body
    calls.push({ method, path: url.pathname, body, headers: (init.headers ?? {}) as Record<string, string> })
    if (!(key in routes)) throw new Error(`Unmocked request: ${key}`)
    const route = routes[key]
    const result = typeof route === 'function' ? await (route as Handler)(url, init) : route
    if (result instanceof Response) return result
    return new Response(JSON.stringify(result), { status: 200, headers: { 'Content-Type': 'application/json' } })
  })
  return { calls, spy }
}

export const jsonError = (status: number, code: string, message: string, details?: unknown) =>
  new Response(JSON.stringify({ detail: { code, message, details } }), { status, headers: { 'Content-Type': 'application/json' } })

export function renderRoute(element: ReactNode, { path = '/', url = '/', extra = [] as { path: string; element: ReactNode }[] } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const router = createMemoryRouter([{ path, element }, ...extra], { initialEntries: [url] })
  const utils = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { ...utils, router, client }
}
