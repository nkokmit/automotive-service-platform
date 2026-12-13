import assert from "node:assert/strict";
import client from "../src/api/client";
import { submitBooking } from "../src/api/bookingSubmission";
import type { BookingResponse } from "../src/api/types";

// Exercise the shared submission path without network access or another test library.
const payload = { startAt: "2030-01-01T08:00:00Z", serviceIds: ["service"], licensePlate: "51A-12345" };
const response = { id: "booking" } as BookingResponse;
const bodies: Array<{ idempotencyKey: string }> = [];
let complete: (result: BookingResponse) => void = () => { throw new Error("Request not started"); };
client.request = async <T>(_path: string, options = {}) => {
  bodies.push((options as { body: { idempotencyKey: string } }).body);
  return new Promise<BookingResponse>((resolve) => { complete = resolve; }) as Promise<T>;
};
const first = submitBooking(payload);
assert.equal(submitBooking(payload), first, "Concurrent clicks must share one request");
assert.equal(bodies.length, 1);
assert.ok(bodies[0].idempotencyKey);
complete(response);
assert.equal((await first).id, "booking");

client.request = async <T>(_path: string, options = {}) => {
  bodies.push((options as { body: { idempotencyKey: string } }).body);
  throw new Error("Connection lost");
};
await assert.rejects(submitBooking(payload), /Connection lost/);
await assert.rejects(submitBooking(payload), /Connection lost/);
assert.equal(bodies[1].idempotencyKey, bodies[2].idempotencyKey, "Uncertain retries must reuse the key");
await assert.rejects(submitBooking({ ...payload, licensePlate: "51A-22222" }), /Connection lost/);
assert.notEqual(bodies[2].idempotencyKey, bodies[3].idempotencyKey, "Changed payload needs a new key");
console.log("Booking submission: concurrent click, retry key and changed payload checks passed.");