import { timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { config } from "./config.js";

const expected = Buffer.from(config.API_KEY);

function keyFrom(req: FastifyRequest): string | undefined {
  const h = req.headers.authorization;
  if (h?.startsWith("Bearer ")) return h.slice(7).trim();
  const x = req.headers["x-api-key"];
  return typeof x === "string" ? x : undefined;
}

/** Pilot: a single shared API key (Bearer or X-API-Key). */
export async function requireApiKey(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  const key = keyFrom(req);
  const got = Buffer.from(key ?? "");
  if (!key || got.length !== expected.length || !timingSafeEqual(got, expected)) {
    await reply.code(401).send({ error: "unauthorized", message: "A valid API key is required" });
  }
}
