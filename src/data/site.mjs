import { DEFAULT_SITE_URL } from '../lib/imageUrls.mjs';

// One source for contact data and public profiles. Do not copy these into pages.
export const SITE_URL = DEFAULT_SITE_URL;

export const WHATSAPP_DIGITS = '393270972329';
export const WHATSAPP_DISPLAY = '+39 327 097 2329';
export const WHATSAPP_URL = `https://wa.me/${WHATSAPP_DIGITS}`;

/** WhatsApp chat link, with an optional prefilled message. */
export function whatsappUrl(text) {
  return text ? `${WHATSAPP_URL}?text=${encodeURIComponent(text)}` : WHATSAPP_URL;
}

// Brand profile, listed in the structured data (sameAs).
export const TELEGRAM_CHAT_URL = 'https://t.me/atraniru';
export const TELEGRAM_CHAT_HANDLE = '@atraniru';
// Where visitors write to us in Telegram.
export const TELEGRAM_CONTACT_URL = 'https://t.me/cinereo';
export const TELEGRAM_CONTACT_HANDLE = '@cinereo';
export const TELEGRAM_CHANNEL_URL = 'https://t.me/amalfinovosti';

export const EMAIL = 'hello@atrani.ru';
export const EMAIL_URL = `mailto:${EMAIL}`;

export const INSTAGRAM_URL = 'https://instagram.com/atrani.ru';
export const INSTAGRAM_HANDLE = '@atrani.ru';
export const FACEBOOK_URL = 'https://facebook.com/atrani.ru';
