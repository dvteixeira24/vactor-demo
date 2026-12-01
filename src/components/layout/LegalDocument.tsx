import type { ReactNode } from "react";

export function LegalDocument({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="container-page py-12">
      <article className="mx-auto max-w-[70ch]">
        <header className="mb-8 space-y-2">
          <h1 className="font-heading text-4xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">
            Effective <time dateTime="2026-12-01">1 December 2026</time>
          </p>
        </header>
        <div className="space-y-8 leading-relaxed [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_h2]:font-heading [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:tracking-tight [&_section]:space-y-3 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
          {children}
        </div>
      </article>
    </div>
  );
}
