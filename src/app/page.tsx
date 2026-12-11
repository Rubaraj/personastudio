export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
      <p className="text-sm font-medium tracking-wide text-muted-foreground uppercase">
        Coming soon
      </p>
      <h1 className="mt-4 max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">
        PersonaStudio
      </h1>
      <p className="mt-6 max-w-xl text-lg text-muted-foreground">
        Practice the hard conversations before they happen. Your company
        describes a training topic, AI turns it into a persona, and your team
        practices by voice or text, with a scorecard after every session.
      </p>
      <p className="mt-10 text-sm text-muted-foreground">
        Built on AWS Amplify for the Amplify Your Ideas competition.
      </p>
    </main>
  );
}
