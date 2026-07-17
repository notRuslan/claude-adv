'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Alert, Button, Card } from '@heroui/react';

import { clearAccessToken, getAccessToken, getCurrentUser } from '@/lib/auth';
import type { CurrentUser } from '@/lib/auth';
import { formatFileSize, formatMeetingDate } from '@/lib/format';
import styles from './page.module.css';

const API_URL = process.env.NEXT_PUBLIC_API_URL;

type Meeting = {
  id: string;
  title: string;
  date: string;
  organizerId: string;
  participants: { id: string; email: string }[];
};

type MeetingFile = {
  id: string;
  originalName: string;
  size: number;
  mimeType: string;
  uploadedAt: string;
  meetingId: string;
};

type PageStatus = 'loading' | 'not-found' | 'forbidden' | 'error' | 'ready';
type UploadStatus = 'idle' | 'uploading' | 'error';

export default function MeetingDetailsPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const meetingId = params.id;

  const [status, setStatus] = useState<PageStatus>('loading');
  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [files, setFiles] = useState<MeetingFile[] | null>(null);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadStatus, setUploadStatus] = useState<UploadStatus>('idle');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [downloadingFileIds, setDownloadingFileIds] = useState<Set<string>>(
    new Set(),
  );
  const [downloadErrors, setDownloadErrors] = useState<Record<string, string>>(
    {},
  );

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    const user = getCurrentUser(token);
    if (!user) {
      clearAccessToken();
      router.replace('/login');
      return;
    }
    const loadMeeting = async () => {
      setCurrentUser(user);

      try {
        const [meetingResponse, filesResponse] = await Promise.all([
          fetch(`${API_URL}/meetings/${meetingId}`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(`${API_URL}/meetings/${meetingId}/files`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);

        if (meetingResponse.status === 401 || filesResponse.status === 401) {
          clearAccessToken();
          router.replace('/login');
          return;
        }

        if (meetingResponse.status === 404) {
          setStatus('not-found');
          return;
        }

        if (meetingResponse.status === 403) {
          setStatus('forbidden');
          return;
        }

        if (!meetingResponse.ok || !filesResponse.ok) {
          setStatus('error');
          return;
        }

        const meetingData: Meeting = await meetingResponse.json();
        const filesData: MeetingFile[] = await filesResponse.json();
        setMeeting(meetingData);
        setFiles(filesData);
        setStatus('ready');
      } catch {
        setStatus('error');
      }
    };

    void loadMeeting();
  }, [meetingId, router]);

  const onUpload = async () => {
    if (!selectedFile) {
      return;
    }

    const token = getAccessToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    setUploadStatus('uploading');
    setUploadError(null);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);

      const response = await fetch(`${API_URL}/meetings/${meetingId}/files`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      if (response.status === 401) {
        clearAccessToken();
        router.replace('/login');
        return;
      }

      if (!response.ok) {
        const body: { message?: string } = await response
          .json()
          .catch(() => ({}));
        setUploadStatus('error');
        setUploadError(body.message ?? 'Не удалось загрузить файл.');
        return;
      }

      const uploadedFile: MeetingFile = await response.json();
      setFiles((current) => [...(current ?? []), uploadedFile]);
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setUploadStatus('idle');
    } catch {
      setUploadStatus('error');
      setUploadError(
        'Не удалось связаться с сервером. Проверьте соединение и попробуйте снова.',
      );
    }
  };

  const onFileClick = async (file: MeetingFile) => {
    const token = getAccessToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    setDownloadingFileIds((current) => new Set(current).add(file.id));
    setDownloadErrors((current) => {
      if (!(file.id in current)) {
        return current;
      }
      const next = { ...current };
      delete next[file.id];
      return next;
    });

    try {
      const response = await fetch(
        `${API_URL}/meetings/${meetingId}/files/${file.id}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );

      if (response.status === 401) {
        clearAccessToken();
        router.replace('/login');
        return;
      }

      if (!response.ok) {
        const body: { message?: string } = await response
          .json()
          .catch(() => ({}));
        setDownloadErrors((current) => ({
          ...current,
          [file.id]: body.message ?? 'Не удалось скачать файл.',
        }));
        return;
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = file.originalName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      setDownloadErrors((current) => ({
        ...current,
        [file.id]:
          'Не удалось связаться с сервером. Проверьте соединение и попробуйте снова.',
      }));
    } finally {
      setDownloadingFileIds((current) => {
        const next = new Set(current);
        next.delete(file.id);
        return next;
      });
    }
  };

  if (status === 'loading') {
    return <div className={styles.loadingState} />;
  }

  if (status === 'not-found' || status === 'forbidden') {
    return (
      <div className={styles.page}>
        <div className={styles.container}>
          <Link className={styles.backLink} href="/">
            ← Назад
          </Link>
          <p className={styles.emptyState}>
            {status === 'not-found' ? 'Встреча не найдена' : 'Доступ запрещён'}
          </p>
        </div>
      </div>
    );
  }

  if (status === 'error' || !meeting || !files) {
    return (
      <div className={styles.page}>
        <div className={styles.container}>
          <Link className={styles.backLink} href="/">
            ← Назад
          </Link>
          <Alert aria-live="assertive" role="alert" status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>
                Не удалось загрузить встречу. Попробуйте позже.
              </Alert.Description>
            </Alert.Content>
          </Alert>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <Link className={styles.backLink} href="/">
          ← Назад
        </Link>

        <header className={styles.header}>
          <h1 className={styles.title}>{meeting.title}</h1>
          <span className={styles.meetingDate}>
            {formatMeetingDate(meeting.date)}
          </span>
        </header>

        {currentUser && meeting.organizerId === currentUser.userId ? (
          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>Загрузить файл</h2>
            <div className={styles.uploadRow}>
              <label
                className={styles.uploadLabel}
                htmlFor="meeting-file-input"
              >
                Файл для загрузки
                <input
                  ref={fileInputRef}
                  id="meeting-file-input"
                  className={`${styles.uploadInput} border border-field-border bg-field text-field-foreground rounded-field`}
                  type="file"
                  disabled={uploadStatus === 'uploading'}
                  onChange={(event) =>
                    setSelectedFile(event.target.files?.[0] ?? null)
                  }
                />
              </label>
              <Button
                isDisabled={!selectedFile || uploadStatus === 'uploading'}
                onPress={() => void onUpload()}
              >
                {uploadStatus === 'uploading' ? 'Загрузка…' : 'Загрузить'}
              </Button>
            </div>
            {uploadStatus === 'error' && uploadError ? (
              <Alert aria-live="assertive" role="alert" status="danger">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Description>{uploadError}</Alert.Description>
                </Alert.Content>
              </Alert>
            ) : null}
          </section>
        ) : null}

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Файлы встречи</h2>
          {files.length === 0 ? (
            <p className={styles.emptyState}>Файлы пока не загружены</p>
          ) : (
            <ul className={styles.fileList}>
              {files.map((file) => {
                const isDownloading = downloadingFileIds.has(file.id);
                const downloadError = downloadErrors[file.id];
                return (
                  <li key={file.id}>
                    <button
                      type="button"
                      className={styles.fileButton}
                      disabled={isDownloading}
                      onClick={() => void onFileClick(file)}
                    >
                      <Card>
                        <Card.Content className="flex min-w-0 flex-col gap-1">
                          <span className="min-w-0 truncate font-medium">
                            {file.originalName}
                          </span>
                          <span className={styles.fileMeta}>
                            {formatFileSize(file.size)} ·{' '}
                            {formatMeetingDate(file.uploadedAt)}
                            {isDownloading ? ' · Скачивание…' : ''}
                          </span>
                        </Card.Content>
                      </Card>
                    </button>
                    {downloadError ? (
                      <Alert aria-live="assertive" role="alert" status="danger">
                        <Alert.Indicator />
                        <Alert.Content>
                          <Alert.Description>{downloadError}</Alert.Description>
                        </Alert.Content>
                      </Alert>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
