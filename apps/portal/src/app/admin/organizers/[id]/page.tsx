'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Badge, Button, Card, CardContent, Spinner } from '@latike/ui';
import { errorMessage } from '@latike/utils/client';
import { ActivationLinkDialog, ReasonDialog, StatusBadge } from '@/components/common';
import { useCanDecide } from '@/hooks/useCanDecide';
import { showError, showSuccess } from '@/lib/notify';
import { useAdminOrganizerQuery, useOrganizerDecisionMutation } from '@/store/catalogApi';

export default function AdminOrganizerPage() {
  const { id } = useParams<{ id: string }>();
  const { data: o, error, isLoading } = useAdminOrganizerQuery(id);
  const [decide, { isLoading: busy }] = useOrganizerDecisionMutation();
  const canDecide = useCanDecide();
  const [asking, setAsking] = useState<'reject' | 'suspend' | null>(null);
  const [link, setLink] = useState<string | null>(null);

  if (isLoading) return <Spinner label="Loading the organizer" />;
  if (!o) {
    return (
      <p role="alert" className="text-error">
        {errorMessage(error, "We couldn't load this organizer.")}
      </p>
    );
  }

  async function run(action: 'approve' | 'reject' | 'suspend' | 'trust', note?: string) {
    try {
      const result = await decide({
        id,
        action,
        note,
        trusted: action === 'trust' ? !o!.isTrusted : undefined,
      }).unwrap();
      setAsking(null);
      if (action === 'approve') {
        const url = 'activationUrl' in result ? result.activationUrl : null;
        if (url) setLink(url);
        else showSuccess(`${o!.name} is approved. The owner can sign in to the portal now.`);
      }
    } catch (err) {
      showError(errorMessage(err, "We couldn't save that decision."));
    }
  }

  const rows: Array<[string, string]> = [
    ['Applicant', `${o.createdBy.firstName} ${o.createdBy.lastName}`],
    ['Applicant signs in with', o.createdBy.email ?? o.createdBy.phone ?? '—'],
    ['Contact phone', o.contactPhone],
    ['Contact email', o.contactEmail],
    ['City', o.city ?? '—'],
    ['Applied', new Date(o.createdAt).toLocaleString('en-GB')],
    ['Events', String(o._count.events)],
  ];

  return (
    <>
      <Link
        href="/admin/organizers"
        className="mb-4 inline-flex items-center gap-1 text-sm text-foreground-secondary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden /> Organizers
      </Link>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-bold">{o.name}</h1>
        <StatusBadge status={o.status} />
        {o.isTrusted && <Badge variant="info">Trusted</Badge>}
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <Card>
          <CardContent className="flex flex-col gap-4 pt-6">
            {o.description && <p className="whitespace-pre-line text-sm">{o.description}</p>}
            <dl className="grid gap-2 text-sm sm:grid-cols-[12rem_1fr]">
              {rows.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-foreground-secondary">{k}</dt>
                  <dd className="break-words">{v}</dd>
                </div>
              ))}
            </dl>
            {o.reviewNote && (
              <p className="text-sm text-foreground-secondary">Last note: {o.reviewNote}</p>
            )}
          </CardContent>
        </Card>
        {canDecide && (
          <aside className="flex flex-col gap-2">
            {(o.status === 'PENDING' || o.status === 'SUSPENDED') && (
              <Button onClick={() => run('approve')} loading={busy}>
                {o.status === 'SUSPENDED' ? 'Reinstate' : 'Approve'}
              </Button>
            )}
            {o.status === 'PENDING' && (
              <Button variant="secondary" onClick={() => setAsking('reject')}>
                Reject
              </Button>
            )}
            {o.status === 'APPROVED' && (
              <>
                <Button variant="secondary" onClick={() => run('trust')} loading={busy}>
                  {o.isTrusted ? 'Stop trusting' : 'Trust (publish without review)'}
                </Button>
                <Button variant="ghost" className="text-error" onClick={() => setAsking('suspend')}>
                  Suspend
                </Button>
              </>
            )}
          </aside>
        )}
      </div>
      <ReasonDialog
        open={asking !== null}
        title={asking === 'suspend' ? `Suspend ${o.name}?` : `Reject ${o.name}?`}
        description={
          asking === 'suspend'
            ? 'Their team loses access at once and their events leave the public site.'
            : 'The applicant sees this reason and can apply again.'
        }
        confirmLabel={asking === 'suspend' ? 'Suspend' : 'Reject'}
        busy={busy}
        onConfirm={(note) => asking && run(asking, note)}
        onClose={() => setAsking(null)}
      />
      <ActivationLinkDialog url={link} name={o.createdBy.firstName} onClose={() => setLink(null)} />
    </>
  );
}
