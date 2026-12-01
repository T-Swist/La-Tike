// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AdminOrganizerPage from '@/app/admin/organizers/[id]/page';
import TeamPage from '@/app/organizer/team/page';
import { fakeApi, renderAs, userWith } from './render';

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'org-1' }),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/',
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const LINK = 'http://localhost:3002/activate?token=abc123';

const organizer = {
  id: 'org-1',
  slug: 'gbarnga-arts',
  name: 'Gbarnga Arts',
  description: 'Theatre and music',
  contactPhone: '+231770111222',
  contactEmail: 'arts@gbarnga.lr',
  city: 'Gbarnga',
  status: 'PENDING',
  isTrusted: false,
  reviewNote: null,
  reviewedAt: null,
  createdAt: '2026-11-30T10:00:00.000Z',
  createdBy: {
    id: 'u2',
    firstName: 'Musu',
    lastName: 'Kollie',
    email: null,
    phone: '+231770111222',
  },
  _count: { events: 0, memberships: 0 },
};

describe('activation links', () => {
  it('an admin approving a phone-only applicant gets the link to pass on', async () => {
    const calls = fakeApi({
      'GET /admin/organizers/org-1': organizer,
      'POST /admin/organizers/org-1/approve': {
        organizer: { ...organizer, status: 'APPROVED' },
        activationUrl: LINK,
      },
    });
    renderAs(
      userWith([
        {
          role: 'PLATFORM_ADMIN',
          organizerId: null,
          organizerName: null,
          modules: [],
          title: null,
        },
      ]),
      <AdminOrganizerPage />,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    expect(await screen.findByTestId('activation-url')).toHaveProperty('textContent', LINK);
    expect(screen.getByText('Share on WhatsApp').closest('a')?.getAttribute('href')).toContain(
      encodeURIComponent(LINK),
    );
    expect(calls.map((c) => c.key)).toContain('POST /admin/organizers/org-1/approve');
  });

  it('support staff see the application but no decision buttons', async () => {
    fakeApi({ 'GET /admin/organizers/org-1': organizer });
    renderAs(
      userWith([
        { role: 'SUPPORT', organizerId: null, organizerName: null, modules: [], title: null },
      ]),
      <AdminOrganizerPage />,
    );
    expect(await screen.findByText('Gbarnga Arts')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  });

  it('an owner inviting door staff sends the preset modules and gets the link', async () => {
    const calls = fakeApi({
      'GET /organizer/team': [],
      'POST /organizer/team': { userId: 'u3', activationUrl: LINK },
    });
    renderAs(
      userWith([
        {
          role: 'ORGANIZER_OWNER',
          organizerId: 'org-1',
          organizerName: 'Gbarnga Arts',
          modules: [],
          title: null,
        },
      ]),
      <TeamPage />,
    );

    fireEvent.click(await screen.findByRole('button', { name: /Invite/ }));
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Door' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Keeper' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'door@test.latike' } });
    fireEvent.click(screen.getByRole('button', { name: 'Box office' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Invite' }).at(-1)!);

    await waitFor(() => expect(screen.getByTestId('activation-url').textContent).toBe(LINK));
    const sent = calls.find((c) => c.key === 'POST /organizer/team')?.body as {
      modules: string[];
      email: string;
    };
    expect(sent).toMatchObject({ email: 'door@test.latike', modules: ['ORDERS', 'CHECK_IN'] });
  });
});
