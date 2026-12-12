import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import {
  constantTimeEqual,
  createInitialRateLimitState,
  evaluateRateLimit,
  PIN_MAX_FREE_ATTEMPTS,
  PinRateLimitState,
  PinRateLimitStatus,
  recordFailedAttemptState,
} from "./adminSession";

const PIN_HASH_STORAGE_KEY = "quickpos_owner_pin_v1";
const PIN_RATE_LIMIT_STORAGE_KEY = "quickpos_owner_pin_ratelimit_v1";
const PIN_PATTERN = /^\d{4,6}$/;
const SALT_BYTES = 16;
const HASH_ITERATIONS = 200;

interface StoredPinRecord {
  version: 1;
  algorithm: "sha256-iter";
  iterations: number;
  salt: string;
  hash: string;
}

export interface PinVerifyResult {
  ok: boolean;
  error?: string;
  retryAfterMs?: number;
  failedAttempts?: number;
  lockedUntil?: number;
}

const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

let memoryRateLimitState: PinRateLimitState | null = null;

export function isValidPinFormat(pin: string): boolean {
  return PIN_PATTERN.test(pin);
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export async function derivePinHash(
  pin: string,
  saltHex: string,
  iterations = HASH_ITERATIONS
): Promise<string> {
  let digest = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${saltHex}:${pin}:quickpos-owner-pin-v1`
  );
  for (let i = 1; i < iterations; i++) {
    digest = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      `${saltHex}:${digest}:${pin}`
    );
  }
  return digest;
}

function parsePinRecord(raw: string | null): StoredPinRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredPinRecord>;
    if (
      parsed.version === 1 &&
      parsed.algorithm === "sha256-iter" &&
      typeof parsed.iterations === "number" &&
      parsed.iterations > 0 &&
      typeof parsed.salt === "string" &&
      parsed.salt.length > 0 &&
      typeof parsed.hash === "string" &&
      parsed.hash.length > 0
    ) {
      return parsed as StoredPinRecord;
    }
    return null;
  } catch {
    return null;
  }
}

async function loadRateLimitState(): Promise<PinRateLimitState> {
  if (memoryRateLimitState !== null) {
    return memoryRateLimitState;
  }
  try {
    const raw = await SecureStore.getItemAsync(PIN_RATE_LIMIT_STORAGE_KEY, SECURE_STORE_OPTIONS);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PinRateLimitState>;
      if (typeof parsed.failedAttempts === "number" && typeof parsed.lockedUntil === "number") {
        memoryRateLimitState = {
          failedAttempts: Math.max(0, parsed.failedAttempts),
          lockedUntil: Math.max(0, parsed.lockedUntil),
        };
        return memoryRateLimitState;
      }
    }
  } catch {
    // Fall back to clean state if secure store read fails
  }
  memoryRateLimitState = createInitialRateLimitState();
  return memoryRateLimitState;
}

async function saveRateLimitState(state: PinRateLimitState): Promise<void> {
  memoryRateLimitState = state;
  try {
    await SecureStore.setItemAsync(
      PIN_RATE_LIMIT_STORAGE_KEY,
      JSON.stringify(state),
      SECURE_STORE_OPTIONS
    );
  } catch {
    // Keep in-memory state even if persistence fails
  }
}

export function resetInMemoryRateLimitCache(): void {
  memoryRateLimitState = null;
}

export async function getPinRateLimitStatus(now = Date.now()): Promise<PinRateLimitStatus> {
  const state = await loadRateLimitState();
  return evaluateRateLimit(state, now);
}

export async function hasOwnerPin(): Promise<boolean> {
  const raw = await SecureStore.getItemAsync(PIN_HASH_STORAGE_KEY, SECURE_STORE_OPTIONS);
  return parsePinRecord(raw) !== null;
}

export async function enrollOwnerPin(pin: string): Promise<void> {
  if (!isValidPinFormat(pin)) {
    throw new Error("Owner PIN must be 4 to 6 numeric digits.");
  }
  const saltBytes = await Crypto.getRandomBytesAsync(SALT_BYTES);
  const salt = bytesToHex(saltBytes);
  const hash = await derivePinHash(pin, salt, HASH_ITERATIONS);
  const record: StoredPinRecord = {
    version: 1,
    algorithm: "sha256-iter",
    iterations: HASH_ITERATIONS,
    salt,
    hash,
  };
  await SecureStore.setItemAsync(PIN_HASH_STORAGE_KEY, JSON.stringify(record), SECURE_STORE_OPTIONS);
  await saveRateLimitState(createInitialRateLimitState());
}

export async function verifyOwnerPin(pin: string, now = Date.now()): Promise<PinVerifyResult> {
  const rateState = await loadRateLimitState();
  const currentLimit = evaluateRateLimit(rateState, now);
  if (currentLimit.isLockedOut) {
    const seconds = Math.ceil(currentLimit.retryAfterMs / 1000);
    return {
      ok: false,
      error: `Too many failed attempts. Try again in ${seconds}s.`,
      retryAfterMs: currentLimit.retryAfterMs,
      failedAttempts: currentLimit.failedAttempts,
      lockedUntil: currentLimit.lockedUntil,
    };
  }

  const raw = await SecureStore.getItemAsync(PIN_HASH_STORAGE_KEY, SECURE_STORE_OPTIONS);
  const record = parsePinRecord(raw);
  if (!record) {
    return {
      ok: false,
      error: "Owner PIN is not configured yet.",
    };
  }

  if (!isValidPinFormat(pin)) {
    const { nextState, status } = recordFailedAttemptState(rateState, now);
    await saveRateLimitState(nextState);
    if (status.isLockedOut) {
      const seconds = Math.ceil(status.retryAfterMs / 1000);
      return {
        ok: false,
        error: `Incorrect PIN. Locked for ${seconds}s.`,
        retryAfterMs: status.retryAfterMs,
        failedAttempts: status.failedAttempts,
        lockedUntil: status.lockedUntil,
      };
    }
    const remaining = Math.max(0, PIN_MAX_FREE_ATTEMPTS - status.failedAttempts);
    return {
      ok: false,
      error: `PIN must be 4 to 6 digits (${remaining} attempt${remaining === 1 ? "" : "s"} before cooldown).`,
      failedAttempts: status.failedAttempts,
      lockedUntil: status.lockedUntil,
    };
  }

  const candidateHash = await derivePinHash(pin, record.salt, record.iterations);
  if (constantTimeEqual(candidateHash, record.hash)) {
    await saveRateLimitState(createInitialRateLimitState());
    return { ok: true };
  }

  const { nextState, status } = recordFailedAttemptState(rateState, now);
  await saveRateLimitState(nextState);
  if (status.isLockedOut) {
    const seconds = Math.ceil(status.retryAfterMs / 1000);
    return {
      ok: false,
      error: `Incorrect PIN. Locked for ${seconds}s.`,
      retryAfterMs: status.retryAfterMs,
      failedAttempts: status.failedAttempts,
      lockedUntil: status.lockedUntil,
    };
  }
  const remaining = Math.max(0, PIN_MAX_FREE_ATTEMPTS - status.failedAttempts);
  return {
    ok: false,
    error: `Incorrect PIN (${remaining} attempt${remaining === 1 ? "" : "s"} remaining before cooldown).`,
    failedAttempts: status.failedAttempts,
    lockedUntil: status.lockedUntil,
  };
}

export async function changeOwnerPin(
  currentPin: string,
  newPin: string,
  now = Date.now()
): Promise<PinVerifyResult> {
  if (!isValidPinFormat(newPin)) {
    return {
      ok: false,
      error: "New PIN must be 4 to 6 numeric digits.",
    };
  }
  const verified = await verifyOwnerPin(currentPin, now);
  if (!verified.ok) {
    return verified;
  }
  await enrollOwnerPin(newPin);
  return { ok: true };
}
