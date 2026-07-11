import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../../prisma/prisma.service';
import { ValidateUserCredentialsQuery } from '../validate-user-credentials.query';
import { ValidateUserCredentialsHandler } from './validate-user-credentials.handler';

jest.mock('bcrypt');

describe('ValidateUserCredentialsHandler', () => {
  let handler: ValidateUserCredentialsHandler;
  let prisma: { user: { findUnique: jest.Mock } };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = { user: { findUnique: jest.fn() } };
    handler = new ValidateUserCredentialsHandler(
      prisma as unknown as PrismaService,
    );
  });

  it('returns the public fields when the password matches', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'test@example.com',
      passwordHash: 'hashed-password',
    });
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);

    const result = await handler.execute(
      new ValidateUserCredentialsQuery('test@example.com', 'password123'),
    );

    expect(bcrypt.compare).toHaveBeenCalledWith(
      'password123',
      'hashed-password',
    );
    expect(result).toEqual({ id: 'user-1', email: 'test@example.com' });
  });

  it('returns null when the password does not match', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'test@example.com',
      passwordHash: 'hashed-password',
    });
    (bcrypt.compare as jest.Mock).mockResolvedValue(false);

    const result = await handler.execute(
      new ValidateUserCredentialsQuery('test@example.com', 'wrong-password'),
    );

    expect(result).toBeNull();
  });

  it('returns null and skips the password check when no user matches', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    const result = await handler.execute(
      new ValidateUserCredentialsQuery('nobody@example.com', 'password123'),
    );

    expect(bcrypt.compare).not.toHaveBeenCalled();
    expect(result).toBeNull();
  });
});
