/* eslint-disable no-console */
require("dotenv").config();
const { Sequelize } = require("sequelize");

const sequelize = new Sequelize(process.env.PGDATABASE, process.env.PGUSER, process.env.PGPASSWORD, {
  host: process.env.PGHOST,
  port: process.env.PGPORT,
  dialect: "postgres",
  logging: false,
});

async function main() {
  const mode = process.argv[2] || "list";
  const emailFilter = process.argv[3] || null;

  await sequelize.authenticate();

  const [drivers] = await sequelize.query(`
    SELECT
      u.id,
      u.email,
      u.full_name,
      u.role,
      u.profile_image_url,
      dp.id AS profile_id,
      dp.license_number,
      dp.transporter_id,
      dp.verification_status
    FROM users u
    LEFT JOIN driver_profiles dp ON dp.user_id = u.id
    WHERE u.role = 'driver' OR dp.id IS NOT NULL
    ORDER BY u.created_at DESC
  `);

  console.log("=== Drivers ===");
  console.log(JSON.stringify(drivers, null, 2));

  if (mode !== "clear") {
    await sequelize.close();
    return;
  }

  const targets = emailFilter
    ? drivers.filter((d) => String(d.email).toLowerCase() === String(emailFilter).toLowerCase())
    : drivers.filter((d) => d.profile_id);

  if (!targets.length) {
    console.log("No matching driver setup to clear.");
    await sequelize.close();
    return;
  }

  for (const driver of targets) {
    const t = await sequelize.transaction();
    try {
      const transporterIds = new Set();
      if (driver.transporter_id) transporterIds.add(driver.transporter_id);

      const [owned] = await sequelize.query(
        `SELECT id FROM transporters WHERE owner_user_id = :userId`,
        { replacements: { userId: driver.id }, transaction: t }
      );
      owned.forEach((row) => transporterIds.add(row.id));

      const transporterIdList = [...transporterIds];
      let vehicleIds = [];
      if (transporterIdList.length) {
        const [vehicles] = await sequelize.query(
          `SELECT id FROM vehicles WHERE transporter_id IN (:transporterIds)`,
          { replacements: { transporterIds: transporterIdList }, transaction: t }
        );
        vehicleIds = vehicles.map((v) => v.id);
      }

      if (vehicleIds.length) {
        await sequelize.query(`DELETE FROM vehicle_documents WHERE vehicle_id IN (:vehicleIds)`, {
          replacements: { vehicleIds },
          transaction: t,
        });
        await sequelize.query(`DELETE FROM vehicle_cost_profiles WHERE vehicle_id IN (:vehicleIds)`, {
          replacements: { vehicleIds },
          transaction: t,
        });
        await sequelize.query(
          `DELETE FROM vehicle_availabilities WHERE vehicle_id IN (:vehicleIds)`,
          {
            replacements: { vehicleIds },
            transaction: t,
          }
        ).catch(() => null);
        await sequelize.query(`DELETE FROM vehicles WHERE id IN (:vehicleIds)`, {
          replacements: { vehicleIds },
          transaction: t,
        });
      }

      if (driver.profile_id) {
        await sequelize.query(`DELETE FROM driver_profiles WHERE id = :id`, {
          replacements: { id: driver.profile_id },
          transaction: t,
        });
      }

      await sequelize.query(`DELETE FROM transporter_members WHERE user_id = :userId`, {
        replacements: { userId: driver.id },
        transaction: t,
      });

      if (transporterIdList.length) {
        await sequelize.query(`DELETE FROM transporters WHERE id IN (:transporterIds)`, {
          replacements: { transporterIds: transporterIdList },
          transaction: t,
        });
      }

      await sequelize.query(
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
        { replacements: { userId: driver.id }, transaction: t }
      );

      await t.commit();
      console.log(`Cleared setup for ${driver.email} (${driver.id})`);
    } catch (err) {
      await t.rollback();
      console.error(`Failed for ${driver.email}:`, err.message);
      throw err;
    }
  }

  const [types] = await sequelize.query(
    `SELECT id, code, name FROM vehicle_types WHERE is_active = true ORDER BY name ASC`
  );
  console.log("=== Vehicle types ===");
  console.log(JSON.stringify(types, null, 2));

  await sequelize.close();
}

main().catch(async (err) => {
  console.error(err);
  try {
    await sequelize.close();
  } catch (_e) {
    // ignore
  }
  process.exit(1);
});
