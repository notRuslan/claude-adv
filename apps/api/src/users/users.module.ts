import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { AuthModule } from '../auth/auth.module';
import { CreateUserHandler } from './commands/handlers/create-user.handler';
import { FindUserByEmailHandler } from './queries/handlers/find-user-by-email.handler';
import { GetUserProfileHandler } from './queries/handlers/get-user-profile.handler';
import { ValidateUserCredentialsHandler } from './queries/handlers/validate-user-credentials.handler';
import { UsersController } from './users.controller';

@Module({
  imports: [CqrsModule, AuthModule],
  controllers: [UsersController],
  providers: [
    CreateUserHandler,
    FindUserByEmailHandler,
    GetUserProfileHandler,
    ValidateUserCredentialsHandler,
  ],
})
export class UsersModule {}
