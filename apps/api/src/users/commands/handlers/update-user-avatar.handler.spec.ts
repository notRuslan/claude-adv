import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { UpdateUserAvatarCommand } from '../update-user-avatar.command';
import { UpdateUserAvatarHandler } from './update-user-avatar.handler';

describe('UpdateUserAvatarHandler', () => {
  let handler: UpdateUserAvatarHandler;
  let prisma: { user: { update: jest.Mock } };

  beforeEach(() => {
    prisma = { user: { update: jest.fn() } };
    handler = new UpdateUserAvatarHandler(prisma as unknown as PrismaService);
  });

  it('updates the avatarUrl and returns the profile fields', async () => {
    prisma.user.update.mockResolvedValue({
      id: 'user-1',
      email: 'test@example.com',
      passwordHash: 'hashed-password',
      name: 'Test User',
      avatarUrl: '/uploads/avatars/new-avatar.png',
    });

    const result = await handler.execute(
      new UpdateUserAvatarCommand('user-1', '/uploads/avatars/new-avatar.png'),
    );

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { avatarUrl: '/uploads/avatars/new-avatar.png' },
    });
    expect(result).toEqual({
      name: 'Test User',
      email: 'test@example.com',
      avatarUrl: '/uploads/avatars/new-avatar.png',
    });
  });

  it('throws NotFoundException when no user matches the id', async () => {
    prisma.user.update.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Record not found', {
        code: 'P2025',
        clientVersion: '0.0.0',
      }),
    );

    await expect(
      handler.execute(
        new UpdateUserAvatarCommand('missing-user', '/uploads/avatars/x.png'),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
