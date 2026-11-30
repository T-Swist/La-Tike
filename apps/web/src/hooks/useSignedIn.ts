import { useRouter, useSearchParams } from 'next/navigation';
import type { AuthResult } from '@latike/types';
import { setCredentials } from '@latike/utils/client';
import { safeNext } from '@/lib/routing';
import { useAppDispatch } from '@/store/hooks';

/** After any successful sign-in: store the user and go back where they came from. */
export function useSignedIn() {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  return (result: AuthResult) => {
    dispatch(setCredentials(result.user));
    router.replace(next ?? '/account');
  };
}
