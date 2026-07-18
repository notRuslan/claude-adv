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
