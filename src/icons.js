/**
 * Crisp custom 1.5px geometric SVG icons for ISRA MOBILES UI (zero emoji icons).
 */

export const ICON_PATHS = {
  search:
    '<circle cx="11" cy="11" r="7" /><path d="M20 20L16.2 16.2" />',
  bag:
    '<path d="M6 7h12l1 13H5L6 7z" /><path d="M9 7a3 3 0 0 1 6 0" />',
  bell:
    '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" /><path d="M13.73 21a2 2 0 0 1-3.46 0" />',
  user:
    '<circle cx="12" cy="8" r="4" /><path d="M5 20a7 7 0 0 1 14 0" />',
  menu:
    '<path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" />',
  close:
    '<path d="M6 6l12 12" /><path d="M18 6l-12 12" />',
  arrowUpRight:
    '<path d="M7 17L17 7" /><path d="M9 7h8v8" />',
  arrowLeft:
    '<path d="M19 12H5" /><path d="M11 6l-6 6 6 6" />',
  smartphone:
    '<rect x="7" y="2.5" width="10" height="19" rx="1.5" /><path d="M11 18.5h2" />',
  refurbished:
    '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5" /><path d="M20 4v4.5h-4.5" /><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.5" /><path d="M4 20v-4.5h4.5" />',
  accessories:
    '<path d="M7 9a5 5 0 0 1 10 0v6" /><rect x="4" y="13" width="3" height="5" rx="1" /><rect x="17" y="13" width="3" height="5" rx="1" />',
  components:
    '<rect x="7" y="7" width="10" height="10" /><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" />',
  computing:
    '<rect x="3" y="4" width="18" height="12" rx="1" /><path d="M2 20h20" />',
  repair:
    '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-2-2 2.3-2.3z" />',
  check:
    '<path d="M5 13l4 4L19 7" />',
  shieldCheck:
    '<path d="M12 3l7 3v5c0 4.5-3 8.2-7 9.5C8 19.2 5 15.5 5 11V6l7-3z" /><path d="M9 12l2 2 4-4" />',
  sliders:
    '<path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="2" fill="currentColor" /><circle cx="15" cy="17" r="2" fill="currentColor" />',
  calendar:
    '<rect x="3" y="4.5" width="18" height="16.5" rx="1" /><path d="M8 2.5v4M16 2.5v4M3 9.5h18" />',
  clock:
    '<circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" />',
}

export function renderIconSvg(name, { size = 18, className = '' } = {}) {
  const path = ICON_PATHS[name] || ''
  const cls = className ? `isra-icon ${className}` : 'isra-icon'
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">${path}</svg>`
}
