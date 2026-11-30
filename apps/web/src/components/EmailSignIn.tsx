'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { loginSchema, type LoginInput } from '@latike/types';
import { Button, Input } from '@latike/ui';
import { errorMessage, fieldErrors } from '@latike/utils/client';
import { useSignedIn } from '@/hooks/useSignedIn';
import { useLoginMutation } from '@/store/authApi';

export function EmailSignIn() {
  const [login, { isLoading }] = useLoginMutation();
  const signedIn = useSignedIn();
  const form = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });
  const { errors } = form.formState;

  async function submit(values: LoginInput) {
    try {
      signedIn(await login(values).unwrap());
    } catch (error) {
      const fields = fieldErrors(error);
      for (const [field, message] of Object.entries(fields))
        form.setError(field as keyof LoginInput, { message });
      if (!Object.keys(fields).length)
        form.setError('root', { message: errorMessage(error, "We couldn't sign you in.") });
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
        <p role="alert" className="text-sm text-error">
          {errors.root.message}
        </p>
      )}
      <Button type="submit" loading={isLoading}>
        Sign in
      </Button>
    </form>
  );
}
