import { test, expect, type Page, type Route } from '@playwright/test';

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

const SECOND_FILE = {
  id: 'file-2',
  originalName: 'notes.txt',
  size: 512,
  mimeType: 'text/plain',
  uploadedAt: '2026-07-19T09:05:00.000Z',
  meetingId: MEETING_ID,
};

function buildFakeAccessToken(payload: { sub: string; email: string }) {
  const header = Buffer.from(
    JSON.stringify({ alg: 'none', typ: 'JWT' }),
  ).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.signature`;
}

async function mockMeeting(
  page: Page,
  options: {
    files?: (typeof EXISTING_FILE)[];
    onUploadRequest?: (route: Route) => Promise<void>;
    onDownloadRequest?: (route: Route, fileId: string) => Promise<void>;
  } = {},
) {
  const {
    files = [EXISTING_FILE],
    onUploadRequest,
    onDownloadRequest,
  } = options;

  await page.route(`${API_URL}/meetings/${MEETING_ID}`, async (route) => {
    await route.fulfill({ status: 200, json: MEETING });
  });

  await page.route(`${API_URL}/meetings/${MEETING_ID}/files`, async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ status: 200, json: files });
      return;
    }
    if (route.request().method() === 'POST' && onUploadRequest) {
      await onUploadRequest(route);
      return;
    }
    await route.abort();
  });

  await page.route(
    `${API_URL}/meetings/${MEETING_ID}/files/*`,
    async (route) => {
      const fileId = new URL(route.request().url()).pathname.split('/').pop();
      if (route.request().method() === 'GET' && onDownloadRequest && fileId) {
        await onDownloadRequest(route, fileId);
        return;
      }
      await route.abort();
    },
  );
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

    let resolveUpload: () => void;
    const uploadStarted = new Promise<void>((resolve) => {
      resolveUpload = resolve;
    });

    await mockMeeting(page, {
      onUploadRequest: async (route) => {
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
    });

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
    await expect(page.getByRole('button', { name: 'Загрузить' })).toBeVisible();
    await expect(fileInput).toBeEnabled();
  });

  test('shows the backend error and keeps the form usable', async ({
    page,
  }) => {
    await signIn(page, MEETING.organizerId, 'organizer@example.com');

    await mockMeeting(page, {
      onUploadRequest: async (route) => {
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
    });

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

test.describe('meeting details page - file download', () => {
  test('clicking a file downloads it via GET /meetings/:id/files/:fileId', async ({
    page,
  }) => {
    await signIn(page, MEETING.organizerId, 'organizer@example.com');
    await mockMeeting(page, {
      onDownloadRequest: async (route) => {
        await route.fulfill({
          status: 200,
          headers: {
            'content-type': 'application/pdf',
            'content-disposition': 'attachment; filename="agenda.pdf"',
          },
          body: Buffer.from('fake pdf content'),
        });
      },
    });

    await page.goto(`/meetings/${MEETING_ID}`);

    const downloadPromise = page.waitForEvent('download');
    await page.getByText('agenda.pdf').click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe('agenda.pdf');
  });

  test('participant can also download a file', async ({ page }) => {
    const participant = MEETING.participants[0];
    await signIn(page, participant.id, participant.email);
    await mockMeeting(page, {
      onDownloadRequest: async (route) => {
        await route.fulfill({
          status: 200,
          headers: {
            'content-type': 'application/pdf',
            'content-disposition': 'attachment; filename="agenda.pdf"',
          },
          body: Buffer.from('fake pdf content'),
        });
      },
    });

    await page.goto(`/meetings/${MEETING_ID}`);

    const downloadPromise = page.waitForEvent('download');
    await page.getByText('agenda.pdf').click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe('agenda.pdf');
  });

  test('shows an error and stays usable when the download fails', async ({
    page,
  }) => {
    await signIn(page, MEETING.organizerId, 'organizer@example.com');
    await mockMeeting(page, {
      onDownloadRequest: async (route) => {
        await route.fulfill({
          status: 404,
          json: {
            statusCode: 404,
            message: 'Файл не найден',
            error: 'Not Found',
          },
        });
      },
    });

    await page.goto(`/meetings/${MEETING_ID}`);

    await page.getByText('agenda.pdf').click();

    await expect(page.getByText('Файл не найден')).toBeVisible();
    await expect(page.getByText('agenda.pdf')).toBeVisible();
  });

  test('downloading one file does not clear the in-progress indicator of another', async ({
    page,
  }) => {
    await signIn(page, MEETING.organizerId, 'organizer@example.com');

    let resolveFirst: () => void;
    const firstRequested = new Promise<void>((resolve) => {
      resolveFirst = resolve;
    });

    await mockMeeting(page, {
      files: [EXISTING_FILE, SECOND_FILE],
      onDownloadRequest: async (route, fileId) => {
        if (fileId === EXISTING_FILE.id) {
          resolveFirst();
          await new Promise((resolve) => setTimeout(resolve, 300));
          await route.fulfill({
            status: 200,
            headers: {
              'content-type': 'application/pdf',
              'content-disposition': 'attachment; filename="agenda.pdf"',
            },
            body: Buffer.from('fake pdf content'),
          });
          return;
        }

        await new Promise((resolve) => setTimeout(resolve, 900));
        await route.fulfill({
          status: 200,
          headers: {
            'content-type': 'text/plain',
            'content-disposition': 'attachment; filename="notes.txt"',
          },
          body: Buffer.from('fake notes content'),
        });
      },
    });

    await page.goto(`/meetings/${MEETING_ID}`);

    const firstDownload = page.waitForEvent('download');
    await page.getByText('agenda.pdf').click();
    await firstRequested;

    const secondDownload = page.waitForEvent('download');
    await page.getByText('notes.txt').click();

    // The first (faster) download finishes while the second is still in flight.
    await firstDownload;

    // The second file must still show its in-progress state — a shared
    // "clear on any finish" bug would wipe this out prematurely.
    const secondFileItem = page.locator('li', { hasText: 'notes.txt' });
    await expect(secondFileItem.getByText('Скачивание…')).toBeVisible();

    await secondDownload;
    await expect(secondFileItem.getByText('Скачивание…')).toHaveCount(0);
  });
});
