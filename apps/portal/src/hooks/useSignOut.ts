import { useRouter } from 'next/navigation';
import { signedOut } from '@latike/utils/client';
import { doorStorage } from '@/lib/offline-door';
import { baseApi } from '@/store/baseApi';
import { useLogoutAllMutation, useLogoutMutation } from '@/store/authApi';
import { useAppDispatch } from '@/store/hooks';

/**
 * Signs out on the server, and always locally: if the server can't be reached,
 * the cookies are cleared by this app's own route so the person isn't stuck.
 */
export function useSignOut() {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const [logout, one] = useLogoutMutation();
  const [logoutAll, all] = useLogoutAllMutation();

  async function run(everywhere: boolean) {
    try {
      await (everywhere ? logoutAll() : logout()).unwrap();
    } catch {
      await fetch('/api/auth/clear-session', { method: 'POST' }).catch(() => undefined);
    }
    // Ticket holders' names don't stay on a shared phone. Waiting offline scans do.
    await doorStorage.forgetRosters().catch(() => undefined);
    dispatch(signedOut());
    dispatch(baseApi.util.resetApiState());
    router.replace('/login');
  }

  return {
    signOut: () => run(false),
    signOutEverywhere: () => run(true),
    isSigningOut: one.isLoading || all.isLoading,
  };
}
