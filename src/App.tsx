import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Shirt, Sparkles, Bookmark, Users } from "lucide-react";
import {
  DEFAULT_STORAGE_LOCATIONS,
  type Garment,
  type ImageModelId,
  type ImageSizeId,
  type Outfit,
  type OutfitRender,
  type Person,
  type UserProfile,
} from "./types/outfit";
import { supabase } from "./lib/supabase";
import { AuthGate } from "./components/AuthGate";
import { ClosetView } from "./components/ClosetView";
import { StudioView, type StudioSeed } from "./components/StudioView";
import { LooksView } from "./components/LooksView";
import { PeopleSettingsView } from "./components/PeopleSettingsView";
import { InstallShareModal } from "./components/InstallShareModal";

type TabId = "closet" | "studio" | "looks" | "people";

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [tab, setTab] = useState<TabId>("closet");
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [garments, setGarments] = useState<Garment[]>([]);
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [renders, setRenders] = useState<OutfitRender[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [studioSeed, setStudioSeed] = useState<StudioSeed | null>(null);
  const [installModalOpen, setInstallModalOpen] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (event === "PASSWORD_RECOVERY") {
        setTab("people");
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const userId = session?.user?.id ?? null;

  const refreshAll = useCallback(async () => {
    if (!userId) return;
    setLoadingData(true);
    try {
      const [profRes, peopleRes, garRes, outRes, renRes] = await Promise.all([
        supabase.from("user_profiles").select("*").eq("user_id", userId).maybeSingle(),
        supabase
          .from("people")
          .select("*")
          .eq("user_id", userId)
          .order("is_default", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase
          .from("garments")
          .select("*")
          .eq("user_id", userId)
          .order("is_favorite", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase
          .from("outfits")
          .select("*")
          .eq("user_id", userId)
          .order("is_favorite", { ascending: false })
          .order("updated_at", { ascending: false }),
        supabase
          .from("outfit_renders")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(100),
      ]);

      if (!profRes.data) {
        const { data: created } = await supabase
          .from("user_profiles")
          .upsert({ user_id: userId, display_name: session?.user?.email?.split("@")[0] ?? null })
          .select("*")
          .single();
        if (created) setProfile(created as UserProfile);
      } else {
        setProfile(profRes.data as UserProfile);
      }

      if (peopleRes.data) setPeople(peopleRes.data as Person[]);
      if (garRes.data) setGarments(garRes.data as Garment[]);
      if (outRes.data) setOutfits(outRes.data as Outfit[]);
      if (renRes.data) setRenders(renRes.data as OutfitRender[]);
    } finally {
      setLoadingData(false);
    }
  }, [userId, session?.user?.email]);

  useEffect(() => {
    if (userId) {
      refreshAll();
    }
  }, [userId, refreshAll]);

  const storageLocations =
    profile?.custom_storage_locations && profile.custom_storage_locations.length > 0
      ? profile.custom_storage_locations
      : DEFAULT_STORAGE_LOCATIONS;

  async function handleAddStorageLocation(loc: string) {
    if (!userId) return;
    if (storageLocations.includes(loc)) return;
    const next = [...storageLocations, loc];
    await supabase.from("user_profiles").upsert({
      user_id: userId,
      custom_storage_locations: next,
    });
    await refreshAll();
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center">
        <div className="font-editorial text-2xl text-[#1C1917] animate-pulse">Out·Fit</div>
      </div>
    );
  }

  if (!session || !userId) {
    return <AuthGate />;
  }

  const navItems: Array<{ id: TabId; label: string; icon: typeof Shirt; badge?: number }> = [
    { id: "closet", label: "Closet", icon: Shirt },
    { id: "studio", label: "Studio", icon: Sparkles },
    { id: "looks", label: "Looks", icon: Bookmark },
    { id: "people", label: "People", icon: Users },
  ];

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917]">
      {loadingData && garments.length === 0 && (
        <div className="fixed right-4 top-3 z-50 rounded-full bg-[#1C1917] px-3 py-1 text-[10px] text-[#FAF8F5]">
          Syncing...
        </div>
      )}

      <main>
        {tab === "closet" && (
          <ClosetView
            userId={userId}
            garments={garments}
            people={people.filter((p) => !p.archived)}
            storageLocations={storageLocations}
            onRefresh={refreshAll}
            onAddStorageLocation={handleAddStorageLocation}
            onOpenInstallShare={() => setInstallModalOpen(true)}
            onStyleGarment={(garmentId) => {
              setStudioSeed({ anchorGarmentId: garmentId });
              setTab("studio");
            }}
          />
        )}

        {tab === "studio" && (
          <StudioView
            userId={userId}
            people={people}
            garments={garments}
            renders={renders}
            storageLocations={storageLocations}
            defaultModel={(profile?.default_image_model as ImageModelId) || "gemini-nano-banana-3"}
            defaultSize={(profile?.default_image_size as ImageSizeId) || "2K"}
            seed={studioSeed}
            onClearSeed={() => setStudioSeed(null)}
            onRefresh={refreshAll}
            onGoToPeople={() => setTab("people")}
          />
        )}

        {tab === "looks" && (
          <LooksView
            outfits={outfits}
            renders={renders}
            garments={garments}
            people={people}
            onRefresh={refreshAll}
            onOpenInStudio={(outfit) => {
              setStudioSeed({ outfit });
              setTab("studio");
            }}
          />
        )}

        {tab === "people" && (
          <PeopleSettingsView
            userId={userId}
            userEmail={session.user.email || ""}
            profile={profile}
            people={people}
            storageLocations={storageLocations}
            onRefresh={refreshAll}
            onAddStorageLocation={handleAddStorageLocation}
            onOpenInstallShare={() => setInstallModalOpen(true)}
          />
        )}
      </main>

      <InstallShareModal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
      />

      {/* Bottom Mobile Navigation Bar */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#E8E2D9] bg-white/95 backdrop-blur-md safe-bottom"
      >
        <div className="mx-auto grid max-w-lg grid-cols-4 px-2 pt-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 transition ${
                  active ? "text-[#9A4A24]" : "text-[#8C8378] hover:text-[#1C1917]"
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? "stroke-[2.2]" : "stroke-[1.7]"}`} />
                <span className="text-[11px] font-medium">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default App;
