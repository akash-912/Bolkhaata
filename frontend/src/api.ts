import axios from "axios";

const configuredApiUrl = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, "");
const apiOrigin =
  configuredApiUrl ||
  (import.meta.env.DEV ? "http://localhost:3000" : "");

export const api = axios.create({
  baseURL: `${apiOrigin}/api`,
  withCredentials: true,
});

export function apiErrorMessage(error: unknown): string {
  if (axios.isAxiosError<{ error?: string }>(error)) {
    return error.response?.data.error ?? "Connection issue. Please try again.";
  }
  return "Something went wrong. Please try again.";
}
