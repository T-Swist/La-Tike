import type { Metadata, Viewport } from 'next';
import { Inter, Space_Grotesk } from 'next/font/google';
import type { ReactNode } from 'react';
import '@latike/ui/styles/tokens.css';
import './globals.css';
import { Providers } from '@/components/Providers';

const display = Space_Grotesk({ subsets: ['latin'], variable: '--font-display', display: 'swap' });
const body = Inter({ subsets: ['latin'], variable: '--font-body', display: 'swap' });

export const metadata: Metadata = {
  icons: { icon: '/favicon.png', apple: '/icon.png' },
  title: { default: 'La-Tike for organizers', template: '%s · La-Tike for organizers' },
  description: 'Run your events, ticket sales and check-in on La-Tike.',
  robots: { index: false },
};

export const viewport: Viewport = { themeColor: '#0a0a0a' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
