import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../auth/guards/jwt-auth.guard';
import { ChangePasswordCommand } from './commands/change-password.command';
import { UpdateUserNameCommand } from './commands/update-user-name.command';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateUserNameDto } from './dto/update-user-name.dto';
import { GetUserProfileQuery } from './queries/get-user-profile.query';
import { UserProfile } from './types/user-profile';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(
    private readonly queryBus: QueryBus,
    private readonly commandBus: CommandBus,
  ) {}

  @Get('me')
  getMe(@CurrentUser() user: AuthenticatedUser): Promise<UserProfile> {
    return this.queryBus.execute(new GetUserProfileQuery(user.userId));
  }

  @Patch('me')
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateUserNameDto,
  ): Promise<UserProfile> {
    return this.commandBus.execute(
      new UpdateUserNameCommand(user.userId, dto.name),
    );
  }

  @Patch('me/password')
  @HttpCode(HttpStatus.NO_CONTENT)
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
  ): Promise<void> {
    return this.commandBus.execute(
      new ChangePasswordCommand(
        user.userId,
        dto.currentPassword,
        dto.newPassword,
      ),
    );
  }
}
