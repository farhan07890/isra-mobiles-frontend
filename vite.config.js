
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { resolveProductionSiteOrigin, transformBrandMetadataHtml } from './src/brandMeta.js'

export function resolveMpaTarget(pathname = '') {
  if (pathname?.startsWith('/products/') && pathname.endsWith('/')) {
    return '/product.html'
  }
  if (pathname === '/cart' || pathname === '/cart/') {
    return '/cart.html'
  }
  if (pathname === '/checkout' || pathname === '/checkout/') {
    return '/checkout.html'
  }
  if (
    pathname === '/order-confirmation' ||
    pathname === '/order-confirmation/'
  ) {
    return '/order-confirmation.html'
  }
  if (pathname === '/login' || pathname === '/login/') {
    return '/login.html'
  }
  if (pathname === '/notifications' || pathname === '/notifications/') {
    return '/notifications.html'
  }
  if (
    pathname === '/repairs' ||
    pathname === '/repairs/' ||
    (pathname?.startsWith('/repairs/') && pathname.endsWith('/'))
  ) {
    return '/repairs.html'
  }
  if (pathname === '/account' || pathname === '/account/') {
    return '/account.html'
  }
  if (
    pathname === '/my-orders' ||
    pathname === '/my-orders/' ||
    (pathname?.startsWith('/my-orders/') && pathname.endsWith('/'))
  ) {
    return '/my-orders.html'
  }
  if (
    pathname === '/my-repair-appointments' ||
    pathname === '/my-repair-appointments/' ||
    (pathname?.startsWith('/my-repair-appointments/') && pathname.endsWith('/'))
  ) {
    return '/my-repair-appointments.html'
  }
  return ''
}

function rewriteAppRoutes(req, res, next) {
  const pathname = req.url?.split('?')[0]
  const rewrittenTarget = resolveMpaTarget(pathname)
  if (rewrittenTarget) {
    req.url = rewrittenTarget
  }

  next()
}

// https://vite.dev/config/
export default defineConfig({
  appType: 'mpa',

  devtools: {
    // Enable DevTools only during development
    apply: 'serve',
  },

  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
      '/media': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },

  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        product: fileURLToPath(new URL('./product.html', import.meta.url)),
        cart: fileURLToPath(new URL('./cart.html', import.meta.url)),
        checkout: fileURLToPath(new URL('./checkout.html', import.meta.url)),
        orderConfirmation: fileURLToPath(
          new URL('./order-confirmation.html', import.meta.url)
        ),
        login: fileURLToPath(new URL('./login.html', import.meta.url)),
        account: fileURLToPath(new URL('./account.html', import.meta.url)),
        notifications: fileURLToPath(
          new URL('./notifications.html', import.meta.url)
        ),
        myOrders: fileURLToPath(new URL('./my-orders.html', import.meta.url)),
        myRepairAppointments: fileURLToPath(
          new URL('./my-repair-appointments.html', import.meta.url)
        ),
        repairs: fileURLToPath(new URL('./repairs.html', import.meta.url)),
      },
    },
  },

  plugins: [
    {
      name: 'isra-mpa-routing',

      configureServer(server) {
        server.middlewares.use(rewriteAppRoutes)
      },

      configurePreviewServer(server) {
        server.middlewares.use(rewriteAppRoutes)
      },

      transformIndexHtml(html, ctx) {
        const siteOrigin = resolveProductionSiteOrigin(process.env)
        return transformBrandMetadataHtml(html, {
          filename: ctx?.filename || ctx?.path || '',
          siteOrigin,
        })
      },
    },
  ],
})
