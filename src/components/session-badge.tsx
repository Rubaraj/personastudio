import { Badge } from "@/components/ui/badge";
import { callIsOver, type SessionStatus } from "@/lib/practice";

type SessionLike = {
  overallPct: number | null;
  status: SessionStatus;
  mode: string;
  relayStartedAt: string | null;
  voiceSeconds: number | null;
  callCapSeconds: number | null;
};

/**
 * A practice session's state in a list: its score, or what's happening to it. The same
 * words everywhere (dashboard, persona page), so admins and employees see one story.
 */
export function SessionBadge({ session: s }: { session: SessionLike }) {
  if (s.overallPct !== null) return <span className="shrink-0 font-medium tabular-nums">{s.overallPct}%</span>;
  if (s.status === "scoring") return <Badge variant="outline">Scoring…</Badge>;
  if (s.status === "active" && s.mode === "voice" && s.relayStartedAt === null) {
    return <Badge variant="outline">Not started</Badge>;
  }
  if (s.status === "active" && !callIsOver(s)) return <Badge variant="outline">In progress</Badge>;
  return <Badge variant="outline">Not scored</Badge>;
}
