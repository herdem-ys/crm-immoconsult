const dotenv = require("dotenv");
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { run, get, all } = require("./db");

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "change-me";

app.use(cors());
app.use(express.json());

function createToken(user) {
  return jwt.sign(
    {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
    JWT_SECRET,
    { expiresIn: "12h" }
  );
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) {
    res.status(401).json({ error: "Token fehlt." });
    return;
  }
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (error) {
    res.status(401).json({ error: "Ungültiges Token." });
  }
}

async function logActivity({ entityType, entityId, action, message, actorId }) {
  await run(
    "INSERT INTO activities (entity_type, entity_id, action, message, actor_id) VALUES (?, ?, ?, ?, ?)",
    [entityType, entityId, action, message, actorId]
  );
}

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

app.post("/api/auth/register", async (req, res) => {
  const { name, email, password, role } = req.body;
  if (!name || !email || !password) {
    res.status(400).json({ error: "Name, E-Mail und Passwort sind erforderlich." });
    return;
  }
  const existing = await get("SELECT id FROM users WHERE email = ?", [email]);
  if (existing) {
    res.status(409).json({ error: "E-Mail ist bereits registriert." });
    return;
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const result = await run(
    "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)",
    [name, email, passwordHash, role || "agent"]
  );
  const user = await get("SELECT id, name, email, role FROM users WHERE id = ?", [result.id]);
  res.status(201).json({ token: createToken(user), user });
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    res.status(400).json({ error: "E-Mail und Passwort sind erforderlich." });
    return;
  }
  const user = await get("SELECT * FROM users WHERE email = ?", [email]);
  if (!user) {
    res.status(401).json({ error: "Login fehlgeschlagen." });
    return;
  }
  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) {
    res.status(401).json({ error: "Login fehlgeschlagen." });
    return;
  }
  res.json({
    token: createToken(user),
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  });
});

app.get("/api/auth/me", requireAuth, async (req, res) => {
  const user = await get("SELECT id, name, email, role FROM users WHERE id = ?", [req.user.id]);
  res.json({ user });
});

app.get("/api/leads", requireAuth, async (req, res) => {
  const { status, search } = req.query;
  let query = "SELECT * FROM leads";
  const params = [];
  const conditions = [];
  if (status) {
    conditions.push("status = ?");
    params.push(status);
  }
  if (search) {
    conditions.push("(name LIKE ? OR interest LIKE ?)");
    params.push(`%${search}%`, `%${search}%`);
  }
  if (conditions.length) {
    query += ` WHERE ${conditions.join(" AND ")}`;
  }
  query += " ORDER BY updated_at DESC";
  const leads = await all(query, params);
  res.json({ leads });
});

app.post("/api/leads", requireAuth, async (req, res) => {
  const { name, interest, status, nextStep, source, ownerId, tags = [] } = req.body;
  if (!name || !interest || !status || !nextStep) {
    res.status(400).json({ error: "Pflichtfelder fehlen." });
    return;
  }
  const result = await run(
    "INSERT INTO leads (name, interest, status, next_step, source, owner_id) VALUES (?, ?, ?, ?, ?, ?)",
    [name, interest, status, nextStep, source || null, ownerId || req.user.id]
  );
  for (const tag of tags) {
    await run("INSERT OR IGNORE INTO lead_tags (lead_id, tag) VALUES (?, ?)", [result.id, tag]);
  }
  await logActivity({
    entityType: "lead",
    entityId: result.id,
    action: "create",
    message: `Lead ${name} erstellt`,
    actorId: req.user.id,
  });
  const lead = await get("SELECT * FROM leads WHERE id = ?", [result.id]);
  res.status(201).json({ lead });
});

app.get("/api/leads/:id", requireAuth, async (req, res) => {
  const lead = await get("SELECT * FROM leads WHERE id = ?", [req.params.id]);
  if (!lead) {
    res.status(404).json({ error: "Lead nicht gefunden." });
    return;
  }
  const notes = await all("SELECT * FROM lead_notes WHERE lead_id = ? ORDER BY created_at DESC", [
    req.params.id,
  ]);
  const tags = await all("SELECT tag FROM lead_tags WHERE lead_id = ?", [req.params.id]);
  res.json({ lead, notes, tags: tags.map((row) => row.tag) });
});

app.put("/api/leads/:id", requireAuth, async (req, res) => {
  const { name, interest, status, nextStep, source, ownerId } = req.body;
  const lead = await get("SELECT * FROM leads WHERE id = ?", [req.params.id]);
  if (!lead) {
    res.status(404).json({ error: "Lead nicht gefunden." });
    return;
  }
  await run(
    "UPDATE leads SET name = ?, interest = ?, status = ?, next_step = ?, source = ?, owner_id = ?, updated_at = datetime('now') WHERE id = ?",
    [
      name || lead.name,
      interest || lead.interest,
      status || lead.status,
      nextStep || lead.next_step,
      source || lead.source,
      ownerId || lead.owner_id,
      req.params.id,
    ]
  );
  await logActivity({
    entityType: "lead",
    entityId: req.params.id,
    action: "update",
    message: `Lead ${lead.name} aktualisiert`,
    actorId: req.user.id,
  });
  const updated = await get("SELECT * FROM leads WHERE id = ?", [req.params.id]);
  res.json({ lead: updated });
});

app.patch("/api/leads/:id/status", requireAuth, async (req, res) => {
  const { status } = req.body;
  if (!status) {
    res.status(400).json({ error: "Status fehlt." });
    return;
  }
  await run("UPDATE leads SET status = ?, updated_at = datetime('now') WHERE id = ?", [
    status,
    req.params.id,
  ]);
  await logActivity({
    entityType: "lead",
    entityId: req.params.id,
    action: "status",
    message: `Lead-Status auf ${status} gesetzt`,
    actorId: req.user.id,
  });
  const lead = await get("SELECT * FROM leads WHERE id = ?", [req.params.id]);
  res.json({ lead });
});

app.post("/api/leads/:id/notes", requireAuth, async (req, res) => {
  const { note } = req.body;
  if (!note) {
    res.status(400).json({ error: "Notiz fehlt." });
    return;
  }
  const result = await run(
    "INSERT INTO lead_notes (lead_id, note, author_id) VALUES (?, ?, ?)",
    [req.params.id, note, req.user.id]
  );
  await logActivity({
    entityType: "lead",
    entityId: req.params.id,
    action: "note",
    message: "Lead-Notiz erstellt",
    actorId: req.user.id,
  });
  const created = await get("SELECT * FROM lead_notes WHERE id = ?", [result.id]);
  res.status(201).json({ note: created });
});

app.put("/api/leads/:id/tags", requireAuth, async (req, res) => {
  const { tags } = req.body;
  if (!Array.isArray(tags)) {
    res.status(400).json({ error: "Tags müssen ein Array sein." });
    return;
  }
  await run("DELETE FROM lead_tags WHERE lead_id = ?", [req.params.id]);
  for (const tag of tags) {
    await run("INSERT INTO lead_tags (lead_id, tag) VALUES (?, ?)", [req.params.id, tag]);
  }
  await logActivity({
    entityType: "lead",
    entityId: req.params.id,
    action: "tags",
    message: "Lead-Tags aktualisiert",
    actorId: req.user.id,
  });
  res.json({ tags });
});

app.delete("/api/leads/:id", requireAuth, async (req, res) => {
  await run("DELETE FROM leads WHERE id = ?", [req.params.id]);
  await logActivity({
    entityType: "lead",
    entityId: req.params.id,
    action: "delete",
    message: "Lead gelöscht",
    actorId: req.user.id,
  });
  res.status(204).send();
});

app.get("/api/tasks", requireAuth, async (req, res) => {
  const { status, ownerId } = req.query;
  let query = "SELECT * FROM tasks";
  const params = [];
  const conditions = [];
  if (status) {
    conditions.push("status = ?");
    params.push(status);
  }
  if (ownerId) {
    conditions.push("owner_id = ?");
    params.push(ownerId);
  }
  if (conditions.length) {
    query += ` WHERE ${conditions.join(" AND ")}`;
  }
  query += " ORDER BY due_date ASC";
  const tasks = await all(query, params);
  res.json({ tasks });
});

app.post("/api/tasks", requireAuth, async (req, res) => {
  const { title, dueDate, ownerId, priority, status, relatedType, relatedId } = req.body;
  if (!title || !dueDate || !priority) {
    res.status(400).json({ error: "Pflichtfelder fehlen." });
    return;
  }
  const result = await run(
    "INSERT INTO tasks (title, due_date, owner_id, priority, status, related_type, related_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [
      title,
      dueDate,
      ownerId || req.user.id,
      priority,
      status || "offen",
      relatedType || null,
      relatedId || null,
    ]
  );
  await logActivity({
    entityType: "task",
    entityId: result.id,
    action: "create",
    message: `Aufgabe ${title} erstellt`,
    actorId: req.user.id,
  });
  const task = await get("SELECT * FROM tasks WHERE id = ?", [result.id]);
  res.status(201).json({ task });
});

app.put("/api/tasks/:id", requireAuth, async (req, res) => {
  const { title, dueDate, ownerId, priority, status, relatedType, relatedId } = req.body;
  const task = await get("SELECT * FROM tasks WHERE id = ?", [req.params.id]);
  if (!task) {
    res.status(404).json({ error: "Aufgabe nicht gefunden." });
    return;
  }
  await run(
    "UPDATE tasks SET title = ?, due_date = ?, owner_id = ?, priority = ?, status = ?, related_type = ?, related_id = ? WHERE id = ?",
    [
      title || task.title,
      dueDate || task.due_date,
      ownerId || task.owner_id,
      priority || task.priority,
      status || task.status,
      relatedType || task.related_type,
      relatedId || task.related_id,
      req.params.id,
    ]
  );
  await logActivity({
    entityType: "task",
    entityId: req.params.id,
    action: "update",
    message: `Aufgabe ${task.title} aktualisiert`,
    actorId: req.user.id,
  });
  const updated = await get("SELECT * FROM tasks WHERE id = ?", [req.params.id]);
  res.json({ task: updated });
});

app.delete("/api/tasks/:id", requireAuth, async (req, res) => {
  await run("DELETE FROM tasks WHERE id = ?", [req.params.id]);
  await logActivity({
    entityType: "task",
    entityId: req.params.id,
    action: "delete",
    message: "Aufgabe gelöscht",
    actorId: req.user.id,
  });
  res.status(204).send();
});

app.get("/api/properties", requireAuth, async (req, res) => {
  const { status, location } = req.query;
  let query = "SELECT * FROM properties";
  const params = [];
  const conditions = [];
  if (status) {
    conditions.push("status = ?");
    params.push(status);
  }
  if (location) {
    conditions.push("location LIKE ?");
    params.push(`%${location}%`);
  }
  if (conditions.length) {
    query += ` WHERE ${conditions.join(" AND ")}`;
  }
  query += " ORDER BY updated_at DESC";
  const properties = await all(query, params);
  res.json({ properties });
});

app.post("/api/properties", requireAuth, async (req, res) => {
  const { title, location, price, status, ownerName, bedrooms, area } = req.body;
  if (!title || !location || !price || !status || !ownerName) {
    res.status(400).json({ error: "Pflichtfelder fehlen." });
    return;
  }
  const result = await run(
    "INSERT INTO properties (title, location, price, status, owner_name, bedrooms, area) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [title, location, price, status, ownerName, bedrooms || null, area || null]
  );
  await logActivity({
    entityType: "property",
    entityId: result.id,
    action: "create",
    message: `Objekt ${title} erstellt`,
    actorId: req.user.id,
  });
  const property = await get("SELECT * FROM properties WHERE id = ?", [result.id]);
  res.status(201).json({ property });
});

app.put("/api/properties/:id", requireAuth, async (req, res) => {
  const { title, location, price, status, ownerName, bedrooms, area } = req.body;
  const property = await get("SELECT * FROM properties WHERE id = ?", [req.params.id]);
  if (!property) {
    res.status(404).json({ error: "Objekt nicht gefunden." });
    return;
  }
  await run(
    "UPDATE properties SET title = ?, location = ?, price = ?, status = ?, owner_name = ?, bedrooms = ?, area = ?, updated_at = datetime('now') WHERE id = ?",
    [
      title || property.title,
      location || property.location,
      price || property.price,
      status || property.status,
      ownerName || property.owner_name,
      bedrooms || property.bedrooms,
      area || property.area,
      req.params.id,
    ]
  );
  await logActivity({
    entityType: "property",
    entityId: req.params.id,
    action: "update",
    message: `Objekt ${property.title} aktualisiert`,
    actorId: req.user.id,
  });
  const updated = await get("SELECT * FROM properties WHERE id = ?", [req.params.id]);
  res.json({ property: updated });
});

app.delete("/api/properties/:id", requireAuth, async (req, res) => {
  await run("DELETE FROM properties WHERE id = ?", [req.params.id]);
  await logActivity({
    entityType: "property",
    entityId: req.params.id,
    action: "delete",
    message: "Objekt gelöscht",
    actorId: req.user.id,
  });
  res.status(204).send();
});

app.get("/api/clients", requireAuth, async (req, res) => {
  const { role } = req.query;
  let query = "SELECT * FROM clients";
  const params = [];
  if (role) {
    query += " WHERE role = ?";
    params.push(role);
  }
  query += " ORDER BY created_at DESC";
  const clients = await all(query, params);
  res.json({ clients });
});

app.post("/api/clients", requireAuth, async (req, res) => {
  const { name, role, email, phone, nextAction, assignedTo } = req.body;
  if (!name || !role || !email) {
    res.status(400).json({ error: "Pflichtfelder fehlen." });
    return;
  }
  const result = await run(
    "INSERT INTO clients (name, role, email, phone, next_action, assigned_to) VALUES (?, ?, ?, ?, ?, ?)",
    [name, role, email, phone || null, nextAction || null, assignedTo || req.user.id]
  );
  await logActivity({
    entityType: "client",
    entityId: result.id,
    action: "create",
    message: `Kontakt ${name} erstellt`,
    actorId: req.user.id,
  });
  const client = await get("SELECT * FROM clients WHERE id = ?", [result.id]);
  res.status(201).json({ client });
});

app.put("/api/clients/:id", requireAuth, async (req, res) => {
  const { name, role, email, phone, nextAction, assignedTo } = req.body;
  const client = await get("SELECT * FROM clients WHERE id = ?", [req.params.id]);
  if (!client) {
    res.status(404).json({ error: "Kontakt nicht gefunden." });
    return;
  }
  await run(
    "UPDATE clients SET name = ?, role = ?, email = ?, phone = ?, next_action = ?, assigned_to = ? WHERE id = ?",
    [
      name || client.name,
      role || client.role,
      email || client.email,
      phone || client.phone,
      nextAction || client.next_action,
      assignedTo || client.assigned_to,
      req.params.id,
    ]
  );
  await logActivity({
    entityType: "client",
    entityId: req.params.id,
    action: "update",
    message: `Kontakt ${client.name} aktualisiert`,
    actorId: req.user.id,
  });
  const updated = await get("SELECT * FROM clients WHERE id = ?", [req.params.id]);
  res.json({ client: updated });
});

app.delete("/api/clients/:id", requireAuth, async (req, res) => {
  await run("DELETE FROM clients WHERE id = ?", [req.params.id]);
  await logActivity({
    entityType: "client",
    entityId: req.params.id,
    action: "delete",
    message: "Kontakt gelöscht",
    actorId: req.user.id,
  });
  res.status(204).send();
});

app.get("/api/activities", requireAuth, async (req, res) => {
  const activities = await all(
    "SELECT * FROM activities ORDER BY created_at DESC LIMIT 200",
    []
  );
  res.json({ activities });
});

app.use((err, req, res, next) => {
  res.status(500).json({ error: "Serverfehler", details: err.message });
});

app.listen(PORT, () => {
  console.log(`CRM backend läuft auf Port ${PORT}`);
});
