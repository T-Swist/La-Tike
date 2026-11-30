'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { useForm } from 'react-hook-form';
import { loginSchema, type LoginInput } from '@latike/types';
import { Button, Input } from '@latike/ui';
import { errorCode, errorMessage, fieldErrors, setCredentials } from '@latike/utils/client';
import { AuthCard } from '@/components/AuthCard';
import { dashboardFor, safeNext } from '@/lib/routing';
import { useLoginMutation } from '@/store/authApi';
import { useAppDispatch } from '@/store/hooks';

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL;

function LoginForm() {
  const [login, { isLoading, error }] = useLoginMutation();
  const dispatch = useAppDispatch();
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const form = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });
  const { errors } = form.formState;
  const wrongApp = errorCode(error) === 'WRONG_APP';

  async function submit(values: LoginInput) {
    try {
      const { user } = await login(values).unwrap();
      dispatch(setCredentials(user));
      const home = dashboardFor(user.role) ?? '/login';
      // Only return to a page inside this user's own dashboard.
      router.replace(next?.startsWith(home) ? next : home);
    } catch (err) {
      const fields = fieldErrors(err);
      for (const [field, message] of Object.entries(fields))
        form.setError(field as keyof LoginInput, { message });
      if (!Object.keys(fields).length)
        form.setError('root', { message: errorMessage(err, "We couldn't sign you in.") });
    }
  }

  return (
    <form onSubmit={form.handleSubmit(submit)} className="flex flex-col gap-4" noValidate>
      <Input
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...form.register('email')}
      />
      <Input
        label="Password"
        type="password"
        autoComplete="current-password"
        error={errors.password?.message}
        {...form.register('password')}
      />
      {errors.root && (
        <div
          role="alert"
          className="rounded-md border border-error/30 bg-error/10 p-3 text-sm text-foreground"
        >
          <p>{errors.root.message}</p>
          {wrongApp && WEB_URL && (
            <a
              href={`${WEB_URL}/login`}
              className="mt-2 inline-block font-semibold text-primary-text hover:underline"
            >
              Go to the La-Tike website
            </a>
          )}
        </div>
      )}
      <Button type="submit" loading={isLoading}>
        Sign in
      </Button>
      <p className="text-center text-sm text-foreground-secondary">
        New to the team? Use the link in your invitation email to set your password.
      </p>
    </form>
  );
}

export default function LoginPage() {
  return (
    <AuthCard title="Sign in" description="For event organizers, their teams and La-Tike staff.">
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthCard>
  );
}
