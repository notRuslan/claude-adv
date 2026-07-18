import { ConflictException, Injectable } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../../prisma/prisma.service';
import { PublicUser } from '../../types/public-user';
import { CreateUserCommand } from '../create-user.command';

const BCRYPT_SALT_ROUNDS = 10;

@Injectable()
@CommandHandler(CreateUserCommand)
export class CreateUserHandler implements ICommandHandler<CreateUserCommand> {
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: CreateUserCommand): Promise<PublicUser> {
    const existing = await this.prisma.user.findUnique({
      where: { email: command.email },
    });
    if (existing) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(
      command.password,
      BCRYPT_SALT_ROUNDS,
    );
    const user = await this.prisma.user.create({
      data: {
        email: command.email,
        passwordHash,
        name: command.email.split('@')[0],
      },
    });

    return { id: user.id, email: user.email };
  }
}
