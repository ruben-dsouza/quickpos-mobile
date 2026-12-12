export const CSV_HEADER =
  "id,table_label,subtotal,gst_amount,total,payment_mode,created_at\n";

export const CSV_EXPORT_BATCH_SIZE = 500;

export const FIRST_PAGE_ORDERS_SQL =
  "SELECT id, table_label, subtotal, gst_amount, total, payment_mode, created_at FROM orders ORDER BY id DESC LIMIT ?";

export const NEXT_PAGE_ORDERS_SQL =
  "SELECT id, table_label, subtotal, gst_amount, total, payment_mode, created_at FROM orders WHERE id < ? ORDER BY id DESC LIMIT ?";

export interface OrderCsvRow {
  id: number;
  table_label: string;
  subtotal: number;
  gst_amount: number;
  total: number;
  payment_mode: string;
  created_at: string;
}

export interface AsyncOrdersDb {
  getAllAsync<T>(source: string, params: number[]): Promise<T[]>;
}

export interface CsvWriteHandle {
  writeBytes(bytes: Uint8Array): Promise<void>;
  close(): void;
}

export interface ExportOrdersCsvOptions {
  db: AsyncOrdersDb;
  openWriteHandle: () => { uri: string; handle: CsvWriteHandle };
  isSharingAvailable: () => Promise<boolean>;
  shareFile: (uri: string) => Promise<void>;
  batchSize?: number;
}

export function formatCsvRow(r: OrderCsvRow): string {
  return `${r.id},${r.table_label},${r.subtotal},${r.gst_amount},${r.total},${r.payment_mode},"${r.created_at}"`;
}

export function formatCsvChunk(rows: OrderCsvRow[], isFirstChunk: boolean): string {
  if (rows.length === 0) return "";
  const body = rows.map(formatCsvRow).join("\n");
  return isFirstChunk ? body : `\n${body}`;
}

export async function exportOrdersCsv(options: ExportOrdersCsvOptions): Promise<string> {
  const {
    db,
    openWriteHandle,
    isSharingAvailable,
    shareFile,
    batchSize = CSV_EXPORT_BATCH_SIZE,
  } = options;

  const encoder = new TextEncoder();
  const { uri, handle } = openWriteHandle();

  try {
    await handle.writeBytes(encoder.encode(CSV_HEADER));

    let lastId: number | null = null;
    let isFirstChunk = true;

    while (true) {
      const rows: OrderCsvRow[] =
        lastId === null
          ? await db.getAllAsync<OrderCsvRow>(FIRST_PAGE_ORDERS_SQL, [batchSize])
          : await db.getAllAsync<OrderCsvRow>(NEXT_PAGE_ORDERS_SQL, [lastId, batchSize]);

      if (rows.length === 0) break;

      const chunk = formatCsvChunk(rows, isFirstChunk);
      await handle.writeBytes(encoder.encode(chunk));

      isFirstChunk = false;
      lastId = rows[rows.length - 1].id;

      if (rows.length < batchSize) break;
    }
  } finally {
    handle.close();
  }

  if (await isSharingAvailable()) {
    await shareFile(uri);
  }

  return uri;
}

export async function runWithExportGuard(
  exportingRef: { current: boolean },
  setIsExporting: (value: boolean) => void,
  task: () => Promise<void>
): Promise<boolean> {
  if (exportingRef.current) return false;
  exportingRef.current = true;
  setIsExporting(true);
  try {
    await task();
    return true;
  } finally {
    exportingRef.current = false;
    setIsExporting(false);
  }
}
