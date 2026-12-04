'use client';

import { useState } from 'react';
import { Badge, Button, Dialog } from '@latike/ui';
import { errorMessage } from '@latike/utils/client';
import { useOrganizerAccess } from '@/hooks/useOrganizerAccess';
import { formatDateTime } from '@/lib/format';
import { showError, showSuccess } from '@/lib/notify';
import {
  useDoorDevicesQuery,
  useRevokeDeviceMutation,
  type ScannerDevice,
} from '@/store/checkinApi';

const TIME_ZONE = 'Africa/Monrovia';

/**
 * Phones set up for offline scanning. They hold a date's ticket list, so a
 * lost phone should be turned off: it then can't download or sync again.
 */
export function DoorDevices() {
  const { data } = useDoorDevicesQuery();
  const canTurnOff = useOrganizerAccess('TEAM');
  const [revoke, revoking] = useRevokeDeviceMutation();
  const [target, setTarget] = useState<ScannerDevice | null>(null);

  if (!data?.length) return null;
  return (
    <section className="mt-8">
      <h2 className="font-display text-lg font-semibold">Phones for offline scanning</h2>
      <ul className="mt-3 divide-y divide-border rounded-card border border-border bg-card">
        {data.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="truncate font-medium">{d.name}</p>
              <p className="text-sm text-foreground-muted">
                {d.lastSyncAt
                  ? `Last synced ${formatDateTime(d.lastSyncAt, TIME_ZONE)}`
                  : 'Not synced yet'}
              </p>
            </div>
            {d.revokedAt ? (
              <Badge variant="neutral">Turned off</Badge>
            ) : (
              canTurnOff && (
                <Button size="sm" variant="ghost" onClick={() => setTarget(d)}>
                  Turn off
                </Button>
              )
            )}
          </li>
        ))}
      </ul>
      <Dialog
        open={target !== null}
        onClose={() => setTarget(null)}
        title={`Turn off ${target?.name ?? 'this phone'}?`}
        description="It won't be able to download ticket lists or send offline check-ins any more. Scans it hasn't sent yet are lost."
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setTarget(null)}>
            Back
          </Button>
          <Button
            variant="danger"
            loading={revoking.isLoading}
            onClick={async () => {
              try {
                await revoke(target!.id).unwrap();
                setTarget(null);
                showSuccess('Phone turned off.');
              } catch (err) {
                showError(errorMessage(err, "We couldn't turn it off."));
              }
            }}
          >
            Turn off
          </Button>
        </div>
      </Dialog>
    </section>
  );
}
