import { useEffect, useState } from 'react'
import type { Envelope, Mode, Timing } from './types'

interface Resource<T> {
  value?: Envelope<T>
  error?: string
  loading: boolean
}

export function useApi<T>(path: string | null, revision = 0): Resource<T> {
  const [state, setState] = useState<{ path: string; resource: Resource<T> }>()

  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    fetch(path, { signal: controller.signal })
      .then(async (response) => {
        const body = await response.json()
        if (!response.ok) throw new Error(body.error?.message ?? `Request failed (${response.status})`)
        if (!body || !('data' in body)) throw new Error('The API returned an invalid response.')
        if (!controller.signal.aborted) setState({ path, resource: { value: body, loading: false } })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        const message = error instanceof Error ? error.message : 'Request failed.'
        setState((previous) => ({
          path,
          resource: { value: previous?.path === path ? previous.resource.value : undefined, error: message, loading: false },
        }))
      })

    return () => controller.abort()
  }, [path, revision])

  if (!path) return { loading: false }
  return state?.path === path ? state.resource : { loading: true }
}

export function modeLabel(mode?: Mode, timing?: Timing) {
  if (mode === 'demo') return 'Demo data'
  if (mode === 'mixed' || timing === 'mixed') return 'Mixed sources'
  if (timing === 'historical') return 'Historical'
  if (timing === 'reference') return 'Reference rate'
  if (timing === 'snapshot') return 'Snapshot'
  if (timing === 'published') return 'Published data'
  return mode === 'live' ? 'External data' : 'Connecting'
}

export function historyUrl(symbol: string, range: string, csv = false) {
  return `/api/history?${new URLSearchParams({ symbol, range, ...(csv ? { format: 'csv' } : {}) })}`
}
