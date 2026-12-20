export const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;
export const MAX_UPI_ID_LENGTH = 100;
export const MAX_PAYEE_NAME_LENGTH = 80;
export const MAX_BILL_NOTE_LENGTH = 80;
export const MAX_UPI_URI_LENGTH = 512;

export interface UpiUriParams {
  upiId: string;
  payeeName: string;
  amount: number;
  billNote: string;
}

export type SafeUpiUriResult =
  | { uri: string; error: null }
  | { uri: null; error: string };

export function isValidUpiId(upiId: string): boolean {
  if (typeof upiId !== "string") return false;
  const trimmed = upiId.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_UPI_ID_LENGTH && UPI_VPA_REGEX.test(trimmed);
}

export function validateUpiId(upiId: string, options: { allowEmpty?: boolean } = {}): string {
  if (typeof upiId !== "string") {
    throw new Error("UPI ID must be a string.");
  }
  const trimmed = upiId.trim();
  if (!trimmed) {
    if (options.allowEmpty) return "";
    throw new Error("UPI ID is required.");
  }
  if (trimmed.length > MAX_UPI_ID_LENGTH) {
    throw new Error(`UPI ID must be at most ${MAX_UPI_ID_LENGTH} characters.`);
  }
  if (!UPI_VPA_REGEX.test(trimmed)) {
    throw new Error("UPI ID must be a valid VPA (e.g., merchant@okicici).");
  }
  return trimmed;
}

export function validatePayeeName(payeeName: string): string {
  if (typeof payeeName !== "string") {
    throw new Error("Payee name must be a string.");
  }
  const trimmed = payeeName.trim();
  if (!trimmed) {
    throw new Error("Payee name is required.");
  }
  if (trimmed.length > MAX_PAYEE_NAME_LENGTH) {
    throw new Error(`Payee name must be at most ${MAX_PAYEE_NAME_LENGTH} characters.`);
  }
  return trimmed;
}

export function validateBillNote(billNote: string): string {
  if (typeof billNote !== "string") {
    throw new Error("Bill note must be a string.");
  }
  const trimmed = billNote.trim();
  if (trimmed.length > MAX_BILL_NOTE_LENGTH) {
    throw new Error(`Bill note must be at most ${MAX_BILL_NOTE_LENGTH} characters.`);
  }
  return trimmed;
}

export function validateUpiAmount(amount: number): number {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || Number(amount.toFixed(2)) <= 0) {
    throw new Error("UPI amount must be a finite positive number.");
  }
  return amount;
}

export function buildUpiUri(params: UpiUriParams): string {
  const upiId = validateUpiId(params.upiId);
  const payeeName = validatePayeeName(params.payeeName);
  const amount = validateUpiAmount(params.amount);
  const billNote = validateBillNote(params.billNote);

  const uri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payeeName)}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(billNote)}`;
  if (uri.length > MAX_UPI_URI_LENGTH) {
    throw new Error(`Encoded UPI URI exceeds maximum QR payload length of ${MAX_UPI_URI_LENGTH} characters.`);
  }
  return uri;
}

export function tryBuildUpiUri(params: UpiUriParams): SafeUpiUriResult {
  try {
    return { uri: buildUpiUri(params), error: null };
  } catch (error) {
    return {
      uri: null,
      error: error instanceof Error ? error.message : "Invalid UPI payment parameters.",
    };
  }
}
