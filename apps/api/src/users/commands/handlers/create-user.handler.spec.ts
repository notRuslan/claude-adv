import { ConflictException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateUserCommand } from '../create-user.command';
import { CreateUserHandler } from './create-user.handler';

jest.mock('bcrypt');

describe('CreateUserHandler', () => {
  let handler: CreateUserHandler;
  let prisma: { user: { findUnique: jest.Mock; create: jest.Mock } };

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
      },
    };
    handler = new CreateUserHandler(prisma as unknown as PrismaService);
    (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-password');
  });

  it('creates a user with a hashed password and returns public fields', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      id: 'user-1',
      email: 'test@example.com',
      passwordHash: 'hashed-password',
    });

    const result = await handler.execute(
      new CreateUserCommand('test@example.com', 'password123'),
    );

    expect(bcrypt.hash).toHaveBeenCalledWith('password123', 10);
    expect(prisma.user.create).toHaveBeenCalledWith({
      data: {
        email: 'test@example.com',
        passwordHash: 'hashed-password',
        name: 'test',
      },
    });
    expect(result).toEqual({ id: 'user-1', email: 'test@example.com' });
  });

  it('throws ConflictException when the email is already registered', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'existing-user' });

    await expect(
      handler.execute(new CreateUserCommand('test@example.com', 'password123')),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });
});
