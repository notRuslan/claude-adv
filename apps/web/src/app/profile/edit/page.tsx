'use client';

import { useEffect, useState } from 'react';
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
import { fetchCurrentUserProfile, updateCurrentUserName } from '@/lib/profile';
import styles from './page.module.css';

type PageStatus = 'loading' | 'error' | 'ready';

export default function ProfileEditPage() {
  const router = useRouter();
  const [status, setStatus] = useState<PageStatus>('loading');
  const [name, setName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');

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

  const onPasswordSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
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
          <Form onSubmit={onPasswordSubmit}>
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
            </Card.Content>
            <Card.Footer className="mt-4">
              <Button size="lg" type="submit">
                Изменить пароль
              </Button>
            </Card.Footer>
          </Form>
        </Card>
      </div>
    </div>
  );
}
