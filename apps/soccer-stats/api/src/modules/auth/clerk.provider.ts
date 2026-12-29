import type { Provider } from '@nestjs/common';

import { getClerkApiUrl, getClerkSecretKey } from '../../app/environment';

import { ClerkService } from './clerk.service';

/** The shared ClerkService reads no environment, so this API passes it in. */
export const clerkProvider: Provider = {
  provide: ClerkService,
  useFactory: () =>
    new ClerkService({
      secretKey: getClerkSecretKey() ?? '',
      apiUrl: getClerkApiUrl(),
    }),
};
