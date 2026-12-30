// Conversa com o Zendesk. SÓ LEITURA: a única função que chama a API usa GET, e a autorização pede só os escopos abaixo.
// O token de acesso dura pouco e o de renovação é trocado a cada uso. Os dois ficam cifrados em zendesk_conexao.

import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/lib/adminApi";

export const ESCOPOS = ["tickets:read", "organizations:read", "users:read"];
export const COOKIE_ZENDESK = "zendesk_estado";
const ACESSO_SEG = 30 * 60;
const RENOVACAO_SEG = 90 * 24 * 3600;

export class ReconectarZendesk extends Error {
  constructor() { super("A conexão com o Zendesk precisa ser refeita em Admin > Zendesk."); }
}

function credenciais() {
  const sub = process.env.ZENDESK_SUBDOMAIN?.trim().toLowerCase(), id = process.env.ZENDESK_CLIENT_ID?.trim(), segredo = process.env.ZENDESK_CLIENT_SECRET?.trim();
  if (!sub || !id || !segredo) throw new Error("Faltam as variáveis ZENDESK_SUBDOMAIN, ZENDESK_CLIENT_ID ou ZENDESK_CLIENT_SECRET na Vercel.");
  if (!/^[a-z0-9-]+$/.test(sub)) throw new Error("ZENDESK_SUBDOMAIN deve ter só o começo do endereço, sem https e sem .zendesk.com.");
  return { base: `https://${sub}.zendesk.com`, id, segredo };
}

const chave = () => createHash("sha256").update(`zendesk-token:${credenciais().segredo}`).digest();
function cifrar(texto: string): string {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", chave(), iv);
  const dados = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), dados].map(b => b.toString("base64url")).join(".");
}
function decifrar(texto: string): string {
  try {
    const [iv, marca, dados] = texto.split(".").map(p => Buffer.from(p, "base64url"));
    const d = createDecipheriv("aes-256-gcm", chave(), iv);
    d.setAuthTag(marca);
    return Buffer.concat([d.update(dados), d.final()]).toString("utf8");
  } catch {
    throw new ReconectarZendesk(); // o segredo foi trocado
  }
}

// ── Autorização ──
const assinar = (s: string) => createHmac("sha256", credenciais().segredo).update(`zendesk-estado:${s}`).digest("base64url");

export function iniciarAutorizacao(retorno: string) {
  const { base, id } = credenciais(), estado = randomBytes(24).toString("base64url");
  const p = new URLSearchParams({ response_type: "code", redirect_uri: retorno, client_id: id, scope: ESCOPOS.join(" "), state: estado });
  return { url: `${base}/oauth/authorizations/new?${p}`, cookie: `${estado}.${assinar(estado)}` };
}

/** O cookie só existe no navegador do admin que clicou em "Conectar". */
export function estadoConfere(cookie: string | undefined, estado: string | null): boolean {
  const [e, assinatura] = (cookie ?? "").split(".");
  if (!e || !assinatura || e !== estado) return false;
  const a = Buffer.from(assinatura), b = Buffer.from(assinar(e));
  return a.length === b.length && timingSafeEqual(a, b);
}

type Tokens = { access_token: string; refresh_token: string; expires_in?: number; scope?: string };
async function pedirToken(campos: Record<string, string>): Promise<Tokens> {
  const { base, id, segredo } = credenciais();
  const r = await fetch(`${base}/oauth/tokens`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: id, client_secret: segredo, scope: ESCOPOS.join(" "), expires_in: ACESSO_SEG, refresh_token_expires_in: RENOVACAO_SEG, ...campos }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const corpo = await r.json().catch(() => ({}));
  if (corpo.error === "invalid_grant") throw new ReconectarZendesk();
  if (!r.ok || !corpo.access_token) throw new Error(`O Zendesk recusou a autorização (${r.status} ${typeof corpo.error === "string" ? corpo.error : ""})`);
  if (!corpo.refresh_token) throw new Error("O Zendesk não enviou o token de renovação.");
  return corpo;
}
const colunas = (t: Tokens) => ({
  acesso: cifrar(t.access_token), renovacao: cifrar(t.refresh_token), escopos: t.scope ?? null, precisa_reconectar: false,
  acesso_ate: new Date(Date.now() + ((t.expires_in ?? ACESSO_SEG) - 60) * 1000).toISOString(),
});

export async function concluirAutorizacao(code: string, retorno: string) {
  const t = await pedirToken({ grant_type: "authorization_code", code, redirect_uri: retorno });
  // Se o cliente OAuth liberar mais do que o combinado, não guarda nada
  if ((t.scope ?? "").split(/\s+/).some(e => e && !ESCOPOS.includes(e))) throw new EscopoAmplo();
  const { user } = await buscar<{ user: { name: string; role: string } }>("/api/v2/users/me.json", t.access_token);
  const { error } = await supabaseAdmin.from("zendesk_conexao").upsert({ id: 1, ...colunas(t), usuario: user.name, papel: user.role, conectado_em: new Date().toISOString() });
  if (error) throw new Error(`Falha ao guardar a conexão: ${error.message}`);
}
export class EscopoAmplo extends Error {}

export async function situacaoZendesk() {
  const { data, error } = await supabaseAdmin.from("zendesk_conexao").select("usuario, papel, escopos, precisa_reconectar, conectado_em").maybeSingle();
  if (error) throw new Error(`Falha ao ler a conexão: ${error.message}`);
  return data;
}

async function lerConexao() {
  const { data, error } = await supabaseAdmin.from("zendesk_conexao").select("acesso, acesso_ate, renovacao").maybeSingle();
  if (error) throw new Error(`Falha ao ler a conexão: ${error.message}`);
  if (!data) throw new ReconectarZendesk();
  return data as { acesso: string; acesso_ate: string; renovacao: string };
}

async function tokenDeAcesso(): Promise<string> {
  const c = await lerConexao();
  if (Date.parse(c.acesso_ate) > Date.now()) return decifrar(c.acesso);
  try {
    const t = await pedirToken({ grant_type: "refresh_token", refresh_token: decifrar(c.renovacao) });
    const { error } = await supabaseAdmin.from("zendesk_conexao").update(colunas(t)).eq("id", 1);
    if (error) throw new Error(`Falha ao guardar a renovação: ${error.message}`);
    return t.access_token;
  } catch (err) {
    if (!(err instanceof ReconectarZendesk)) throw err;
    // Outra leitura pode ter renovado ao mesmo tempo: usa a dela
    const agora = await lerConexao();
    if (agora.renovacao !== c.renovacao) return decifrar(agora.acesso);
    await supabaseAdmin.from("zendesk_conexao").update({ precisa_reconectar: true }).eq("id", 1);
    throw err;
  }
}

async function buscar<T>(caminho: string, token: string): Promise<T> {
  const r = await fetch(`${credenciais().base}${caminho}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(30_000),
  });
  if (r.status === 401) throw new ReconectarZendesk();
  if (!r.ok) throw new Error(`Zendesk respondeu ${r.status} em ${caminho.split("?")[0]}`);
  return r.json() as Promise<T>;
}

/** Lê um endereço da API, ex.: "/api/v2/tickets/count.json". */
export async function lerZendesk<T>(caminho: string): Promise<T> {
  return buscar<T>(caminho, await tokenDeAcesso());
}

/** Revoga o acesso no Zendesk e apaga os tokens daqui. Se o Zendesk não responder, apaga do mesmo jeito. */
export async function desconectarZendesk() {
  try {
    await fetch(`${credenciais().base}/api/v2/oauth/tokens/current.json`, {
      method: "DELETE", headers: { Authorization: `Bearer ${await tokenDeAcesso()}` }, signal: AbortSignal.timeout(10_000),
    });
  } catch { /* segue e apaga */ }
  const { error } = await supabaseAdmin.from("zendesk_conexao").delete().eq("id", 1);
  if (error) throw new Error(`Falha ao desconectar: ${error.message}`);
}
