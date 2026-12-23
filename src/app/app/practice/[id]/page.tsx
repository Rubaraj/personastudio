import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { EndPracticeButton, StartPracticeButton, StartVoicePracticeButton } from "@/components/practice-buttons";
import { PracticeChat } from "@/components/practice-chat";
import { ScorecardView } from "@/components/scorecard";
import { RulesList } from "@/components/compliance";
import { Transcript } from "@/components/transcript";
import { VoiceCall } from "@/components/voice-call";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BrandLoader } from "@/components/ui/loader";
import { RefreshWhileScoring } from "@/components/refresh-while-scoring";
import { getMembership, getPracticeSession, getScorecard, listMembers, listMessages, requireUser } from "@/lib/data";
import { noticeFor } from "@/lib/notices";
import { roleInSentence } from "@/lib/personas";
import { MIN_CALL_SECONDS, formatWhen } from "@/lib/practice";
import { isShortPractice } from "@/lib/scoring-core";
import { loadPersonaForPractice } from "@/lib/practice-server";
import {
  OLD_RELAY_MAX_SECONDS,
  callCapSeconds,
  secondsUsed,
  voiceConfigured,
  voiceLimitReason,
  voiceSecondsLeftToday,
} from "@/lib/voice";

export const metadata = { title: "Practice · PersonaStudio" };

export default function PracticePage({ params, searchParams }: PageProps<"/app/practice/[id]">) {
  return (
    <AppShell>
      <PracticeView params={params} searchParams={searchParams} />
    </AppShell>
  );
}

async function PracticeView({
  params,
  searchParams,
}: {
  params: PageProps<"/app/practice/[id]">["params"];
  searchParams: PageProps<"/app/practice/[id]">["searchParams"];
}) {
  const [{ id }, query, user] = await Promise.all([params, searchParams, requireUser()]);
  // Access check as the user: row level security returns the session only to the employee
  // who practised and their company's admins. Everyone else gets "not found".
  const session = await getPracticeSession(user, id);
  if (!session) notFound();
  // Nothing was said, so there is nothing to show or score.
  if (session.status === "empty") redirect(`/app/personas/${session.personaId}?notice=practice_empty`);

  const [persona, messages, card, membership] = await Promise.all([
    loadPersonaForPractice(session.personaId, session.companyId),
    listMessages(user, session.id),
    session.status === "scored" ? getScorecard(user, session.id) : Promise.resolve(null),
    getMembership(user),
  ]);
  const isAdmin = membership?.role === "admin" && membership.companyId === session.companyId;
  const isOwner = session.employeeId === user.id;
  const personaName = persona?.personaName ?? "The persona";
  // The call's time left: fixed once it has connected; before that, what it would get now.
  let callSecondsLeft = 0;
  if (session.mode === "voice" && session.status === "active" && isOwner) {
    callSecondsLeft = session.relayStartedAt
      ? Math.max(0, (session.callCapSeconds ?? OLD_RELAY_MAX_SECONDS) - secondsUsed(session.relayStartedAt))
      : callCapSeconds(persona?.callMinutes ?? 0, await voiceSecondsLeftToday(user.id));
  }
  const minutesScope =
    session.mode === "voice" && isOwner && !session.relayStartedAt && callSecondsLeft < MIN_CALL_SECONDS
      ? await voiceLimitReason(user.id)
      : "day";
  const notice = noticeFor(query.notice);

  let who = "You";
  if (!isOwner) {
    const member = (await listMembers(user)).find((m) => m.userId === session.employeeId);
    who = member?.displayName || member?.email || "A former member";
  }

  return (
    <div className="grid gap-6">
      {notice ? (
        <p role="status" className="rounded-lg border bg-muted px-4 py-3 text-sm">
          {notice}
        </p>
      ) : null}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{persona?.title ?? "Practice"}</h1>
            <Badge variant="secondary">{session.mode === "voice" ? "Voice" : "Text"}</Badge>
            {session.status === "active" ? <Badge variant="outline">In progress</Badge> : null}
          </div>
          <p className="mt-1 text-muted-foreground">
            {isOwner ? "Your conversation" : `${who}'s conversation`} with{" "}
            <span className="font-medium text-foreground">{personaName}</span>
            {persona ? `, ${roleInSentence(persona.personaRole)}` : ""}
            {" · "}
            {formatWhen(session.startedAt)}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          nativeButton={false}
          render={<Link href={`/app/personas/${session.personaId}`} />}
        >
          Persona page
        </Button>
      </div>

      {session.status === "active" && isOwner ? (
        <>
          {persona ? (
            <details className="rounded-lg border bg-muted/40 px-4 py-3 text-sm">
              <summary className="cursor-pointer font-medium">Your briefing</summary>
              <p className="mt-2 whitespace-pre-line leading-relaxed text-muted-foreground">{persona.briefing}</p>
              {persona.rules.length ? (
                <div className="mt-3">
                  <RulesList rules={persona.rules} compact />
                </div>
              ) : null}
            </details>
          ) : null}
          {session.mode === "voice" ? (
            <VoiceCall
              sessionId={session.id}
              personaId={session.personaId}
              personaName={personaName}
              initialMessages={messages}
              initialSecondsLeft={callSecondsLeft}
              alreadyStarted={session.relayStartedAt !== null}
              minutesScope={minutesScope}
            />
          ) : (
            <PracticeChat
              sessionId={session.id}
              personaName={personaName}
              initialMessages={messages}
              initialReplies={session.replies}
            />
          )}
        </>
      ) : null}

      {session.status === "scored" && card ? (
        <>
          <ScorecardView card={card} short={isShortPractice(messages)} sessionId={session.id} canCorrect={isAdmin} />
          {isOwner ? (
            <div className="flex flex-wrap gap-2">
              <StartPracticeButton
                personaId={session.personaId}
                label={session.mode === "voice" ? "Practise again by text" : "Practice again"}
                variant={session.mode === "voice" ? "outline" : "default"}
              />
              {voiceConfigured() ? (
                <StartVoicePracticeButton
                  personaId={session.personaId}
                  label={session.mode === "voice" ? "Call again" : "Try it by voice"}
                  variant={session.mode === "voice" ? "default" : "outline"}
                />
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}

      {session.status === "scoring" ? (
        <Card>
          <CardContent className="grid gap-4 pt-6">
            <BrandLoader
              label="Scoring your conversation…"
              hint="Reviewing your transcript against each skill in the rubric. Your scorecard appears here in a few seconds."
              className="border-0 bg-transparent py-6"
            />
            <RefreshWhileScoring />
            {isOwner ? (
              <div className="flex justify-center">
                <EndPracticeButton sessionId={session.id} label="Check again" variant="outline" />
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {session.status === "score_failed" ? (
        <Card>
          <CardHeader>
            <CardTitle>Not scored yet</CardTitle>
            <CardDescription>
              {isOwner
                ? "Scoring didn't finish. Your conversation is saved, so you can try again."
                : "Scoring didn't finish for this conversation."}
            </CardDescription>
          </CardHeader>
          {isOwner ? (
            <CardContent>
              <EndPracticeButton sessionId={session.id} label="Score it" />
            </CardContent>
          ) : null}
        </Card>
      ) : null}

      {session.status !== "active" || !isOwner ? (
        <Card>
          <CardHeader>
            <CardTitle>Transcript</CardTitle>
            {session.status === "active" ? (
              <CardDescription>This conversation is still in progress.</CardDescription>
            ) : null}
          </CardHeader>
          <CardContent>
            <Transcript messages={messages} personaName={personaName} />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
