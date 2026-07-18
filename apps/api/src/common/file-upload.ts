import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdirSync } from 'fs';
import { diskStorage } from 'multer';
import { extname } from 'path';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';

export function createDiskUploadOptions(options: {
  destinationDir: () => string;
  allowedExtensions: string[];
  maxFileSizeBytes: number;
}): MulterOptions {
  const { destinationDir, allowedExtensions, maxFileSizeBytes } = options;

  return {
    storage: diskStorage({
      destination: (_req, _file, callback) => {
        const dir = destinationDir();
        mkdirSync(dir, { recursive: true });
        callback(null, dir);
      },
      filename: (_req, file, callback) => {
        callback(null, `${randomUUID()}${extname(file.originalname)}`);
      },
    }),
    limits: { fileSize: maxFileSizeBytes },
    fileFilter: (_req, file, callback) => {
      const extension = extname(file.originalname).toLowerCase();
      if (!allowedExtensions.includes(extension)) {
        callback(
          new BadRequestException(
            `Unsupported file type "${extension}". Allowed types: ${allowedExtensions.join(', ')}`,
          ),
          false,
        );
        return;
      }
      callback(null, true);
    },
  };
}
