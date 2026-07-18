'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Alert,
  Button,
  Card,
  FieldError,
  Form,
  Input,
  Label,
  TextField,
} from '@heroui/react';

import { clearAccessToken, getAccessToken } from '@/lib/auth';
import {
  changeCurrentUserPassword,
  fetchCurrentUserProfile,
  updateCurrentUserName,
  uploadCurrentUserAvatar,
} from '@/lib/profile';
import { formatFileSize } from '@/lib/format';
import styles from './page.module.css';

type PageStatus = 'loading' | 'error' | 'ready';

// Must stay in sync with apps/api/src/users/users.controller.ts
// (ALLOWED_AVATAR_EXTENSIONS / MAX_FILE_SIZE_BYTES) — no shared config exists
// between the two apps yet.
const ALLOWED_AVATAR_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
const MAX_AVATAR_SIZE_BYTES = 10 * 1024 * 1024;

function validateAvatarFile(file: File): string | null {
  // A leading-dot-only name (e.g. ".png") has no basename before the dot,
  // matching Node's path.extname() — the backend counterpart — which
  // returns '' for it rather than treating it as an extension.
  const lastDotIndex = file.name.lastIndexOf('.');
  const extension =
    lastDotIndex > 0 ? file.name.slice(lastDotIndex).toLowerCase() : '';
  if (!ALLOWED_AVATAR_EXTENSIONS.includes(extension)) {
    return `Недопустимый формат файла. Разрешены: JPG, JPEG, PNG, WEBP, GIF.`;
  }
  if (file.size > MAX_AVATAR_SIZE_BYTES) {
    return `Файл слишком большой. Максимальный размер — ${formatFileSize(MAX_AVATAR_SIZE_BYTES)}.`;
  }
  return null;
}

export default function ProfileEditPage() {
  const router = useRouter();
  const [status, setStatus] = useState<PageStatus>('loading');
  const [name, setName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [isPasswordSubmitting, setIsPasswordSubmitting] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [passwordFormKey, setPasswordFormKey] = useState(0);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [isAvatarUploading, setIsAvatarUploading] = useState(false);
  const [avatarUploadSuccess, setAvatarUploadSuccess] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    const loadProfile = async () => {
      try {
        const response = await fetchCurrentUserProfile(token);

        if (response.status === 401) {
          clearAccessToken();
          router.replace('/login');
          return;
        }

        if (!response.ok) {
          setStatus('error');
          return;
        }

        const data: { name: string } = await response.json();
        setName(data.name);
        setStatus('ready');
      } catch {
        setStatus('error');
      }
    };

    void loadProfile();
  }, [router]);

  const validateName = (value: string) =>
    value.trim().length > 0 ? null : 'Введите имя';

  const validateCurrentPassword = (value: string) =>
    value.length > 0 ? null : 'Введите текущий пароль';

  const validateNewPassword = (value: string) =>
    value.length >= 8 ? null : 'Пароль должен содержать не менее 8 символов';

  const validateConfirmPassword = (value: string) =>
    value === newPassword ? null : 'Пароли не совпадают';

  const onAvatarFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setAvatarUploadSuccess(false);
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setAvatarFile(null);
      setAvatarError(null);
      return;
    }

    const error = validateAvatarFile(file);
    if (error) {
      setAvatarFile(null);
      setAvatarError(error);
      event.target.value = '';
      return;
    }

    setAvatarFile(file);
    setAvatarError(null);
  };

  const onAvatarUpload = async () => {
    if (!avatarFile) {
      return;
    }

    const token = getAccessToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    setIsAvatarUploading(true);
    setAvatarError(null);
    setAvatarUploadSuccess(false);

    try {
      const response = await uploadCurrentUserAvatar(token, avatarFile);

      if (response.status === 401) {
        clearAccessToken();
        router.replace('/login');
        return;
      }

      if (!response.ok) {
        const body: { message?: string } = await response
          .json()
          .catch(() => ({}));
        setAvatarError(
          body.message ?? 'Не удалось загрузить аватар. Попробуйте снова.',
        );
        return;
      }

      setAvatarFile(null);
      if (avatarInputRef.current) {
        avatarInputRef.current.value = '';
      }
      setAvatarUploadSuccess(true);
    } catch {
      setAvatarError(
        'Не удалось связаться с сервером. Проверьте соединение и попробуйте снова.',
      );
    } finally {
      setIsAvatarUploading(false);
    }
  };

  const onPasswordSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(false);

    const token = getAccessToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    const formData = new FormData(event.currentTarget);
    const currentPassword = String(formData.get('currentPassword') ?? '');
    const newPasswordValue = String(formData.get('newPassword') ?? '');

    setIsPasswordSubmitting(true);
    try {
      const response = await changeCurrentUserPassword(
        token,
        currentPassword,
        newPasswordValue,
      );

      if (response.status === 401) {
        const body: { message?: string } = await response
          .json()
          .catch(() => ({}));
        if (body.message === 'Current password is incorrect') {
          setPasswordError(body.message);
          return;
        }
        clearAccessToken();
        router.replace('/login');
        return;
      }

      if (!response.ok) {
        const body: { message?: string } = await response
          .json()
          .catch(() => ({}));
        setPasswordError(
          body.message ??
            'Не удалось сменить пароль. Проверьте данные и попробуйте снова.',
        );
        return;
      }

      setPasswordSuccess(true);
      setNewPassword('');
      setPasswordFormKey((key) => key + 1);
    } catch {
      setPasswordError(
        'Не удалось связаться с сервером. Проверьте соединение и попробуйте снова.',
      );
    } finally {
      setIsPasswordSubmitting(false);
    }
  };

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);

    const token = getAccessToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    const formData = new FormData(event.currentTarget);
    const newName = String(formData.get('name') ?? '');

    setIsSubmitting(true);
    try {
      const response = await updateCurrentUserName(token, newName);

      if (response.status === 401) {
        clearAccessToken();
        router.replace('/login');
        return;
      }

      if (!response.ok) {
        const body: { message?: string } = await response
          .json()
          .catch(() => ({}));
        setSubmitError(
          body.message ??
            'Не удалось сохранить имя. Проверьте данные и попробуйте снова.',
        );
        return;
      }

      router.push('/profile');
    } catch {
      setSubmitError(
        'Не удалось связаться с сервером. Проверьте соединение и попробуйте снова.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (status === 'loading') {
    return <div className={styles.loadingState} />;
  }

  if (status === 'error') {
    return (
      <div className={styles.page}>
        <div className={styles.container}>
          <Link className={styles.backLink} href="/profile">
            ← Назад
          </Link>
          <Alert aria-live="assertive" role="alert" status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>
                Не удалось загрузить профиль. Попробуйте позже.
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
        <Link className={styles.backLink} href="/profile">
          ← Назад
        </Link>

        <Card className={styles.card}>
          <Card.Header>
            <Card.Title>Редактирование профиля</Card.Title>
          </Card.Header>
          <Form onSubmit={onSubmit}>
            <Card.Content className="flex flex-col gap-4">
              <TextField
                defaultValue={name}
                isRequired
                name="name"
                validate={validateName}
              >
                <Label>Имя</Label>
                <Input variant="secondary" />
                <FieldError />
              </TextField>
              {submitError ? (
                <Alert aria-live="assertive" role="alert" status="danger">
                  <Alert.Indicator />
                  <Alert.Content>
                    <Alert.Description>{submitError}</Alert.Description>
                  </Alert.Content>
                </Alert>
              ) : null}
            </Card.Content>
            <Card.Footer className="mt-4">
              <Button isPending={isSubmitting} size="lg" type="submit">
                {isSubmitting ? 'Сохранение...' : 'Сохранить'}
              </Button>
            </Card.Footer>
          </Form>
        </Card>

        <Card className={styles.card}>
          <Card.Header>
            <Card.Title>Смена пароля</Card.Title>
          </Card.Header>
          <Form key={passwordFormKey} onSubmit={onPasswordSubmit}>
            <Card.Content className="flex flex-col gap-4">
              <TextField
                isRequired
                name="currentPassword"
                type="password"
                validate={validateCurrentPassword}
              >
                <Label>Текущий пароль</Label>
                <Input autoComplete="current-password" variant="secondary" />
                <FieldError />
              </TextField>
              <TextField
                isRequired
                minLength={8}
                name="newPassword"
                onChange={setNewPassword}
                type="password"
                validate={validateNewPassword}
                value={newPassword}
              >
                <Label>Новый пароль</Label>
                <Input autoComplete="new-password" variant="secondary" />
                <FieldError />
              </TextField>
              <TextField
                isRequired
                name="confirmPassword"
                type="password"
                validate={validateConfirmPassword}
              >
                <Label>Подтверждение пароля</Label>
                <Input autoComplete="new-password" variant="secondary" />
                <FieldError />
              </TextField>
              {passwordError ? (
                <Alert aria-live="assertive" role="alert" status="danger">
                  <Alert.Indicator />
                  <Alert.Content>
                    <Alert.Description>{passwordError}</Alert.Description>
                  </Alert.Content>
                </Alert>
              ) : null}
              {passwordSuccess ? (
                <Alert aria-live="polite" role="alert" status="success">
                  <Alert.Indicator />
                  <Alert.Content>
                    <Alert.Description>Пароль изменён</Alert.Description>
                  </Alert.Content>
                </Alert>
              ) : null}
            </Card.Content>
            <Card.Footer className="mt-4">
              <Button isPending={isPasswordSubmitting} size="lg" type="submit">
                {isPasswordSubmitting ? 'Изменение...' : 'Изменить пароль'}
              </Button>
            </Card.Footer>
          </Form>
        </Card>

        <Card className={styles.card}>
          <Card.Header>
            <Card.Title>Аватар</Card.Title>
          </Card.Header>
          <Card.Content className="flex flex-col gap-4">
            <div className={styles.uploadRow}>
              <label className={styles.uploadLabel} htmlFor="avatar-file-input">
                Файл аватара
                <input
                  id="avatar-file-input"
                  accept={ALLOWED_AVATAR_EXTENSIONS.join(',')}
                  className={`${styles.uploadInput} border border-field-border bg-field text-field-foreground rounded-field`}
                  onChange={onAvatarFileChange}
                  ref={avatarInputRef}
                  type="file"
                />
              </label>
              <Button
                isDisabled={!avatarFile || !!avatarError}
                isPending={isAvatarUploading}
                onPress={onAvatarUpload}
                size="lg"
              >
                {isAvatarUploading ? 'Загрузка...' : 'Обновить аватар'}
              </Button>
            </div>
            {avatarError ? (
              <Alert aria-live="assertive" role="alert" status="danger">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Description>{avatarError}</Alert.Description>
                </Alert.Content>
              </Alert>
            ) : null}
            {avatarUploadSuccess ? (
              <Alert aria-live="polite" role="alert" status="success">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Description>Аватар обновлён</Alert.Description>
                </Alert.Content>
              </Alert>
            ) : null}
          </Card.Content>
        </Card>
      </div>
    </div>
  );
}
