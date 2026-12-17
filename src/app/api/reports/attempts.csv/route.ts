import { csvDownload } from "@/lib/reports";

// GET /api/reports/attempts.csv?<filters>: the team report's attempts file (admins only).
export function GET(request: Request) {
  return csvDownload(request, "attempts");
}
