/**
 * A wa.me link to La-Tike support (NEXT_PUBLIC_WHATSAPP_NUMBER, E.164), or
 * null when none is set, so the button simply doesn't show.
 */
export function whatsappLink(text: string): string | null {
  const number = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER?.replace(/[^\d]/g, '');
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : null;
}

/** A share link anyone can send to friends (no number: WhatsApp asks who to send it to). */
export function whatsappShare(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
