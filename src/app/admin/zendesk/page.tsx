"use client";

// Admin → Zendesk: conecta (só leitura), mostra quem autorizou e testa a leitura.

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Pagina, { BOTAO, BOTAO_SECUNDARIO, TituloPagina } from "@/components/Pagina";
import { Kpi, Quadro } from "@/components/migrados/pecas";
import { fetchAdmin } from "@/lib/fetchAdmin";
import type { Achado, Conferencia } from "@/lib/zendesk/conferencia";

type Conexao = { usuario: string | null; papel: string | null; escopos: string | null; precisa_reconectar: boolean; conectado_em: string };
type Uso = { hoje: number; porDia: number; porMinuto: number; pausa: { ate: string; motivo: string; desde: string } | null };
const VOLTA: Record<string, string> = {
  negado: "A autorização foi cancelada no Zendesk.",
  escopo: "O Zendesk liberou mais permissões do que o combinado, então nada foi guardado. O cliente OAuth deve ter só tickets:read, organizations:read e users:read.",
  erro: "Não foi possível concluir a conexão. Tente de novo.",
};
const PAPEL: Record<string, string> = { admin: "administrador", agent: "agente", "end-user": "usuário final" };
const STATUS: Record<string, string> = { new: "Novo", open: "Aberto", pending: "Pendente", hold: "Em espera", solved: "Resolvido", closed: "Fechado" };
const hora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const num = (v: number | null) => v?.toLocaleString("pt-BR") ?? "—";

async function pedir(rota: string, corpo: unknown = {}) {
  const res = await fetchAdmin(`/api/zendesk/${rota}`, corpo).catch(() => null);
  const r = await res?.json().catch(() => null);
  return res?.ok ? { r, erro: "" } : { r: null, erro: (r?.error as string | undefined) ?? "Não foi possível falar com o servidor." };
}

export default function PaginaZendesk() {
  return <Suspense fallback={<Pagina><div className="h-40 animate-pulse rounded-2xl bg-cartao" /></Pagina>}><Zendesk /></Suspense>;
}

function Zendesk() {
  const volta = useSearchParams().get("conexao") ?? "";
  const [conexao, setConexao] = useState<Conexao | null | undefined>(undefined);
  const [uso, setUso] = useState<Uso | null>(null);
  const [teste, setTeste] = useState<Conferencia | null>(null);
  const [ocupado, setOcupado] = useState<"conectar" | "testar" | "desconectar" | null>(null);
  const [erro, setErro] = useState(VOLTA[volta] ?? "");

  useEffect(() => {
    pedir("conferir").then(({ r, erro }) => { setConexao(r?.conexao ?? null); setUso(r?.uso ?? null); if (erro) setErro(erro); });
  }, []);

  async function agir(acao: "conectar" | "testar" | "desconectar") {
    if (acao === "desconectar" && !confirm("Desconectar o Zendesk do CRM?")) return;
    setOcupado(acao); setErro("");
    const { r, erro } = await pedir(acao === "testar" ? "conferir" : acao, { ler: acao === "testar" });
    if (r && acao === "conectar") { window.location.href = r.url; return; }
    if (r && acao === "testar") setTeste(r.conferencia);
    if (r && acao === "desconectar") { setTeste(null); setConexao(null); }
    if (erro) setErro(erro);
    const situacao = await pedir("conferir"); // atualiza o uso, e a leitura pode ter descoberto que o acesso venceu
    if (situacao.r) { setConexao(situacao.r.conexao); setUso(situacao.r.uso); }
    setOcupado(null);
  }

  const ligado = conexao && !conexao.precisa_reconectar;
  return (
    <Pagina>
      <TituloPagina voltar={{ rotulo: "Admin", href: "/admin" }} titulo="Zendesk"
        descricao="Leitura dos tickets para o perfil do cliente. O CRM não cria, não altera e não envia nada pelo Zendesk." />
      {erro && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}

      {conexao === undefined ? <div className="h-40 animate-pulse rounded-2xl bg-cartao" /> : (
        <Quadro titulo={ligado ? "Conectado" : conexao ? "Precisa conectar de novo" : "Não conectado"}
          nota={conexao ? `Autorizado por ${conexao.usuario ?? "usuário sem nome"} (${PAPEL[conexao.papel ?? ""] ?? conexao.papel}) em ${new Date(conexao.conectado_em).toLocaleDateString("pt-BR")}.` : undefined}>
          {conexao?.papel === "admin" && (
            <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Quem autorizou é administrador do Zendesk. O combinado é usar um usuário só do CRM, sem ser administrador.</p>
          )}
          {!ligado && (
            <p className="mb-4 max-w-2xl text-sm text-gray-600">A conexão vale para a conta que estiver aberta no Zendesk neste navegador. Antes de conectar, entre no Zendesk com o usuário criado para o CRM.</p>
          )}
          <div className="flex flex-wrap gap-2">
            {ligado
              ? <button onClick={() => agir("testar")} disabled={!!ocupado} className={BOTAO}>{ocupado === "testar" ? "Lendo o Zendesk..." : "Testar a leitura"}</button>
              : <button onClick={() => agir("conectar")} disabled={!!ocupado} className={BOTAO}>{ocupado === "conectar" ? "Abrindo o Zendesk..." : "Conectar ao Zendesk"}</button>}
            {conexao && <button onClick={() => agir("desconectar")} disabled={!!ocupado} className={BOTAO_SECUNDARIO}>Desconectar</button>}
          </div>
        </Quadro>
      )}

      {uso && (
        <Quadro titulo="Uso do Zendesk" nota="O limite do Zendesk é da conta inteira. O CRM lê devagar, uma chamada de cada vez, e para sozinho antes de atrapalhar o atendimento.">
          <p className="text-sm text-gray-700">{num(uso.hoje)} de {num(uso.porDia)} chamadas hoje, com no máximo {uso.porMinuto} por minuto.</p>
          {uso.pausa && (new Date(uso.pausa.ate) > new Date()
            ? <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Leitura em pausa até {hora(uso.pausa.ate)}: {uso.pausa.motivo}. Volta sozinha.</p>
            : <p className="mt-1 text-sm text-gray-500">Última pausa em {hora(uso.pausa.desde)}: {uso.pausa.motivo}.</p>)}
        </Quadro>
      )}

      {teste && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
            <Kpi rotulo="Organizações" valor={num(teste.organizacoes)} />
            <Kpi rotulo="Com organização" valor={`${teste.comOrganizacao} de ${teste.amostra}`} />
            <Kpi rotulo="Com nota de satisfação" valor={`${teste.comNota} de ${teste.amostra}`} />
          </div>
          <Quadro titulo="Onde aparece o código da central" nota={`Nos ${teste.amostra} tickets atualizados por último. Conta quando o valor é igual a um código do CRM, então números iguais por acaso também entram.`}>
            <Lista itens={teste.codigo} total={teste.amostra} vazio="Nenhum código do CRM apareceu nesses tickets." />
          </Quadro>
          <Quadro titulo="Situação dos tickets"><Lista itens={teste.status.map(s => ({ ...s, lugar: STATUS[s.lugar] ?? s.lugar }))} total={teste.amostra} vazio="Nenhum ticket." /></Quadro>
          {teste.avisos.length > 0 && <Quadro titulo="O que não deu para ler"><ul className="list-disc space-y-1 pl-5 text-sm text-gray-600">{teste.avisos.map(a => <li key={a}>{a}</li>)}</ul></Quadro>}
        </>
      )}
    </Pagina>
  );
}

function Lista({ itens, total, vazio }: { itens: Achado[]; total: number; vazio: string }) {
  if (!itens.length) return <p className="text-sm text-gray-500">{vazio}</p>;
  return (
    <ul className="divide-y divide-slate-200/70 text-sm">
      {itens.map(i => <li key={i.lugar} className="flex justify-between gap-4 py-2"><span className="text-gray-900">{i.lugar}</span><span className="tabular-nums text-gray-500">{i.n} de {total}</span></li>)}
    </ul>
  );
}
