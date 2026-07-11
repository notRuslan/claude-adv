import { Injectable, UnauthorizedException } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { JwtService } from '@nestjs/jwt';
import { CreateUserCommand } from '../users/commands/create-user.command';
import { ValidateUserCredentialsQuery } from '../users/queries/validate-user-credentials.query';
import { PublicUser } from '../users/types/public-user';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  async register(dto: RegisterDto): Promise<{ accessToken: string }> {
    const user = await this.commandBus.execute<CreateUserCommand, PublicUser>(
      new CreateUserCommand(dto.email, dto.password),
    );
    return { accessToken: this.issueToken(user.id, user.email) };
  }

  async login(dto: LoginDto): Promise<{ accessToken: string }> {
    const user = await this.queryBus.execute<
      ValidateUserCredentialsQuery,
      PublicUser | null
    >(new ValidateUserCredentialsQuery(dto.email, dto.password));

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return { accessToken: this.issueToken(user.id, user.email) };
  }

  private issueToken(userId: string, email: string): string {
    return this.jwtService.sign({ sub: userId, email });
  }
}
