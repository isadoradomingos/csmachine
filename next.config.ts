import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Conexão com o Lakehouse: usa recursos do Node que não podem ser empacotados
  serverExternalPackages: ["tedious"],
};

export default nextConfig;
