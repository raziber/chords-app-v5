import { AsyncLocalStorage } from "node:async_hooks";
import { channel } from "node:diagnostics_channel";
import { performance } from "node:perf_hooks";

// Each fetch owns its timings; diagnostic events never record URLs, headers, or addresses.
const scope = new AsyncLocalStorage();
const requests = new WeakMap();
const stamp = (state, name) => { if (state?.active && state[name] === undefined) state[name] = Math.round(performance.now() - state.started); };

channel("undici:request:create").subscribe(({ request }) => {
  const state = scope.getStore();
  if (state?.active) requests.set(request, state);
});
channel("undici:client:sendHeaders").subscribe(({ request }) => stamp(requests.get(request), "request_sent_ms"));
channel("undici:request:headers").subscribe(({ request }) => stamp(requests.get(request), "response_headers_ms"));
channel("net.client.socket").subscribe(({ socket }) => {
  const state = scope.getStore();
  if (!state?.active) return;
  stamp(state, "socket_created_ms");
  socket.once("lookup", () => stamp(state, "dns_completed_ms"));
  socket.once("connect", () => stamp(state, "tcp_connected_ms"));
  socket.once("secureConnect", () => stamp(state, "tls_connected_ms"));
});

/** Measures one fetch attempt using Node's socket and Undici events. Missing stages remain absent. */
export async function measureTab4uFetch(attempt, operation, log = console.info) {
  const state = { started: performance.now(), active: true };
  let outcome = "error";
  try {
    const result = await scope.run(state, operation);
    outcome = "success";
    return result;
  } finally {
    stamp(state, "total_ms");
    state.active = false;
    const { started, active, ...timings } = state;
    log(JSON.stringify({ event: "tab4u_fetch_timing", attempt, outcome, ...timings }));
  }
}
