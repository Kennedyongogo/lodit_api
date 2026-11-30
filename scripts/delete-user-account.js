/* eslint-disable no-console */
require("dotenv").config();
const { Sequelize, QueryTypes } = require("sequelize");

const sequelize = new Sequelize(process.env.PGDATABASE, process.env.PGUSER, process.env.PGPASSWORD, {
  host: process.env.PGHOST,
  port: process.env.PGPORT,
  dialect: "postgres",
  logging: false,
});

const EMAIL = process.argv[2];
if (!EMAIL) {
  console.error("Usage: node scripts/delete-user-account.js <email>");
  process.exit(1);
}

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

  const users = await q(
    `SELECT id, email, full_name, role FROM users WHERE lower(email) = lower(:email)`,
    { email: EMAIL }
  );
  if (!users.length) {
    console.log("No user found for", EMAIL);
    await sequelize.close();
    return;
  }

  const user = users[0];
  if (user.role === "admin") {
    console.error("Refusing to delete an admin account:", EMAIL);
    await sequelize.close();
    process.exit(1);
  }

  console.log("Deleting account:", user);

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
      AND ccu.table_name IN ('users', 'vehicles', 'driver_profiles', 'transporters')
    ORDER BY ccu.table_name, tc.table_name
  `);

  const t = await sequelize.transaction();
  try {
    const transporterIds = new Set();
    const profiles = await q(
      `SELECT id, transporter_id FROM driver_profiles WHERE user_id = :userId`,
      { userId: user.id },
      t
    );
    profiles.forEach((p) => {
      if (p.transporter_id) transporterIds.add(p.transporter_id);
    });

    const owned = await q(
      `SELECT id FROM transporters WHERE owner_user_id = :userId`,
      { userId: user.id },
      t
    );
    owned.forEach((row) => transporterIds.add(row.id));

    const memberships = await q(
      `SELECT transporter_id FROM transporter_members WHERE user_id = :userId`,
      { userId: user.id },
      t
    );
    memberships.forEach((row) => transporterIds.add(row.transporter_id));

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

    if (vehicleIds.length) {
      for (const child of fks.filter(
        (f) => f.foreign_table_name === "vehicles" && f.table_name !== "vehicles"
      )) {
        await exec(
          `DELETE FROM ${child.table_name} WHERE ${child.column_name} IN (:vehicleIds)`,
          { vehicleIds },
          t
        );
        console.log(`Cleared ${child.table_name}`);
      }
      await exec(`DELETE FROM vehicles WHERE id IN (:vehicleIds)`, { vehicleIds }, t);
      console.log("Deleted vehicles");
    }

    for (const child of fks.filter(
      (f) => f.foreign_table_name === "driver_profiles" && f.table_name !== "driver_profiles"
    )) {
      await exec(
        `DELETE FROM ${child.table_name} WHERE ${child.column_name} IN (SELECT id FROM driver_profiles WHERE user_id = :userId)`,
        { userId: user.id },
        t
      ).catch(() => null);
    }
    await exec(`DELETE FROM driver_profiles WHERE user_id = :userId`, { userId: user.id }, t);
    console.log("Deleted driver_profiles");

    await exec(`DELETE FROM transporter_members WHERE user_id = :userId`, { userId: user.id }, t);

    if (transporterIdList.length) {
      for (const child of fks.filter(
        (f) => f.foreign_table_name === "transporters" && f.table_name !== "transporters"
      )) {
        await exec(
          `DELETE FROM ${child.table_name} WHERE ${child.column_name} IN (:transporterIds)`,
          { transporterIds: transporterIdList },
          t
        ).catch((err) => console.warn(`Skip ${child.table_name}:`, err.message));
      }
      await exec(
        `DELETE FROM transporters WHERE id IN (:transporterIds)`,
        { transporterIds: transporterIdList },
        t
      );
      console.log("Deleted transporters");
    }

    // Remaining rows that reference users
    for (const child of fks.filter(
      (f) => f.foreign_table_name === "users" && f.table_name !== "users"
    )) {
      try {
        await exec(
          `DELETE FROM ${child.table_name} WHERE ${child.column_name} = :userId`,
          { userId: user.id },
          t
        );
        console.log(`Cleared ${child.table_name}.${child.column_name}`);
      } catch (err) {
        // Some tables may use SET NULL / restrict; try nulling first
        try {
          await exec(
            `UPDATE ${child.table_name} SET ${child.column_name} = NULL WHERE ${child.column_name} = :userId`,
            { userId: user.id },
            t
          );
          console.log(`Nulled ${child.table_name}.${child.column_name}`);
        } catch (err2) {
          console.warn(`Could not clear ${child.table_name}.${child.column_name}:`, err2.message);
          throw err2;
        }
      }
    }

    // Soft-delete aware: force hard delete
    await exec(`DELETE FROM users WHERE id = :userId`, { userId: user.id }, t);
    console.log("Deleted user account");

    await t.commit();
    console.log("Done. Account removed:", EMAIL);
  } catch (err) {
    await t.rollback();
    console.error("Delete failed:", err.message);
    throw err;
  } finally {
    await sequelize.close();
  }
}

main().catch(() => process.exit(1));
