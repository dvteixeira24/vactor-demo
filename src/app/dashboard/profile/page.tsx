import { getOrCreateProfile } from "@/lib/profiles";
import { requireUser } from "@/lib/session";
import { mediaUrl } from "@/lib/media";
import { ProfileForm } from "@/components/profile/ProfileForm";
import { ImageUpload } from "@/components/profile/ImageUpload";
import { Card } from "@/components/ui/card";

export const metadata = { title: "Profile" };

export default async function ProfileSettingsPage() {
  const user = await requireUser("/dashboard/profile");
  const profile = await getOrCreateProfile(user.id, user.name);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Profile
        </h1>
        <p className="text-muted-foreground">
          This is what casting directors and clients will see.
        </p>
      </header>

      <Card asChild className="gap-5 p-5">
        <section>
          <h2 className="font-heading text-lg font-semibold tracking-tight">
            Images
          </h2>
          <ImageUpload
            kind="avatar"
            name={profile.displayName}
            currentUrl={mediaUrl(profile.avatarKey)}
          />
          <ImageUpload
            kind="cover"
            name={profile.displayName}
            currentUrl={mediaUrl(profile.coverKey)}
          />
        </section>
      </Card>

      <ProfileForm profile={profile} />
    </div>
  );
}
