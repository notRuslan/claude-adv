import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { GetUserProfileQuery } from '../get-user-profile.query';
import { GetUserProfileHandler } from './get-user-profile.handler';

describe('GetUserProfileHandler', () => {
  let handler: GetUserProfileHandler;
  let prisma: { user: { findUnique: jest.Mock } };

  beforeEach(() => {
    prisma = { user: { findUnique: jest.fn() } };
    handler = new GetUserProfileHandler(prisma as unknown as PrismaService);
  });

  it('returns the profile fields of a matching user', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'test@example.com',
      passwordHash: 'hashed-password',
      name: 'Test User',
      avatarUrl: 'https://example.com/avatar.png',
    });

    const result = await handler.execute(new GetUserProfileQuery('user-1'));

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'user-1' },
    });
    expect(result).toEqual({
      name: 'Test User',
      email: 'test@example.com',
      avatarUrl: 'https://example.com/avatar.png',
    });
  });

  it('returns null avatarUrl when the user has none set', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'test@example.com',
      passwordHash: 'hashed-password',
      name: 'Test User',
      avatarUrl: null,
    });

    const result = await handler.execute(new GetUserProfileQuery('user-1'));

    expect(result.avatarUrl).toBeNull();
  });

  it('throws NotFoundException when no user matches the id', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      handler.execute(new GetUserProfileQuery('missing-user')),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
