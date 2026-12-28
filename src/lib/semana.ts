// Datas do planejamento semanal, sempre como texto "AAAA-MM-DD" no horário local
// (evita o dia mudar por causa de fuso horário).

const dois = (n: number) => String(n).padStart(2, "0");

export function paraTexto(d: Date): string {
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
}

export function paraData(s: string): Date {
  const [a, m, d] = s.split("-").map(Number);
  return new Date(a, m - 1, d);
}

export function somarDias(s: string, n: number): string {
  const d = paraData(s);
  d.setDate(d.getDate() + n);
  return paraTexto(d);
}

export function segundaDaSemana(s: string): string {
  const d = paraData(s);
  return somarDias(s, -((d.getDay() + 6) % 7));
}

const formatar = (s: string, opcoes: Intl.DateTimeFormatOptions) =>
  paraData(s).toLocaleDateString("pt-BR", opcoes).replace(".", "");

export const nomeDia = (s: string) => formatar(s, { weekday: "long" }).split("-")[0];
export const diaMes = (s: string) => `${paraData(s).getDate()} ${formatar(s, { month: "short" })}`;
export const dataLonga = (s: string) => formatar(s, { weekday: "long", day: "numeric", month: "long" });

// Ex.: "28 dez a 1 jan" (segunda a sexta)
export const rotuloSemana = (segunda: string) => `${diaMes(segunda)} a ${diaMes(somarDias(segunda, 4))}`;
