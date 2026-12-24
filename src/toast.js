import { renderIconSvg } from './icons.js'

let toastContainer = null

function ensureToastContainer() {
  if (typeof globalThis.document === 'undefined') return null
  if (toastContainer && globalThis.document.body.contains(toastContainer)) {
    return toastContainer
  }
  toastContainer = globalThis.document.createElement('div')
  toastContainer.className = 'isra-toast-stack'
  toastContainer.setAttribute('aria-live', 'polite')
  toastContainer.setAttribute('aria-atomic', 'false')
  globalThis.document.body.append(toastContainer)
  return toastContainer
}

/**
 * Display a restrained editorial toast notification with optional action link.
 */
export function showToast(
  message,
  { tone = 'info', durationMs = 3600, actionHref = '', actionLabel = '' } = {}
) {
  const container = ensureToastContainer()
  if (!container || !message) return null

  const doc = globalThis.document
  const toast = doc.createElement('div')
  toast.className = `isra-toast is-tone-${tone}`
  toast.setAttribute('role', tone === 'error' ? 'alert' : 'status')

  const text = doc.createElement('span')
  text.className = 'isra-toast-message'
  text.textContent = message
  toast.append(text)

  if (actionHref && actionLabel) {
    const link = doc.createElement('a')
    link.href = actionHref
    link.className = 'isra-toast-action'
    link.textContent = actionLabel
    toast.append(link)
  }

  const closeBtn = doc.createElement('button')
  closeBtn.type = 'button'
  closeBtn.className = 'isra-toast-close'
  closeBtn.setAttribute('aria-label', 'Dismiss notice')
  closeBtn.innerHTML = renderIconSvg('close', { size: 14 })

  const dismiss = () => {
    toast.classList.add('is-leaving')
    setTimeout(() => toast.remove(), 180)
  }

  closeBtn.addEventListener('click', dismiss)
  toast.append(closeBtn)
  container.append(toast)

  requestAnimationFrame(() => toast.classList.add('is-visible'))

  if (durationMs > 0) {
    setTimeout(dismiss, durationMs)
  }
  return toast
}

/**
 * Open an accessible modal dialog for repair requests or quick inquiries.
 */
export function openAccessibleModal({ title, eyebrow = '', bodyEl, triggerEl = null } = {}) {
  if (typeof globalThis.document === 'undefined') return null
  const doc = globalThis.document

  const backdrop = doc.createElement('div')
  backdrop.className = 'isra-modal-backdrop'
  backdrop.setAttribute('role', 'presentation')

  const dialog = doc.createElement('div')
  dialog.className = 'isra-modal'
  dialog.setAttribute('role', 'dialog')
  dialog.setAttribute('aria-modal', 'true')
  if (title) {
    dialog.setAttribute('aria-label', title)
  }

  const header = doc.createElement('div')
  header.className = 'isra-modal-header'

  const titleWrap = doc.createElement('div')
  if (eyebrow) {
    const ey = doc.createElement('span')
    ey.className = 'eyebrow'
    ey.textContent = eyebrow
    titleWrap.append(ey)
  }
  const heading = doc.createElement('h2')
  heading.textContent = title || ''
  titleWrap.append(heading)

  const closeBtn = doc.createElement('button')
  closeBtn.type = 'button'
  closeBtn.className = 'isra-icon-button isra-modal-close'
  closeBtn.setAttribute('aria-label', 'Close dialog')
  closeBtn.innerHTML = renderIconSvg('close', { size: 18 })

  header.append(titleWrap, closeBtn)

  const content = doc.createElement('div')
  content.className = 'isra-modal-body'
  if (bodyEl) {
    content.append(bodyEl)
  }

  dialog.append(header, content)
  backdrop.append(dialog)
  doc.body.append(backdrop)
  doc.body.classList.add('modal-open')

  const close = () => {
    doc.removeEventListener('keydown', onKeyDown)
    backdrop.remove()
    doc.body.classList.remove('modal-open')
    if (triggerEl && typeof triggerEl.focus === 'function') {
      triggerEl.focus()
    }
  }

  const onKeyDown = (evt) => {
    if (evt.key === 'Escape') {
      close()
    }
  }

  doc.addEventListener('keydown', onKeyDown)
  closeBtn.addEventListener('click', close)
  backdrop.addEventListener('click', (evt) => {
    if (evt.target === backdrop) {
      close()
    }
  })

  requestAnimationFrame(() => {
    backdrop.classList.add('is-visible')
    closeBtn.focus()
  })

  return { close, dialog, content }
}
