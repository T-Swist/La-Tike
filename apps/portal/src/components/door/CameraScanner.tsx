'use client';

import { CameraOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type QrScannerType from 'qr-scanner';

/**
 * The back camera, reading QR codes. The scanner library is loaded only
 * here (it isn't in any other page's download). It uses the phone's own
 * barcode reader where there is one, and a small decoder in a worker
 * otherwise. `paused` stops reading while a result is on screen.
 */
export function CameraScanner({
  onDecode,
  paused,
}: {
  onDecode: (text: string) => void;
  paused: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const scanner = useRef<QrScannerType | null>(null);
  const handler = useRef(onDecode);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    handler.current = onDecode;
  });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { default: QrScanner } = await import('qr-scanner');
      if (cancelled || !video.current) return;
      if (!(await QrScanner.hasCamera())) {
        setProblem('No camera found on this device. Type the code instead.');
        return;
      }
      const instance = new QrScanner(video.current, (result) => handler.current(result.data), {
        preferredCamera: 'environment',
        highlightScanRegion: true,
        maxScansPerSecond: 5,
        returnDetailedScanResult: true,
      });
      scanner.current = instance;
      try {
        await instance.start();
      } catch {
        setProblem(
          'The camera is blocked. Allow camera access in your browser settings, or type the code instead.',
        );
      }
    })();
    return () => {
      cancelled = true;
      scanner.current?.destroy();
      scanner.current = null;
    };
  }, []);

  useEffect(() => {
    if (!scanner.current) return;
    if (paused) scanner.current.pause();
    else void scanner.current.start().catch(() => undefined);
  }, [paused]);

  if (problem) {
    return (
      <div
        role="alert"
        className="flex aspect-square w-full flex-col items-center justify-center gap-3 rounded-card bg-surface p-6 text-center text-sm"
      >
        <CameraOff className="h-10 w-10 text-foreground-muted" aria-hidden />
        {problem}
      </div>
    );
  }
  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-card bg-black">
      <video
        ref={video}
        className="h-full w-full object-cover"
        muted
        playsInline
        aria-label="Camera: point it at the ticket's QR code"
      />
    </div>
  );
}
