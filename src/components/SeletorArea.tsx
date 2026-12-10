"use client";

export type Area = { id: string; nome: string; grupo: string | null; ordem: number };

// Select de área agrupado como no organograma (grupo null vai para "Outras áreas").
export default function SeletorArea({ areas, value, onChange, vazio = "Selecione a área" }: {
  areas: Area[]; value: string; onChange: (v: string) => void; vazio?: string;
}) {
  const grupos: { nome: string; itens: Area[] }[] = [];
  areas.forEach(a => {
    const nome = a.grupo ?? "Outras áreas";
    let g = grupos.find(x => x.nome === nome);
    if (!g) { g = { nome, itens: [] }; grupos.push(g); }
    g.itens.push(a);
  });
  return (
    <select value={value} onChange={e => onChange(e.target.value)} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
      <option value="">{vazio}</option>
      {grupos.map(g => (
        <optgroup key={g.nome} label={g.nome}>
          {g.itens.map(a => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </optgroup>
      ))}
    </select>
  );
}
