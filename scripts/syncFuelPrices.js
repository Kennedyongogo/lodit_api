require("dotenv").config();
const { initializeModels, setupAssociations } = require("../src/models");
const { fetchLatestFuelPrices, upsertFuelPriceRows } = require("../src/services/fuelKenyaService");

async function run() {
  setupAssociations();
  await initializeModels();
  const data = await fetchLatestFuelPrices(process.argv[2]);
  const rows = await upsertFuelPriceRows(data);
  console.log(`Saved ${rows.length} fuel price rows`);
  process.exit(0);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
