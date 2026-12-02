import { MessageCircle } from 'lucide-react';
import Link from 'next/link';
import { whatsappLink } from '@/lib/whatsapp';

export function SiteFooter() {
  const support = whatsappLink('Hello La-Tike, I need help with…');
  return (
    <footer className="mt-16 bg-navy text-navy-foreground">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-3">
        <div>
          <p className="font-display text-lg font-bold">
            La<span className="text-primary">-</span>Tike
          </p>
          <p className="mt-2 text-sm text-white/70">
            Tickets and bookings for what&apos;s on in Liberia.
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-col gap-2 text-sm">
          <Link href="/events" className="text-white/80 hover:text-white">
            Browse events
          </Link>
          <Link href="/organize" className="text-white/80 hover:text-white">
            Sell tickets on La-Tike
          </Link>
          <Link href="/account" className="text-white/80 hover:text-white">
            My tickets
          </Link>
        </nav>
        {support && (
          <a
            href={support}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 self-start text-sm text-white/80 hover:text-white"
          >
            <MessageCircle className="h-4 w-4" aria-hidden /> Help on WhatsApp
          </a>
        )}
      </div>
      <p className="border-t border-white/10 py-4 text-center text-xs text-white/60">
        © {new Date().getFullYear()} La-Tike
      </p>
    </footer>
  );
}

/** The floating "Chat with us" button from the client site. Hidden when no support number is set. */
export function WhatsAppButton() {
  const href = whatsappLink('Hello La-Tike');
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label="Chat with La-Tike on WhatsApp"
      className="group fixed bottom-6 right-6 z-40 flex items-center gap-2 rounded-full bg-[#0e7835] p-3 text-white shadow-lg transition-transform hover:scale-105"
    >
      <MessageCircle className="h-7 w-7" aria-hidden />
      <span className="hidden pr-1 text-sm font-semibold sm:group-hover:inline">Chat with us</span>
    </a>
  );
}
