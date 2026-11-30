/* eslint-disable no-console */
require("dotenv").config();
const { Sequelize, QueryTypes } = require("sequelize");

const sequelize = new Sequelize(process.env.PGDATABASE, process.env.PGUSER, process.env.PGPASSWORD, {
  host: process.env.PGHOST,
  port: process.env.PGPORT,
  dialect: "postgres",
  logging: false,
});

const EMAIL = process.argv[2] || "driverone@gmail.com";

async function q(sql, replacements = {}, transaction) {
  return sequelize.query(sql, {
    replacements,
    type: QueryTypes.SELECT,
    transaction,
  });
}

async function exec(sql, replacements = {}, transaction) {
  return sequelize.query(sql, { replacements, transaction });
}

async function main() {
  await sequelize.authenticate();

  const drivers = await q(
    `
    SELECT u.id, u.email, u.full_name, u.role, dp.id AS profile_id, dp.transporter_id
    FROM users u
    LEFT JOIN driver_profiles dp ON dp.user_id = u.id
    WHERE lower(u.email) = lower(:email)
    `,
    { email: EMAIL }
  );

  if (!drivers.length) {
    console.log("No user found for", EMAIL);
    await sequelize.close();
    return;
  }

  const driver = drivers[0];
  console.log("Clearing setup for", driver);

  // Find FK children of vehicles
  const fks = await q(`
    SELECT
      tc.table_name,
      kcu.column_name,
      ccu.table_name AS foreign_table_name
    FROM information_schema.table_constraints AS tc
    JOIN information_schema.key_column_usage AS kcu
      ON tc.constraint_name = kcu.constraint_name
     AND tc.table_schema = kcu.table_schema
    JOIN information_schema.constraint_column_usage AS ccu
      ON ccu.constraint_name = tc.constraint_name
     AND ccu.table_schema = tc.table_schema
    WHERE tc.constraint_type = 'FOREIGN KEY'
      AND ccu.table_name IN ('vehicles', 'driver_profiles', 'transporters')
    ORDER BY ccu.table_name, tc.table_name
  `);
  console.log("FK map:", JSON.stringify(fks, null, 2));

  const t = await sequelize.transaction();
  try {
    const transporterIds = new Set();
    if (driver.transporter_id) transporterIds.add(driver.transporter_id);
    const owned = await q(
      `SELECT id FROM transporters WHERE owner_user_id = :userId`,
      { userId: driver.id },
      t
    );
    owned.forEach((row) => transporterIds.add(row.id));
    const transporterIdList = [...transporterIds];

    let vehicleIds = [];
    if (transporterIdList.length) {
      const vehicles = await q(
        `SELECT id FROM vehicles WHERE transporter_id IN (:transporterIds)`,
        { transporterIds: transporterIdList },
        t
      );
      vehicleIds = vehicles.map((v) => v.id);
    }
    console.log("Vehicles:", vehicleIds);
    console.log("Transporters:", transporterIdList);

    if (vehicleIds.length) {
      // Delete known + discovered child rows for vehicles
      const vehicleChildTables = fks
        .filter((f) => f.foreign_table_name === "vehicles" && f.table_name !== "vehicles")
        .map((f) => ({ table: f.table_name, column: f.column_name }));

      for (const child of vehicleChildTables) {
        try {
          await exec(
            `DELETE FROM ${child.table} WHERE ${child.column} IN (:vehicleIds)`,
            { vehicleIds },
            t
          );
          console.log(`Deleted from ${child.table}`);
        } catch (err) {
          console.warn(`Skip ${child.table}:`, err.message);
        }
      }

      await exec(`DELETE FROM vehicles WHERE id IN (:vehicleIds)`, { vehicleIds }, t);
      console.log("Deleted vehicles");
    }

    if (driver.profile_id) {
      const profileChildren = fks
        .filter((f) => f.foreign_table_name === "driver_profiles" && f.table_name !== "driver_profiles")
        .map((f) => ({ table: f.table_name, column: f.column_name }));
      for (const child of profileChildren) {
        try {
          await exec(
            `DELETE FROM ${child.table} WHERE ${child.column} = :profileId`,
            { profileId: driver.profile_id },
            t
          );
        } catch (err) {
          console.warn(`Skip ${child.table}:`, err.message);
        }
      }
      await exec(`DELETE FROM driver_profiles WHERE id = :id`, { id: driver.profile_id }, t);
      console.log("Deleted driver_profile");
    }

    await exec(`DELETE FROM transporter_members WHERE user_id = :userId`, { userId: driver.id }, t);

    if (transporterIdList.length) {
      const transporterChildren = fks
        .filter((f) => f.foreign_table_name === "transporters" && f.table_name !== "transporters")
        .map((f) => ({ table: f.table_name, column: f.column_name }));
      for (const child of transporterChildren) {
        try {
          await exec(
            `DELETE FROM ${child.table} WHERE ${child.column} IN (:transporterIds)`,
            { transporterIds: transporterIdList },
            t
          );
          console.log(`Deleted from ${child.table}`);
        } catch (err) {
          console.warn(`Skip ${child.table}:`, err.message);
        }
      }
      await exec(
        `DELETE FROM transporters WHERE id IN (:transporterIds)`,
        { transporterIds: transporterIdList },
        t
      );
      console.log("Deleted transporters");
    }

    await exec(
      `
      UPDATE users
      SET
        profile_image_url = NULL,
        national_id_number = NULL,
        kra_pin = NULL,
        whatsapp_phone = NULL,
        role = CASE WHEN role = 'admin' THEN role ELSE 'customer' END
      WHERE id = :userId
      `,
      { userId: driver.id },
      t
    );

    await t.commit();
    console.log("Done. Cleared setup for", EMAIL);

    const types = await q(
      `SELECT id, code, name FROM vehicle_types WHERE COALESCE(is_active, true) = true ORDER BY name ASC`
    );
    console.log("Vehicle types:", JSON.stringify(types, null, 2));
  } catch (err) {
    await t.rollback();
    console.error("Clear failed:", err.message);
    throw err;
  } finally {
    await sequelize.close();
  }
}

main().catch(() => process.exit(1));
