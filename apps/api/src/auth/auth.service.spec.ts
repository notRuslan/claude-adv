import { UnauthorizedException } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { CreateUserCommand } from '../users/commands/create-user.command';
import { ValidateUserCredentialsQuery } from '../users/queries/validate-user-credentials.query';

describe('AuthService', () => {
  let service: AuthService;
  let commandBus: { execute: jest.Mock };
  let queryBus: { execute: jest.Mock };
  let jwtService: JwtService;

  beforeEach(() => {
    commandBus = { execute: jest.fn() };
    queryBus = { execute: jest.fn() };
    jwtService = new JwtService({ secret: 'test-secret' });
    service = new AuthService(
      jwtService,
      commandBus as unknown as CommandBus,
      queryBus as unknown as QueryBus,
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

  describe('login', () => {
    it('dispatches a ValidateUserCredentialsQuery and returns a JWT on success', async () => {
      queryBus.execute.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
      });

      const result = await service.login({
        email: 'test@example.com',
        password: 'password123',
      });

      expect(queryBus.execute).toHaveBeenCalledWith(
        new ValidateUserCredentialsQuery('test@example.com', 'password123'),
      );
      const payload = jwtService.decode<{ sub: string; email: string }>(
        result.accessToken,
      );
      expect(payload).toEqual(
        expect.objectContaining({ sub: 'user-1', email: 'test@example.com' }),
      );
    });

    it('throws UnauthorizedException when credentials are invalid', async () => {
      queryBus.execute.mockResolvedValue(null);

      await expect(
        service.login({ email: 'test@example.com', password: 'wrong' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });
});
