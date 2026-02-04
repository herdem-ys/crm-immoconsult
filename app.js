const store = {
  get(key, fallback) {
    const raw = localStorage.getItem(key);
    if (!raw) {
      return fallback;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  },
};

const defaultData = {
  leads: [
    {
      id: "lead-1",
      name: "Sophie Lehmann",
      interest: "Penthouse · 3 Zimmer",
      status: "Neu",
      nextStep: "Exposé versenden",
    },
    {
      id: "lead-2",
      name: "Michael König",
      interest: "Reihenhaus",
      status: "Besichtigung",
      nextStep: "Besichtigung am Donnerstag",
    },
    {
      id: "lead-3",
      name: "Lena Hartmann",
      interest: "Anlageobjekt",
      status: "Verhandlung",
      nextStep: "Preisstrategie klären",
    },
  ],
  tasks: [
    {
      id: "task-1",
      title: "Rückruf: Familie Schmidt",
      due: "2024-05-10",
      owner: "Tobias Wolf",
      priority: "Hoch",
    },
    {
      id: "task-2",
      title: "Maklervertrag aktualisieren",
      due: "2024-05-14",
      owner: "Anna Meyer",
      priority: "Mittel",
    },
  ],
  properties: [
    {
      id: "prop-1",
      title: "Seeblick Villa",
      location: "Hamburg",
      price: 1250000,
      status: "Vermarktung",
      owner: "Familie Köhler",
    },
    {
      id: "prop-2",
      title: "City Loft",
      location: "Berlin",
      price: 650000,
      status: "Besichtigung",
      owner: "Daniel Kruse",
    },
  ],
  clients: [
    {
      id: "client-1",
      name: "Laura Becker",
      role: "Käufer",
      email: "laura.becker@beispiel.de",
      nextAction: "Finanzierungscheck anfordern",
    },
    {
      id: "client-2",
      name: "Oliver Jung",
      role: "Verkäufer",
      email: "oliver.jung@beispiel.de",
      nextAction: "Exposé-Entwurf freigeben",
    },
  ],
};

const state = {
  leads: store.get("crm-leads", defaultData.leads),
  tasks: store.get("crm-tasks", defaultData.tasks),
  properties: store.get("crm-properties", defaultData.properties),
  clients: store.get("crm-clients", defaultData.clients),
};

const pipelineStatuses = [
  "Neu",
  "Kontakt aufgenommen",
  "Besichtigung",
  "Verhandlung",
  "Abschluss",
];

const pipeline = document.getElementById("pipeline");
const taskList = document.getElementById("taskList");
const propertyTable = document.getElementById("propertyTable");
const clientList = document.getElementById("clientList");

const dialogButtons = document.querySelectorAll("[data-dialog-target]");
const closeButtons = document.querySelectorAll("[data-dialog-close]");

dialogButtons.forEach((button) => {
  const dialog = document.getElementById(button.dataset.dialogTarget);
  if (!dialog) {
    return;
  }
  button.addEventListener("click", () => dialog.showModal());
});

closeButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const dialog = button.closest("dialog");
    if (dialog) {
      dialog.close();
    }
  });
});

function renderPipeline() {
  pipeline.innerHTML = "";
  pipelineStatuses.forEach((status) => {
    const column = document.createElement("div");
    column.className = "pipeline-column";

    const heading = document.createElement("h4");
    heading.textContent = status;
    column.appendChild(heading);

    const leads = state.leads.filter((lead) => lead.status === status);
    if (leads.length === 0) {
      const empty = document.createElement("p");
      empty.className = "subtitle";
      empty.textContent = "Keine Leads";
      column.appendChild(empty);
    } else {
      leads.forEach((lead) => {
        const item = document.createElement("div");
        item.className = "pipeline-item";
        item.innerHTML = `
          <strong>${lead.name}</strong>
          <span>${lead.interest}</span>
          <span>Nächster Schritt: ${lead.nextStep}</span>
        `;
        column.appendChild(item);
      });
    }

    pipeline.appendChild(column);
  });
}

function renderTasks() {
  taskList.innerHTML = "";
  state.tasks
    .slice()
    .sort((a, b) => new Date(a.due) - new Date(b.due))
    .forEach((task) => {
      const item = document.createElement("li");
      item.innerHTML = `
        <strong>${task.title}</strong>
        <span>Fällig: ${task.due}</span>
        <span>Owner: ${task.owner}</span>
        <span>Priorität: ${task.priority}</span>
      `;
      taskList.appendChild(item);
    });
}

function renderProperties() {
  propertyTable.innerHTML = "";
  state.properties.forEach((property) => {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td><strong>${property.title}</strong></td>
      <td>${property.location}</td>
      <td>${property.price.toLocaleString("de-DE")} €</td>
      <td>${property.status}</td>
      <td>${property.owner}</td>
    `;
    propertyTable.appendChild(row);
  });
}

function renderClients() {
  clientList.innerHTML = "";
  state.clients.forEach((client) => {
    const card = document.createElement("article");
    card.className = "contact-card";
    card.innerHTML = `
      <strong>${client.name}</strong>
      <span>${client.role}</span>
      <span>${client.email}</span>
      <span>Nächste Aktion: ${client.nextAction}</span>
    `;
    clientList.appendChild(card);
  });
}

function persist() {
  store.set("crm-leads", state.leads);
  store.set("crm-tasks", state.tasks);
  store.set("crm-properties", state.properties);
  store.set("crm-clients", state.clients);
}

function resetForm(form) {
  form.reset();
}

function handleLeadSubmit(event) {
  event.preventDefault();
  const form = event.target;
  const data = Object.fromEntries(new FormData(form));
  state.leads.unshift({
    id: `lead-${Date.now()}`,
    name: data.name,
    interest: data.interest,
    status: data.status,
    nextStep: data.nextStep,
  });
  persist();
  renderPipeline();
  resetForm(form);
  form.closest("dialog").close();
}

function handleTaskSubmit(event) {
  event.preventDefault();
  const form = event.target;
  const data = Object.fromEntries(new FormData(form));
  state.tasks.unshift({
    id: `task-${Date.now()}`,
    title: data.title,
    due: data.due,
    owner: data.owner,
    priority: data.priority,
  });
  persist();
  renderTasks();
  resetForm(form);
}

function handlePropertySubmit(event) {
  event.preventDefault();
  const form = event.target;
  const data = Object.fromEntries(new FormData(form));
  state.properties.unshift({
    id: `prop-${Date.now()}`,
    title: data.title,
    location: data.location,
    price: Number(data.price),
    status: data.status,
    owner: data.owner,
  });
  persist();
  renderProperties();
  resetForm(form);
  form.closest("dialog").close();
}

function handleClientSubmit(event) {
  event.preventDefault();
  const form = event.target;
  const data = Object.fromEntries(new FormData(form));
  state.clients.unshift({
    id: `client-${Date.now()}`,
    name: data.name,
    role: data.role,
    email: data.email,
    nextAction: data.nextAction,
  });
  persist();
  renderClients();
  resetForm(form);
  form.closest("dialog").close();
}

function initForms() {
  document.getElementById("leadForm").addEventListener("submit", handleLeadSubmit);
  document.getElementById("taskForm").addEventListener("submit", handleTaskSubmit);
  document.getElementById("propertyForm").addEventListener("submit", handlePropertySubmit);
  document.getElementById("clientForm").addEventListener("submit", handleClientSubmit);
}

function init() {
  renderPipeline();
  renderTasks();
  renderProperties();
  renderClients();
  initForms();
}

init();
