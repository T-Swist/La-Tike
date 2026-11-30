'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { activateSchema, PASSWORD_MIN } from '@latike/types';
import { Button, buttonVariants, Input } from '@latike/ui';
import { errorMessage, fieldErrors } from '@latike/utils/client';
import { AuthCard } from '@/components/AuthCard';
import { useActivateMutation } from '@/store/authApi';

const formSchema = activateSchema
  .extend({ confirm: z.string() })
  .refine((v) => v.password === v.confirm, {
    path: ['confirm'],
    message: 'The two passwords are different.',
  });
type FormValues = z.infer<typeof formSchema>;

function ActivateForm({ token, onDone }: { token: string; onDone: () => void }) {
  const [activate, { isLoading }] = useActivateMutation();
  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: { token } });
  const { errors } = form.formState;

  async function submit({ token: t, password }: FormValues) {
    try {
      await activate({ token: t, password }).unwrap();
      onDone();
    } catch (error) {
      const fields = fieldErrors(error);
      if (fields.password) form.setError('password', { message: fields.password });
      else
        form.setError('root', { message: errorMessage(error, "We couldn't set your password.") });
    }
  }

  return (
    <form onSubmit={form.handleSubmit(submit)} className="flex flex-col gap-4" noValidate>
      <Input
        label="New password"
        type="password"
        autoComplete="new-password"
        hint={`At least ${PASSWORD_MIN} characters. A short sentence works well.`}
        error={errors.password?.message}
        {...form.register('password')}
      />
      <Input
        label="Type it again"
        type="password"
        autoComplete="new-password"
        error={errors.confirm?.message}
        {...form.register('confirm')}
      />
      {(errors.root || errors.token) && (
        <p role="alert" className="text-sm text-error">
          {errors.root?.message ??
            'This activation link is incomplete. Open it again from your invitation email.'}
        </p>
      )}
      <Button type="submit" loading={isLoading}>
        Set password
      </Button>
    </form>
  );
}

function Activate() {
  const token = useSearchParams().get('token');
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <AuthCard
        title="Your password is set"
        description="You can now sign in with your email and new password."
      >
        <Link href="/login" className={buttonVariants({ className: 'w-full' })}>
          Sign in
        </Link>
      </AuthCard>
    );
  }
  if (!token) {
    return (
      <AuthCard
        title="This link is incomplete"
        description="Open the activation link from your invitation email again, or ask whoever invited you to send a new one."
      >
        <Link
          href="/login"
          className={buttonVariants({ variant: 'secondary', className: 'w-full' })}
        >
          Go to sign in
        </Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard
      title="Set your password"
      description="Choose a password to finish setting up your account."
    >
      <ActivateForm token={token} onDone={() => setDone(true)} />
    </AuthCard>
  );
}

export default function ActivatePage() {
  return (
    <Suspense>
      <Activate />
    </Suspense>
  );
}
