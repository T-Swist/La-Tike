import type { ReactNode } from 'react';
import { SiteFooter, WhatsAppButton } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';

/** Header, footer and the WhatsApp button for the public pages. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <div className="flex-1">{children}</div>
      <SiteFooter />
      <WhatsAppButton />
    </div>
  );
}
