const UPI_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

export function isValidUpiId(upiId: string): boolean {
  return UPI_REGEX.test(upiId.trim());
}

export function buildUpiUri(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  billNote: string;
}): string {
  const cleanId = params.upiId.trim();
  const safeName = params.payeeName.trim().slice(0, 60) || "QuickPOS";
  const safeNote = params.billNote.trim().slice(0, 50) || "Order";
  const safeAmount = Math.max(0, Number(params.amount) || 0).toFixed(2);

  const query = [
    `pa=${encodeURIComponent(cleanId)}`,
    `pn=${encodeURIComponent(safeName)}`,
    `am=${encodeURIComponent(safeAmount)}`,
    `cu=INR`,
    `tn=${encodeURIComponent(safeNote)}`,
  ].join("&");

  return `upi://pay?${query}`.slice(0, 500);
}
