import { PrismaService } from '../../../prisma/prisma.service';
import { FindUserByEmailQuery } from '../find-user-by-email.query';
import { FindUserByEmailHandler } from './find-user-by-email.handler';

describe('FindUserByEmailHandler', () => {
  let handler: FindUserByEmailHandler;
  let prisma: { user: { findUnique: jest.Mock } };

  beforeEach(() => {
    prisma = { user: { findUnique: jest.fn() } };
    handler = new FindUserByEmailHandler(prisma as unknown as PrismaService);
  });

  it('returns the public fields of a matching user', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'test@example.com',
      passwordHash: 'hashed-password',
    });

    const result = await handler.execute(
      new FindUserByEmailQuery('test@example.com'),
    );

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'test@example.com' },
    });
    expect(result).toEqual({ id: 'user-1', email: 'test@example.com' });
  });

  it('returns null when no user matches the email', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    const result = await handler.execute(
      new FindUserByEmailQuery('nobody@example.com'),
    );

    expect(result).toBeNull();
  });
});
