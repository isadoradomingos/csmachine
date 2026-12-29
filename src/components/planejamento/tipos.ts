// Os mesmos nomes estão na regra da coluna "cor" em db/planejamento.sql.
export const CORES = {
  azul: { nome: "Azul", bolinha: "bg-blue-500", cartao: "border-blue-200 border-l-blue-500 bg-blue-50" },
  verde: { nome: "Verde", bolinha: "bg-green-500", cartao: "border-green-200 border-l-green-500 bg-green-50" },
  amarelo: { nome: "Amarelo", bolinha: "bg-yellow-400", cartao: "border-yellow-200 border-l-yellow-400 bg-yellow-50" },
  laranja: { nome: "Laranja", bolinha: "bg-orange-500", cartao: "border-orange-200 border-l-orange-500 bg-orange-50" },
  vermelho: { nome: "Vermelho", bolinha: "bg-red-500", cartao: "border-red-200 border-l-red-500 bg-red-50" },
  rosa: { nome: "Rosa", bolinha: "bg-pink-500", cartao: "border-pink-200 border-l-pink-500 bg-pink-50" },
  roxo: { nome: "Roxo", bolinha: "bg-purple-500", cartao: "border-purple-200 border-l-purple-500 bg-purple-50" },
} as const;

export type Cor = keyof typeof CORES;

export type Tarefa = {
  id: string;
  user_id: string;
  data: string;
  titulo: string;
  descricao: string | null;
  feito: boolean;
  ordem: number;
  cor: Cor | null;
  centrais: string[]; // ids dos clientes ligados a ela
  // Só nas reuniões que vieram do Google Agenda:
  google_evento_id?: string | null;
  recorrente?: boolean; // evento de todo dia (ver src/lib/agenda/dailies.ts)
  privado?: boolean; // para os colegas o título é "Ocupado"
  link?: string | null; // da chamada; só vem nas da própria pessoa
  oculto?: boolean; // a pessoa removeu do planejamento; continua na agenda
  hora?: string | null;
  hora_fim?: string | null;
  created_at: string;
};

export type Central = { id: string; marca: string; bandeira: string | null };

export const MAX_CENTRAIS = 30; // o mesmo limite está em db/planejamento_centrais.sql

export type Conexao = { user_id: string; mostrar_recorrentes: boolean; precisa_reconectar: boolean };

export const horario = (t: Tarefa) => (t.hora ? `${t.hora}${t.hora_fim ? ` – ${t.hora_fim}` : ""}` : "Dia inteiro");

// O que a pessoa preenche no quadro da tarefa.
export type CamposTarefa = Pick<Tarefa, "titulo" | "data" | "descricao" | "feito" | "cor" | "centrais">;

export type Pessoa = { id: string; full_name: string; area_id: string | null };

export const porOrdem = (a: Tarefa, b: Tarefa) => a.ordem - b.ordem || a.created_at.localeCompare(b.created_at);

// O que gravar para o item ficar na posição pedida entre os outros do dia (já em ordem).
// Quase sempre muda só ele. Reuniões no mesmo horário têm a mesma ordem: as que ficam depois dele andam junto.
export function posicionar(id: string, outras: Pick<Tarefa, "id" | "ordem">[], posicao: number): { id: string; ordem: number }[] {
  const antes = outras[posicao - 1]?.ordem;
  if (antes === undefined) return [{ id, ordem: outras.length ? outras[0].ordem - 1 : 1 }];
  let fim = posicao;
  while (fim < outras.length && outras[fim].ordem <= antes) fim++;
  const mudar = [id, ...outras.slice(posicao, fim).map(t => t.id)];
  const depois = outras[fim]?.ordem ?? antes + mudar.length + 1;
  const passo = (depois - antes) / (mudar.length + 1);
  return mudar.map((m, i) => ({ id: m, ordem: antes + passo * (i + 1) }));
}
