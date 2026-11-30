// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@latike/types';
import { setCredentials } from '@latike/utils/client';
import { canOpenOrganizerItem, ORGANIZER_NAV } from '@/lib/navigation';
import { makeStore } from '@/store';
import { DashboardLayout } from './DashboardLayout';

const nav = vi.hoisted(() => ({ pathname: '/organizer', replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
}));

const doorStaff: AuthUser = {
  id: 'u1',
  email: 'door@test.latike',
  phone: null,
  firstName: 'Musu',
  lastName: 'Kollie',
  role: 'ORGANIZER_STAFF',
  organizerId: 'org-1',
  memberships: [
    {
      role: 'ORGANIZER_STAFF',
      organizerId: 'org-1',
      organizerName: null,
      modules: ['CHECK_IN'],
      title: 'Door staff',
    },
  ],
};

function renderAt(pathname: string, user: AuthUser) {
  nav.pathname = pathname;
  const store = makeStore();
  store.dispatch(setCredentials(user));
  render(
    <Provider store={store}>
      <DashboardLayout
        area="/organizer"
        items={ORGANIZER_NAV}
        canOpen={(item) => canOpenOrganizerItem(item, user.memberships, user.organizerId)}
      >
        <p>page content</p>
      </DashboardLayout>
    </Provider>,
  );
}

afterEach(cleanup);

describe('DashboardLayout', () => {
  it('shows door staff only the pages their role includes, with their title', () => {
    renderAt('/organizer/check-in', doorStaff);
    const links = screen.getAllByRole('link').map((a) => a.textContent);
    expect(links).toEqual(expect.arrayContaining(['Overview', 'Events', 'Check-in']));
    expect(links).not.toContain('Tickets');
    expect(links).not.toContain('Team');
    expect(screen.getByRole('link', { name: 'Check-in' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(screen.getByText('Door staff')).toBeTruthy();
    expect(screen.getByText('page content')).toBeTruthy();
  });

  it('refuses a page outside their role even when opened by its address', () => {
    renderAt('/organizer/tickets/new', doorStaff);
    expect(screen.getByText("You don't have access to this page")).toBeTruthy();
    expect(screen.queryByText('page content')).toBeNull();
  });

  it('sends an admin session to the admin dashboard', () => {
    renderAt('/organizer', {
      ...doorStaff,
      role: 'PLATFORM_ADMIN',
      organizerId: null,
      memberships: [],
    });
    expect(nav.replace).toHaveBeenCalledWith('/admin');
    expect(screen.queryByText('page content')).toBeNull();
  });
});
