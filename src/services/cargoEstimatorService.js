const { spawn } = require("child_process");
const path = require("path");

function estimateCargoWithPython({ item_name, quantity }) {
  return new Promise((resolve, reject) => {
    const pythonPath = process.env.PYTHON_BIN || "python";
    const scriptPath = path.join(__dirname, "..", "python", "cargo_estimator.py");
    const child = spawn(pythonPath, [scriptPath], { stdio: ["pipe", "pipe", "pipe"] });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(stderr || "Python estimator failed"));
      try {
        const parsed = JSON.parse(stdout);
        resolve(parsed);
      } catch (_error) {
        reject(new Error("Invalid estimator output"));
      }
    });

    child.stdin.write(JSON.stringify({ item_name, quantity }));
    child.stdin.end();
  });
}

module.exports = { estimateCargoWithPython };
