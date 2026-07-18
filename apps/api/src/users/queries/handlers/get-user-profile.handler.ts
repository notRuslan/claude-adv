import { Injectable, NotFoundException } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { PrismaService } from '../../../prisma/prisma.service';
import { UserProfile } from '../../types/user-profile';
import { GetUserProfileQuery } from '../get-user-profile.query';

@Injectable()
@QueryHandler(GetUserProfileQuery)
export class GetUserProfileHandler implements IQueryHandler<GetUserProfileQuery> {
  constructor(private readonly prisma: PrismaService) {}

  async execute(query: GetUserProfileQuery): Promise<UserProfile> {
    const user = await this.prisma.user.findUnique({
      where: { id: query.userId },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return { name: user.name, email: user.email, avatarUrl: user.avatarUrl };
  }
}
