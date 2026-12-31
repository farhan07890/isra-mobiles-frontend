import { resolveApiOrigin } from './catalogueFilters.js'

let cachedCsrfToken = ''
let cachedCsrfOrigin = ''
let inFlightCsrfPromise = null

export function clearCsrfTokenCache() {
  cachedCsrfToken = ''
  cachedCsrfOrigin = ''
  inFlightCsrfPromise = null
}

export function readCookie(name, doc = globalThis.document) {
  if (!doc || !doc.cookie) {
    return ''
  }

  const prefix = `${name}=`
  const parts = String(doc.cookie).split(';')
  for (const part of parts) {
    const trimmed = part.trim()
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length))
    }
  }
  return ''
}

export function isCsrfFailure(status, data) {
  if (status !== 403) {
    return false
  }
  const detail = String(data?.detail || '').toLowerCase()
  return detail.includes('csrf')
}

export async function getCsrfToken(
  forceRefresh = false,
  {
    fetchImpl = globalThis.fetch,
    apiOrigin = '',
    readCookieFn = readCookie,
  } = {}
) {
  const effectiveOrigin = resolveApiOrigin(apiOrigin)

  if (!forceRefresh) {
    const fromCookie = readCookieFn('csrftoken')
    if (fromCookie) {
      cachedCsrfToken = fromCookie
      cachedCsrfOrigin = effectiveOrigin
      return fromCookie
    }
    if (cachedCsrfToken && cachedCsrfOrigin === effectiveOrigin) {
      return cachedCsrfToken
    }
    if (
      inFlightCsrfPromise &&
      fetchImpl === globalThis.fetch &&
      cachedCsrfOrigin === effectiveOrigin
    ) {
      return inFlightCsrfPromise
    }
  }

  if (typeof fetchImpl !== 'function') {
    return readCookieFn('csrftoken') || ''
  }

  const requestPromise = (async () => {
    try {
      const response = await fetchImpl(`${effectiveOrigin}/api/auth/csrf/`, {
        method: 'GET',
        credentials: 'include',
      })
      if (!response.ok) {
        return (
          readCookieFn('csrftoken') ||
          (cachedCsrfOrigin === effectiveOrigin ? cachedCsrfToken : '')
        )
      }

      const data = await response.json().catch(() => ({}))
      const token = data?.csrfToken || readCookieFn('csrftoken') || ''
      if (token) {
        cachedCsrfToken = token
        cachedCsrfOrigin = effectiveOrigin
      }
      return token
    } catch {
      return (
        readCookieFn('csrftoken') ||
        (cachedCsrfOrigin === effectiveOrigin ? cachedCsrfToken : '')
      )
    }
  })()

  if (!forceRefresh && fetchImpl === globalThis.fetch) {
    cachedCsrfOrigin = effectiveOrigin
    inFlightCsrfPromise = requestPromise
    try {
      return await requestPromise
    } finally {
      inFlightCsrfPromise = null
    }
  }

  return requestPromise
}

export async function fetchWithCsrfRetry(
  url,
  options = {},
  {
    fetchImpl = globalThis.fetch,
    csrfFn = getCsrfToken,
    apiOrigin = '',
  } = {}
) {
  const method = (options.method || 'GET').toUpperCase()
  const isMutation = method !== 'GET' && method !== 'HEAD'

  let csrfToken = ''
  if (isMutation) {
    csrfToken = await csrfFn(false)
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const headers = { ...(options.headers || {}) }
    if (isMutation) {
      if (csrfToken) {
        headers['X-CSRFToken'] = csrfToken
      } else {
        delete headers['X-CSRFToken']
      }
    }

    const response = await fetchImpl(url, {
      ...options,
      method,
      headers,
      credentials: options.credentials || 'include',
    })
    const data = await response.json().catch(() => ({}))

    if (
      attempt === 0 &&
      isMutation &&
      isCsrfFailure(response.status, data)
    ) {
      clearCsrfTokenCache()
      const refreshedToken =
        typeof csrfFn === 'function'
          ? await csrfFn(true)
          : await getCsrfToken(true, { fetchImpl, apiOrigin })
      if (refreshedToken) {
        csrfToken = refreshedToken
        continue
      }
    }

    return { response, data }
  }

  return { response: { ok: false, status: 403 }, data: {} }
}
