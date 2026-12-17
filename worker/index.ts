import { DurableObject } from "cloudflare:workers";
import api from "./api";
import { pushKeys } from "./push/config";
import { deliverShopPush } from "./push/delivery";
import { retainPointSlips } from "./slip-storage";

class ApiRuntime extends DurableObject<Env> {
  sendShopPush() {
    return deliverShopPush(this.env);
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

const shopShell = new HTMLRewriter()
  .on("head", { element: (head) => {
    head.append('<link rel="manifest" href="/shop.webmanifest"><link rel="apple-touch-icon" href="/icons/rabbit-wash-180.png">', { html: true });
  } })
  .on('meta[name="theme-color"]', { element: (meta) => { meta.setAttribute("content", "#939C80"); } })
  .on("title", { element: (title) => { title.setInnerContent("Rabbit Wash Shop"); } });

export default {
  scheduled(_event, env, ctx) {
    ctx.waitUntil(retainPointSlips(env));
    if (pushKeys(env)) ctx.waitUntil(env.API_RUNTIME.getByName("shop-push", { locationHint: "apac" }).sendShopPush());
  },

  async fetch(request, env) {
    if (!new URL(request.url).pathname.startsWith("/api/")) {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
      }
      const shell = await env.ASSETS.fetch(new Request(new URL("/", request.url), { method: request.method }));
      if (!shell.ok) return shell;
      const result = shopShell.transform(shell);
      const response = new Response(result.body, result);
      response.headers.delete("ETag");
      response.headers.set("Cache-Control", "no-cache");
      return response;
    }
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
