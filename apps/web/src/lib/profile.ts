const API_URL = process.env.NEXT_PUBLIC_API_URL;

export type UserProfile = {
  name: string;
  email: string;
  avatarUrl: string | null;
};

export function fetchCurrentUserProfile(token: string): Promise<Response> {
  return fetch(`${API_URL}/users/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function updateCurrentUserName(
  token: string,
  name: string,
): Promise<Response> {
  return fetch(`${API_URL}/users/me`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ name }),
  });
}

export function changeCurrentUserPassword(
  token: string,
  currentPassword: string,
  newPassword: string,
): Promise<Response> {
  return fetch(`${API_URL}/users/me/password`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}
