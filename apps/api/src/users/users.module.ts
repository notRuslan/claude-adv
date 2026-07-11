import { Module } from '@nestjs/common';
import { CreateUserHandler } from './commands/handlers/create-user.handler';
import { FindUserByEmailHandler } from './queries/handlers/find-user-by-email.handler';
import { ValidateUserCredentialsHandler } from './queries/handlers/validate-user-credentials.handler';

@Module({
  providers: [
    CreateUserHandler,
    FindUserByEmailHandler,
    ValidateUserCredentialsHandler,
  ],
})
export class UsersModule {}
