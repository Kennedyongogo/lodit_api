require("dotenv").config();
const { initializeModels, setupAssociations, Role } = require("../src/models");

const roles = [
  { code: "admin", name: "Admin" },
  { code: "customer", name: "Customer" },
  { code: "transporter_owner", name: "Transporter Owner" },
  { code: "fleet_manager", name: "Fleet Manager" },
  { code: "driver", name: "Driver" },
];

async function run() {
  setupAssociations();
  await initializeModels();
  for (const role of roles) {
    await Role.findOrCreate({ where: { code: role.code }, defaults: { ...role, is_system: true, is_active: true } });
  }
  console.log("Seeded LODIT roles");
  process.exit(0);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
