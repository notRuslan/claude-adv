import { Injectable, NotFoundException } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { UserProfile } from '../../types/user-profile';
import { UpdateUserNameCommand } from '../update-user-name.command';

const PRISMA_RECORD_NOT_FOUND_CODE = 'P2025';

@Injectable()
@CommandHandler(UpdateUserNameCommand)
export class UpdateUserNameHandler implements ICommandHandler<UpdateUserNameCommand> {
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: UpdateUserNameCommand): Promise<UserProfile> {
    try {
      const user = await this.prisma.user.update({
        where: { id: command.userId },
        data: { name: command.name },
      });
      return { name: user.name, email: user.email, avatarUrl: user.avatarUrl };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === PRISMA_RECORD_NOT_FOUND_CODE
      ) {
        throw new NotFoundException('User not found');
      }
      throw error;
    }
  }
}
