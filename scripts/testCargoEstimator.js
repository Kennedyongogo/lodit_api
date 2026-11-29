const { estimateCargoWithPython } = require("../src/services/cargoEstimatorService");

async function run() {
  const result = await estimateCargoWithPython({ item_name: process.argv[2] || "sofa", quantity: Number(process.argv[3] || 1) });
  console.log(result);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
