'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { CalendarCheck, ScanLine, Smartphone } from 'lucide-react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { organizerApplicationSchema, type OrganizerApplicationInput } from '@latike/types';
import {
  Badge,
  Button,
  buttonVariants,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Spinner,
  Textarea,
} from '@latike/ui';
import { errorMessage, fieldErrors } from '@latike/utils/client';
import { SiteHeader } from '@/components/SiteHeader';
import { showSuccess } from '@/lib/notify';
import { useAppSelector } from '@/store/hooks';
import { useApplyMutation, useMyApplicationsQuery, type MyApplication } from '@/store/organizerApi';

const PORTAL_URL = process.env.NEXT_PUBLIC_PORTAL_URL;

const BENEFITS = [
  {
    icon: CalendarCheck,
    text: 'Sell tickets or take free RSVPs for concerts, conferences and workshops.',
  },
  {
    icon: Smartphone,
    text: 'Attendees pay with mobile money or at the door, and keep tickets on their phone.',
  },
  { icon: ScanLine, text: 'Check people in at the door with your team, even with weak internet.' },
];

function ApplicationStatus({ application }: { application: MyApplication }) {
  if (application.status === 'APPROVED') {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{application.name} is approved</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <p>
            Sign in to the organizer portal with your email and password to create your first event.
          </p>
          {PORTAL_URL && (
            <a href={`${PORTAL_URL}/login`} className={buttonVariants({ className: 'self-start' })}>
              Go to the organizer portal
            </a>
          )}
        </CardContent>
      </Card>
    );
  }
  const pending = application.status === 'PENDING';
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {application.name}
          <Badge variant={pending ? 'warning' : 'error'}>
            {pending
              ? 'Waiting for review'
              : application.status === 'REJECTED'
                ? 'Not approved'
                : 'Suspended'}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="text-sm">
        {pending ? (
          <p>
            We usually review applications within two working days. We&apos;ll contact you on the
            phone or email you gave.
          </p>
        ) : (
          <p>{application.reviewNote ?? 'Contact La-Tike support for details.'}</p>
        )}
      </CardContent>
    </Card>
  );
}

function ApplicationForm() {
  const user = useAppSelector((s) => s.auth.user);
  const [apply, { isLoading }] = useApplyMutation();
  const form = useForm<
    z.input<typeof organizerApplicationSchema>,
    unknown,
    OrganizerApplicationInput
  >({
    resolver: zodResolver(organizerApplicationSchema),
    defaultValues: {
      contactEmail: user?.email ?? '',
      contactPhone: user?.phone ?? '',
      city: 'Monrovia',
    },
  });
  const { errors } = form.formState;

  async function submit(values: OrganizerApplicationInput) {
    try {
      await apply(values).unwrap();
      showSuccess('Application sent. We’ll be in touch.');
    } catch (error) {
      const fields = fieldErrors(error);
      for (const [field, message] of Object.entries(fields)) {
        form.setError(field as keyof OrganizerApplicationInput, { message });
      }
      if (!Object.keys(fields).length)
        form.setError('root', {
          message: errorMessage(error, "We couldn't send your application."),
        });
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Apply to sell on La-Tike</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit(submit)} className="flex flex-col gap-4" noValidate>
          <Input
            label="Organizer or business name"
            placeholder="Monrovia Live Events"
            error={errors.name?.message}
            {...form.register('name')}
          />
          <Textarea
            label="What events do you run? (optional)"
            rows={3}
            error={errors.description?.message}
            {...form.register('description')}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Contact phone"
              type="tel"
              inputMode="tel"
              error={errors.contactPhone?.message}
              {...form.register('contactPhone')}
            />
            <Input
              label="Contact email"
              type="email"
              hint="You'll sign in to the organizer portal with it."
              error={errors.contactEmail?.message}
              {...form.register('contactEmail')}
            />
          </div>
          <Input
            label="City or town (optional)"
            error={errors.city?.message}
            {...form.register('city')}
          />
          {errors.root && (
            <p role="alert" className="text-sm text-error">
              {errors.root.message}
            </p>
          )}
          <Button type="submit" loading={isLoading} className="self-start">
            Send application
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function SignedInArea() {
  const { data: applications, isLoading } = useMyApplicationsQuery();
  if (isLoading) return <Spinner label="Loading your applications" />;
  const latest = applications?.[0];
  // A new application is possible once the last one was decided (approved organizers can add another).
  const canApply = !latest || latest.status !== 'PENDING';
  return (
    <div className="flex flex-col gap-6">
      {latest && <ApplicationStatus application={latest} />}
      {canApply && latest?.status !== 'APPROVED' && <ApplicationForm />}
    </div>
  );
}

export default function OrganizePage() {
  const { isHydrated, isAuthenticated } = useAppSelector((s) => s.auth);

  return (
    <>
      <SiteHeader />
      <main className="mx-auto grid max-w-5xl gap-10 px-4 py-10 lg:grid-cols-[1fr_28rem]">
        <section>
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
            Run your events on La-Tike
          </h1>
          <ul className="mt-6 flex flex-col gap-4">
            {BENEFITS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex gap-3">
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-primary-text" aria-hidden />
                <span className="text-foreground-secondary">{text}</span>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-foreground-muted">
            We check every new organizer before their first event goes live, to keep La-Tike safe
            for buyers.
          </p>
        </section>
        <section>
          {!isHydrated ? (
            <Spinner label="Loading" />
          ) : isAuthenticated ? (
            <SignedInArea />
          ) : (
            <Card>
              <CardContent className="flex flex-col gap-3 pt-6">
                <p>
                  Sign in or create a free account first. It takes a minute with your phone number.
                </p>
                <Link
                  href="/login?next=/organize"
                  className={buttonVariants({ className: 'self-start' })}
                >
                  Sign in to apply
                </Link>
              </CardContent>
            </Card>
          )}
        </section>
      </main>
    </>
  );
}
