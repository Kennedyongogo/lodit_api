const { sequelize } = require("../config/database");
const { DEFAULT_GOODS } = require("./goodsCatalog");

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

  let upserts = 0;
  for (const g of DEFAULT_GOODS) {
    const [row, created] = await Goods.findOrCreate({
      where: { name: g.name },
      defaults: {
        ...g,
        density_unit: "kg_per_m3",
        is_active: true,
      },
    });
    if (!created) {
      await row.update({
        category: g.category,
        subcategory: g.subcategory,
        aliases: g.aliases,
        typical_length_cm: g.typical_length_cm,
        typical_width_cm: g.typical_width_cm,
        typical_height_cm: g.typical_height_cm,
        typical_weight_kg: g.typical_weight_kg,
        weight_min_kg: g.weight_min_kg,
        weight_max_kg: g.weight_max_kg,
        weight_method: g.weight_method,
        estimated_density: g.estimated_density,
        yolo_labels: g.yolo_labels,
        is_active: true,
      });
    }
    upserts += 1;
  }
  added.push(`goods_upserted:${upserts}`);

  if (added.length) {
    console.log("Schema patches applied:", added.join(", "));
  }
}

module.exports = { ensureLogisticsSchema, DEFAULT_GOODS };
