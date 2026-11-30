'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { Suspense } from 'react';
import { useForm } from 'react-hook-form';
import { PASSWORD_MIN, registerSchema, type RegisterInput } from '@latike/types';
import { Button, Input } from '@latike/ui';
import { errorMessage, fieldErrors } from '@latike/utils/client';
import { AuthCard } from '@/components/AuthCard';
import { useSignedIn } from '@/hooks/useSignedIn';
import { useRegisterMutation } from '@/store/authApi';

function RegisterForm() {
  const [register, { isLoading }] = useRegisterMutation();
  const signedIn = useSignedIn();
  const form = useForm<RegisterInput>({ resolver: zodResolver(registerSchema) });
  const { errors } = form.formState;

  async function submit(values: RegisterInput) {
    try {
      signedIn(await register(values).unwrap());
    } catch (error) {
      const fields = fieldErrors(error);
      for (const [field, message] of Object.entries(fields))
        form.setError(field as keyof RegisterInput, { message });
      if (!Object.keys(fields).length) {
        form.setError('root', { message: errorMessage(error, "We couldn't create your account.") });
      }
    }
  }

  return (
    <form onSubmit={form.handleSubmit(submit)} className="flex flex-col gap-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="First name"
          autoComplete="given-name"
          error={errors.firstName?.message}
          {...form.register('firstName')}
        />
        <Input
          label="Last name"
          autoComplete="family-name"
          error={errors.lastName?.message}
          {...form.register('lastName')}
        />
      </div>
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
        autoComplete="new-password"
        hint={`At least ${PASSWORD_MIN} characters. A short sentence works well.`}
        error={errors.password?.message}
        {...form.register('password')}
      />
      {errors.root && (
        <p role="alert" className="text-sm text-error">
          {errors.root.message}
        </p>
      )}
      <Button type="submit" loading={isLoading}>
        Create account
      </Button>
    </form>
  );
}

export default function RegisterPage() {
  return (
    <AuthCard
      title="Create your account"
      description="Use your email and a password. You can also just sign in with your phone."
      footer={
        <>
          Already have an account?{' '}
          <Link href="/login" className="font-semibold text-primary-text hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <Suspense>
        <RegisterForm />
      </Suspense>
    </AuthCard>
  );
}
