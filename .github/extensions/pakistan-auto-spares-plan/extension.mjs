import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CanvasError, createCanvas, joinSession } from "@github/copilot-sdk/extension";
import declaration from "./extension.json" with { type: "json" };

const canvasId = declaration.canvases[0].id;
const copilotHome = process.env.COPILOT_HOME?.trim() || path.join(os.homedir(), ".copilot");
const dataDir = path.join(copilotHome, "extension-data", canvasId);
const stateFile = path.join(dataDir, "plan-state.json");
const gateIds = ["scope", "stage-1", "stage-2", "stage-3", "stage-4", "stage-5", "stage-6", "stage-7", "stage-8"];
const allowedStatuses = ["pending", "approved", "reconsider"];
const defaultState = {
  format: "pakistan-auto-spares-plan",
  version: 1,
  gates: {
    scope: "approved",
    "stage-1": "pending",
    "stage-2": "pending",
    "stage-3": "pending",
    "stage-4": "pending",
    "stage-5": "pending",
    "stage-6": "pending",
    "stage-7": "pending",
    "stage-8": "pending"
  }
};

function readState() {
  try {
    if (!fs.existsSync(stateFile)) {
      fs.mkdirSync(dataDir, { recursive: true });
      writeState(structuredClone(defaultState));
      return structuredClone(defaultState);
    }
    const state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    if (state.format !== defaultState.format || state.version !== 1 || state.gates === null || typeof state.gates !== "object" || Array.isArray(state.gates)) {
      throw new Error("Unrecognized plan state format");
    }
    for (const gateId of gateIds) {
      if (!allowedStatuses.includes(state.gates[gateId])) {
        throw new Error(`Invalid status for approval gate ${gateId}`);
      }
    }
    state.gates.scope = "approved";
    return state;
  } catch (error) {
    throw new CanvasError("invalid_plan_state", `Could not read plan state: ${error.message}`);
  }
}

function writeState(state) {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    const tempFile = `${stateFile}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify(state, null, 2), "utf8");
    fs.renameSync(tempFile, stateFile);
  } catch (error) {
    throw new CanvasError("plan_state_write_failed", `Could not persist plan state: ${error.message}`);
  }
}

const servers = new Map();

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

async function open({ instanceId }) {
  const existing = servers.get(instanceId);
  if (existing) return existing.url;

  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url || "/", "http://127.0.0.1");

    if (request.method === "GET" && url.pathname === "/api/state") {
      try {
        const state = readState();
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify(state));
      } catch (error) {
        response.writeHead(500, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ error: error.message }));
      }
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/gate") {
      try {
        let body = "";
        for await (const chunk of request) body += chunk;
        if (body.length > 4096) throw new Error("Gate update payload is too large");
        const input = JSON.parse(body);
        if (!input || typeof input.gateId !== "string" || typeof input.status !== "string" || !allowedStatuses.includes(input.status)) {
          throw new Error("Invalid gate update");
        }
        if (input.gateId === "scope") throw new Error("The current-scope gate cannot be changed");
        const state = readState();
        if (!gateIds.includes(input.gateId)) throw new Error("Unknown approval gate");
        state.gates[input.gateId] = input.status;
        writeState(state);
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify(state));
      } catch (error) {
        response.writeHead(error instanceof CanvasError ? 500 : 400, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ error: error.message }));
      }
      return;
    }

    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/plan.html")) {
      const html = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "plan.html"), "utf8");
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(html);
      return;
    }

    response.writeHead(404, { "Content-Type": "text/plain" });
    response.end("Not found");
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  const record = { server, url: `http://127.0.0.1:${address.port}/` };
  servers.set(instanceId, record);
  return record.url;
}

const actionHandlers = {
  set_gate_status: async ({ instanceId, input }) => {
    if (!input || typeof input.gateId !== "string" || typeof input.status !== "string") {
      throw new CanvasError("invalid_gate_update", "A gate ID and status are required.");
    }
    if (input.gateId === "scope") {
      throw new CanvasError("locked_gate", "The current-scope gate cannot be changed.");
    }
    if (!allowedStatuses.includes(input.status)) {
      throw new CanvasError("invalid_gate_status", "Status must be pending, approved, or reconsider.");
    }
    const state = readState();
    if (!(input.gateId in state.gates)) {
      throw new CanvasError("unknown_gate", "Unknown approval gate.");
    }
    state.gates[input.gateId] = input.status;
    writeState(state);
    return state;
  }
};

await joinSession({
  canvases: declaration.canvases.map(canvas => createCanvas({
    ...canvas,
    actions: canvas.actions.map(action => ({
      ...action,
      handler: actionHandlers[action.name]
    })),
    open,
    onClose: async ({ instanceId }) => {
      const record = servers.get(instanceId);
      if (record) {
        await new Promise(resolve => record.server.close(resolve));
        servers.delete(instanceId);
      }
    }
  }))
});
