import { Module } from '@nestjs/common';
import { CreateUserHandler } from './commands/handlers/create-user.handler';

@Module({
  providers: [CreateUserHandler],
})
export class UsersModule {}
