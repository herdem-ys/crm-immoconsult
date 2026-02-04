const bcrypt = require("bcryptjs");
const { run, get } = require("./db");

async function seed() {
  const existing = await get("SELECT id FROM users WHERE email = ?", ["admin@immoconsult.local"]);
  if (existing) {
    console.log("Admin existiert bereits.");
    return;
  }
  const passwordHash = await bcrypt.hash("admin123", 12);
  await run(
    "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)",
    ["Admin", "admin@immoconsult.local", passwordHash, "admin"]
  );
  console.log("Admin erstellt: admin@immoconsult.local / admin123");
}

seed();
