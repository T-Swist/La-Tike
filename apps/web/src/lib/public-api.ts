import 'server-only';
import type {
  ApiSuccessResponse,
  CategoryOption,
  PaginatedResponse,
  PublicEventCard,
  PublicEventDetail,
  PublicOrganizer,
} from '@latike/types';

/**
 * Server-side reads of the public API, for server-rendered pages: phones get
 * finished HTML instead of an empty page that loads data afterwards. Results
 * are cached for a minute, so a busy page doesn't hit the API on every view.
 */

const REVALIDATE_SECONDS = 60;

export class NotFoundError extends Error {}

async function get<T>(path: string): Promise<T> {
  const base = process.env.INTERNAL_API_URL;
  if (!base) throw new Error('INTERNAL_API_URL is not set');
  const res = await fetch(`${base}/api/v1/public/${path}`, {
    headers: { 'x-app-context': 'web' },
    next: { revalidate: REVALIDATE_SECONDS },
  });
  if (res.status === 404) throw new NotFoundError(path);
  if (!res.ok) throw new Error(`Public API ${path} answered ${res.status}`);
  return ((await res.json()) as ApiSuccessResponse<T>).data;
}

export interface EventFilters {
  q?: string;
  category?: string;
  city?: string;
  from?: string;
  to?: string;
  free?: boolean;
  page?: number;
  limit?: number;
}

export function listEvents(
  filters: EventFilters = {},
): Promise<PaginatedResponse<PublicEventCard>> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '' && value !== false) params.set(key, String(value));
  }
  return get(`events?${params.toString()}`);
}

export const getEvent = (slug: string) =>
  get<PublicEventDetail>(`events/${encodeURIComponent(slug)}`);
export const getOrganizer = (slug: string) =>
  get<PublicOrganizer>(`organizers/${encodeURIComponent(slug)}`);
export const listCategories = () => get<CategoryOption[]>('categories');
