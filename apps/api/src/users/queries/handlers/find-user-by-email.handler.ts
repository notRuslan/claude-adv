import { Injectable } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { PrismaService } from '../../../prisma/prisma.service';
import { PublicUser } from '../../types/public-user';
import { FindUserByEmailQuery } from '../find-user-by-email.query';

@Injectable()
@QueryHandler(FindUserByEmailQuery)
export class FindUserByEmailHandler implements IQueryHandler<FindUserByEmailQuery> {
  constructor(private readonly prisma: PrismaService) {}

  async execute(query: FindUserByEmailQuery): Promise<PublicUser | null> {
    const user = await this.prisma.user.findUnique({
      where: { email: query.email },
    });
    return user ? { id: user.id, email: user.email } : null;
  }
}
