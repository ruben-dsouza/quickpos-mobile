const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");
const React = require("react");
const TestRenderer = require("react-test-renderer");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const buildDir = process.env.TEST_BUILD_DIR;
if (!buildDir) {
  throw new Error("TEST_BUILD_DIR environment variable is required");
}

function createHostComponent(name) {
  const Component = React.forwardRef((props, ref) =>
    React.createElement(name, { ...props, ref }, props.children)
  );
  Component.displayName = name;
  return Component;
}

const ModalMock = (props) =>
  React.createElement("Modal", props, props.visible ? props.children : null);
ModalMock.displayName = "Modal";

const mockReactNative = {
  Alert: { alert: () => {} },
  Modal: ModalMock,
  Platform: { OS: "android" },
  Pressable: createHostComponent("Pressable"),
  ScrollView: createHostComponent("ScrollView"),
  Share: { share: async () => ({}) },
  StatusBar: { currentHeight: 24 },
  StyleSheet: {
    create: (styles) => styles,
    absoluteFill: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
    flatten: (style) =>
      Array.isArray(style)
        ? Object.assign({}, ...style.filter(Boolean))
        : style || {},
  },
  Text: createHostComponent("Text"),
  TextInput: createHostComponent("TextInput"),
  TouchableOpacity: createHostComponent("TouchableOpacity"),
  View: createHostComponent("View"),
};

const mockRouter = {
  push: () => {},
  replace: () => {},
};

const mockDbState = {
  settings: {
    restaurant_name: "Test Bistro",
    upi_id: "bistro@upi",
    gst_rate: 5,
    table_count: 4,
    is_configured: 1,
  },
  menu: [
    {
      id: 1,
      name: "Masala Chai",
      price: 100,
      cost: 40,
      category: "Menu",
      emoji: "☕",
      is_veg: 1,
    },
  ],
  runSyncCalls: [],
  addMenuItemCalls: [],
};

const mockDbModule = {
  db: {
    runSync: (...args) => {
      mockDbState.runSyncCalls.push(args);
      return { lastInsertRowId: mockDbState.runSyncCalls.length };
    },
  },
  initDatabase: () => {},
  getSettings: () => mockDbState.settings,
  getMenuItems: () => mockDbState.menu,
  getTodayAnalytics: () => ({ summary: { revenue: 0, orders: 0 }, split: [] }),
  loadOpenCarts: () => ({}),
  loadOpenKotStatuses: () => ({}),
  setTableKotStatus: () => {},
  saveOpenCart: () => {},
  addMenuItem: (item) => {
    mockDbState.addMenuItemCalls.push(item);
  },
  updateMenuItem: () => {},
  deleteMenuItem: () => {},
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "react-native") return mockReactNative;
  if (request === "lucide-react-native") {
    return { X: createHostComponent("LucideX") };
  }
  if (request === "react-native-safe-area-context") {
    return { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
  }
  if (request === "expo-router") {
    return {
      useRouter: () => mockRouter,
      useFocusEffect: (effect) => {
        React.useEffect(() => {
          const cleanup = effect();
          return cleanup;
        }, [effect]);
      },
    };
  }
  if (request === "react-native-qrcode-svg") {
    return createHostComponent("QRCode");
  }
  if (request === "../lib/db") {
    return mockDbModule;
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { AccessibleModal } = require(path.join(
  buildDir,
  "components/AccessibleModal.js"
));
const QuickPOSScreen = require(path.join(buildDir, "app/index.js")).default;

function getTextContent(node) {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (!node || !node.children) return "";
  return node.children.map(getTextContent).join("");
}

function findTouchableByText(root, label) {
  return root.find(
    (node) =>
      node.type === "TouchableOpacity" && getTextContent(node).includes(label)
  );
}

function resetMocks() {
  mockDbState.settings = {
    restaurant_name: "Test Bistro",
    upi_id: "bistro@upi",
    gst_rate: 5,
    table_count: 4,
    is_configured: 1,
  };
  mockDbState.runSyncCalls = [];
  mockDbState.addMenuItemCalls = [];
  mockRouter.push = () => {};
  mockRouter.replace = () => {};
}

test("AccessibleModal configures Modal, focus containment, header, 48x48 close button, and sibling backdrop", () => {
  let closeCount = 0;
  const onClose = () => {
    closeCount += 1;
  };

  let renderer;
  TestRenderer.act(() => {
    renderer = TestRenderer.create(
      React.createElement(
        AccessibleModal,
        {
          visible: true,
          onClose,
          title: "Checkout",
          animationType: "slide",
        },
        React.createElement(mockReactNative.Text, null, "Body content")
      )
    );
  });

  const modal = renderer.root.findByType("Modal");
  assert.equal(modal.props.visible, true);
  assert.equal(modal.props.transparent, true);
  assert.equal(modal.props.animationType, "slide");
  assert.equal(modal.props.onRequestClose, onClose);

  const backdrop = renderer.root.find(
    (node) =>
      node.type === mockReactNative.Pressable &&
      node.props.testID === "accessible-modal-backdrop"
  );
  assert.equal(backdrop.props.accessible, false);
  assert.equal(backdrop.props.onPress, onClose);

  const dialogCard = renderer.root.findByProps({
    accessibilityViewIsModal: true,
  });
  assert.equal(dialogCard.props.importantForAccessibility, "yes");

  // Backdrop must be a sibling behind the card, not an ancestor of the card
  const backdropAncestors = [];
  let cursor = dialogCard.parent;
  while (cursor) {
    backdropAncestors.push(cursor);
    cursor = cursor.parent;
  }
  assert.equal(backdropAncestors.includes(backdrop), false);

  const headerTitle = renderer.root.findByProps({ accessibilityRole: "header" });
  assert.equal(getTextContent(headerTitle), "Checkout");

  const closeButton = renderer.root.findByProps({
    accessibilityLabel: "Close dialog",
  });
  assert.equal(closeButton.props.accessibilityRole, "button");
  const closeStyle = mockReactNative.StyleSheet.flatten(closeButton.props.style);
  assert.equal(closeStyle.width, 48);
  assert.equal(closeStyle.height, 48);

  TestRenderer.act(() => {
    closeButton.props.onPress();
    modal.props.onRequestClose();
    backdrop.props.onPress();
  });
  assert.equal(closeCount, 3);

  TestRenderer.act(() => {
    renderer.unmount();
  });
});

test("Bill modal dismisses via close button, onRequestClose, and backdrop tap without settling order or clearing cart", () => {
  resetMocks();

  let renderer;
  TestRenderer.act(() => {
    renderer = TestRenderer.create(React.createElement(QuickPOSScreen));
  });

  // Add item to cart
  const menuCard = findTouchableByText(renderer.root, "Masala Chai");
  TestRenderer.act(() => {
    menuCard.props.onPress();
  });

  const openBillModal = () => {
    const billBtn = findTouchableByText(renderer.root, "View Bill");
    TestRenderer.act(() => {
      billBtn.props.onPress();
    });
  };

  const getBillModal = () =>
    renderer.root
      .findAllByType(AccessibleModal)
      .find((m) => m.props.title.includes("Itemized Bill"));

  // 1. Dismiss via header close button
  openBillModal();
  assert.equal(getBillModal().props.visible, true);

  const closeBtn = getBillModal().findByProps({
    accessibilityLabel: "Close dialog",
  });
  TestRenderer.act(() => {
    closeBtn.props.onPress();
  });
  assert.equal(getBillModal().props.visible, false);
  assert.equal(mockDbState.runSyncCalls.length, 0);
  assert.ok(findTouchableByText(renderer.root, "View Bill"));

  // 2. Dismiss via onRequestClose (Android Back / Escape)
  openBillModal();
  assert.equal(getBillModal().props.visible, true);
  TestRenderer.act(() => {
    getBillModal().findByType("Modal").props.onRequestClose();
  });
  assert.equal(getBillModal().props.visible, false);
  assert.equal(mockDbState.runSyncCalls.length, 0);
  assert.ok(findTouchableByText(renderer.root, "View Bill"));

  // 3. Dismiss via backdrop tap
  openBillModal();
  assert.equal(getBillModal().props.visible, true);
  const backdrop = getBillModal().findByProps({
    testID: "accessible-modal-backdrop",
  });
  TestRenderer.act(() => {
    backdrop.props.onPress();
  });
  assert.equal(getBillModal().props.visible, false);
  assert.equal(mockDbState.runSyncCalls.length, 0);
  assert.ok(findTouchableByText(renderer.root, "View Bill"));

  // 4. Verify payment buttons have accessibilityRole="button" and still settle order
  openBillModal();
  const qrToggleBtn = findTouchableByText(getBillModal(), "Show UPI QR Code");
  const settleCashBtn = findTouchableByText(getBillModal(), "Settle Cash");
  const settleUpiBtn = findTouchableByText(getBillModal(), "Settle UPI ✓");
  assert.equal(qrToggleBtn.props.accessibilityRole, "button");
  assert.equal(settleCashBtn.props.accessibilityRole, "button");
  assert.equal(settleUpiBtn.props.accessibilityRole, "button");

  TestRenderer.act(() => {
    settleCashBtn.props.onPress();
  });
  assert.equal(mockDbState.runSyncCalls.length, 2);
  assert.equal(getBillModal().props.visible, false);

  TestRenderer.act(() => {
    renderer.unmount();
  });
});

test("Bill modal missing UPI prompt closes modal and navigates to /setup without settling order", () => {
  resetMocks();
  mockDbState.settings.upi_id = "";
  const pushedRoutes = [];
  mockRouter.push = (route) => pushedRoutes.push(route);

  let renderer;
  TestRenderer.act(() => {
    renderer = TestRenderer.create(React.createElement(QuickPOSScreen));
  });

  TestRenderer.act(() => {
    findTouchableByText(renderer.root, "Masala Chai").props.onPress();
  });
  TestRenderer.act(() => {
    findTouchableByText(renderer.root, "View Bill").props.onPress();
  });

  const billModal = renderer.root
    .findAllByType(AccessibleModal)
    .find((m) => m.props.title.includes("Itemized Bill"));
  assert.equal(billModal.props.visible, true);

  TestRenderer.act(() => {
    findTouchableByText(billModal, "Show UPI QR Code").props.onPress();
  });

  const setupPrompt = findTouchableByText(billModal, "No UPI ID set yet");
  assert.equal(setupPrompt.props.accessibilityRole, "button");
  TestRenderer.act(() => {
    setupPrompt.props.onPress();
  });

  assert.equal(billModal.props.visible, false);
  assert.deepEqual(pushedRoutes, ["/setup"]);
  assert.equal(mockDbState.runSyncCalls.length, 0);

  TestRenderer.act(() => {
    renderer.unmount();
  });
});

test("Add-dish modal dismisses via onRequestClose, header close button, and Cancel without calling addMenuItem", () => {
  resetMocks();

  let renderer;
  TestRenderer.act(() => {
    renderer = TestRenderer.create(React.createElement(QuickPOSScreen));
  });

  const openAddModal = () => {
    const addBtn = findTouchableByText(renderer.root, "+ Add Dish");
    TestRenderer.act(() => {
      addBtn.props.onPress();
    });
  };

  const getAddModal = () =>
    renderer.root
      .findAllByType(AccessibleModal)
      .find((m) => m.props.title.includes("Add Dish to"));

  // 1. Dismiss via onRequestClose
  openAddModal();
  assert.equal(getAddModal().props.visible, true);

  const cancelBtn = findTouchableByText(getAddModal(), "Cancel");
  const submitBtn = findTouchableByText(getAddModal(), "✓ Add");
  assert.equal(cancelBtn.props.accessibilityRole, "button");
  assert.equal(submitBtn.props.accessibilityRole, "button");

  TestRenderer.act(() => {
    getAddModal().findByType("Modal").props.onRequestClose();
  });
  assert.equal(getAddModal().props.visible, false);
  assert.equal(mockDbState.addMenuItemCalls.length, 0);

  // 2. Dismiss via header close button
  openAddModal();
  assert.equal(getAddModal().props.visible, true);
  TestRenderer.act(() => {
    getAddModal()
      .findByProps({ accessibilityLabel: "Close dialog" })
      .props.onPress();
  });
  assert.equal(getAddModal().props.visible, false);
  assert.equal(mockDbState.addMenuItemCalls.length, 0);

  // 3. Dismiss via Cancel footer button
  openAddModal();
  assert.equal(getAddModal().props.visible, true);
  TestRenderer.act(() => {
    findTouchableByText(getAddModal(), "Cancel").props.onPress();
  });
  assert.equal(getAddModal().props.visible, false);
  assert.equal(mockDbState.addMenuItemCalls.length, 0);

  TestRenderer.act(() => {
    renderer.unmount();
  });
});
