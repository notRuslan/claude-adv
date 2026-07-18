import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { UpdateUserNameCommand } from '../update-user-name.command';
import { UpdateUserNameHandler } from './update-user-name.handler';

describe('UpdateUserNameHandler', () => {
  let handler: UpdateUserNameHandler;
  let prisma: { user: { update: jest.Mock } };

  beforeEach(() => {
    prisma = { user: { update: jest.fn() } };
    handler = new UpdateUserNameHandler(prisma as unknown as PrismaService);
  });

  it('updates the name and returns the profile fields', async () => {
    prisma.user.update.mockResolvedValue({
      id: 'user-1',
      email: 'test@example.com',
      passwordHash: 'hashed-password',
      name: 'New Name',
      avatarUrl: null,
    });

    const result = await handler.execute(
      new UpdateUserNameCommand('user-1', 'New Name'),
    );

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { name: 'New Name' },
    });
    expect(result).toEqual({
      name: 'New Name',
      email: 'test@example.com',
      avatarUrl: null,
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
      handler.execute(new UpdateUserNameCommand('missing-user', 'New Name')),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
