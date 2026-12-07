import handler from "vinext/server/fetch-handler";
import { handleStations } from "../lib/stations.mjs";
import shell from "../lib/panel.html?raw";

export default {
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext) {
    const route = new URL(request.url).pathname;
    if (route.startsWith("/api/")) {
      const subject = request.headers.get("oai-authenticated-user-id");
      const headers = {"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
      if (!subject) return Response.json({error:"sign_in",message:"Войдите в аккаунт, которому доступен этот сайт."},{status:401,headers});
      if (!env.DB) return Response.json({error:"storage",message:"Хранилище недоступно."},{status:503,headers});
      return handleStations(request, env.DB, {subject});
    }
    if ((route === "/" || route === "/index.html") && (request.method === "GET" || request.method === "HEAD")) {
      return new Response(request.method === "HEAD" ? null : shell,{
        headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-cache","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"}
      });
    }
    return handler.fetch(request,env,ctx);
  }
};
