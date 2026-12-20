const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const babel = require("@babel/core");
const React = require("react");
const TestRenderer = require("react-test-renderer");

const { act } = TestRenderer;

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function transpileFile(filePath) {
  const source = fs.readFileSync(filePath, "utf8");
  const result = babel.transformSync(source, {
    filename: filePath,
    presets: [["babel-preset-expo", { jsxRuntime: "classic" }]],
    plugins: ["@babel/plugin-transform-modules-commonjs"],
    babelrc: false,
    configFile: false,
  });
  return result.code;
}

function createHarness({ menuItems, settings }) {
  const counts = {
    screenRenders: 0,
    menuCardRenders: new Map(),
    totalMenuCardRenders: 0,
    qrCodeRenders: 0,
    buildUpiUriCalls: 0,
  };

  let currentMenu = [...menuItems];
  let currentSettings = { ...settings };
  const addedMenuItems = [];
  const updatedMenuItems = [];
  const deletedMenuItemIds = [];
  const openCarts = {};
  const savedCartCalls = [];
  const alertCalls = [];
  const dbRuns = [];
  const routerCalls = { push: [], replace: [] };
  const lastQrValues = [];

  const router = {
    push: (target) => routerCalls.push.push(target),
    replace: (target) => routerCalls.replace.push(target),
  };

  const mockReactNative = {
    Platform: { OS: "android" },
    StatusBar: { currentHeight: 24 },
    Alert: {
      alert: (title, message, buttons) => {
        alertCalls.push({ title, message, buttons });
      },
    },
    StyleSheet: { create: (styles) => styles },
    View: (props) => React.createElement("View", props, props.children),
    Text: (props) => React.createElement("Text", props, props.children),
    TextInput: (props) => React.createElement("TextInput", props),
    ScrollView: (props) => React.createElement("ScrollView", props, props.children),
    Modal: (props) => React.createElement("Modal", props, props.children),
    TouchableOpacity: (props) => {
      if (props.style && !Array.isArray(props.style) && props.style.width === "48%") {
        counts.totalMenuCardRenders += 1;
        const nameChild = Array.isArray(props.children) ? props.children[1] : null;
        const label = nameChild && nameChild.props ? String(nameChild.props.children) : "unknown";
        counts.menuCardRenders.set(label, (counts.menuCardRenders.get(label) || 0) + 1);
      }
      return React.createElement("TouchableOpacity", props, props.children);
    },
    FlatList: (props) => {
      const {
        data = [],
        renderItem,
        keyExtractor,
        numColumns = 1,
        initialNumToRender = 10,
        ListEmptyComponent,
        ListFooterComponent,
        columnWrapperStyle,
        contentContainerStyle,
        style,
      } = props;

      const footer =
        typeof ListFooterComponent === "function"
          ? React.createElement(ListFooterComponent)
          : ListFooterComponent || null;

      if (!data.length) {
        const empty =
          typeof ListEmptyComponent === "function"
            ? React.createElement(ListEmptyComponent)
            : ListEmptyComponent || null;
        return React.createElement(
          "FlatList",
          { style, contentContainerStyle, numColumns, columnWrapperStyle },
          empty,
          footer
        );
      }

      const maxItems = Math.min(data.length, initialNumToRender * numColumns);
      const visibleItems = data.slice(0, maxItems);
      const rows = [];
      for (let i = 0; i < visibleItems.length; i += numColumns) {
        const rowItems = visibleItems.slice(i, i + numColumns);
        rows.push(
          React.createElement(
            "View",
            { key: `row-${i}`, style: columnWrapperStyle },
            rowItems.map((item, colIdx) => {
              const index = i + colIdx;
              const key = keyExtractor ? keyExtractor(item, index) : String(index);
              return React.createElement(React.Fragment, { key }, renderItem({ item, index }));
            })
          )
        );
      }

      return React.createElement(
        "FlatList",
        { style, contentContainerStyle, numColumns, columnWrapperStyle, mountedItemCount: visibleItems.length },
        rows,
        footer
      );
    },
  };

  const mockSafeArea = {
    useSafeAreaInsets: () => {
      counts.screenRenders += 1;
      return { top: 28, bottom: 0, left: 0, right: 0 };
    },
  };

  const mockExpoRouter = {
    useRouter: () => router,
    useFocusEffect: (effect) => {
      React.useEffect(() => effect(), [effect]);
    },
  };

  const mockQrCode = {
    __esModule: true,
    default: (props) => {
      counts.qrCodeRenders += 1;
      lastQrValues.push(props.value);
      return React.createElement("QRCode", props);
    },
  };

  const mockDb = {
    db: {
      runSync: (sql, params) => {
        dbRuns.push({ sql, params });
        return { lastInsertRowId: dbRuns.length };
      },
    },
    initDatabase: () => {},
    getSettings: () => currentSettings,
    getMenuItems: () => currentMenu,
    addMenuItem: (item) => {
      addedMenuItems.push(item);
      currentMenu = [{ id: currentMenu.length + 1, ...item }, ...currentMenu];
    },
    updateMenuItem: (item) => {
      updatedMenuItems.push(item);
      currentMenu = currentMenu.map((m) => (m.id === item.id ? item : m));
    },
    deleteMenuItem: (id) => {
      deletedMenuItemIds.push(id);
      currentMenu = currentMenu.filter((m) => m.id !== id);
    },
    loadOpenCarts: () => ({ ...openCarts }),
    saveOpenCart: (tableLabel, entries) => {
      savedCartCalls.push({ tableLabel, entries });
      if (!entries || entries.length === 0) {
        delete openCarts[tableLabel];
      } else {
        openCarts[tableLabel] = entries;
      }
    },
    getTodayAnalytics: () => ({ summary: { revenue: 500, orders: 4 }, split: [] }),
  };

  const realUpiPath = path.resolve(__dirname, "../lib/upi.ts");
  const upiTranspiled = transpileFile(realUpiPath);
  const upiMod = new Module(realUpiPath);
  upiMod._compile(upiTranspiled, realUpiPath);

  const spiedUpi = {
    isValidUpiId: (upiId) => upiMod.exports.isValidUpiId(upiId),
    buildUpiUri: (params) => {
      counts.buildUpiUriCalls += 1;
      return upiMod.exports.buildUpiUri(params);
    },
  };

  const realBrandPath = path.resolve(__dirname, "../constants/brand.ts");
  const brandTranspiled = transpileFile(realBrandPath);
  const brandMod = new Module(realBrandPath);
  brandMod._compile(brandTranspiled, realBrandPath);

  const indexPath = path.resolve(__dirname, "../app/index.tsx");
  const indexTranspiled = transpileFile(indexPath);

  const origLoad = Module._load;
  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === "react-native") return mockReactNative;
    if (request === "react-native-safe-area-context") return mockSafeArea;
    if (request === "expo-router") return mockExpoRouter;
    if (request === "react-native-qrcode-svg") return mockQrCode;
    if (request === "../lib/db") return mockDb;
    if (request === "../lib/upi") return spiedUpi;
    if (request === "../constants/brand") return brandMod.exports;
    return origLoad.call(this, request, parent, isMain);
  };

  let exportsObj;
  try {
    const indexMod = new Module(indexPath);
    indexMod.filename = indexPath;
    indexMod.paths = Module._nodeModulePaths(path.dirname(indexPath));
    indexMod._compile(indexTranspiled, indexPath);
    exportsObj = indexMod.exports;
  } finally {
    Module._load = origLoad;
  }

  return {
    QuickPOSScreen: exportsObj.default,
    counts,
    addedMenuItems,
    updatedMenuItems,
    deletedMenuItemIds,
    savedCartCalls,
    alertCalls,
    dbRuns,
    routerCalls,
    lastQrValues,
  };
}

function makeMenuItems(count) {
  return Array.from({ length: count }, (_, idx) => ({
    id: idx + 1,
    name: `Dish ${idx + 1}`,
    price: 50 + (idx % 5) * 10,
    cost: 20,
    category: "Menu",
    emoji: "☕",
    is_veg: idx % 2 === 0 ? 1 : 0,
  }));
}

function getTextContent(node) {
  return node
    .findAllByType("Text")
    .map((t) => (Array.isArray(t.props.children) ? t.props.children.join("") : String(t.props.children ?? "")))
    .join(" ");
}

test("virtualizes 100 menu items, isolates modal typing, memoizes MenuCard on cart taps, and defers BillModal QR/UPI", () => {
  const menu100 = makeMenuItems(100);
  const harness = createHarness({
    menuItems: menu100,
    settings: {
      restaurant_name: "Spice Cafe",
      upi_id: "spice@upi",
      gst_rate: 5,
      table_count: 6,
      is_configured: 1,
    },
  });

  let renderer;
  act(() => {
    renderer = TestRenderer.create(React.createElement(harness.QuickPOSScreen));
  });

  const root = renderer.root;

  // 1. Verify FlatList mounts only the initial viewport window (20 of 100 items) and preserves layout styles
  const flatList = root.findByType("FlatList");
  assert.equal(flatList.props.numColumns, 2);
  assert.deepEqual(flatList.props.columnWrapperStyle, { gap: 10 });
  assert.deepEqual(flatList.props.contentContainerStyle, { gap: 10 });
  assert.equal(flatList.props.mountedItemCount, 20);
  assert.ok(flatList.props.mountedItemCount < 100, "FlatList should virtualize off-screen dishes");

  const mountedCards = root
    .findAllByType("TouchableOpacity")
    .filter((node) => node.props.style && node.props.style.width === "48%");
  assert.equal(mountedCards.length, 20);

  // Verify buildUpiUri and QRCode have not run while BillModal is hidden
  assert.equal(harness.counts.buildUpiUriCalls, 0);
  assert.equal(harness.counts.qrCodeRenders, 0);

  // 2. Open AddDishModal and type 10 characters into TextInput
  const addMenuBtn = root
    .findAllByType("TouchableOpacity")
    .find((node) => getTextContent(node).includes("+ Add Dish"));
  assert.ok(addMenuBtn, "Expected '+ Add Dish' button");

  act(() => {
    addMenuBtn.props.onPress();
  });

  const screenRendersBeforeTyping = harness.counts.screenRenders;
  const menuCardRendersBeforeTyping = harness.counts.totalMenuCardRenders;

  const textInput = root
    .findAllByType("TextInput")
    .find((node) => node.props.placeholder && node.props.placeholder.includes("Dish Name"));
  assert.ok(textInput, "Expected dish name TextInput");
  const typedText = "PaneerRoll";
  assert.equal(typedText.length, 10);

  for (let i = 1; i <= typedText.length; i++) {
    act(() => {
      textInput.props.onChangeText(typedText.slice(0, i));
    });
  }

  assert.equal(
    harness.counts.screenRenders - screenRendersBeforeTyping,
    0,
    "Typing in AddDishModal must not re-render QuickPOSScreen"
  );
  assert.equal(
    harness.counts.totalMenuCardRenders - menuCardRendersBeforeTyping,
    0,
    "Typing in AddDishModal must not re-render MenuCard items"
  );

  // Submit new dish and verify it persists and resets input
  const submitDishBtn = root
    .findAllByType("TouchableOpacity")
    .find((node) => getTextContent(node).trim() === "✓ Add");
  assert.ok(submitDishBtn, "Expected '✓ Add' submit button");
  act(() => {
    submitDishBtn.props.onPress();
  });
  assert.equal(harness.addedMenuItems.length, 1);
  assert.equal(harness.addedMenuItems[0].name, "PaneerRoll");
  assert.equal(harness.addedMenuItems[0].price, 50);
  const dishNameInputAfterSubmit = root
    .findAllByType("TextInput")
    .find((node) => node.props.placeholder && node.props.placeholder.includes("Dish Name"));
  assert.equal(dishNameInputAfterSubmit.props.value, "");

  // 3. Tap a MenuCard to increment cart and assert other MenuCards record 0 extra renders & buildUpiUri stays at 0
  const cardsAfterAdd = root
    .findAllByType("TouchableOpacity")
    .filter((node) => node.props.style && node.props.style.width === "48%");
  const tappedCardLabel = String(cardsAfterAdd[0].props.children[1].props.children);
  const rendersBeforeTapByCard = new Map(harness.counts.menuCardRenders);
  const menuCardRendersBeforeTap = harness.counts.totalMenuCardRenders;

  act(() => {
    cardsAfterAdd[0].props.onPress();
  });
  act(() => {
    cardsAfterAdd[0].props.onPress();
  });

  // Only the tapped MenuCard re-renders (to update its qty badge); all other mounted MenuCards have 0 extra renders
  assert.equal(
    harness.counts.totalMenuCardRenders - menuCardRendersBeforeTap,
    2,
    "Only the tapped MenuCard should re-render once per tap to update its qty badge"
  );
  for (const [label, renderCount] of harness.counts.menuCardRenders.entries()) {
    const delta = renderCount - (rendersBeforeTapByCard.get(label) || 0);
    if (label === tappedCardLabel) {
      assert.equal(delta, 2, "Tapped MenuCard should re-render once per quantity increment");
    } else {
      assert.equal(delta, 0, `Untapped MenuCard (${label}) must not re-render when cart updates`);
    }
  }
  assert.equal(
    harness.counts.buildUpiUriCalls,
    0,
    "buildUpiUri must stay at 0 calls while BillModal is hidden"
  );
  assert.equal(
    harness.counts.qrCodeRenders,
    0,
    "QRCode must not render while BillModal is hidden"
  );

  // Verify single-pass cart summary text (2 items of ₹50 = ₹100 + 5% GST = ₹105.00)
  const screenText = getTextContent(root);
  assert.ok(screenText.includes("T1 • 2 items (incl. 5% GST)"), `Expected cart label in: ${screenText}`);
  assert.ok(screenText.includes("₹105.00"), `Expected grand total ₹105.00 in: ${screenText}`);

  // 4. Open BillModal with upi_id set and assert buildUpiUri and QRCode render only when QR is toggled visible
  const billBtn = root
    .findAllByType("TouchableOpacity")
    .find((node) => getTextContent(node).includes("View Bill"));
  assert.ok(billBtn, "Expected 'View Bill' button");

  act(() => {
    billBtn.props.onPress();
  });

  // QR is hidden by default in itemized bill review
  assert.equal(harness.counts.buildUpiUriCalls, 0);
  assert.equal(harness.counts.qrCodeRenders, 0);

  const screenRendersBeforeQrToggle = harness.counts.screenRenders;
  const showQrBtn = root
    .findAllByType("TouchableOpacity")
    .find((node) => getTextContent(node).includes("Show UPI QR Code"));
  assert.ok(showQrBtn, "Expected 'Show UPI QR Code' toggle button");

  act(() => {
    showQrBtn.props.onPress();
  });

  assert.equal(
    harness.counts.screenRenders - screenRendersBeforeQrToggle,
    0,
    "Toggling QR visibility inside BillModal must not re-render QuickPOSScreen"
  );
  assert.equal(harness.counts.buildUpiUriCalls, 1);
  assert.equal(harness.counts.qrCodeRenders, 1);
  assert.equal(root.findAllByType("QRCode").length, 1);
  assert.ok(harness.lastQrValues[0].includes("pa=spice%40upi"));
  assert.ok(harness.lastQrValues[0].includes("am=105.00"));

  // Settle order (closes BillModal)
  const settleUpiBtn = root
    .findAllByType("TouchableOpacity")
    .find((node) => getTextContent(node).includes("Settle UPI"));
  assert.ok(settleUpiBtn, "Expected 'Settle UPI' button");
  act(() => {
    settleUpiBtn.props.onPress();
  });

  assert.equal(harness.dbRuns.length, 2);
  assert.deepEqual(harness.dbRuns[0].params, ["T1", 100, 5, 105, "UPI"]);
  assert.deepEqual(harness.dbRuns[1].params, [1, "PaneerRoll", "☕", 2, 50, 100]);
  assert.equal(root.findAllByType("QRCode").length, 0, "QRCode must unmount when BillModal closes");

  // Add another item while BillModal is closed -> still no extra buildUpiUri or QRCode renders
  const upiCallsAfterClose = harness.counts.buildUpiUriCalls;
  const qrRendersAfterClose = harness.counts.qrCodeRenders;
  act(() => {
    cardsAfterAdd[0].props.onPress();
  });
  assert.equal(harness.counts.buildUpiUriCalls, upiCallsAfterClose);
  assert.equal(harness.counts.qrCodeRenders, qrRendersAfterClose);

  act(() => {
    renderer.unmount();
  });
});

test("handles empty upi_id fallback, per-table carts, and itemized stepper parity", () => {
  const harness = createHarness({
    menuItems: makeMenuItems(3),
    settings: {
      restaurant_name: "Corner Tea",
      upi_id: "",
      gst_rate: 0,
      table_count: 4,
      is_configured: 1,
    },
  });

  let renderer;
  act(() => {
    renderer = TestRenderer.create(React.createElement(harness.QuickPOSScreen));
  });

  const root = renderer.root;

  // Odd-count menu (3 items) preserves width: "48%" on every card
  const cards = root
    .findAllByType("TouchableOpacity")
    .filter((node) => node.props.style && node.props.style.width === "48%");
  assert.equal(cards.length, 3);

  // Tap first card on T1, switch to T2, verify T2 has empty cart and T1 stays occupied
  act(() => {
    cards[0].props.onPress();
  });
  const t2Chip = root
    .findAllByType("TouchableOpacity")
    .find((node) => getTextContent(node).trim() === "T2");
  assert.ok(t2Chip, "Expected T2 chip");
  act(() => {
    t2Chip.props.onPress();
  });
  assert.ok(getTextContent(root).includes("T1 (1)"), "Expected T1 chip to keep occupied count");
  assert.ok(!getTextContent(root).includes("View Bill"), "Expected T2 cart bar to be hidden when empty");

  // Switch back to T1 and open BillModal with empty upi_id
  const t1Chip = root
    .findAllByType("TouchableOpacity")
    .find((node) => getTextContent(node).includes("T1 (1)"));
  act(() => {
    t1Chip.props.onPress();
  });
  const billBtn = root
    .findAllByType("TouchableOpacity")
    .find((node) => getTextContent(node).includes("View Bill"));
  act(() => {
    billBtn.props.onPress();
  });

  const showQrBtn = root
    .findAllByType("TouchableOpacity")
    .find((node) => getTextContent(node).includes("Show UPI QR Code"));
  act(() => {
    showQrBtn.props.onPress();
  });

  assert.equal(harness.counts.buildUpiUriCalls, 0);
  assert.equal(harness.counts.qrCodeRenders, 0);

  const noUpiBtn = root
    .findAllByType("TouchableOpacity")
    .find((node) => getTextContent(node).includes("No UPI ID set yet"));
  assert.ok(noUpiBtn, "Expected noUpiBox when upi_id is empty");

  act(() => {
    noUpiBtn.props.onPress();
  });

  assert.deepEqual(harness.routerCalls.push, ["/setup"]);
  const modals = root.findAllByType("Modal");
  const billModal = modals[1];
  assert.equal(billModal.props.visible, false);

  act(() => {
    renderer.unmount();
  });
});

test("renders ListEmptyComponent when menu is empty", () => {
  const harness = createHarness({
    menuItems: [],
    settings: {
      restaurant_name: "Empty Cafe",
      upi_id: "cafe@upi",
      gst_rate: 5,
      table_count: 2,
      is_configured: 1,
    },
  });

  let renderer;
  act(() => {
    renderer = TestRenderer.create(React.createElement(harness.QuickPOSScreen));
  });

  const screenText = getTextContent(renderer.root);
  assert.ok(screenText.includes("No menu items yet"));

  act(() => {
    renderer.unmount();
  });
});

test("supports search/category filtering, open cart persistence, edit/delete dish, and invalid UPI validation", () => {
  const harness = createHarness({
    menuItems: [
      { id: 1, name: "Masala Chai", price: 20, cost: 8, category: "Beverages", emoji: "☕", is_veg: 1 },
      { id: 2, name: "Masala Dosa", price: 70, cost: 28, category: "Mains", emoji: "🫓", is_veg: 1 },
    ],
    settings: {
      restaurant_name: "Corner Tea",
      upi_id: "invalid-upi",
      gst_rate: 5,
      table_count: 2,
      is_configured: 1,
    },
  });

  let renderer;
  act(() => {
    renderer = TestRenderer.create(React.createElement(harness.QuickPOSScreen));
  });

  const root = renderer.root;

  // Filter by search query
  const searchInput = root
    .findAllByType("TextInput")
    .find((node) => node.props.placeholder === "Search dishes...");
  assert.ok(searchInput, "Expected search TextInput");

  act(() => {
    searchInput.props.onChangeText("Dosa");
  });
  let cards = root
    .findAllByType("TouchableOpacity")
    .filter((node) => node.props.style && node.props.style.width === "48%");
  assert.equal(cards.length, 1);
  assert.ok(getTextContent(cards[0]).includes("Masala Dosa"));

  // No matching dishes empty state
  act(() => {
    searchInput.props.onChangeText("NonExistentDish");
  });
  assert.ok(getTextContent(root).includes("No matching dishes"));

  // Clear search and tap card -> persists open cart
  act(() => {
    searchInput.props.onChangeText("");
  });
  cards = root
    .findAllByType("TouchableOpacity")
    .filter((node) => node.props.style && node.props.style.width === "48%");
  assert.equal(cards.length, 2);

  act(() => {
    cards[0].props.onPress();
  });
  assert.equal(harness.savedCartCalls.length, 1);
  assert.equal(harness.savedCartCalls[0].tableLabel, "T1");
  assert.equal(harness.savedCartCalls[0].entries[0].qty, 1);

  // Invalid UPI ID shows validation error in BillModal when QR toggled
  const billBtn = root
    .findAllByType("TouchableOpacity")
    .find((node) => getTextContent(node).includes("View Bill"));
  act(() => {
    billBtn.props.onPress();
  });
  const showQrBtn = root
    .findAllByType("TouchableOpacity")
    .find((node) => getTextContent(node).includes("Show UPI QR Code"));
  act(() => {
    showQrBtn.props.onPress();
  });
  assert.equal(harness.counts.buildUpiUriCalls, 0);
  assert.ok(getTextContent(root).includes("Invalid UPI ID format. Tap to fix in Setup."));

  const closeBillBtn = root
    .findAllByType("TouchableOpacity")
    .find((node) => getTextContent(node).trim() === "✕");
  act(() => {
    closeBillBtn.props.onPress();
  });

  // Long-press dish card opens edit modal, updates dish, and supports delete confirmation
  act(() => {
    cards[0].props.onLongPress();
  });
  assert.ok(getTextContent(root).includes('Edit "Masala Chai"'));

  const deleteBtn = root
    .findAllByType("TouchableOpacity")
    .find((node) => getTextContent(node).trim() === "Delete");
  assert.ok(deleteBtn, "Expected Delete button in edit mode");
  act(() => {
    deleteBtn.props.onPress();
  });
  assert.equal(harness.alertCalls.length, 1);
  const confirmDelete = harness.alertCalls[0].buttons.find((b) => b.text === "Delete");
  act(() => {
    confirmDelete.onPress();
  });
  assert.deepEqual(harness.deletedMenuItemIds, [1]);

  act(() => {
    renderer.unmount();
  });
});
