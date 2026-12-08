export function buildUpiUri(params: { upiId: string; payeeName: string; amount: number; billNote: string }) {
  const { upiId, payeeName, amount, billNote } = params;
  return `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payeeName)}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(billNote)}`;
}
