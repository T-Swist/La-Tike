'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  otpRequestSchema,
  otpVerifySchema,
  type OtpRequestInput,
  type OtpVerifyInput,
} from '@latike/types';
import { Button, Input } from '@latike/ui';
import { errorCode, errorMessage, fieldErrors } from '@latike/utils/client';
import { useSignedIn } from '@/hooks/useSignedIn';
import { showSuccess } from '@/lib/notify';
import { useRequestOtpMutation, useVerifyOtpMutation } from '@/store/authApi';

/**
 * Phone sign-in in two steps: number, then the 6-digit code. A number that
 * has never signed in gets a name step; the server keeps the code valid for it.
 */
export function PhoneSignIn() {
  const [phone, setPhone] = useState<string | null>(null);
  const [needsName, setNeedsName] = useState(false);
  const [requestOtp, sending] = useRequestOtpMutation();
  const [verifyOtp, verifying] = useVerifyOtpMutation();
  const signedIn = useSignedIn();

  const numberForm = useForm<OtpRequestInput>({ resolver: zodResolver(otpRequestSchema) });
  const codeForm = useForm<OtpVerifyInput>({ resolver: zodResolver(otpVerifySchema) });

  async function send(values: OtpRequestInput) {
    try {
      await requestOtp(values).unwrap();
      setPhone(values.phone);
      codeForm.reset({ phone: values.phone, code: '' });
      showSuccess(`We sent a 6-digit code to ${values.phone}.`);
    } catch (error) {
      const fields = fieldErrors(error);
      numberForm.setError('phone', {
        message: fields.phone ?? errorMessage(error, "We couldn't send the code."),
      });
    }
  }

  async function verify(values: OtpVerifyInput) {
    try {
      signedIn(await verifyOtp(values).unwrap());
    } catch (error) {
      const fields = fieldErrors(error);
      if (fields.firstName || fields.lastName) {
        setNeedsName(true);
        if (needsName) {
          for (const [field, message] of Object.entries(fields)) {
            codeForm.setError(field as keyof OtpVerifyInput, { message });
          }
        }
        return;
      }
      codeForm.setError('code', { message: errorMessage(error, "We couldn't check the code.") });
      if (errorCode(error) === 'OTP_EXPIRED') codeForm.setValue('code', '');
    }
  }

  if (!phone) {
    return (
      <form onSubmit={numberForm.handleSubmit(send)} className="flex flex-col gap-4" noValidate>
        <Input
          label="Phone number"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="0770 123 456"
          hint="We'll text you a code. No password needed."
          error={numberForm.formState.errors.phone?.message}
          {...numberForm.register('phone')}
        />
        <Button type="submit" loading={sending.isLoading}>
          Send code
        </Button>
      </form>
    );
  }

  return (
    <form onSubmit={codeForm.handleSubmit(verify)} className="flex flex-col gap-4" noValidate>
      <input type="hidden" {...codeForm.register('phone')} />
      <Input
        label={`Code sent to ${phone}`}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        placeholder="123456"
        error={codeForm.formState.errors.code?.message}
        {...codeForm.register('code')}
      />
      {needsName && (
        <>
          <p className="text-sm text-foreground-secondary">
            Welcome to La-Tike! Tell us your name to create your account.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="First name"
              autoComplete="given-name"
              error={codeForm.formState.errors.firstName?.message}
              {...codeForm.register('firstName')}
            />
            <Input
              label="Last name"
              autoComplete="family-name"
              error={codeForm.formState.errors.lastName?.message}
              {...codeForm.register('lastName')}
            />
          </div>
        </>
      )}
      <Button type="submit" loading={verifying.isLoading}>
        {needsName ? 'Create account' : 'Sign in'}
      </Button>
      <div className="flex justify-between text-sm">
        <button
          type="button"
          className="text-primary-text hover:underline"
          onClick={() => send({ phone })}
        >
          Send a new code
        </button>
        <button
          type="button"
          className="text-foreground-secondary hover:underline"
          onClick={() => {
            setPhone(null);
            setNeedsName(false);
          }}
        >
          Use a different number
        </button>
      </div>
    </form>
  );
}
