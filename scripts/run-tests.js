const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "quickpos-tests-"));

try {
  const tscBin = path.join(
    rootDir,
    "node_modules",
    ".bin",
    process.platform === "win32" ? "tsc.cmd" : "tsc"
  );

  const compileResult = spawnSync(
    tscBin,
    [
      "--module",
      "commonjs",
      "--target",
      "es2020",
      "--jsx",
      "react",
      "--esModuleInterop",
      "--skipLibCheck",
      "--outDir",
      tmpDir,
      path.join(rootDir, "components/AccessibleModal.tsx"),
      path.join(rootDir, "app/index.tsx"),
    ],
    { cwd: rootDir, stdio: "inherit" }
  );

  if (compileResult.status !== 0) {
    process.exit(compileResult.status ?? 1);
  }

  const testResult = spawnSync(
    process.execPath,
    ["--test", path.join(rootDir, "__tests__/AccessibleModal.test.js")],
    {
      cwd: rootDir,
      stdio: "inherit",
      env: {
        ...process.env,
        TEST_BUILD_DIR: tmpDir,
        NODE_PATH: path.join(rootDir, "node_modules"),
      },
    }
  );

  process.exit(testResult.status ?? 1);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
