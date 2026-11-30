import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Anyone may call this handler, signed in or not. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
