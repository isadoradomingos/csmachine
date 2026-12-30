// Leitura do Lakehouse da Gaudium (Microsoft Fabric) pelo endpoint SQL. SÓ LEITURA.
// O acesso é um "service principal": os 5 valores FABRIC_* ficam só na Vercel.

import "server-only";
import { Connection, Request } from "tedious";

export type Linha = Record<string, unknown>;

export class FabricErro extends Error {}

const VARIAVEIS = ["FABRIC_TENANT_ID", "FABRIC_CLIENT_ID", "FABRIC_CLIENT_SECRET", "FABRIC_SERVER", "FABRIC_DATABASE"] as const;

function credenciais() {
  const faltando = VARIAVEIS.filter(v => !process.env[v]?.trim());
  if (faltando.length) throw new FabricErro(`Falta configurar na Vercel: ${faltando.join(", ")}.`);
  const [tenantId, clientId, clientSecret, server, database] = VARIAVEIS.map(v => process.env[v]!.trim());
  return { tenantId, clientId, clientSecret, server, database };
}

type Credenciais = ReturnType<typeof credenciais>;

async function conectar({ tenantId, clientId, clientSecret, server, database }: Credenciais): Promise<Connection> {
  const conexao = new Connection({
    server,
    authentication: { type: "azure-active-directory-service-principal-secret", options: { tenantId, clientId, clientSecret } },
    options: { database, port: 1433, encrypt: true, trustServerCertificate: false, connectTimeout: 30_000, requestTimeout: 60_000 },
  });
  // Sem ouvinte, uma queda da conexão derrubaria a função; o erro já chega pela consulta em andamento
  conexao.on("error", () => {});
  try {
    await new Promise<void>((ok, falhou) => conexao.connect(err => (err ? falhou(err) : ok())));
    return conexao;
  } catch (err) {
    conexao.close();
    throw err;
  }
}

/**
 * Entra uma vez na API do Fabric. Um acesso novo só vale no endpoint SQL depois disso.
 * Devolve o que o acesso enxerga, para explicar uma recusa.
 */
async function entrarNaApi({ tenantId, clientId, clientSecret, server, database }: Credenciais): Promise<string> {
  const ler = async (url: string, init?: RequestInit) => {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };
  try {
    const { access_token } = await ler(`https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret, scope: "https://api.fabric.microsoft.com/.default",
      }),
    });
    const api = (caminho: string) => ler(`https://api.fabric.microsoft.com/v1/${caminho}`, { headers: { Authorization: `Bearer ${access_token}` } });
    const workspaces: { id: string; displayName: string }[] = (await api("workspaces")).value ?? [];
    if (!workspaces.length) return "O acesso não está em nenhum workspace do Fabric.";

    type Lakehouse = { displayName: string; properties?: { sqlEndpointProperties?: { connectionString?: string } } };
    const partes = await Promise.all(workspaces.slice(0, 10).map(async w => {
      const lakehouses: Lakehouse[] = await api(`workspaces/${w.id}/lakehouses`).then(r => r.value ?? [], () => []);
      const nomes = lakehouses.map(l => {
        const endereco = l.properties?.sqlEndpointProperties?.connectionString?.toLowerCase();
        return `${l.displayName} (nome ${l.displayName === database ? "igual" : "diferente"}, servidor ${endereco === server.toLowerCase() ? "igual" : "diferente"})`;
      });
      return `${w.displayName}: ${nomes.join(", ") || "nenhum lakehouse visível"}`;
    }));
    return `O acesso enxerga ${partes.join("; ")}.`;
  } catch (err) {
    return `A API do Fabric também recusou (${err instanceof Error ? err.message : "erro"}).`;
  }
}

/** Abre a conexão, entrega a função de consulta e fecha no fim, dando certo ou não. */
export async function comFabric<T>(usar: (consultar: (sql: string) => Promise<Linha[]>) => Promise<T>): Promise<T> {
  const cred = credenciais();
  const conexao = await conectar(cred).catch(async () => {
    const enxerga = await entrarNaApi(cred);
    return conectar(cred).catch((err: Error) => {
      throw new FabricErro(`Não conectou ao Lakehouse: ${err.message} ${enxerga}`);
    });
  });
  try {
    return await usar(sql => consultar(conexao, sql));
  } finally {
    conexao.close();
  }
}

function consultar(conexao: Connection, sql: string): Promise<Linha[]> {
  return new Promise((ok, falhou) => {
    const linhas: Linha[] = [];
    const pedido = new Request(sql, err => (err ? falhou(new FabricErro(`Lakehouse: ${err.message}`)) : ok(linhas)));
    pedido.on("row", (colunas: { metadata: { colName: string }; value: unknown }[]) => {
      // Datas viram texto ISO em UTC, como o resto do CRM usa
      linhas.push(Object.fromEntries(colunas.map(c => [c.metadata.colName, c.value instanceof Date ? c.value.toISOString() : c.value])));
    });
    conexao.execSql(pedido);
  });
}
