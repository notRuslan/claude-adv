import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { randomUUID } from 'crypto';
import { extname, join } from 'path';
import { createReadStream, mkdirSync, promises as fsPromises } from 'fs';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/guards/jwt-auth.guard';
import { MeetingsService } from './meetings.service';
import { CreateMeetingDto } from './dto/create-meeting.dto';
import { parseMaxFileSizeBytes } from './parse-max-file-size-bytes';
import { buildContentDisposition } from './content-disposition';

const ALLOWED_FILE_EXTENSIONS = [
  '.mp4',
  '.mov',
  '.webm',
  '.mp3',
  '.m4a',
  '.wav',
  '.pdf',
  '.docx',
  '.xlsx',
  '.pptx',
  '.txt',
];

const MAX_FILE_SIZE_BYTES = parseMaxFileSizeBytes(
  process.env.MAX_FILE_SIZE_BYTES,
);

@UseGuards(JwtAuthGuard)
@Controller('meetings')
export class MeetingsController {
  constructor(private readonly meetingsService: MeetingsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateMeetingDto,
  ) {
    return this.meetingsService.create(user.userId, dto);
  }

  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.meetingsService.findAllForUser(user.userId);
  }

  @Get(':id')
  findOne(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.meetingsService.findOne(id, user.userId);
  }

  @Post(':id/files')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, callback) => {
          const uploadsDir = process.env.UPLOADS_DIR as string;
          mkdirSync(uploadsDir, { recursive: true });
          callback(null, uploadsDir);
        },
        filename: (_req, file, callback) => {
          callback(null, `${randomUUID()}${extname(file.originalname)}`);
        },
      }),
      limits: { fileSize: MAX_FILE_SIZE_BYTES },
      fileFilter: (_req, file, callback) => {
        const extension = extname(file.originalname).toLowerCase();
        if (!ALLOWED_FILE_EXTENSIONS.includes(extension)) {
          callback(
            new BadRequestException(
              `Unsupported file type "${extension}". Allowed types: ${ALLOWED_FILE_EXTENSIONS.join(', ')}`,
            ),
            false,
          );
          return;
        }
        callback(null, true);
      },
    }),
  )
  async uploadFile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('file is required');
    }

    try {
      await this.meetingsService.assertOrganizer(id, user.userId);
    } catch (error) {
      await fsPromises.unlink(file.path).catch(() => undefined);
      throw error;
    }

    return this.meetingsService.addFile(id, user.userId, {
      originalName: file.originalname,
      storedName: file.filename,
      size: file.size,
      mimeType: file.mimetype,
    });
  }

  @Get(':id/files')
  listFiles(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.meetingsService.listFiles(id, user.userId);
  }

  @Get(':id/files/:fileId')
  async downloadFile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('fileId') fileId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.meetingsService.getFileForDownload(
      id,
      fileId,
      user.userId,
    );

    const uploadsDir = process.env.UPLOADS_DIR as string;
    res.set({
      'Content-Type': file.mimeType,
      'Content-Disposition': buildContentDisposition(file.originalName),
    });

    return new StreamableFile(
      createReadStream(join(uploadsDir, file.storedName)),
    );
  }
}
