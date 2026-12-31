import { buildWhatsAppUrl, isWhatsAppNumberConfigured } from './whatsapp.js'

export const DEFAULT_STORE_PICKUP_MAP_URL =
  'https://maps.app.goo.gl/PguY9VrjvK2APnUy8?g_st=ac'

const env = (typeof import.meta !== 'undefined' && import.meta.env) || {}

/**
 * Centralized public business details for ISRA MOBILES.
 * Only populate verified, owner-confirmed values; empty values render factual
 * unconfigured states rather than fabricated addresses, phones, emails, or legal claims.
 */
export const BUSINESS_INFO = Object.freeze({
  brandName: 'ISRA MOBILES',
  legalEntityName: String(env.VITE_BUSINESS_LEGAL_NAME || '').trim(),
  shopAddress: String(env.VITE_BUSINESS_ADDRESS || '').trim(),
  supportPhone: String(env.VITE_SUPPORT_PHONE || '+91 9743823608').trim(),
  supportEmail: String(env.VITE_SUPPORT_EMAIL || '').trim(),
  businessHours: String(env.VITE_BUSINESS_HOURS || '').trim(),
  storePickupMapUrl: String(
    env.VITE_STORE_PICKUP_MAP_URL || DEFAULT_STORE_PICKUP_MAP_URL
  ).trim(),
  timezone: 'Asia/Kolkata (IST)',
})

/**
 * Resolve display-ready business information by merging static config with live
 * `/api/orders/config/` metadata when available.
 */
export function resolveBusinessDetails(storeConfig = null) {
  const pickupLocation =
    String(storeConfig?.store_pickup_location || '').trim() ||
    BUSINESS_INFO.shopAddress
  const mapUrl =
    String(storeConfig?.store_pickup_map_url || '').trim() ||
    BUSINESS_INFO.storePickupMapUrl
  const whatsappUrl = buildWhatsAppUrl()

  return {
    brandName: BUSINESS_INFO.brandName,
    legalEntityName: BUSINESS_INFO.legalEntityName,
    shopAddress: pickupLocation,
    supportPhone: BUSINESS_INFO.supportPhone,
    supportEmail: BUSINESS_INFO.supportEmail,
    businessHours: BUSINESS_INFO.businessHours,
    storePickupMapUrl: mapUrl,
    timezone: storeConfig?.store_timezone || BUSINESS_INFO.timezone,
    whatsappConfigured: isWhatsAppNumberConfigured(),
    whatsappUrl,
  }
}

/**
 * Report business fields that remain unset in frontend configuration.
 */
export function getMissingBusinessFields(storeConfig = null) {
  const resolved = resolveBusinessDetails(storeConfig)
  const missing = []
  if (!resolved.legalEntityName) missing.push('Official business/legal name')
  if (!resolved.shopAddress) missing.push('Shop street address (STORE_PICKUP_LOCATION / VITE_BUSINESS_ADDRESS)')
  if (!resolved.supportPhone) missing.push('Customer support phone number')
  if (!resolved.supportEmail) missing.push('Customer support email')
  if (!resolved.businessHours) missing.push('Business hours')
  if (!resolved.storePickupMapUrl) missing.push('Google Maps location link')
  return missing
}
