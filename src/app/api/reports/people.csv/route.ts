import { csvDownload } from "@/lib/reports";

// GET /api/reports/people.csv?<filters>: the team report's people file (admins only).
export function GET(request: Request) {
  return csvDownload(request, "people");
}
