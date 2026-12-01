const { sequelize } = require("../config/database");

async function columnExists(table, column) {
  const [rows] = await sequelize.query(
    `SELECT 1
     FROM information_schema.columns
     WHERE table_name = :table AND column_name = :column
     LIMIT 1`,
    { replacements: { table, column } }
  );
  return rows.length > 0;
}

async function addColumnIfMissing(table, column, ddl) {
  if (await columnExists(table, column)) return false;
  await sequelize.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
  return true;
}

async function ensureLogisticsSchema() {
  const added = [];

  const costCols = [
    ["rate_per_km", "DECIMAL(10,4)"],
    ["loading_fee", "DECIMAL(10,2)"],
    ["offloading_fee", "DECIMAL(10,2)"],
    ["waiting_fee_per_hour", "DECIMAL(10,2)"],
    ["night_surcharge_pct", "DECIMAL(5,2)"],
    ["return_trip_pct", "DECIMAL(5,2)"],
  ];
  for (const [col, ddl] of costCols) {
    if (await addColumnIfMissing("vehicle_cost_profiles", col, ddl)) {
      added.push(`vehicle_cost_profiles.${col}`);
    }
  }

  try {
    await sequelize.query("CREATE EXTENSION IF NOT EXISTS postgis");
    added.push("postgis");
  } catch (_err) {
    // optional
  }

  const { Goods, ImageEstimate, WeightVerification } = require("../models");
  for (const model of [Goods, ImageEstimate, WeightVerification]) {
    await model.sync();
  }

  // Additive columns for hybrid catalog
  const goodsCols = [
    ["subcategory", "VARCHAR(120)"],
    ["typical_weight_kg", "DECIMAL(10,2)"],
    ["weight_min_kg", "DECIMAL(10,2)"],
    ["weight_max_kg", "DECIMAL(10,2)"],
    ["weight_method", "VARCHAR(20) DEFAULT 'reference'"],
  ];
  for (const [col, ddl] of goodsCols) {
    if (await addColumnIfMissing("goods", col, ddl)) {
      added.push(`goods.${col}`);
    }
  }

  // Allow null density for reference-weight goods
  try {
    await sequelize.query(
      `ALTER TABLE goods ALTER COLUMN estimated_density DROP NOT NULL`
    );
  } catch (_err) {
    // already nullable or unsupported
  }

  // Hardcoded seed catalog removed. One-shot cleanup (set in .env then remove):
  // CLEAR_SEEDED_GOODS=true  → deactivate previously seeded default names
  // CLEAR_ALL_GOODS=true     → deactivate every goods row
  const clearAll = String(process.env.CLEAR_ALL_GOODS || "").toLowerCase() === "true";
  const clearSeeded =
    clearAll ||
    String(process.env.CLEAR_SEEDED_GOODS || "").toLowerCase() === "true";

  if (clearAll) {
    const [n] = await Goods.update({ is_active: false }, { where: { is_active: true } });
    added.push(`goods_deactivated_all:${n}`);
  } else if (clearSeeded) {
    const seededNames = [
      "portable mini refrigerator",
      "refrigerator",
      "washing machine",
      "microwave",
      "cooker",
      "dishwasher",
      "metal rod",
      "television",
      "generator",
      "sofa",
      "mattress",
      "office chair",
      "dining table",
      "wardrobe",
      "motorcycle",
      "gas cylinder",
      "cardboard carton",
      "maize sack",
      "cement bag",
      "sand / aggregate",
      "general cargo",
    ];
    const { Op } = require("sequelize");
    const [n] = await Goods.update(
      { is_active: false },
      { where: { name: { [Op.in]: seededNames }, is_active: true } }
    );
    added.push(`goods_deactivated_seeded:${n}`);
  }

  if (added.length) {
    console.log("Schema patches applied:", added.join(", "));
  }
}

module.exports = { ensureLogisticsSchema };
