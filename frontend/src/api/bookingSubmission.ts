import client from "./client";
import { getAccessToken } from "./session";
import type { BookingCreateRequest, BookingResponse } from "./types";

// Keep uncertain submissions for retries; bounded and account-scoped, never persisted.
const submissions = new Map<string, { key: string; pending?: Promise<BookingResponse> }>();

export function submitBooking(
  payload: BookingCreateRequest,
  idempotencyKey?: string,
): Promise<BookingResponse> {
  const signature = JSON.stringify([getAccessToken(), payload, idempotencyKey]);
  let entry = submissions.get(signature);
  if (entry?.pending) return entry.pending;
  if (!entry) {
    entry = { key: idempotencyKey ?? crypto.randomUUID() };
    if (submissions.size >= 32) {
      // Never evict an in-flight submission.
      const idle = [...submissions].find(([, item]) => !item.pending);
      if (idle) submissions.delete(idle[0]);
    }
    submissions.set(signature, entry);
  }
  const current = entry;
  current.pending = client.request<BookingResponse>("/api/bookings", {
    method: "POST",
    body: { ...payload, idempotencyKey: current.key },
  }).then((booking) => {
    submissions.delete(signature);
    return booking;
  }).finally(() => {
    current.pending = undefined;
  });
  return current.pending;
}