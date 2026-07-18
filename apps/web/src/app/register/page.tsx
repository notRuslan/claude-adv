'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Button,
  Card,
  FieldError,
  Form,
  Input,
  InputGroup,
  Label,
  Link,
  TextField,
} from '@heroui/react';

import styles from './page.module.css';

const API_URL = process.env.NEXT_PUBLIC_API_URL;

type RegisterResponse = {
  accessToken: string;
};

function isEmailValid(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export default function RegisterPage() {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  const validateEmail = (value: string) =>
    isEmailValid(value) ? null : 'Введите корректный email';

  const validatePassword = (value: string) =>
    value.length >= 8 ? null : 'Пароль должен содержать не менее 8 символов';

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get('email') ?? '');
    const password = String(formData.get('password') ?? '');

    setIsSubmitting(true);
    try {
      const response = await fetch(`${API_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      if (response.status === 201) {
        const data: RegisterResponse = await response.json();
        localStorage.setItem('accessToken', data.accessToken);
        router.push('/');
        return;
      }

      if (response.status === 409) {
        setSubmitError('Пользователь с таким email уже зарегистрирован');
      } else {
        setSubmitError(
          'Не удалось зарегистрироваться. Проверьте данные и попробуйте снова.',
        );
      }
    } catch {
      setSubmitError(
        'Не удалось связаться с сервером. Проверьте соединение и попробуйте снова.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={styles.page}>
      <Card className={styles.card}>
        <Card.Header>
          <Card.Title>Регистрация</Card.Title>
          <Card.Description>
            Создайте аккаунт, указав email и пароль
          </Card.Description>
        </Card.Header>
        <Form onSubmit={onSubmit}>
          <Card.Content className="flex flex-col gap-4">
            <TextField
              isRequired
              name="email"
              type="email"
              validate={validateEmail}
            >
              <Label>Email</Label>
              <Input
                autoComplete="email"
                placeholder="you@example.com"
                variant="secondary"
              />
              <FieldError />
            </TextField>
            <TextField
              isRequired
              minLength={8}
              name="password"
              validate={validatePassword}
            >
              <Label>Пароль</Label>
              <InputGroup variant="secondary">
                <InputGroup.Input
                  autoComplete="new-password"
                  placeholder="Минимум 8 символов"
                  type={isPasswordVisible ? 'text' : 'password'}
                />
                <InputGroup.Suffix>
                  <button
                    aria-label={
                      isPasswordVisible ? 'Скрыть пароль' : 'Показать пароль'
                    }
                    className={styles.passwordToggle}
                    onClick={() => setIsPasswordVisible((visible) => !visible)}
                    type="button"
                  >
                    {isPasswordVisible ? 'Скрыть' : 'Показать'}
                  </button>
                </InputGroup.Suffix>
              </InputGroup>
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
          <Card.Footer className="mt-4 flex flex-col gap-3">
            <Button
              className="w-full"
              isPending={isSubmitting}
              size="lg"
              type="submit"
            >
              {isSubmitting ? 'Регистрация...' : 'Зарегистрироваться'}
            </Button>
            <span className={styles.footerLink}>
              Уже есть аккаунт? <Link href="/login">Войти</Link>
            </span>
          </Card.Footer>
        </Form>
      </Card>
    </div>
  );
}
