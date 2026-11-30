import { toast } from 'sonner';

export function showSuccess(message: string, title?: string) {
  toast.success(title ?? message, title ? { description: message } : undefined);
}

/** Errors stay up longer, so there is time to read them (and quote a reference number). */
export function showError(message: string, title?: string) {
  toast.error(title ?? message, { description: title ? message : undefined, duration: 8000 });
}
