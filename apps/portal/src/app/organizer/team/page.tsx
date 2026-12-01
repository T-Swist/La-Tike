'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  ORGANIZER_MODULE_LABELS,
  ORGANIZER_MODULE_PRESETS,
  OrganizerModule,
  teamInviteSchema,
  type TeamInviteInput,
} from '@latike/types';
import { Badge, Button, Dialog, Input, Spinner } from '@latike/ui';
import { errorMessage, fieldErrors } from '@latike/utils/client';
import { ActivationLinkDialog, PageHeader } from '@/components/common';
import type { TeamMember } from '@/lib/api-types';
import { showError, showSuccess } from '@/lib/notify';
import {
  useInviteMutation,
  useRemoveMemberMutation,
  useTeamQuery,
  useUpdateMemberMutation,
} from '@/store/catalogApi';
import { useAppSelector } from '@/store/hooks';

const ALL_MODULES = Object.values(OrganizerModule);

/** Checkboxes for the modules, with presets that tick a common set in one go. */
function ModulePicker({
  value,
  onChange,
}: {
  value: OrganizerModule[];
  onChange: (next: OrganizerModule[]) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-sm font-medium">What they can do</legend>
      <div className="flex flex-wrap gap-2">
        {ORGANIZER_MODULE_PRESETS.map((p) => (
          <Button
            key={p.id}
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => onChange([...p.modules])}
          >
            {p.label}
          </Button>
        ))}
      </div>
      {ALL_MODULES.map((m) => (
        <label key={m} className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={value.includes(m)}
            onChange={(e) =>
              onChange(e.target.checked ? [...value, m] : value.filter((x) => x !== m))
            }
          />
          {ORGANIZER_MODULE_LABELS[m]}
        </label>
      ))}
      <p className="text-sm text-foreground-muted">
        Everyone on the team can see your events, even with nothing ticked.
      </p>
    </fieldset>
  );
}

function InviteDialog({
  open,
  onClose,
  onLink,
}: {
  open: boolean;
  onClose: () => void;
  onLink: (url: string, name: string) => void;
}) {
  const [invite, { isLoading }] = useInviteMutation();
  const form = useForm<z.input<typeof teamInviteSchema>, unknown, TeamInviteInput>({
    resolver: zodResolver(teamInviteSchema),
    defaultValues: { modules: ['CHECK_IN'] },
  });
  const { errors } = form.formState;
  const modules = form.watch('modules') as OrganizerModule[];

  async function submit(values: TeamInviteInput) {
    try {
      const result = await invite(values).unwrap();
      form.reset({ modules: ['CHECK_IN'] });
      onClose();
      if (result.activationUrl) onLink(result.activationUrl, values.firstName);
      else showSuccess(`${values.firstName} already has a La-Tike password and can sign in now.`);
    } catch (error) {
      const fields = fieldErrors(error);
      for (const [field, message] of Object.entries(fields))
        form.setError(field as keyof TeamInviteInput, { message });
      if (!Object.keys(fields).length)
        showError(errorMessage(error, "We couldn't add them to the team."));
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      variant="drawer"
      title="Invite a team member"
      description="You'll get a link to send them."
    >
      <form onSubmit={form.handleSubmit(submit)} className="flex flex-col gap-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="First name"
            error={errors.firstName?.message}
            {...form.register('firstName')}
          />
          <Input
            label="Last name"
            error={errors.lastName?.message}
            {...form.register('lastName')}
          />
        </div>
        <Input
          label="Email"
          type="email"
          hint="They sign in with this email."
          error={errors.email?.message}
          {...form.register('email')}
        />
        <Input
          label="Job title (optional)"
          placeholder="Door staff, Box office…"
          error={errors.title?.message}
          {...form.register('title')}
        />
        <ModulePicker value={modules} onChange={(next) => form.setValue('modules', next)} />
        <Button type="submit" loading={isLoading}>
          Invite
        </Button>
      </form>
    </Dialog>
  );
}

function EditAccessDialog({ member, onClose }: { member: TeamMember | null; onClose: () => void }) {
  const [update, { isLoading }] = useUpdateMemberMutation();
  const [modules, setModules] = useState<OrganizerModule[]>(member?.modules ?? []);
  if (!member) return null;
  return (
    <Dialog open onClose={onClose} variant="drawer" title={`${member.user.firstName}'s access`}>
      <div className="flex flex-col gap-4">
        <ModulePicker value={modules} onChange={setModules} />
        <Button
          loading={isLoading}
          onClick={async () => {
            try {
              await update({ membershipId: member.id, modules }).unwrap();
              showSuccess('Access updated. It applies on their next click.');
              onClose();
            } catch (error) {
              showError(errorMessage(error, "We couldn't update their access."));
            }
          }}
        >
          Save
        </Button>
      </div>
    </Dialog>
  );
}

export default function TeamPage() {
  const { data: team, isLoading, error } = useTeamQuery();
  const [removeMember] = useRemoveMemberMutation();
  const me = useAppSelector((s) => s.auth.user?.id);
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [link, setLink] = useState<{ url: string; name: string } | null>(null);

  async function remove(member: TeamMember) {
    if (
      !window.confirm(
        `Remove ${member.user.firstName} from the team? They lose access on their next click.`,
      )
    )
      return;
    try {
      await removeMember(member.id).unwrap();
    } catch (error) {
      showError(errorMessage(error, "We couldn't remove them."));
    }
  }

  return (
    <>
      <PageHeader
        title="Team"
        description="Who helps run your events, and what each person can do."
        action={
          <Button onClick={() => setInviting(true)}>
            <UserPlus className="h-4 w-4" aria-hidden /> Invite
          </Button>
        }
      />
      {isLoading ? (
        <Spinner label="Loading the team" />
      ) : error ? (
        <p role="alert" className="text-error">
          {errorMessage(error, "We couldn't load the team.")}
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border bg-card">
          {team?.map((m) => (
            <li
              key={m.id}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {m.user.firstName} {m.user.lastName}
                  {m.role === 'ORGANIZER_OWNER' && <Badge variant="primary">Owner</Badge>}
                  {!m.isActive && <Badge>Removed</Badge>}
                  {m.isActive && !m.user.activated && (
                    <Badge variant="warning">Hasn&apos;t set a password</Badge>
                  )}
                </p>
                <p className="truncate text-sm text-foreground-muted">
                  {m.title ? `${m.title} · ` : ''}
                  {m.role === 'ORGANIZER_OWNER'
                    ? 'Everything'
                    : m.modules.length
                      ? m.modules.map((x) => ORGANIZER_MODULE_LABELS[x]).join(', ')
                      : 'Can view events'}
                </p>
              </div>
              {m.role === 'ORGANIZER_STAFF' && m.isActive && m.user.id !== me && (
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setEditing(m)}>
                    Change access
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => remove(m)}>
                    Remove
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <InviteDialog
        open={inviting}
        onClose={() => setInviting(false)}
        onLink={(url, name) => setLink({ url, name })}
      />
      {editing && (
        <EditAccessDialog key={editing.id} member={editing} onClose={() => setEditing(null)} />
      )}
      <ActivationLinkDialog
        url={link?.url ?? null}
        name={link?.name ?? ''}
        onClose={() => setLink(null)}
      />
    </>
  );
}
