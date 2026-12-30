import { redirect } from "next/navigation";

// O motor e a importação agora ficam na página Health Score.
export default function HealthScoreAdmin() {
  redirect("/health-score?aba=motor");
}
