import { createServer, type RequestListener, type ServerOptions } from "node:http";
import { setupPluginApiWebSocketServer } from "../realtime/plugin-api-ws.js";
import { setupRunnerPrpWebSocketServer } from "../realtime/runner-prp-ws.js";
import { registerLocalRuntimeApiServer } from "../runtime-api.js";

const SERVER_LIFECYCLE_LISTENER_LIMIT = 32;

/** Create the HTTP listener used by both production and custom launchers. */
export function createPaperclipHttpServer(
  listener: RequestListener,
  options: { apiUrl: string; httpOptions?: ServerOptions },
) {
  const server = createServer(options.httpOptions ?? {}, listener);
  // The controller deliberately uses the HTTP server's close event as its
  // process-lifetime cleanup boundary. Reserve capacity for those bounded,
  // independently owned cleanup hooks while retaining leak warnings above it.
  const currentListenerLimit = server.getMaxListeners();
  if (currentListenerLimit !== 0 && currentListenerLimit < SERVER_LIFECYCLE_LISTENER_LIMIT) {
    server.setMaxListeners(SERVER_LIFECYCLE_LISTENER_LIMIT);
  }
  registerLocalRuntimeApiServer(server);
  // Native execution uses the listener even when a launcher has no browser
  // realtime connection. Register it before any run can be admitted.
  setupRunnerPrpWebSocketServer(server);
  setupPluginApiWebSocketServer(server, listener);
  return server;
}
