import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateMeetingDto } from './dto/create-meeting.dto';

interface UploadedFileMetadata {
  originalName: string;
  storedName: string;
  size: number;
  mimeType: string;
}

const meetingInclude = {
  participants: { select: { id: true, email: true } },
} as const;

@Injectable()
export class MeetingsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(organizerId: string, dto: CreateMeetingDto) {
    const participants = await this.prisma.user.findMany({
      where: { email: { in: dto.participants } },
    });

    if (participants.length !== dto.participants.length) {
      const foundEmails = new Set(participants.map((user) => user.email));
      const missingEmails = dto.participants.filter(
        (email) => !foundEmails.has(email),
      );
      throw new BadRequestException(
        `Unknown participant email(s): ${missingEmails.join(', ')}`,
      );
    }

    return this.prisma.meeting.create({
      data: {
        title: dto.title,
        date: new Date(dto.date),
        organizer: { connect: { id: organizerId } },
        participants: {
          connect: participants.map((user) => ({ id: user.id })),
        },
      },
      include: meetingInclude,
    });
  }

  findAllForUser(userId: string) {
    return this.prisma.meeting.findMany({
      where: {
        OR: [
          { organizerId: userId },
          { participants: { some: { id: userId } } },
        ],
      },
      include: meetingInclude,
    });
  }

  async findOne(id: string, userId: string) {
    const meeting = await this.prisma.meeting.findUnique({
      where: { id },
      include: meetingInclude,
    });

    if (!meeting) {
      throw new NotFoundException('Meeting not found');
    }

    const isOrganizer = meeting.organizerId === userId;
    const isParticipant = meeting.participants.some(
      (participant) => participant.id === userId,
    );
    if (!isOrganizer && !isParticipant) {
      throw new ForbiddenException('You do not have access to this meeting');
    }

    return meeting;
  }

  async assertOrganizer(id: string, userId: string) {
    const meeting = await this.prisma.meeting.findUnique({ where: { id } });

    if (!meeting) {
      throw new NotFoundException('Meeting not found');
    }

    if (meeting.organizerId !== userId) {
      throw new ForbiddenException(
        'Only the organizer can upload files to this meeting',
      );
    }

    return meeting;
  }

  addFile(meetingId: string, uploadedById: string, file: UploadedFileMetadata) {
    return this.prisma.meetingFile.create({
      data: {
        meetingId,
        uploadedById,
        originalName: file.originalName,
        storedName: file.storedName,
        size: file.size,
        mimeType: file.mimeType,
      },
    });
  }

  async listFiles(meetingId: string, userId: string) {
    await this.findOne(meetingId, userId);

    return this.prisma.meetingFile.findMany({
      where: { meetingId },
      orderBy: { uploadedAt: 'asc' },
      select: {
        id: true,
        originalName: true,
        size: true,
        mimeType: true,
        uploadedAt: true,
        meetingId: true,
      },
    });
  }

  async getFileForDownload(meetingId: string, fileId: string, userId: string) {
    await this.findOne(meetingId, userId);

    const file = await this.prisma.meetingFile.findUnique({
      where: { id: fileId },
    });

    if (!file || file.meetingId !== meetingId) {
      throw new NotFoundException('File not found');
    }

    return file;
  }
}
