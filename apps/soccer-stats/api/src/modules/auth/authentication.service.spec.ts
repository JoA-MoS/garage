import {
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';

import { UsersService } from '../users/users.service';

import { AuthenticationService } from './authentication.service';
import { ClerkService } from './clerk.service';

describe('AuthenticationService', () => {
  const verifyToken = jest.fn();
  const getUser = jest.fn();
  const findOrCreateByClerkUser = jest.fn();
  const service = new AuthenticationService(
    { verifyToken, getUser } as unknown as ClerkService,
    { findOrCreateByClerkUser } as unknown as UsersService,
  );

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    verifyToken.mockResolvedValue({ sub: 'clerk-1' });
    getUser.mockResolvedValue({ id: 'clerk-1', emailAddresses: [] });
    findOrCreateByClerkUser.mockResolvedValue({ id: 'user-1' });
  });

  it('returns the user for a valid token', async () => {
    await expect(service.authenticate('Bearer good')).resolves.toMatchObject({
      user: { id: 'user-1', clerkId: 'clerk-1' },
      isImpersonating: false,
    });
    expect(verifyToken).toHaveBeenCalledWith('good');
  });

  it.each([[undefined], [''], ['Bearer '], [{}]])(
    'refuses %p',
    async (authorization) => {
      await expect(service.authenticate(authorization)).rejects.toThrow(
        UnauthorizedException,
      );
    },
  );

  it('refuses an invalid token', async () => {
    verifyToken.mockRejectedValue(new Error('expired'));

    await expect(service.authenticate('Bearer old')).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('does not report an outage as being signed out', async () => {
    getUser.mockRejectedValue(new Error('Clerk is down'));

    await expect(service.authenticate('Bearer good')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
