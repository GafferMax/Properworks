import { OsApiError, osFetch } from "./api-client.ts";

type Fetcher = (url: string, init: RequestInit) => Promise<unknown>;

export function loginErrorText(err: unknown): string {
  return err instanceof OsApiError
    ? err.message
    : "Tidak dapat terhubung ke server Properworks OS.";
}

/** Resolves to a warning when the server did not confirm that the session ended. */
export async function signOut(
  fetcher: Fetcher = osFetch,
): Promise<string | null> {
  try {
    await fetcher("/api/os/auth/logout", { method: "POST" });
    return null;
  } catch (err) {
    if (err instanceof OsApiError && err.status === 401) return null;
    return "Server belum memastikan sesi Anda berakhir. Jika perangkat ini dipakai bersama, masuk lalu keluar sekali lagi.";
  }
}
