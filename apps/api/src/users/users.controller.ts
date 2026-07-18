import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { FileInterceptor } from '@nestjs/platform-express';
import { promises as fsPromises } from 'fs';
import { join } from 'path';
import { createDiskUploadOptions } from '../common/file-upload';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../auth/guards/jwt-auth.guard';
import { parseMaxFileSizeBytes } from '../meetings/parse-max-file-size-bytes';
import { ChangePasswordCommand } from './commands/change-password.command';
import { UpdateUserAvatarCommand } from './commands/update-user-avatar.command';
import { UpdateUserNameCommand } from './commands/update-user-name.command';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateUserNameDto } from './dto/update-user-name.dto';
import { GetUserProfileQuery } from './queries/get-user-profile.query';
import { UserProfile } from './types/user-profile';

const ALLOWED_AVATAR_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];

const MAX_FILE_SIZE_BYTES = parseMaxFileSizeBytes(
  process.env.MAX_FILE_SIZE_BYTES,
);

interface AvatarUploadResponse {
  filename: string;
  originalName: string;
  size: number;
  mimeType: string;
  avatarUrl: string;
}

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

  @Post('me/avatar')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor(
      'avatar',
      createDiskUploadOptions({
        destinationDir: () =>
          join(process.env.UPLOADS_DIR as string, 'avatars'),
        allowedExtensions: ALLOWED_AVATAR_EXTENSIONS,
        maxFileSizeBytes: MAX_FILE_SIZE_BYTES,
      }),
    ),
  )
  async uploadAvatar(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<AvatarUploadResponse> {
    if (!file) {
      throw new BadRequestException('avatar file is required');
    }

    const avatarUrl = `/uploads/avatars/${file.filename}`;
    let profile: UserProfile;
    try {
      profile = await this.commandBus.execute(
        new UpdateUserAvatarCommand(user.userId, avatarUrl),
      );
    } catch (error) {
      await fsPromises.unlink(file.path).catch(() => undefined);
      throw error;
    }

    return {
      filename: file.filename,
      originalName: file.originalname,
      size: file.size,
      mimeType: file.mimetype,
      avatarUrl: profile.avatarUrl as string,
    };
  }
}
