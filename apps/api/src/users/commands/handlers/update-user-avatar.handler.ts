import { Injectable, NotFoundException } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { UserProfile } from '../../types/user-profile';
import { UpdateUserAvatarCommand } from '../update-user-avatar.command';

const PRISMA_RECORD_NOT_FOUND_CODE = 'P2025';

@Injectable()
@CommandHandler(UpdateUserAvatarCommand)
export class UpdateUserAvatarHandler implements ICommandHandler<UpdateUserAvatarCommand> {
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: UpdateUserAvatarCommand): Promise<UserProfile> {
    try {
      const user = await this.prisma.user.update({
        where: { id: command.userId },
        data: { avatarUrl: command.avatarUrl },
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
