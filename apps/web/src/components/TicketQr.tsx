'use client';

import { useMemo } from 'react';
import { renderSVG } from 'uqr';

/**
 * The QR code is drawn on the phone from the signed token (brief override 6):
 * nothing to download, and it shows without a connection once the booking is
 * on the phone. Medium error correction survives a cracked screen.
 */
export function TicketQr({ token, label }: { token: string; label: string }) {
  const svg = useMemo(() => renderSVG(token, { ecc: 'M', border: 2 }), [token]);
  return (
    <div
      role="img"
      aria-label={label}
      className="aspect-square w-full max-w-[14rem] rounded-md bg-white p-2 [&>svg]:h-full [&>svg]:w-full"
      // uqr builds the SVG itself from the token (letters, digits, "-", "_", "."); nothing user-written goes in.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
