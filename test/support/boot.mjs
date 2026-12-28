/** Boots the real dashboard against a throwaway database and a stub gateway. */
import { B } from "./env.mjs";

export async function boot({ port, dbPath, guildId, ownerId, viewerId }) {
  process.env.DISCORD_TOKEN = "x";
  process.env.CLIENT_ID = "111111111111111111";
  process.env.DISCORD_CLIENT_SECRET = "s";
  process.env.WEB_GUILD_ID = guildId;
  process.env.WEB_ENABLED = "true";
  process.env.WEB_PUBLIC_URL = `http://localhost:${port}`;
  process.env.WEB_PORT = String(port);
  process.env.WEB_HOST = "127.0.0.1";
  process.env.DATABASE_PATH = dbPath;

  const { openDatabase } = await import(`${B}/db/schema.js`);
  openDatabase(dbPath);
  const store = await import(`${B}/db/store.js`);
  const collection = (entries) => Object.assign(new Map(entries), { map(fn) { return [...this.values()].map(fn); } });
  const member = {
    id: viewerId,
    displayName: "Nick Kuro",
    displayAvatarURL: () => "https://example.invalid/avatar.png",
    user: { id: viewerId, tag: "nick", username: "nick" },
    roles: { cache: new Map() },
    permissions: { has: () => true },
  };
  const guild = {
    id: guildId, ownerId,
    members: { fetch: async () => member, cache: collection([[viewerId, member]]) },
    channels: { cache: collection([]) },
    roles: { cache: collection([]) },
  };
  member.guild = guild;
  const client = {
    guilds: { cache: new Map([[guildId, guild]]), fetch: async () => guild },
    channels: { fetch: async () => null },
    users: { fetch: async (id) => ({ id, username: `user-${id.slice(-4)}`, displayAvatarURL: () => "", send: async () => undefined }) },
  };
  store.createWebSession({ id: "sess", guildId, userId: viewerId, csrfToken: "csrf", expiresAt: Date.now() + 3600_000, userAgent: null });
  const { createWebServer } = await import(`${B}/web/server.js`);
  const handle = createWebServer(client, {
    publicUrl: `http://localhost:${port}`, host: "127.0.0.1", port,
    guildId, clientId: "111111111111111111", clientSecret: "s", sessionHours: 168,
  });
  await handle.start();
  return { store, client, handle, member, B };
}
