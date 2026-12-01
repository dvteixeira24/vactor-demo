"use client";

import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useState, useTransition } from "react";
import { Check, Loader2 } from "lucide-react";
import { updateProfile } from "@/app/actions/profile";
import { LANGUAGES, VOICE_TAGS } from "@/lib/taxonomy";
import type { Profile } from "@/db/schema";

export function ProfileForm({ profile }: { profile: Profile | null }) {
  const [displayName, setDisplayName] = useState(profile?.displayName ?? "");
  const [tagline, setTagline] = useState(profile?.tagline ?? "");
  const [bio, setBio] = useState(profile?.bio ?? "");
  const [location, setLocation] = useState(profile?.location ?? "");
  const [accent, setAccent] = useState(profile?.accent ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(profile?.websiteUrl ?? "");
  const [years, setYears] = useState(
    profile?.yearsExperience?.toString() ?? "",
  );
  const [languages, setLanguages] = useState<string[]>(
    profile?.languages ?? [],
  );
  const [voiceTags, setVoiceTags] = useState<string[]>(
    profile?.voiceTags ?? [],
  );
  const [isPublished, setIsPublished] = useState(profile?.isPublished ?? false);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(
    null,
  );
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setStatus(null);
    startTransition(async () => {
      const result = await updateProfile({
        displayName,
        tagline,
        bio,
        location,
        accent,
        websiteUrl,
        yearsExperience: years === "" ? undefined : years,
        languages,
        voiceTags,
        isPublished,
      });
      setStatus(
        result.ok
          ? { ok: true, msg: result.message ?? "Profile saved." }
          : { ok: false, msg: result.error },
      );
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-8">
      <Section title="Basics" description="How casting directors see you.">
        <Field className="gap-2">
          <FieldLabel htmlFor="display-name">Display name</FieldLabel>
          <Input
            id="display-name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Jordan Rivera"
            required
            minLength={2}
            maxLength={60}
          />
        </Field>
        <Field className="gap-2">
          <FieldLabel htmlFor="tagline">Tagline</FieldLabel>
          <Input
            id="tagline"
            value={tagline}
            onChange={(e) => setTagline(e.target.value)}
            placeholder="Warm, grounded, and character-ready"
            maxLength={120}
          />
        </Field>
        <Field className="gap-2">
          <FieldLabel htmlFor="bio">Bio</FieldLabel>
          <Textarea
            id="bio"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            rows={5}
            maxLength={2000}
            placeholder="Tell your story — training, studio setup, favourite kinds of work."
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field className="gap-2">
            <FieldLabel htmlFor="location">Location</FieldLabel>
            <Input
              id="location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="London, UK"
              maxLength={80}
            />
          </Field>
          <Field className="gap-2">
            <FieldLabel htmlFor="years-of-experience">
              Years of experience
            </FieldLabel>
            <Input
              id="years-of-experience"
              value={years}
              onChange={(e) => setYears(e.target.value)}
              type="number"
              min={0}
              max={80}
              placeholder="5"
            />
          </Field>
        </div>
      </Section>

      <Section
        title="Voice"
        description="What your voice sounds like and does."
      >
        <Field className="gap-2">
          <FieldLabel htmlFor="accent">Accent</FieldLabel>
          <Input
            id="accent"
            value={accent}
            onChange={(e) => setAccent(e.target.value)}
            placeholder="Neutral British"
            maxLength={60}
          />
        </Field>
        <VoiceOptions
          label="Languages"
          options={LANGUAGES}
          selected={languages}
          onChange={setLanguages}
        />
        <VoiceOptions
          label="Voice character"
          options={VOICE_TAGS}
          selected={voiceTags}
          onChange={setVoiceTags}
        />
      </Section>

      <Section title="Links" description="Where people can find or book you.">
        <Field className="gap-2">
          <FieldLabel htmlFor="website">Website</FieldLabel>
          <Input
            id="website"
            type="url"
            value={websiteUrl}
            onChange={(e) => setWebsiteUrl(e.target.value)}
            placeholder="https://yourname.com"
          />
        </Field>
      </Section>

      <div className="flex flex-col gap-4 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
        <Field orientation="horizontal" className="w-auto">
          <Checkbox
            id="publish-profile"
            className="border-muted-foreground"
            aria-describedby="publish-profile-hint"
            checked={isPublished}
            onCheckedChange={(value) => setIsPublished(value === true)}
          />
          <FieldContent>
            <FieldLabel htmlFor="publish-profile">
              Publish my profile
            </FieldLabel>
            <FieldDescription id="publish-profile-hint">
              Discoverable in the actor directory and clips feed.
            </FieldDescription>
          </FieldContent>
        </Field>

        <div className="flex items-center gap-3">
          {status && (
            <span
              role="status"
              className={
                status.ok
                  ? "text-sm text-foreground"
                  : "text-sm text-destructive"
              }
            >
              {status.msg}
            </span>
          )}
          <Button size="lg" type="submit" disabled={pending}>
            {pending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Check className="size-4" aria-hidden />
            )}
            Save profile
          </Button>
        </div>
      </div>
    </form>
  );
}

function VoiceOptions({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: readonly string[];
  selected: string[];
  onChange: (value: string[]) => void;
}) {
  return (
    <FieldSet className="gap-2">
      <FieldLegend variant="label">{label}</FieldLegend>
      <ToggleGroup
        type="multiple"
        aria-label={label}
        value={selected}
        onValueChange={(next) => {
          if (next.length <= 10 || next.length < selected.length)
            onChange(next);
        }}
        rovingFocus={false}
        variant="outline"
        className="flex-wrap"
      >
        {options.map((option) => (
          <ToggleGroupItem key={option} value={option}>
            {option}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </FieldSet>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-5 border-b border-border pb-8 sm:grid-cols-[180px_1fr] sm:gap-8">
      <div>
        <h2 className="font-heading text-lg font-semibold tracking-tight">
          {title}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      </div>
      <div className="flex flex-col gap-5">{children}</div>
    </section>
  );
}
