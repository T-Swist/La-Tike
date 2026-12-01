'use client';

import { useRouter } from 'next/navigation';
import { ORGANIZER_ROLES } from '@latike/types';
import { errorMessage, setCredentials } from '@latike/utils/client';
import { showError } from '@/lib/notify';
import { useSwitchOrganizerMutation } from '@/store/authApi';
import { baseApi } from '@/store/baseApi';
import { useAppDispatch, useAppSelector } from '@/store/hooks';

/**
 * Shown only to people on more than one organizer's team. Switching moves the
 * session (the server issues a new access token) and clears cached data, so
 * nothing from the previous organizer stays on screen.
 */
export function OrganizerSwitcher() {
  const user = useAppSelector((s) => s.auth.user);
  const dispatch = useAppDispatch();
  const router = useRouter();
  const [switchOrganizer, { isLoading }] = useSwitchOrganizerMutation();
  const organizers = (user?.memberships ?? []).filter(
    (m) => ORGANIZER_ROLES.includes(m.role) && m.organizerId,
  );
  if (!user || organizers.length < 2) return null;

  return (
    <label className="flex min-w-0 items-center gap-2 text-sm">
      <span className="sr-only">Organizer</span>
      <select
        className="h-9 min-w-0 max-w-[14rem] truncate rounded-md border border-border bg-input px-2 font-medium"
        value={user.organizerId ?? ''}
        disabled={isLoading}
        onChange={async (e) => {
          try {
            const next = await switchOrganizer(e.target.value).unwrap();
            dispatch(baseApi.util.resetApiState());
            dispatch(setCredentials(next));
            router.push('/organizer');
          } catch (error) {
            showError(errorMessage(error, "We couldn't switch organizer."));
          }
        }}
      >
        {organizers.map((m) => (
          <option key={m.organizerId} value={m.organizerId!}>
            {m.organizerName ?? 'Organizer'}
          </option>
        ))}
      </select>
    </label>
  );
}
