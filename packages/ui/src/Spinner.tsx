import { cn } from './cn';

const SIZES = { sm: 'h-4 w-4 border-2', md: 'h-6 w-6 border-2', lg: 'h-10 w-10 border-[3px]' };

export interface SpinnerProps {
  size?: keyof typeof SIZES;
  className?: string;
  /** Read by screen readers. Omit when a visible label already says what is loading. */
  label?: string;
}

export function Spinner({ size = 'md', className, label }: SpinnerProps) {
  return (
    <span
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn(
        'inline-block animate-spin rounded-full border-current border-r-transparent motion-reduce:animate-none',
        SIZES[size],
        className,
      )}
    />
  );
}
