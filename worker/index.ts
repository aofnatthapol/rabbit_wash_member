import { DurableObject } from "cloudflare:workers";
import api from "./api";
import { pushKeys } from "./push/config";
import { deliverPointPush } from "./push/delivery";

class ApiRuntime extends DurableObject<Env> {
  sendPointPush() {
    return deliverPointPush(this.env);
  }

  fetch(request: Request) {
    return api.fetch(request, this.env, {
      waitUntil: (promise) => this.ctx.waitUntil(promise),
      passThroughOnException() {},
      props: this.ctx.props,
    });
  }
}

// Keep the deployed SQLite namespace identity and migration tag when updating its code.
export { ApiRuntime as PasswordHasher };

export default {
  async scheduled(_event, env) {
    if (pushKeys(env)) await env.API_RUNTIME.getByName("point-push", { locationHint: "apac" }).sendPointPush();
  },

  async fetch(request, env) {
    const ip = request.headers.get("CF-Connecting-IP") ?? "local";
    let bucket = 0;
    for (const character of ip) bucket = ((bucket * 31) + character.charCodeAt(0)) >>> 0;
    const runtime = env.API_RUNTIME.getByName("api-" + (bucket % 8), { locationHint: "apac" });
    try {
      return await runtime.fetch(request);
    } catch {
      console.error({ event: "api_runtime_unavailable" });
      return Response.json({ error: "service_unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
  },
} satisfies ExportedHandler<Env>;
