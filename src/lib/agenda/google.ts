// Só no servidor: conversa com o Google (autorização e leitura da agenda).
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";

export const ESCOPO_AGENDA = "https://www.googleapis.com/auth/calendar.events.readonly";
// Leitura da planilha "Resumos CS (CRM)", que a tarefa do Claude preenche (Ferramentas do CS → Resumos de reuniões).
// Leitura aceita os dois escopos; escrever (fila do Produto) exige o escopo completo.
export const ESCOPO_PLANILHAS = "https://www.googleapis.com/auth/spreadsheets.readonly";
export const ESCOPO_PLANILHAS_ESCRITA = "https://www.googleapis.com/auth/spreadsheets";

export class SemPermissaoPlanilha extends Error {} // a autorização do Google não inclui ler planilhas: reconectar resolve
export class SemAcessoPlanilha extends Error {} // a conta não tem acesso à planilha: precisa compartilhar
export const COOKIE_ESTADO = "agenda_estado";
export const COOKIE_VOLTAR = "agenda_voltar";
export const PAGINAS_RETORNO = ["/planejamento", "/resumos"];
const FUSO = "America/Sao_Paulo";

export class ReconectarAgenda extends Error {}

function credenciais() {
  const id = process.env.GOOGLE_CLIENT_ID;
  const segredo = process.env.GOOGLE_CLIENT_SECRET;
  if (!id || !segredo) throw new Error("GOOGLE_CLIENT_ID ou GOOGLE_CLIENT_SECRET não configurado");
  return { id, segredo };
}

// ── Cifra da autorização guardada no banco ──
const chave = () => createHash("sha256").update(`agenda-token:${credenciais().segredo}`).digest();

export function cifrar(texto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", chave(), iv);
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
    // O segredo do Google foi trocado: a autorização antiga não serve mais.
    throw new ReconectarAgenda();
  }
}

// ── Estado da autorização: liga a volta do Google a quem clicou em "Conectar" ──
const assinar = (s: string) => createHmac("sha256", credenciais().segredo).update(`agenda-estado:${s}`).digest("base64url");

export function criarEstado(userId: string) {
  const estado = randomBytes(24).toString("base64url");
  const corpo = `${estado}.${userId}`;
  return { estado, cookie: `${corpo}.${assinar(corpo)}` };
}

export function usuarioDoEstado(cookie: string | undefined, estado: string | null): string | null {
  const [e, userId, assinatura] = (cookie ?? "").split(".");
  if (!e || !userId || !assinatura || e !== estado) return null;
  const a = Buffer.from(assinatura);
  const b = Buffer.from(assinar(`${e}.${userId}`));
  return a.length === b.length && timingSafeEqual(a, b) ? userId : null;
}

// ── Autorização ──
export function urlAutorizacao(retorno: string, estado: string, email: string): string {
  const p = new URLSearchParams({
    client_id: credenciais().id,
    redirect_uri: retorno,
    response_type: "code",
    scope: `openid email ${ESCOPO_AGENDA} ${ESCOPO_PLANILHAS_ESCRITA}`,
    access_type: "offline",
    prompt: "consent",
    hd: "gaudium.com.br",
    login_hint: email,
    state: estado,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

async function pedirToken(campos: Record<string, string>) {
  const { id, segredo } = credenciais();
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: id, client_secret: segredo, ...campos }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const corpo = await r.json().catch(() => ({}));
  if (corpo.error === "invalid_grant") throw new ReconectarAgenda();
  if (!r.ok) throw new Error(`Google recusou a autorização (${r.status} ${corpo.error ?? ""})`);
  return corpo as { access_token: string; refresh_token?: string; id_token?: string; scope?: string };
}

export async function trocarCodigo(code: string, retorno: string) {
  const t = await pedirToken({ grant_type: "authorization_code", code, redirect_uri: retorno });
  // O id_token veio direto do Google por HTTPS, então basta ler o conteúdo.
  const dados = JSON.parse(Buffer.from((t.id_token ?? "").split(".")[1] ?? "e30", "base64url").toString("utf8"));
  return {
    refresh: t.refresh_token ?? null,
    email: dados.email_verified ? String(dados.email ?? "").toLowerCase() : "",
    autorizouAgenda: (t.scope ?? "").split(" ").includes(ESCOPO_AGENDA),
  };
}

export async function revogar(tokenCifrado: string) {
  await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    body: new URLSearchParams({ token: decifrar(tokenCifrado) }),
    signal: AbortSignal.timeout(10_000),
  });
}

// ── Leitura da agenda ──
type Quando = { date?: string; dateTime?: string };
export type EventoGoogle = {
  id: string;
  status?: string;
  summary?: string;
  visibility?: string;
  recurringEventId?: string;
  hangoutLink?: string; // Google Meet
  conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] }; // Meet, Zoom, Teams...
  start?: Quando;
  end?: Quando;
  organizer?: { self?: boolean };
  attendees?: { self?: boolean; responseStatus?: string }[];
};

export async function lerEventos(tokenCifrado: string, de: string, ate: string): Promise<EventoGoogle[]> {
  const { access_token } = await pedirToken({ grant_type: "refresh_token", refresh_token: decifrar(tokenCifrado) });
  const eventos: EventoGoogle[] = [];
  let pagina: string | undefined;
  do {
    const p = new URLSearchParams({
      timeMin: `${de}T00:00:00-03:00`,
      timeMax: `${ate}T00:00:00-03:00`,
      timeZone: FUSO,
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "250",
      ...(pagina ? { pageToken: pagina } : {}),
    });
    // Deixa de fora "local de trabalho" e aniversários, que não são compromissos.
    for (const tipo of ["default", "focusTime", "outOfOffice", "fromGmail"]) p.append("eventTypes", tipo);
    const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${p}`, {
      headers: { Authorization: `Bearer ${access_token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (r.status === 401) throw new ReconectarAgenda();
    if (!r.ok) throw new Error(`Google Agenda respondeu ${r.status}`);
    const corpo = (await r.json()) as { items?: EventoGoogle[]; nextPageToken?: string };
    eventos.push(...(corpo.items ?? []));
    pagina = corpo.nextPageToken;
  } while (pagina);
  return eventos;
}

// ── Leitura de planilha (somente leitura) ──
// Devolve as linhas de um intervalo, ex.: "Resumos!A1:N". Sem a permissão de planilhas na
// autorização (quem conectou a agenda antes dela existir), lança SemPermissaoPlanilha.
export async function lerPlanilha(tokenCifrado: string, planilhaId: string, intervalo: string): Promise<string[][]> {
  if (!/^[\w-]{20,}$/.test(planilhaId)) throw new Error("ID da planilha inválido");
  const { access_token, scope } = await pedirToken({ grant_type: "refresh_token", refresh_token: decifrar(tokenCifrado) });
  const escopos = (scope ?? "").split(" ");
  if (scope && !escopos.includes(ESCOPO_PLANILHAS) && !escopos.includes(ESCOPO_PLANILHAS_ESCRITA)) throw new SemPermissaoPlanilha();
  const r = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${planilhaId}/values/${encodeURIComponent(intervalo)}?valueRenderOption=UNFORMATTED_VALUE`,
    { headers: { Authorization: `Bearer ${access_token}` }, cache: "no-store", signal: AbortSignal.timeout(15_000) },
  );
  if (r.status === 401) throw new ReconectarAgenda();
  if (r.status === 403 || r.status === 404) throw new SemAcessoPlanilha(`planilha respondeu ${r.status}`);
  if (!r.ok) throw new Error(`Google Planilhas respondeu ${r.status}`);
  const corpo = (await r.json()) as { values?: unknown[][] };
  return (corpo.values ?? []).map(l => l.map(c => (c == null ? "" : String(c))));
}

/** Acrescenta uma linha no fim de uma aba (usado só pela fila do Produto). Texto vai como texto (RAW). */
export async function acrescentarLinha(tokenCifrado: string, planilhaId: string, aba: string, valores: string[]): Promise<void> {
  if (!/^[\w-]{20,}$/.test(planilhaId)) throw new Error("ID da planilha inválido");
  if (!/^[A-Za-z]+$/.test(aba)) throw new Error("Aba inválida");
  const { access_token, scope } = await pedirToken({ grant_type: "refresh_token", refresh_token: decifrar(tokenCifrado) });
  if (scope && !scope.split(" ").includes(ESCOPO_PLANILHAS_ESCRITA)) throw new SemPermissaoPlanilha();
  const r = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${planilhaId}/values/${encodeURIComponent(`${aba}!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ values: [valores] }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    },
  );
  if (r.status === 401) throw new ReconectarAgenda();
  if (r.status === 403 || r.status === 404) throw new SemAcessoPlanilha(`planilha respondeu ${r.status}`);
  if (!r.ok) throw new Error(`Google Planilhas respondeu ${r.status}`);
}
