import { env } from "./config.js";

/**
 * Facebrowser (face.gta.world), GTA:World's social network: its Page API.
 *
 * Lets the dashboard act as the charity's Facebrowser page: post (words,
 * photos or both), edit and delete what it posted, list its posts, and read
 * and answer comments. A key is made on face.gta.world under API keys by
 * somebody who owns or admins the page, and works for every page they do.
 *
 * Entirely optional. Without FACEBROWSER_API_KEY the dashboard says how to
 * set it up and nothing here is reached.
 *
 * The documentation gives the endpoints but not the shape of what comes back,
 * so everything read from a reply goes through the `read*` functions below,
 * which take what they recognise and don't fall over on what they don't.
 */

const BASE_URL = "https://face.gta.world/api/v1/page-api";
export const FACEBROWSER_URL = "https://face.gta.world";
const TIMEOUT_MS = 30_000;

/** What a post takes, per the documentation. */
export const MAX_POST_MEDIA = 10;
export const POST_MEDIA_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;

export function isFacebrowserConfigured(): boolean {
  return env.facebrowserApiKey !== null;
}

export type FacebrowserResult<T> = { ok: true; data: T } | { ok: false; error: string };

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

/** The first message a Laravel-style error body carries, if any. */
function errorMessage(payload: unknown): string | null {
  if (!isObject(payload)) return null;
  if (isObject(payload.errors)) {
    const first = Object.values(payload.errors)[0];
    if (Array.isArray(first) && typeof first[0] === "string") return first[0];
  }
  return typeof payload.message === "string" ? payload.message : typeof payload.error === "string" ? payload.error : null;
}

async function request<T = unknown>(
  method: string,
  path: string,
  options: { query?: Record<string, string | number | undefined>; json?: unknown; form?: FormData } = {},
): Promise<FacebrowserResult<T>> {
  const key = env.facebrowserApiKey;
  if (!key) return { ok: false, error: "No Facebrowser API key is set up." };

  const url = new URL(`${BASE_URL}${path}`);
  for (const [name, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== "") url.searchParams.set(name, String(value));
  }

  try {
    const response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
        ...(options.json !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: options.form ?? (options.json !== undefined ? JSON.stringify(options.json) : undefined),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    const text = await response.text();
    let payload: unknown = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        if (response.ok) return { ok: false, error: `Facebrowser answered with something that isn't JSON (HTTP ${response.status}).` };
      }
    }

    if (response.status === 401) return { ok: false, error: "Facebrowser refused the API key. It may have been revoked: make a new one." };
    if (response.status === 403) {
      return { ok: false, error: errorMessage(payload) ?? "Facebrowser says the key's owner isn't an owner or admin of that page." };
    }
    if (response.status === 404) return { ok: false, error: errorMessage(payload) ?? "Facebrowser couldn't find that. It may have been deleted there." };
    if (response.status === 429) return { ok: false, error: "Facebrowser says that's too many requests for now. Try again in a minute." };
    if (!response.ok) return { ok: false, error: `Facebrowser said no: ${errorMessage(payload) ?? `HTTP ${response.status}`}` };

    return { ok: true, data: payload as T };
  } catch (error) {
    const reason =
      error instanceof Error && error.name === "TimeoutError"
        ? "it took too long to answer"
        : error instanceof Error
          ? error.message
          : "unknown error";
    return { ok: false, error: `Couldn't reach Facebrowser: ${reason}.` };
  }
}

// ---------------------------------------------------------------------------
// Reading what comes back
// ---------------------------------------------------------------------------

export interface FacebrowserPage {
  id: number;
  name: string;
  username: string | null;
  category: string | null;
}

export interface FacebrowserPost {
  id: string;
  content: string;
  createdAt: number | null;
  /** Full addresses of its photos. */
  media: string[];
  likes: number | null;
  comments: number | null;
}

export interface FacebrowserComment {
  id: string;
  content: string;
  createdAt: number | null;
  /** Who wrote it: a character or a page, by name. */
  author: string | null;
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const count = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

function time(value: unknown): number | null {
  if (typeof value === "number") return value > 1e12 ? value : value * 1000;
  if (typeof value !== "string" || !value) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function absolute(address: string): string {
  if (/^https?:\/\//i.test(address)) return address;
  return `${FACEBROWSER_URL}${address.startsWith("/") ? "" : "/"}${address}`;
}

/** One reply's object, whether it came bare or wrapped as { post: … } or { data: … }. */
function unwrap(payload: unknown, name: string): unknown {
  if (!isObject(payload)) return payload;
  if (isObject(payload[name])) return payload[name];
  if (isObject(payload.data)) return payload.data;
  return payload;
}

/** A list, whether it came as { posts: […] }, { posts: { data: […] } }, { data: […] } or bare. */
function list(payload: unknown, name: string): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (!isObject(payload)) return [];
  const inner = payload[name] ?? payload.data;
  if (Array.isArray(inner)) return inner;
  if (isObject(inner) && Array.isArray(inner.data)) return inner.data;
  return [];
}

function nextCursor(payload: unknown, name: string): string | null {
  if (!isObject(payload)) return null;
  const inner = payload[name];
  const found =
    payload.next_cursor ?? (isObject(inner) ? inner.next_cursor : undefined) ?? (isObject(payload.meta) ? payload.meta.next_cursor : undefined);
  return typeof found === "string" && found ? found : null;
}

function readMedia(raw: Json): string[] {
  const found = raw.media ?? raw.attachments ?? raw.images ?? raw.photos ?? [];
  if (!Array.isArray(found)) return [];
  return found
    .map((item) =>
      typeof item === "string"
        ? item
        : isObject(item)
          ? text(item.url) || text(item.media_url) || text(item.file_url) || text(item.src) || text(item.path)
          : "",
    )
    .filter(Boolean)
    .map(absolute);
}

export function readPost(payload: unknown): FacebrowserPost | null {
  const raw = unwrap(payload, "post");
  if (!isObject(raw) || (typeof raw.id !== "number" && typeof raw.id !== "string")) return null;
  return {
    id: String(raw.id),
    content: text(raw.content) || text(raw.body) || text(raw.text),
    createdAt: time(raw.created_at ?? raw.createdAt),
    media: readMedia(raw),
    likes: count(raw.likes_count ?? raw.reactions_count),
    comments: count(raw.comments_count),
  };
}

function readComment(payload: unknown): FacebrowserComment | null {
  const raw = unwrap(payload, "comment");
  if (!isObject(raw) || (typeof raw.id !== "number" && typeof raw.id !== "string")) return null;
  const by = isObject(raw.page) ? raw.page : isObject(raw.profile) ? raw.profile : isObject(raw.author) ? raw.author : null;
  return {
    id: String(raw.id),
    content: text(raw.content) || text(raw.body),
    createdAt: time(raw.created_at ?? raw.createdAt),
    author: by ? text(by.name) || text(by.character_name) || text(by.username) || null : null,
  };
}

function readPage(raw: unknown): FacebrowserPage | null {
  if (!isObject(raw) || typeof raw.id !== "number") return null;
  return {
    id: raw.id,
    name: text(raw.name) || `Page #${raw.id}`,
    username: text(raw.username) || null,
    category: text(raw.category) || null,
  };
}

/** Where a page is on Facebrowser. */
export function pageAddress(username: string | null): string {
  return username ? `${FACEBROWSER_URL}/page/${encodeURIComponent(username)}` : FACEBROWSER_URL;
}

// ---------------------------------------------------------------------------
// The calls
// ---------------------------------------------------------------------------

/** The pages the key's owner can post as. */
export async function listMyPages(): Promise<FacebrowserResult<FacebrowserPage[]>> {
  const result = await request("GET", "/pages/mine");
  if (!result.ok) return result;
  return { ok: true, data: list(result.data, "pages").map(readPage).filter((page): page is FacebrowserPage => page !== null) };
}

export async function listPosts(
  pageId: number,
  cursor: string | null,
): Promise<FacebrowserResult<{ posts: FacebrowserPost[]; next: string | null }>> {
  const result = await request("GET", "/posts", { query: { page_id: pageId, cursor: cursor ?? undefined } });
  if (!result.ok) return result;
  return {
    ok: true,
    data: {
      posts: list(result.data, "posts").map(readPost).filter((post): post is FacebrowserPost => post !== null),
      next: nextCursor(result.data, "posts"),
    },
  };
}

export async function getPost(pageId: number, postId: string): Promise<FacebrowserResult<FacebrowserPost>> {
  const result = await request("GET", `/posts/${encodeURIComponent(postId)}`, { query: { page_id: pageId } });
  if (!result.ok) return result;
  const post = readPost(result.data);
  return post ? { ok: true, data: post } : { ok: false, error: "Facebrowser's answer didn't have a post in it." };
}

export interface PostMedia {
  name: string;
  mime: string;
  bytes: Buffer;
}

/** A post as the page: words, photos or both. */
export async function createPost(
  pageId: number,
  content: string,
  media: PostMedia[],
): Promise<FacebrowserResult<FacebrowserPost | null>> {
  const form = new FormData();
  form.append("page_id", String(pageId));
  if (content) form.append("content", content);
  for (const item of media) form.append("media[]", new Blob([new Uint8Array(item.bytes)], { type: item.mime }), item.name);
  const result = await request("POST", "/posts", { form });
  if (!result.ok) return result;
  // A post that went up but came back in a shape we don't know is still up.
  return { ok: true, data: readPost(result.data) };
}

export async function editPost(pageId: number, postId: string, content: string): Promise<FacebrowserResult<null>> {
  const result = await request("PUT", `/posts/${encodeURIComponent(postId)}`, {
    query: { page_id: pageId },
    json: { page_id: pageId, content },
  });
  return result.ok ? { ok: true, data: null } : result;
}

export async function deletePost(pageId: number, postId: string): Promise<FacebrowserResult<null>> {
  const result = await request("DELETE", `/posts/${encodeURIComponent(postId)}`, { query: { page_id: pageId } });
  return result.ok ? { ok: true, data: null } : result;
}

export async function listComments(pageId: number, postId: string): Promise<FacebrowserResult<FacebrowserComment[]>> {
  const result = await request("GET", `/posts/${encodeURIComponent(postId)}/comments`, { query: { page_id: pageId } });
  if (!result.ok) return result;
  return {
    ok: true,
    data: list(result.data, "comments").map(readComment).filter((comment): comment is FacebrowserComment => comment !== null),
  };
}

export async function addComment(pageId: number, postId: string, content: string): Promise<FacebrowserResult<null>> {
  const result = await request("POST", `/posts/${encodeURIComponent(postId)}/comments`, {
    json: { page_id: pageId, content },
  });
  return result.ok ? { ok: true, data: null } : result;
}
