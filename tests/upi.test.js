const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const QRCode = require("qrcode");

const {
  buildUpiUri,
  isValidUpiId,
  MAX_BILL_NOTE_LENGTH,
  MAX_PAYEE_NAME_LENGTH,
  MAX_UPI_ID_LENGTH,
  MAX_UPI_URI_LENGTH,
  tryBuildUpiUri,
  validateBillNote,
  validatePayeeName,
  validateUpiAmount,
  validateUpiId,
} = require("../.test-dist/lib/upi.js");

test("isValidUpiId accepts valid NPCI VPA formats and rejects malformed or oversized VPAs", () => {
  assert.equal(isValidUpiId("merchant@okicici"), true);
  assert.equal(isValidUpiId("9876543210@paytm"), true);
  assert.equal(isValidUpiId("spice.corner_1-2@ybl"), true);
  assert.equal(isValidUpiId("  merchant@okaxis  "), true);

  assert.equal(isValidUpiId(""), false);
  assert.equal(isValidUpiId("   "), false);
  assert.equal(isValidUpiId("not-a-valid-vpa"), false);
  assert.equal(isValidUpiId("a@okicici"), false);
  assert.equal(isValidUpiId("merchant@a"), false);
  assert.equal(isValidUpiId("merchant@bank123"), false);
  assert.equal(isValidUpiId("merchant name@okicici"), false);
  assert.equal(isValidUpiId("merchant@ok@icici"), false);
  assert.equal(isValidUpiId(`${"a".repeat(MAX_UPI_ID_LENGTH)}@okicici`), false);
});

test("validateUpiId supports allowEmpty for cash-only merchants", () => {
  assert.equal(validateUpiId("", { allowEmpty: true }), "");
  assert.equal(validateUpiId("   ", { allowEmpty: true }), "");
  assert.equal(validateUpiId("  cafe@okhdfcbank "), "cafe@okhdfcbank");
  assert.throws(() => validateUpiId(""), /UPI ID is required/i);
  assert.throws(() => validateUpiId("invalid-vpa", { allowEmpty: true }), /valid VPA/i);
});

test("validateUpiAmount rejects negative, zero, NaN, and non-finite amounts", () => {
  assert.equal(validateUpiAmount(100), 100);
  assert.equal(validateUpiAmount(0.01), 0.01);
  assert.equal(validateUpiAmount(125.5), 125.5);

  assert.throws(() => validateUpiAmount(-10), /finite positive/i);
  assert.throws(() => validateUpiAmount(0), /finite positive/i);
  assert.throws(() => validateUpiAmount(0.001), /finite positive/i);
  assert.throws(() => validateUpiAmount(Number.NaN), /finite positive/i);
  assert.throws(() => validateUpiAmount(Number.POSITIVE_INFINITY), /finite positive/i);
  assert.throws(() => validateUpiAmount(Number.NEGATIVE_INFINITY), /finite positive/i);
});

test("validatePayeeName and validateBillNote enforce length bounds", () => {
  assert.equal(validatePayeeName("  Spice Corner Cafe  "), "Spice Corner Cafe");
  assert.throws(() => validatePayeeName(""), /required/i);
  assert.throws(() => validatePayeeName("   "), /required/i);
  assert.throws(() => validatePayeeName("A".repeat(MAX_PAYEE_NAME_LENGTH + 1)), /at most/i);

  assert.equal(validateBillNote("QuickPOS Bill T1"), "QuickPOS Bill T1");
  assert.equal(validateBillNote(""), "");
  assert.throws(() => validateBillNote("N".repeat(MAX_BILL_NOTE_LENGTH + 1)), /at most/i);
});

test("buildUpiUri produces valid URI and stays within QR version-40 ECL M capacity", () => {
  const uri = buildUpiUri({
    upiId: "merchant@okicici",
    payeeName: "Spice Corner Cafe",
    amount: 245.5,
    billNote: "QuickPOS Bill T1",
  });
  assert.equal(
    uri,
    "upi://pay?pa=merchant%40okicici&pn=Spice%20Corner%20Cafe&am=245.50&cu=INR&tn=QuickPOS%20Bill%20T1"
  );
  assert.ok(uri.length <= MAX_UPI_URI_LENGTH);

  const qr = QRCode.create(uri, { errorCorrectionLevel: "M" });
  assert.ok(qr.modules.size > 0);

  // Max-length valid ASCII parameters still fit easily inside QR capacity
  const maxUpiId = `${"a".repeat(MAX_UPI_ID_LENGTH - 8)}@okicici`;
  const maxUri = buildUpiUri({
    upiId: maxUpiId,
    payeeName: "A".repeat(MAX_PAYEE_NAME_LENGTH),
    amount: 99999.99,
    billNote: "B".repeat(MAX_BILL_NOTE_LENGTH),
  });
  assert.ok(maxUri.length <= MAX_UPI_URI_LENGTH);
  const maxQr = QRCode.create(maxUri, { errorCorrectionLevel: "M" });
  assert.ok(maxQr.modules.size > 0);
});

test("buildUpiUri rejects invalid VPA, negative amount, oversized payeeName, and oversized encoded UTF-8 URI", () => {
  assert.throws(
    () =>
      buildUpiUri({
        upiId: "not-a-valid-vpa",
        payeeName: "Test Cafe",
        amount: -10,
        billNote: "QuickPOS Bill T1",
      }),
    /valid VPA/i
  );

  assert.throws(
    () =>
      buildUpiUri({
        upiId: "merchant@okicici",
        payeeName: "Test Cafe",
        amount: -10,
        billNote: "QuickPOS Bill T1",
      }),
    /finite positive/i
  );

  assert.throws(
    () =>
      buildUpiUri({
        upiId: "merchant@okicici",
        payeeName: "A".repeat(4000),
        amount: 100,
        billNote: "QuickPOS Bill T1",
      }),
    /at most/i
  );

  // 55 3-byte/4-byte UTF-8 emojis expand past MAX_UPI_URI_LENGTH when percent-encoded
  assert.throws(
    () =>
      buildUpiUri({
        upiId: "merchant@okicici",
        payeeName: "☕".repeat(55),
        amount: 100,
        billNote: "QuickPOS Bill T1",
      }),
    /maximum QR payload length/i
  );
});

test("tryBuildUpiUri returns error result without throwing for legacy malformed settings", () => {
  const badVpa = tryBuildUpiUri({
    upiId: "not-a-valid-vpa",
    payeeName: "Test Cafe",
    amount: 100,
    billNote: "QuickPOS Bill T1",
  });
  assert.equal(badVpa.uri, null);
  assert.match(badVpa.error ?? "", /valid VPA/i);

  const oversizedName = tryBuildUpiUri({
    upiId: "merchant@okicici",
    payeeName: "A".repeat(4000),
    amount: 100,
    billNote: "QuickPOS Bill T1",
  });
  assert.equal(oversizedName.uri, null);
  assert.match(oversizedName.error ?? "", /at most/i);

  const valid = tryBuildUpiUri({
    upiId: "merchant@okicici",
    payeeName: "Test Cafe",
    amount: 100,
    billNote: "QuickPOS Bill T1",
  });
  assert.equal(valid.error, null);
  assert.ok(valid.uri?.startsWith("upi://pay?"));
});

test("saveSettings enforces restaurant_name bounds and UPI ID validation while allowing blank UPI ID", () => {
  const savedRows = [];
  const mockDb = {
    execSync() {},
    getFirstSync() {
      return null;
    },
    getAllSync() {
      return [];
    },
    runSync(_sql, params) {
      savedRows.push(params);
    },
  };

  const originalLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === "expo-sqlite") {
      return {
        openDatabaseSync: () => mockDb,
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    const dbModule = require("../.test-dist/lib/db.js");

    assert.throws(
      () =>
        dbModule.saveSettings({
          restaurant_name: "A".repeat(4000),
          upi_id: "merchant@okicici",
          gst_rate: 5,
          table_count: 6,
        }),
      /at most/i
    );

    assert.throws(
      () =>
        dbModule.saveSettings({
          restaurant_name: "Test Cafe",
          upi_id: "not-a-valid-vpa",
          gst_rate: 5,
          table_count: 6,
        }),
      /valid VPA/i
    );

    // Cash-only merchant with blank UPI ID is valid
    dbModule.saveSettings({
      restaurant_name: "Cash Only Stall",
      upi_id: "   ",
      gst_rate: 0,
      table_count: 4,
    });

    // Valid merchant setup with UPI ID is valid
    dbModule.saveSettings({
      restaurant_name: "  Spice Corner Cafe  ",
      upi_id: "  merchant@okicici  ",
      gst_rate: 5,
      table_count: 6,
    });

    assert.equal(savedRows.length, 2);
    assert.deepEqual(savedRows[0], ["Cash Only Stall", "", 0, 4]);
    assert.deepEqual(savedRows[1], ["Spice Corner Cafe", "merchant@okicici", 5, 6]);
  } finally {
    Module._load = originalLoad;
  }
});
