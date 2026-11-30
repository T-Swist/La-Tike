'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { Provider } from 'react-redux';
import { Toaster } from 'sonner';
import { setCredentials, signedOut } from '@latike/utils/client';
import { makeStore, type AppStore } from '@/store';
import { useMeQuery } from '@/store/authApi';
import { useAppDispatch, useAppSelector } from '@/store/hooks';

/** Asks the server once who is signed in (the cookies are HttpOnly), then marks auth as hydrated. */
function AuthSync({ children }: { children: ReactNode }) {
  const dispatch = useAppDispatch();
  const isHydrated = useAppSelector((s) => s.auth.isHydrated);
  const { data, error } = useMeQuery(undefined, { skip: isHydrated });

  useEffect(() => {
    if (isHydrated) return;
    if (data) dispatch(setCredentials(data));
    else if (error) dispatch(signedOut());
  }, [data, error, isHydrated, dispatch]);

  return children;
}

export function Providers({ children }: { children: ReactNode }) {
  const store = useRef<AppStore | null>(null);
  store.current ??= makeStore();
  return (
    <Provider store={store.current}>
      <AuthSync>{children}</AuthSync>
      <Toaster position="top-center" richColors closeButton />
    </Provider>
  );
}
