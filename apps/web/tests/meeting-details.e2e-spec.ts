import { test, expect, type Page } from '@playwright/test';
import { formatFileSize, formatMeetingDate } from '../src/lib/format';

const API_URL = 'http://localhost:3001';
const MEETING_ID = 'meeting-1';

const MEETING = {
  id: MEETING_ID,
  title: 'Планёрка команды',
  date: '2026-07-20T10:00:00.000Z',
  organizerId: 'user-organizer',
  participants: [{ id: 'user-participant', email: 'participant@example.com' }],
};

const FILES = [
  {
    id: 'file-1',
    originalName: 'agenda.pdf',
    size: 2048,
    mimeType: 'application/pdf',
    uploadedAt: '2026-07-19T09:00:00.000Z',
    meetingId: MEETING_ID,
  },
  {
    id: 'file-2',
    originalName: 'recording.mp4',
    size: 3 * 1024 * 1024,
    mimeType: 'video/mp4',
    uploadedAt: '2026-07-20T11:30:00.000Z',
    meetingId: MEETING_ID,
  },
];

function buildFakeAccessToken(payload: { sub: string; email: string }) {
  const header = Buffer.from(
    JSON.stringify({ alg: 'none', typ: 'JWT' }),
  ).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.signature`;
}

async function mockMeeting(page: Page, files: typeof FILES) {
  await page.route(`${API_URL}/meetings/${MEETING_ID}`, async (route) => {
    await route.fulfill({ status: 200, json: MEETING });
  });
  await page.route(`${API_URL}/meetings/${MEETING_ID}/files`, async (route) => {
    await route.fulfill({ status: 200, json: files });
  });
}

async function signIn(page: Page, userId: string, email: string) {
  const token = buildFakeAccessToken({ sub: userId, email });
  await page.addInitScript((value) => {
    window.localStorage.setItem('accessToken', value);
  }, token);
  await page.route(`${API_URL}/users/me`, async (route) => {
    await route.fulfill({
      status: 200,
      json: { name: email, email, avatarUrl: null },
    });
  });
}

test.describe('meeting details page - file list', () => {
  test('organizer sees files with name, size and upload date', async ({
    page,
  }) => {
    await signIn(page, MEETING.organizerId, 'organizer@example.com');
    await mockMeeting(page, FILES);

    await page.goto(`/meetings/${MEETING_ID}`);

    await expect(
      page.getByRole('heading', { name: MEETING.title }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Файлы встречи' }),
    ).toBeVisible();

    for (const file of FILES) {
      await expect(page.getByText(file.originalName)).toBeVisible();
      await expect(
        page.getByText(
          `${formatFileSize(file.size)} · ${formatMeetingDate(file.uploadedAt)}`,
        ),
      ).toBeVisible();
    }
  });

  test('organizer sees empty state when meeting has no files', async ({
    page,
  }) => {
    await signIn(page, MEETING.organizerId, 'organizer@example.com');
    await mockMeeting(page, []);

    await page.goto(`/meetings/${MEETING_ID}`);

    await expect(page.getByText('Файлы пока не загружены')).toBeVisible();
  });

  test('participant sees files with name, size and upload date', async ({
    page,
  }) => {
    const participant = MEETING.participants[0];
    await signIn(page, participant.id, participant.email);
    await mockMeeting(page, FILES);

    await page.goto(`/meetings/${MEETING_ID}`);

    for (const file of FILES) {
      await expect(page.getByText(file.originalName)).toBeVisible();
    }
  });

  test('participant sees empty state when meeting has no files', async ({
    page,
  }) => {
    const participant = MEETING.participants[0];
    await signIn(page, participant.id, participant.email);
    await mockMeeting(page, []);

    await page.goto(`/meetings/${MEETING_ID}`);

    await expect(page.getByText('Файлы пока не загружены')).toBeVisible();
  });
});
