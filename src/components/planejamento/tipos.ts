export type Tarefa = {
  id: string;
  user_id: string;
  data: string;
  titulo: string;
  descricao: string | null;
  feito: boolean;
  ordem: number;
  created_at: string;
};

export type Pessoa = { id: string; full_name: string; area_id: string | null };

export const porOrdem = (a: Tarefa, b: Tarefa) => a.ordem - b.ordem || a.created_at.localeCompare(b.created_at);
