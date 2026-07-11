const ACCESS_TOKEN_STORAGE_KEY = 'accessToken';

export type CurrentUser = {
  userId: string;
  email: string;
};

type AccessTokenPayload = {
  sub: string;
  email: string;
};

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY);
}

export function clearAccessToken(): void {
  localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
}

export function getCurrentUser(token: string): CurrentUser | null {
  const payload = decodeAccessTokenPayload(token);
  if (!payload) {
    return null;
  }
  return { userId: payload.sub, email: payload.email };
}

function decodeAccessTokenPayload(token: string): AccessTokenPayload | null {
  const segments = token.split('.');
  if (segments.length !== 3) {
    return null;
  }

  try {
    const base64 = segments[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(
      atob(base64)
        .split('')
        .map((char) => '%' + char.charCodeAt(0).toString(16).padStart(2, '0'))
        .join(''),
    );
    const parsed: unknown = JSON.parse(json);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      typeof (parsed as Record<string, unknown>).sub === 'string' &&
      typeof (parsed as Record<string, unknown>).email === 'string'
    ) {
      return parsed as AccessTokenPayload;
    }
    return null;
  } catch {
    return null;
  }
}
