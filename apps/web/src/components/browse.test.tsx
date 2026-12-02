// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { PublicEventCard } from '@latike/types';
import { FilterPills } from './Browse';
import { EventCard } from './EventCard';

afterEach(cleanup);

const event: PublicEventCard = {
  slug: 'tech-summit-x1y2',
  title: 'Liberia Tech & Startup Summit',
  summary: null,
  category: { slug: 'business', name: 'Business & conferences' },
  organizer: { slug: 'demo', name: 'Demo' },
  venueName: 'Monrovia City Hall',
  city: 'Monrovia',
  isOnline: false,
  nextSessionAt: '2026-12-11T09:00:00.000Z',
  currency: 'USD',
  minPriceMinor: 0,
  maxPriceMinor: 1000,
};

describe('FilterPills', () => {
  it('are plain links that keep working without JavaScript, with the active one marked', () => {
    render(<FilterPills basePath="/events" active="weekend" />);
    const hrefs = screen.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')]);
    expect(hrefs).toEqual([
      ['All', '/events'],
      ['Today', '/events?when=today'],
      ['Tomorrow', '/events?when=tomorrow'],
      ['This weekend', '/events?when=weekend'],
      ['Free', '/events?free=true'],
    ]);
    expect(screen.getByRole('link', { name: 'This weekend' }).getAttribute('aria-current')).toBe(
      'page',
    );
  });
});

describe('EventCard', () => {
  it('shows place, category, date and an honest price range', () => {
    render(<EventCard event={event} />);
    const card = screen.getByRole('link');
    expect(card.getAttribute('href')).toBe('/events/tech-summit-x1y2');
    expect(card.textContent).toContain('Monrovia');
    expect(card.textContent).toContain('Business & conferences');
    expect(card.textContent).toContain('DEC');
    expect(card.textContent).toContain('Free – US$10.00');
  });

  it('says Online instead of a city for online events', () => {
    render(<EventCard event={{ ...event, isOnline: true, city: null, venueName: null }} />);
    expect(screen.getByRole('link').textContent).toContain('Online');
  });
});
