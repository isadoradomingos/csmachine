// Endereço base para abrir um bug direto no Monday ("Abrir no Monday").
// Só usuários logados chegam aqui (o proxy redireciona quem não está logado).
// Usa o ID do quadro que já está nas variáveis da Vercel; não expõe nenhum token.

import { NextResponse } from "next/server";

export async function GET() {
  const board = process.env.MONDAY_BOARD_BUGS_ID;
  const conta = process.env.MONDAY_ACCOUNT_URL ?? "https://gaudium-global.monday.com";
  if (!board || !/^\d+$/.test(board)) return NextResponse.json({ linkBase: null });
  return NextResponse.json(
    { linkBase: `${conta.replace(/\/$/, "")}/boards/${board}/pulses/` },
    { headers: { "Cache-Control": "private, max-age=3600" } },
  );
}
