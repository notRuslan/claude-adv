import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { MeetingsService } from './meetings.service';
import { PrismaService } from '../prisma/prisma.service';

const ORGANIZER_ID = 'organizer-1';
const OTHER_USER_ID = 'other-user-1';
const PARTICIPANT_ID = 'participant-1';

describe('MeetingsService', () => {
  let service: MeetingsService;
  let prisma: {
    user: { findMany: jest.Mock };
    meeting: {
      create: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
    };
  };

  beforeEach(async () => {
    prisma = {
      user: { findMany: jest.fn() },
      meeting: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MeetingsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<MeetingsService>(MeetingsService);
  });

  describe('create', () => {
    it('creates a meeting with the caller as organizer and connects existing participants', async () => {
      prisma.user.findMany.mockResolvedValue([
        { id: PARTICIPANT_ID, email: 'participant@example.com' },
      ]);
      const createdMeeting = {
        id: 'meeting-1',
        title: 'Sprint planning',
        date: new Date('2026-08-01T10:00:00.000Z'),
        organizerId: ORGANIZER_ID,
        participants: [
          { id: PARTICIPANT_ID, email: 'participant@example.com' },
        ],
      };
      prisma.meeting.create.mockResolvedValue(createdMeeting);

      const result = await service.create(ORGANIZER_ID, {
        title: 'Sprint planning',
        date: '2026-08-01T10:00:00.000Z',
        participants: ['participant@example.com'],
      });

      const [[callArgs]] = prisma.meeting.create.mock.calls as [
        [{ data: Record<string, unknown> }],
      ];
      expect(callArgs.data).toEqual(
        expect.objectContaining({
          title: 'Sprint planning',
          organizer: { connect: { id: ORGANIZER_ID } },
          participants: { connect: [{ id: PARTICIPANT_ID }] },
        }),
      );
      expect(result).toEqual(createdMeeting);
    });

    it('rejects when a participant email does not belong to a registered user', async () => {
      prisma.user.findMany.mockResolvedValue([]);

      await expect(
        service.create(ORGANIZER_ID, {
          title: 'Sprint planning',
          date: '2026-08-01T10:00:00.000Z',
          participants: ['ghost@example.com'],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.meeting.create).not.toHaveBeenCalled();
    });
  });

  describe('findAllForUser', () => {
    it('returns meetings where the user is organizer or participant', async () => {
      const meetings = [{ id: 'meeting-1' }, { id: 'meeting-2' }];
      prisma.meeting.findMany.mockResolvedValue(meetings);

      const result = await service.findAllForUser(ORGANIZER_ID);

      expect(prisma.meeting.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            OR: [
              { organizerId: ORGANIZER_ID },
              { participants: { some: { id: ORGANIZER_ID } } },
            ],
          },
        }),
      );
      expect(result).toEqual(meetings);
    });
  });

  describe('findOne', () => {
    it('returns the meeting when the user is the organizer', async () => {
      const meeting = {
        id: 'meeting-1',
        organizerId: ORGANIZER_ID,
        participants: [],
      };
      prisma.meeting.findUnique.mockResolvedValue(meeting);

      const result = await service.findOne('meeting-1', ORGANIZER_ID);

      expect(result).toEqual(meeting);
    });

    it('returns the meeting when the user is a participant', async () => {
      const meeting = {
        id: 'meeting-1',
        organizerId: ORGANIZER_ID,
        participants: [{ id: PARTICIPANT_ID }],
      };
      prisma.meeting.findUnique.mockResolvedValue(meeting);

      const result = await service.findOne('meeting-1', PARTICIPANT_ID);

      expect(result).toEqual(meeting);
    });

    it('throws NotFoundException when the meeting does not exist', async () => {
      prisma.meeting.findUnique.mockResolvedValue(null);

      await expect(
        service.findOne('missing-meeting', ORGANIZER_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws ForbiddenException when the meeting exists but belongs to someone else', async () => {
      const meeting = {
        id: 'meeting-1',
        organizerId: ORGANIZER_ID,
        participants: [],
      };
      prisma.meeting.findUnique.mockResolvedValue(meeting);

      await expect(
        service.findOne('meeting-1', OTHER_USER_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});
