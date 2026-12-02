import {
  Briefcase,
  Church,
  GraduationCap,
  Music,
  Palette,
  PartyPopper,
  Ticket,
  Trophy,
  Users,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@latike/ui';

/**
 * Stands in for event photos until image uploads exist (their own later step):
 * a brand gradient and an icon per category. Pure CSS and an inline SVG, so it
 * costs almost nothing on a slow connection.
 */
const ART: Record<string, { icon: LucideIcon; gradient: string }> = {
  music: { icon: Music, gradient: 'from-navy via-[#3b1d4a] to-primary-dark' },
  'arts-culture': { icon: Palette, gradient: 'from-navy via-[#1d3b4a] to-primary' },
  business: { icon: Briefcase, gradient: 'from-navy to-[#1e3a5f]' },
  workshops: { icon: GraduationCap, gradient: 'from-navy via-[#14403a] to-[#1f6f5c]' },
  sports: { icon: Trophy, gradient: 'from-navy via-[#13502f] to-primary' },
  faith: { icon: Church, gradient: 'from-navy via-[#2a2a5a] to-[#5b4b8a]' },
  'food-drink': { icon: UtensilsCrossed, gradient: 'from-navy via-[#5a2a14] to-primary' },
  nightlife: { icon: PartyPopper, gradient: 'from-black via-navy to-[#7a1fa2]' },
  community: { icon: Users, gradient: 'from-navy via-[#1f4f6f] to-primary-light' },
};
const FALLBACK = { icon: Ticket, gradient: 'from-navy to-primary-dark' };

export function EventArt({
  category,
  className,
  iconClassName = 'h-12 w-12',
}: {
  category: string;
  className?: string;
  iconClassName?: string;
}) {
  const { icon: Icon, gradient } = ART[category] ?? FALLBACK;
  return (
    <div
      className={cn('flex items-center justify-center bg-gradient-to-br', gradient, className)}
      aria-hidden
    >
      <Icon className={cn('text-white/70', iconClassName)} strokeWidth={1.5} />
    </div>
  );
}
