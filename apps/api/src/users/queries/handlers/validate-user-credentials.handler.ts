import { Injectable } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../../prisma/prisma.service';
import { PublicUser } from '../../types/public-user';
import { ValidateUserCredentialsQuery } from '../validate-user-credentials.query';

@Injectable()
@QueryHandler(ValidateUserCredentialsQuery)
export class ValidateUserCredentialsHandler implements IQueryHandler<ValidateUserCredentialsQuery> {
  constructor(private readonly prisma: PrismaService) {}

  async execute(
    query: ValidateUserCredentialsQuery,
  ): Promise<PublicUser | null> {
    const user = await this.prisma.user.findUnique({
      where: { email: query.email },
    });
    if (!user) {
      return null;
    }

    const passwordMatches = await bcrypt.compare(
      query.password,
      user.passwordHash,
    );
    return passwordMatches ? { id: user.id, email: user.email } : null;
  }
}
