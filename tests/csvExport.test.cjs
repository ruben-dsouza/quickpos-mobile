const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  CSV_EXPORT_BATCH_SIZE,
  CSV_HEADER,
  FIRST_PAGE_ORDERS_SQL,
  NEXT_PAGE_ORDERS_SQL,
  exportOrdersCsv,
  formatCsvChunk,
  runWithExportGuard,
} = require("../dist/tests/csvExport.js");

function makeDescendingOrders(count) {
  const rows = [];
  for (let i = count; i >= 1; i--) {
    const subtotal = Number(((i % 25) * 45 + 100).toFixed(2));
    const gst_amount = Number((subtotal * 0.05).toFixed(2));
    const total = Number((subtotal + gst_amount).toFixed(2));
    rows.push({
      id: i,
      table_label: `T-${(i % 12) + 1}`,
      subtotal,
      gst_amount,
      total,
      payment_mode: i % 2 === 0 ? "UPI" : "CASH",
      created_at: `2026-12-11 ${String(i % 24).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}:00`,
    });
  }
  return rows;
}

function legacyExportCsv(rows) {
  const header = "id,table_label,subtotal,gst_amount,total,payment_mode,created_at\n";
  const body = rows
    .map(
      (r) =>
        `${r.id},${r.table_label},${r.subtotal},${r.gst_amount},${r.total},${r.payment_mode},"${r.created_at}"`
    )
    .join("\n");
  return header + body;
}

function createMockDb(initialRows) {
  const rows = [...initialRows];
  const queries = [];

  const db = {
    async getAllAsync(sql, params) {
      queries.push({ sql, params });
      const descending = [...rows].sort((a, b) => b.id - a.id);
      if (sql === FIRST_PAGE_ORDERS_SQL) {
        const [limit] = params;
        return descending.slice(0, limit);
      }
      if (sql === NEXT_PAGE_ORDERS_SQL) {
        const [lastId, limit] = params;
        return descending.filter((r) => r.id < lastId).slice(0, limit);
      }
      throw new Error(`Unexpected SQL query: ${sql}`);
    },
  };

  return { db, rows, queries };
}

function createMockFileHandle() {
  const chunks = [];
  let closed = false;
  let writeCount = 0;

  return {
    handle: {
      async writeBytes(bytes) {
        if (closed) throw new Error("Cannot write to closed handle");
        writeCount += 1;
        chunks.push(new Uint8Array(bytes));
      },
      close() {
        closed = true;
      },
    },
    get closed() {
      return closed;
    },
    get writeCount() {
      return writeCount;
    },
    getText() {
      const totalLength = chunks.reduce((sum, c) => sum + c.byteLength, 0);
      const merged = new Uint8Array(totalLength);
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.byteLength;
      }
      return new TextDecoder().decode(merged);
    },
  };
}

describe("formatCsvChunk and byte-for-byte parity", () => {
  for (const count of [0, 1, 500, 1250]) {
    it(`matches legacy CSV output byte-for-byte for ${count} descending rows`, async () => {
      const orders = makeDescendingOrders(count);
      const expected = legacyExportCsv(orders);

      // Direct pure chunk formatter check
      let assembled = CSV_HEADER;
      for (let offset = 0; offset < orders.length; offset += CSV_EXPORT_BATCH_SIZE) {
        const page = orders.slice(offset, offset + CSV_EXPORT_BATCH_SIZE);
        assembled += formatCsvChunk(page, offset === 0);
      }
      assert.equal(assembled, expected);

      // Full async paginated export check
      const { db, queries } = createMockDb(orders);
      const mockFile = createMockFileHandle();
      const events = [];

      const uri = await exportOrdersCsv({
        db,
        openWriteHandle: () => {
          events.push("open");
          return {
            uri: "file:///documents/quickpos-sales.csv",
            handle: {
              writeBytes: (bytes) => mockFile.handle.writeBytes(bytes),
              close: () => {
                events.push("close");
                mockFile.handle.close();
              },
            },
          };
        },
        isSharingAvailable: async () => true,
        shareFile: async (sharedUri) => {
          assert.equal(mockFile.closed, true, "Handle must be closed before sharing");
          events.push(`share:${sharedUri}`);
        },
      });

      assert.equal(uri, "file:///documents/quickpos-sales.csv");
      assert.equal(mockFile.getText(), expected);
      assert.deepEqual(events, ["open", "close", "share:file:///documents/quickpos-sales.csv"]);

      // Verify explicit columns (no SELECT * or status)
      for (const q of queries) {
        assert.equal(q.sql.includes("SELECT *"), false);
        assert.equal(q.sql.includes("status"), false);
      }
    });
  }

  it("handles concurrent higher-id inserts without shifting or duplicating rows", async () => {
    const orders = makeDescendingOrders(600);
    const expected = legacyExportCsv(orders);
    const { db, rows } = createMockDb(orders);
    const mockFile = createMockFileHandle();

    let callCount = 0;
    const instrumentedDb = {
      async getAllAsync(sql, params) {
        callCount += 1;
        if (callCount === 2) {
          // Simulate a new order inserted while export is in progress
          rows.push({
            id: 601,
            table_label: "T-9",
            subtotal: 250,
            gst_amount: 12.5,
            total: 262.5,
            payment_mode: "UPI",
            created_at: "2026-12-11 22:45:00",
          });
        }
        return db.getAllAsync(sql, params);
      },
    };

    await exportOrdersCsv({
      db: instrumentedDb,
      openWriteHandle: () => ({
        uri: "file:///documents/quickpos-sales.csv",
        handle: mockFile.handle,
      }),
      isSharingAvailable: async () => false,
      shareFile: async () => {
        throw new Error("Should not share when unavailable");
      },
    });

    assert.equal(mockFile.getText(), expected);
  });

  it("closes file handle in finally when a write error occurs", async () => {
    const orders = makeDescendingOrders(10);
    const { db } = createMockDb(orders);
    let closed = false;
    let shared = false;

    await assert.rejects(
      exportOrdersCsv({
        db,
        openWriteHandle: () => ({
          uri: "file:///documents/quickpos-sales.csv",
          handle: {
            async writeBytes() {
              throw new Error("Disk full");
            },
            close() {
              closed = true;
            },
          },
        }),
        isSharingAvailable: async () => true,
        shareFile: async () => {
          shared = true;
        },
      }),
      /Disk full/
    );

    assert.equal(closed, true);
    assert.equal(shared, false);
  });
});

describe("concurrent exportCsv guard", () => {
  it("returns immediately on duplicate concurrent call without starting a second query or file write", async () => {
    const orders = makeDescendingOrders(50);
    const { db, queries } = createMockDb(orders);
    const exportingRef = { current: false };
    const stateHistory = [];
    const setIsExporting = (value) => stateHistory.push(value);

    let releaseFirstQuery;
    const firstQueryGate = new Promise((resolve) => {
      releaseFirstQuery = resolve;
    });

    let openCount = 0;
    let shareCount = 0;
    const mockFile = createMockFileHandle();

    const gatedDb = {
      async getAllAsync(sql, params) {
        await firstQueryGate;
        return db.getAllAsync(sql, params);
      },
    };

    const exportCsv = () =>
      runWithExportGuard(exportingRef, setIsExporting, async () => {
        await exportOrdersCsv({
          db: gatedDb,
          openWriteHandle: () => {
            openCount += 1;
            return {
              uri: "file:///documents/quickpos-sales.csv",
              handle: mockFile.handle,
            };
          },
          isSharingAvailable: async () => true,
          shareFile: async () => {
            shareCount += 1;
          },
        });
      });

    // Trigger twice concurrently
    const firstPromise = exportCsv();
    const secondResult = await exportCsv();

    assert.equal(secondResult, false, "Second concurrent call should return immediately");
    assert.equal(exportingRef.current, true);
    assert.equal(openCount, 1);

    releaseFirstQuery();
    const firstResult = await firstPromise;

    assert.equal(firstResult, true);
    assert.equal(exportingRef.current, false);
    assert.deepEqual(stateHistory, [true, false]);
    assert.equal(queries.length, 1);
    assert.equal(openCount, 1);
    assert.equal(shareCount, 1);
  });

  it("resets guard flags in finally when export or share fails so user can retry", async () => {
    const exportingRef = { current: false };
    const stateHistory = [];
    const setIsExporting = (value) => stateHistory.push(value);

    await assert.rejects(
      runWithExportGuard(exportingRef, setIsExporting, async () => {
        throw new Error("Share cancelled");
      }),
      /Share cancelled/
    );

    assert.equal(exportingRef.current, false);
    assert.deepEqual(stateHistory, [true, false]);

    // Retry succeeds
    let retried = false;
    const ran = await runWithExportGuard(exportingRef, setIsExporting, async () => {
      retried = true;
    });
    assert.equal(ran, true);
    assert.equal(retried, true);
    assert.equal(exportingRef.current, false);
  });
});
