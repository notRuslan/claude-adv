import { test, expect, type Page } from '@playwright/test';

const API_URL = 'http://localhost:3001';
const MEETING_ID = 'meeting-1';

const MEETING = {
  id: MEETING_ID,
  title: 'Планёрка команды',
  date: '2026-07-20T10:00:00.000Z',
  organizerId: 'user-organizer',
  participants: [{ id: 'user-participant', email: 'participant@example.com' }],
};

const EXISTING_FILE = {
  id: 'file-1',
  originalName: 'agenda.pdf',
  size: 2048,
  mimeType: 'application/pdf',
  uploadedAt: '2026-07-19T09:00:00.000Z',
  meetingId: MEETING_ID,
};

function buildFakeAccessToken(payload: { sub: string; email: string }) {
  const header = Buffer.from(
    JSON.stringify({ alg: 'none', typ: 'JWT' }),
  ).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.signature`;
}

async function mockMeeting(page: Page) {
  await page.route(`${API_URL}/meetings/${MEETING_ID}`, async (route) => {
    await route.fulfill({ status: 200, json: MEETING });
  });
  await page.route(`${API_URL}/meetings/${MEETING_ID}/files`, async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ status: 200, json: [EXISTING_FILE] });
      return;
    }
    await route.continue();
  });
}

async function signIn(page: Page, userId: string, email: string) {
  const token = buildFakeAccessToken({ sub: userId, email });
  await page.addInitScript((value) => {
    window.localStorage.setItem('accessToken', value);
  }, token);
}

test.describe('meeting details page - file upload', () => {
  test('organizer sees the upload block', async ({ page }) => {
    await signIn(page, MEETING.organizerId, 'organizer@example.com');
    await mockMeeting(page);

    await page.goto(`/meetings/${MEETING_ID}`);

    await expect(page.getByLabel('Файл для загрузки')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Загрузить' })).toBeVisible();
  });

  test('participant does not see the upload block', async ({ page }) => {
    const participant = MEETING.participants[0];
    await signIn(page, participant.id, participant.email);
    await mockMeeting(page);

    await page.goto(`/meetings/${MEETING_ID}`);

    await expect(
      page.getByRole('heading', { name: 'Файлы встречи' }),
    ).toBeVisible();
    await expect(page.getByLabel('Файл для загрузки')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Загрузить' })).toHaveCount(
      0,
    );
  });

  test('organizer uploads a file, sees the progress indicator, and the new file appears', async ({
    page,
  }) => {
    await signIn(page, MEETING.organizerId, 'organizer@example.com');
    await mockMeeting(page);

    let resolveUpload: () => void;
    const uploadStarted = new Promise<void>((resolve) => {
      resolveUpload = resolve;
    });

    await page.route(
      `${API_URL}/meetings/${MEETING_ID}/files`,
      async (route) => {
        if (route.request().method() !== 'POST') {
          await route.continue();
          return;
        }
        resolveUpload();
        await new Promise((resolve) => setTimeout(resolve, 500));
        await route.fulfill({
          status: 201,
          json: {
            id: 'file-2',
            originalName: 'recording.mp4',
            size: 1024,
            mimeType: 'video/mp4',
            uploadedAt: '2026-07-21T09:00:00.000Z',
            meetingId: MEETING_ID,
          },
        });
      },
    );

    await page.goto(`/meetings/${MEETING_ID}`);

    const fileInput = page.getByLabel('Файл для загрузки');
    await fileInput.setInputFiles({
      name: 'recording.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.from('fake video content'),
    });

    const uploadButton = page.getByRole('button', { name: 'Загрузить' });
    await uploadButton.click();

    await uploadStarted;
    await expect(page.getByRole('button', { name: 'Загрузка…' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Загрузка…' }),
    ).toBeDisabled();
    await expect(fileInput).toBeDisabled();

    await expect(page.getByText('recording.mp4')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Загрузить' })).toBeEnabled();
  });

  test('shows the backend error and keeps the form usable', async ({
    page,
  }) => {
    await signIn(page, MEETING.organizerId, 'organizer@example.com');
    await mockMeeting(page);

    await page.route(
      `${API_URL}/meetings/${MEETING_ID}/files`,
      async (route) => {
        if (route.request().method() !== 'POST') {
          await route.continue();
          return;
        }
        await route.fulfill({
          status: 400,
          json: {
            statusCode: 400,
            message:
              'Unsupported file type ".exe". Allowed types: .mp4, .mov, .webm, .mp3, .m4a, .wav, .pdf, .docx, .xlsx, .pptx, .txt',
            error: 'Bad Request',
          },
        });
      },
    );

    await page.goto(`/meetings/${MEETING_ID}`);

    const fileInput = page.getByLabel('Файл для загрузки');
    await fileInput.setInputFiles({
      name: 'malware.exe',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('fake content'),
    });
    await page.getByRole('button', { name: 'Загрузить' }).click();

    await expect(
      page.getByText('Unsupported file type ".exe"', { exact: false }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Загрузить' })).toBeEnabled();
    await expect(fileInput).toBeEnabled();
  });
});
