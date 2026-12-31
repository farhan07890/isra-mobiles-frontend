
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { resolveProductionSiteOrigin, transformBrandMetadataHtml } from './src/brandMeta.js'

function rewriteAppRoutes(req, res, next) {
  const pathname = req.url?.split('?')[0]

  if (pathname?.startsWith('/products/') && pathname.endsWith('/')) {
    req.url = '/product.html'
  } else if (pathname === '/cart' || pathname === '/cart/') {
    req.url = '/cart.html'
  } else if (pathname === '/checkout' || pathname === '/checkout/') {
    req.url = '/checkout.html'
  } else if (
    pathname === '/order-confirmation' ||
    pathname === '/order-confirmation/'
  ) {
    req.url = '/order-confirmation.html'
  } else if (pathname === '/login' || pathname === '/login/') {
    req.url = '/login.html'
  } else if (pathname === '/notifications' || pathname === '/notifications/') {
    req.url = '/notifications.html'
  } else if (
    pathname === '/repairs' ||
    pathname === '/repairs/' ||
    (pathname?.startsWith('/repairs/') && pathname.endsWith('/'))
  ) {
    req.url = '/repairs.html'
  } else if (pathname === '/account' || pathname === '/account/') {
    req.url = '/account.html'
  } else if (
    pathname === '/my-orders' ||
    pathname === '/my-orders/' ||
    (pathname?.startsWith('/my-orders/') && pathname.endsWith('/'))
  ) {
    req.url = '/my-orders.html'
  } else if (
    pathname === '/my-repair-appointments' ||
    pathname === '/my-repair-appointments/' ||
    (pathname?.startsWith('/my-repair-appointments/') && pathname.endsWith('/'))
  ) {
    req.url = '/my-repair-appointments.html'
  } else if (pathname === '/catalogue' || pathname === '/catalogue/') {
    req.url = '/catalogue/index.html'
  } else if (pathname === '/categories' || pathname === '/categories/') {
    req.url = '/categories/index.html'
  } else if (pathname === '/about' || pathname === '/about/') {
    req.url = '/about/index.html'
  } else if (pathname === '/contact' || pathname === '/contact/') {
    req.url = '/contact/index.html'
  } else if (pathname === '/pricing' || pathname === '/pricing/') {
    req.url = '/pricing/index.html'
  } else if (pathname === '/terms' || pathname === '/terms/') {
    req.url = '/terms/index.html'
  } else if (pathname === '/privacy' || pathname === '/privacy/') {
    req.url = '/privacy/index.html'
  } else if (pathname === '/refund-policy' || pathname === '/refund-policy/') {
    req.url = '/refund-policy/index.html'
  } else if (
    pathname === '/shipping-policy' ||
    pathname === '/shipping-policy/'
  ) {
    req.url = '/shipping-policy/index.html'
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
        catalogue: fileURLToPath(new URL('./catalogue/index.html', import.meta.url)),
        categories: fileURLToPath(
          new URL('./categories/index.html', import.meta.url)
        ),
        about: fileURLToPath(new URL('./about/index.html', import.meta.url)),
        contact: fileURLToPath(new URL('./contact/index.html', import.meta.url)),
        pricing: fileURLToPath(new URL('./pricing/index.html', import.meta.url)),
        terms: fileURLToPath(new URL('./terms/index.html', import.meta.url)),
        privacy: fileURLToPath(new URL('./privacy/index.html', import.meta.url)),
        refundPolicy: fileURLToPath(
          new URL('./refund-policy/index.html', import.meta.url)
        ),
        shippingPolicy: fileURLToPath(
          new URL('./shipping-policy/index.html', import.meta.url)
        ),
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
