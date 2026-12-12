export const ADMIN_SESSION_IDLE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
export const PIN_MAX_FREE_ATTEMPTS = 3;
export const PIN_BASE_BACKOFF_MS = 5 * 1000; // 5 seconds
export const PIN_MAX_BACKOFF_MS = 15 * 60 * 1000; // 15 minutes

export class AdminAuthorizationError extends Error {
  constructor(message = "Owner PIN authorization is required to perform this action.") {
    super(message);
    this.name = "AdminAuthorizationError";
  }
}

export interface AdminSessionSnapshot {
  isAuthenticated: boolean;
  token: string | null;
  expiresAt: number | null;
}

export interface PinRateLimitState {
  failedAttempts: number;
  lockedUntil: number;
}

export interface PinRateLimitStatus {
  isLockedOut: boolean;
  retryAfterMs: number;
  failedAttempts: number;
  lockedUntil: number;
}

type SessionListener = (snapshot: AdminSessionSnapshot) => void;

let activeToken: string | null = null;
let activeExpiresAt: number | null = null;
const listeners = new Set<SessionListener>();

export function constantTimeEqual(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    const codeA = i < a.length ? a.charCodeAt(i) : 0;
    const codeB = i < b.length ? b.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0;
}

function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

function notifyListeners(snapshot: AdminSessionSnapshot) {
  for (const listener of listeners) {
    try {
      listener(snapshot);
    } catch {
      // Ignore subscriber errors so session cleanup cannot be disrupted
    }
  }
}

export function getAdminSession(now = Date.now()): AdminSessionSnapshot {
  if (activeToken && activeExpiresAt !== null && now < activeExpiresAt) {
    return {
      isAuthenticated: true,
      token: activeToken,
      expiresAt: activeExpiresAt,
    };
  }
  if (activeToken !== null || activeExpiresAt !== null) {
    activeToken = null;
    activeExpiresAt = null;
    notifyListeners({ isAuthenticated: false, token: null, expiresAt: null });
  }
  return {
    isAuthenticated: false,
    token: null,
    expiresAt: null,
  };
}

export function createAdminSession(
  idleTimeoutMs = ADMIN_SESSION_IDLE_TIMEOUT_MS,
  now = Date.now()
): string {
  const token = generateSessionToken();
  activeToken = token;
  activeExpiresAt = now + idleTimeoutMs;
  notifyListeners({
    isAuthenticated: true,
    token: activeToken,
    expiresAt: activeExpiresAt,
  });
  return token;
}

export function validateAdminSession(token?: string | null, now = Date.now()): boolean {
  const session = getAdminSession(now);
  if (!session.isAuthenticated || !session.token) {
    return false;
  }
  if (typeof token !== "string" || token.length === 0) {
    return false;
  }
  return constantTimeEqual(token, session.token);
}

export function requireAdminSession(token?: string | null, now = Date.now()): void {
  if (!validateAdminSession(token, now)) {
    throw new AdminAuthorizationError();
  }
}

export function touchAdminSession(
  idleTimeoutMs = ADMIN_SESSION_IDLE_TIMEOUT_MS,
  now = Date.now()
): boolean {
  const session = getAdminSession(now);
  if (!session.isAuthenticated || !session.token) {
    return false;
  }
  activeExpiresAt = now + idleTimeoutMs;
  notifyListeners({
    isAuthenticated: true,
    token: activeToken,
    expiresAt: activeExpiresAt,
  });
  return true;
}

export function clearAdminSession(): void {
  if (activeToken === null && activeExpiresAt === null) {
    return;
  }
  activeToken = null;
  activeExpiresAt = null;
  notifyListeners({ isAuthenticated: false, token: null, expiresAt: null });
}

export function subscribeAdminSession(listener: SessionListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function createInitialRateLimitState(): PinRateLimitState {
  return { failedAttempts: 0, lockedUntil: 0 };
}

export function computeBackoffMs(failedAttempts: number): number {
  if (failedAttempts < PIN_MAX_FREE_ATTEMPTS) {
    return 0;
  }
  const exponent = failedAttempts - PIN_MAX_FREE_ATTEMPTS;
  return Math.min(PIN_BASE_BACKOFF_MS * Math.pow(2, exponent), PIN_MAX_BACKOFF_MS);
}

export function evaluateRateLimit(state: PinRateLimitState, now = Date.now()): PinRateLimitStatus {
  const retryAfterMs = Math.max(0, state.lockedUntil - now);
  return {
    isLockedOut: retryAfterMs > 0,
    retryAfterMs,
    failedAttempts: state.failedAttempts,
    lockedUntil: state.lockedUntil,
  };
}

export function recordFailedAttemptState(
  state: PinRateLimitState,
  now = Date.now()
): { nextState: PinRateLimitState; status: PinRateLimitStatus } {
  const failedAttempts = state.failedAttempts + 1;
  const backoffMs = computeBackoffMs(failedAttempts);
  const lockedUntil = backoffMs > 0 ? now + backoffMs : 0;
  const nextState: PinRateLimitState = { failedAttempts, lockedUntil };
  return {
    nextState,
    status: evaluateRateLimit(nextState, now),
  };
}
