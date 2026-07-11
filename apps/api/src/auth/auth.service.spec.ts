import { CommandBus } from '@nestjs/cqrs';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { CreateUserCommand } from '../users/commands/create-user.command';
import { PrismaService } from '../prisma/prisma.service';

describe('AuthService', () => {
  let service: AuthService;
  let commandBus: { execute: jest.Mock };
  let prisma: { user: { findUnique: jest.Mock } };
  let jwtService: JwtService;

  beforeEach(() => {
    commandBus = { execute: jest.fn() };
    prisma = { user: { findUnique: jest.fn() } };
    jwtService = new JwtService({ secret: 'test-secret' });
    service = new AuthService(
      prisma as unknown as PrismaService,
      jwtService,
      commandBus as unknown as CommandBus,
    );
  });

  describe('register', () => {
    it('dispatches a CreateUserCommand and returns a JWT for the created user', async () => {
      commandBus.execute.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
      });

      const result = await service.register({
        email: 'test@example.com',
        password: 'password123',
      });

      expect(commandBus.execute).toHaveBeenCalledWith(
        new CreateUserCommand('test@example.com', 'password123'),
      );
      const payload = jwtService.decode<{ sub: string; email: string }>(
        result.accessToken,
      );
      expect(payload).toEqual(
        expect.objectContaining({ sub: 'user-1', email: 'test@example.com' }),
      );
    });
  });
});
