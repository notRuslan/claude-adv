import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../../prisma/prisma.service';
import { ChangePasswordCommand } from '../change-password.command';
import { ChangePasswordHandler } from './change-password.handler';

jest.mock('bcrypt');

describe('ChangePasswordHandler', () => {
  let handler: ChangePasswordHandler;
  let prisma: { user: { findUnique: jest.Mock; update: jest.Mock } };

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
    };
    handler = new ChangePasswordHandler(prisma as unknown as PrismaService);
    (bcrypt.compare as jest.Mock).mockReset();
    (bcrypt.hash as jest.Mock).mockReset();
  });

  it('hashes and persists the new password when the current password is correct', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      passwordHash: 'old-hashed-password',
    });
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);
    (bcrypt.hash as jest.Mock).mockResolvedValue('new-hashed-password');

    await handler.execute(
      new ChangePasswordCommand('user-1', 'old-password', 'new-password123'),
    );

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'user-1' },
    });
    expect(bcrypt.compare).toHaveBeenCalledWith(
      'old-password',
      'old-hashed-password',
    );
    expect(bcrypt.hash).toHaveBeenCalledWith('new-password123', 10);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { passwordHash: 'new-hashed-password' },
    });
  });

  it('throws UnauthorizedException when the current password is incorrect', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      passwordHash: 'old-hashed-password',
    });
    (bcrypt.compare as jest.Mock).mockResolvedValue(false);

    await expect(
      handler.execute(
        new ChangePasswordCommand(
          'user-1',
          'wrong-password',
          'new-password123',
        ),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when no user matches the id', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      handler.execute(
        new ChangePasswordCommand(
          'missing-user',
          'old-password',
          'new-password123',
        ),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(bcrypt.compare).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});
