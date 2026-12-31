const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client'

let gsiScriptPromise = null

export function resetGoogleSignInLoaderForTests() {
  gsiScriptPromise = null
}

export function loadGoogleIdentityScript() {
  if (typeof globalThis.window === 'undefined' || typeof globalThis.document === 'undefined') {
    return Promise.reject(new Error('Google Identity Services requires a browser window.'))
  }

  if (globalThis.window.google?.accounts?.id) {
    return Promise.resolve(globalThis.window.google.accounts.id)
  }

  if (gsiScriptPromise) {
    return gsiScriptPromise
  }

  gsiScriptPromise = new Promise((resolve, reject) => {
    const existing = globalThis.document.querySelector(`script[src="${GIS_SCRIPT_SRC}"]`)
    if (existing) {
      if (globalThis.window.google?.accounts?.id) {
        resolve(globalThis.window.google.accounts.id)
        return
      }
      existing.addEventListener(
        'load',
        () => {
          if (globalThis.window.google?.accounts?.id) {
            resolve(globalThis.window.google.accounts.id)
          } else {
            gsiScriptPromise = null
            reject(new Error('Google Sign-In library loaded without identity API.'))
          }
        },
        { once: true }
      )
      existing.addEventListener(
        'error',
        () => {
          gsiScriptPromise = null
          reject(new Error('Unable to load Google Sign-In script.'))
        },
        { once: true }
      )
      return
    }

    const script = globalThis.document.createElement('script')
    script.src = GIS_SCRIPT_SRC
    script.async = true
    script.defer = true
    script.onload = () => {
      if (globalThis.window.google?.accounts?.id) {
        resolve(globalThis.window.google.accounts.id)
      } else {
        gsiScriptPromise = null
        reject(new Error('Google Sign-In library did not initialize cleanly.'))
      }
    }
    script.onerror = () => {
      gsiScriptPromise = null
      reject(new Error('Unable to load Google Sign-In service.'))
    }
    globalThis.document.head.append(script)
  })

  return gsiScriptPromise
}

export async function mountGoogleSignInButton({
  container,
  clientId,
  text = 'continue_with',
  onCredential,
  onError,
}) {
  if (!container || !clientId) {
    return false
  }

  let gisId
  try {
    gisId = await loadGoogleIdentityScript()
  } catch (err) {
    if (typeof onError === 'function') {
      onError(err?.message || 'Google Sign-In could not be loaded.')
    }
    return false
  }

  if (!container.isConnected && typeof globalThis.document !== 'undefined') {
    return false
  }

  container.replaceChildren()
  const availableWidth =
    Number(container.clientWidth) ||
    Number(container.parentElement?.clientWidth) ||
    360
  const buttonWidth = Math.min(400, Math.max(220, Math.floor(availableWidth)))

  gisId.initialize({
    client_id: clientId,
    auto_select: false,
    cancel_on_tap_outside: true,
    callback: (response) => {
      const credential = String(response?.credential || '').trim()
      if (!credential) {
        if (typeof onError === 'function') {
          onError('Google sign-in did not return a credential. Please try again.')
        }
        return
      }
      if (typeof onCredential === 'function') {
        onCredential(credential)
      }
    },
  })

  gisId.renderButton(container, {
    theme: 'outline',
    size: 'large',
    shape: 'rectangular',
    text,
    logo_alignment: 'center',
    width: buttonWidth,
  })

  return true
}
