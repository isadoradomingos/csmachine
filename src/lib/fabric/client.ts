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

/** Abre a conexão, entrega a função de consulta e fecha no fim, dando certo ou não. */
export async function comFabric<T>(usar: (consultar: (sql: string) => Promise<Linha[]>) => Promise<T>): Promise<T> {
  const { tenantId, clientId, clientSecret, server, database } = credenciais();
  const conexao = new Connection({
    server,
    authentication: { type: "azure-active-directory-service-principal-secret", options: { tenantId, clientId, clientSecret } },
    options: { database, port: 1433, encrypt: true, trustServerCertificate: false, connectTimeout: 30_000, requestTimeout: 60_000 },
  });
  // Sem ouvinte, uma queda da conexão derrubaria a função; o erro já chega pela consulta em andamento
  conexao.on("error", () => {});

  try {
    await new Promise<void>((ok, falhou) => {
      conexao.connect(err => (err ? falhou(new FabricErro(`Não conectou ao Lakehouse: ${err.message}`)) : ok()));
    });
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
