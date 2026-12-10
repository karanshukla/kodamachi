import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

import * as authService from "../../api/authService";
import * as settingsService from "../../api/settingsService";
import { STORAGE_PREFIX } from "../../lib/contracts";
import {
  I18nProvider,
  useTranslations,
  useLocale,
  resolveUiLocale,
  loadCatalog,
} from "../../lib/i18n";
import { de } from "../../lib/i18n/de";
import { en } from "../../lib/i18n/en";
import { es } from "../../lib/i18n/es";
import { fr } from "../../lib/i18n/fr";
import { pt } from "../../lib/i18n/pt";

vi.mock("../../api/authService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/authService")>();
  return { ...actual, useSession: vi.fn() };
});

vi.mock("../../api/settingsService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/settingsService")>();
  return { ...actual, useUserSettings: vi.fn() };
});

const mockUseSession = vi.mocked(authService.useSession);
const mockUseUserSettings = vi.mocked(settingsService.useUserSettings);

const STORAGE_KEY = `${STORAGE_PREFIX}_ui_locale`;

function Probe() {
  const messages = useTranslations();
  const locale = useLocale();
  return (
    <div data-testid="probe" data-locale={locale}>
      {JSON.stringify(messages)}
    </div>
  );
}

function renderProvider() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <Probe />
      </I18nProvider>
    </QueryClientProvider>
  );
}

describe("resolveUiLocale", () => {
  it("rung 1: uses the logged-in user's saved uiLocale when settings are loaded", () => {
    expect(
      resolveUiLocale({
        settingsUiLocale: "es",
        settingsLoaded: true,
        isLoggedIn: true,
        storedLocale: "de",
        navigatorLanguages: ["fr"],
      })
    ).toBe("es");
  });

  it("skips rung 1 when logged out, even if settings carry a stale uiLocale", () => {
    expect(
      resolveUiLocale({
        settingsUiLocale: "es",
        settingsLoaded: true,
        isLoggedIn: false,
        storedLocale: "de",
        navigatorLanguages: [],
      })
    ).toBe("de");
  });

  it("skips rung 1 while settings are still loading", () => {
    expect(
      resolveUiLocale({
        settingsUiLocale: "es",
        settingsLoaded: false,
        isLoggedIn: true,
        storedLocale: "de",
        navigatorLanguages: [],
      })
    ).toBe("de");
  });

  it("rung 2: falls back to localStorage when no setting is saved", () => {
    expect(
      resolveUiLocale({
        settingsUiLocale: null,
        settingsLoaded: true,
        isLoggedIn: true,
        storedLocale: "de",
        navigatorLanguages: ["fr"],
      })
    ).toBe("de");
  });

  it("rung 3: falls back to the first navigator language this bundle supports", () => {
    expect(
      resolveUiLocale({
        settingsUiLocale: null,
        settingsLoaded: true,
        isLoggedIn: false,
        storedLocale: null,
        navigatorLanguages: ["it-IT", "en-US"],
      })
    ).toBe("en");
  });

  it("rung 3 finds a #410 locale further down the navigator language list", () => {
    expect(
      resolveUiLocale({
        settingsUiLocale: null,
        settingsLoaded: true,
        isLoggedIn: false,
        storedLocale: null,
        navigatorLanguages: ["it-IT", "fr-FR", "en-US"],
      })
    ).toBe("fr");
  });

  it("rung 3 matches on the primary subtag, ignoring region", () => {
    expect(
      resolveUiLocale({
        settingsUiLocale: null,
        settingsLoaded: true,
        isLoggedIn: false,
        storedLocale: null,
        navigatorLanguages: ["en-GB"],
      })
    ).toBe("en");
  });

  it("rung 4: defaults to en when nothing matches", () => {
    expect(
      resolveUiLocale({
        settingsUiLocale: null,
        settingsLoaded: true,
        isLoggedIn: false,
        storedLocale: null,
        navigatorLanguages: ["it-IT", "ja-JP"],
      })
    ).toBe("en");
  });
});

describe("counts reach the catalog as numbers", () => {
  // Intl.PluralRules.select() takes a number, so the count must stay a number (#406).
  it("formats a grouped count rather than interpolating it raw", () => {
    expect(en.nav.unreadCount(1234)).toBe("1,234 unread");
  });

  it("uses the singular Spanish form for exactly one", () => {
    expect(es.nav.unreadCount(1)).toBe("1 no leído");
  });

  it("uses the plural Spanish form for zero and for more than one", () => {
    expect(es.nav.unreadCount(0)).toBe("0 no leídos");
    expect(es.nav.unreadCount(1234)).toBe("1234 no leídos");
  });

  // CLDR puts 0 in the singular ("one") category for pt and fr, unlike es (#410).
  it("uses the singular Portuguese form for both zero and one", () => {
    expect(pt.nav.unreadCount(0)).toBe("0 não lida");
    expect(pt.nav.unreadCount(1)).toBe("1 não lida");
  });

  it("uses the plural Portuguese form for more than one", () => {
    expect(pt.nav.unreadCount(2)).toBe("2 não lidas");
  });

  it("uses the singular French form for both zero and one", () => {
    expect(fr.nav.unreadCount(0)).toBe("0 non lu");
    expect(fr.nav.unreadCount(1)).toBe("1 non lu");
  });

  it("uses the plural French form for more than one", () => {
    expect(fr.nav.unreadCount(2)).toBe("2 non lus");
  });

  // German count labels don't inflect for number ("1 ungelesen" / "2 ungelesen").
  it("uses the same uninflected German form regardless of count", () => {
    expect(de.nav.unreadCount(0)).toBe("0 ungelesen");
    expect(de.nav.unreadCount(1)).toBe("1 ungelesen");
    expect(de.nav.unreadCount(2)).toBe("2 ungelesen");
  });

  it("groups thousands with the locale's own separator", () => {
    expect(de.nav.unreadCount(1234)).toBe("1.234 ungelesen");
  });
});

describe("es catalog interpolations", () => {
  // Lazy-loaded catalogs are never active elsewhere, so each function-valued entry needs a direct call for coverage.
  it("interpolates every function-valued entry", () => {
    expect(es.common.switchedToAccount("alice.bsky.social")).toBe("Cambiaste a @alice.bsky.social");
    expect(es.nav.friendGroups.moots.emptyText("kodamachi")).toBe(
      "Todavía no tienes amigos mutuos en kodamachi."
    );
    expect(es.nav.friendGroups.following.emptyText("kodamachi")).toBe(
      "Todavía no tienes seguidos unidireccionales en kodamachi."
    );
    expect(es.nav.friendGroups.oomfs.emptyText("kodamachi")).toBe(
      "Ninguno de tus seguidores está en kodamachi todavía."
    );
    expect(es.publicProfilePage.notOnAppTitle("kodamachi")).toBe("No está en kodamachi");
    expect(es.userMenu.logOut("alice.bsky.social")).toBe("Cerrar sesión @alice.bsky.social");
    expect(es.userMenu.reauthenticating("alice.bsky.social")).toBe(
      "Volviendo a iniciar sesión como @alice.bsky.social…"
    );
    expect(es.home.shareTitle("kodamachi")).toBe("¡Envíame mensajes anónimos en kodamachi!");
    expect(es.settingsPage.pdsSyncDescription("kodamachi")).toContain("kodamachi");
    expect(es.settingsPage.feedTitle("kodamachi")).toBe("Feed de kodamachi");
    expect(es.settingsPage.feedDescription("kodamachi")).toContain("kodamachi");
    expect(es.settingsPage.dailyNotificationsDescription("kodamachi")).toContain("kodamachi");
    expect(es.settingsPage.deleteMyDataDescription("kodamachi")).toContain("kodamachi");
    expect(es.openInPicker.openInLabel("Bluesky")).toBe("Abrir en Bluesky");
    expect(es.openInPicker.copyLinkLabel("Bluesky")).toBe("Copiar el enlace de Bluesky");
    expect(es.profileCard.viewOn("Tangled")).toBe("Ver en Tangled");
    expect(es.customisePage.openProfilesInApp("kodamachi")).toBe("Abrir los perfiles en kodamachi");
    expect(es.customisePage.openProfilesInAppDescription("kodamachi")).toContain("kodamachi");
    expect(es.profileUrlBar.moreAtmosphereApps(2)).toBe("2 aplicaciones más");
  });
});

describe("pt/de/fr catalog interpolations", () => {
  it("interpolates every function-valued entry in pt", () => {
    expect(pt.common.switchedToAccount("alice.bsky.social")).toBe(
      "Você mudou para @alice.bsky.social"
    );
    expect(pt.nav.friendGroups.moots.emptyText("kodamachi")).toBe(
      "Você ainda não tem amigos mútuos no kodamachi."
    );
    expect(pt.nav.friendGroups.following.emptyText("kodamachi")).toBe(
      "Você ainda não tem seguidos unilaterais no kodamachi."
    );
    expect(pt.nav.friendGroups.oomfs.emptyText("kodamachi")).toBe(
      "Nenhum dos seus seguidores está no kodamachi ainda."
    );
    expect(pt.publicProfilePage.notOnAppTitle("kodamachi")).toBe("Não está no kodamachi");
    expect(pt.userMenu.logOut("alice.bsky.social")).toBe("Sair @alice.bsky.social");
    expect(pt.userMenu.reauthenticating("alice.bsky.social")).toBe(
      "Entrando novamente como @alice.bsky.social…"
    );
    expect(pt.home.shareTitle("kodamachi")).toBe("Envie mensagens anônimas para mim no kodamachi!");
    expect(pt.settingsPage.pdsSyncDescription("kodamachi")).toContain("kodamachi");
    expect(pt.settingsPage.feedTitle("kodamachi")).toBe("Feed do kodamachi");
    expect(pt.settingsPage.feedDescription("kodamachi")).toContain("kodamachi");
    expect(pt.settingsPage.dailyNotificationsDescription("kodamachi")).toContain("kodamachi");
    expect(pt.settingsPage.deleteMyDataDescription("kodamachi")).toContain("kodamachi");
    expect(pt.openInPicker.openInLabel("Bluesky")).toBe("Abrir em Bluesky");
    expect(pt.openInPicker.copyLinkLabel("Bluesky")).toBe("Copiar o link do Bluesky");
    expect(pt.profileCard.viewOn("Tangled")).toBe("Ver no Tangled");
    expect(pt.customisePage.openProfilesInApp("kodamachi")).toBe("Abrir os perfis no kodamachi");
    expect(pt.customisePage.openProfilesInAppDescription("kodamachi")).toContain("kodamachi");
    expect(pt.profileUrlBar.moreAtmosphereApps(2)).toBe("2 outros apps");
  });

  it("interpolates every function-valued entry in de", () => {
    expect(de.common.switchedToAccount("alice.bsky.social")).toBe(
      "Zu @alice.bsky.social gewechselt"
    );
    expect(de.nav.friendGroups.moots.emptyText("kodamachi")).toBe(
      "Noch keine gegenseitigen Follows auf kodamachi."
    );
    expect(de.nav.friendGroups.following.emptyText("kodamachi")).toBe(
      "Noch keine einseitigen Follows auf kodamachi."
    );
    expect(de.nav.friendGroups.oomfs.emptyText("kodamachi")).toBe(
      "Noch keiner deiner Follower ist auf kodamachi."
    );
    expect(de.publicProfilePage.notOnAppTitle("kodamachi")).toBe("Nicht auf kodamachi");
    expect(de.userMenu.logOut("alice.bsky.social")).toBe("@alice.bsky.social abmelden");
    expect(de.userMenu.reauthenticating("alice.bsky.social")).toBe(
      "Du wirst erneut als @alice.bsky.social angemeldet…"
    );
    expect(de.home.shareTitle("kodamachi")).toBe("Sende mir anonyme Nachrichten auf kodamachi!");
    expect(de.settingsPage.pdsSyncDescription("kodamachi")).toContain("kodamachi");
    expect(de.settingsPage.feedTitle("kodamachi")).toBe("kodamachi-Feed");
    expect(de.settingsPage.feedDescription("kodamachi")).toContain("kodamachi");
    expect(de.settingsPage.dailyNotificationsDescription("kodamachi")).toContain("kodamachi");
    expect(de.settingsPage.deleteMyDataDescription("kodamachi")).toContain("kodamachi");
    expect(de.openInPicker.openInLabel("Bluesky")).toBe("In Bluesky öffnen");
    expect(de.openInPicker.copyLinkLabel("Bluesky")).toBe("Den Bluesky-Link kopieren");
    expect(de.profileCard.viewOn("Tangled")).toBe("Auf Tangled ansehen");
    expect(de.customisePage.openProfilesInApp("kodamachi")).toBe("Profile in kodamachi öffnen");
    expect(de.customisePage.openProfilesInAppDescription("kodamachi")).toContain("kodamachi");
    expect(de.profileUrlBar.moreAtmosphereApps(2)).toBe("2 weitere Apps");
  });

  it("interpolates every function-valued entry in fr", () => {
    expect(fr.common.switchedToAccount("alice.bsky.social")).toBe("Passé à @alice.bsky.social");
    expect(fr.nav.friendGroups.moots.emptyText("kodamachi")).toBe(
      "Aucun mutuel sur kodamachi pour l'instant."
    );
    expect(fr.nav.friendGroups.following.emptyText("kodamachi")).toBe(
      "Aucun abonnement à sens unique sur kodamachi pour l'instant."
    );
    expect(fr.nav.friendGroups.oomfs.emptyText("kodamachi")).toBe(
      "Aucun de tes abonnés n'est encore sur kodamachi."
    );
    expect(fr.publicProfilePage.notOnAppTitle("kodamachi")).toBe("Pas sur kodamachi");
    expect(fr.userMenu.logOut("alice.bsky.social")).toBe("Se déconnecter @alice.bsky.social");
    expect(fr.userMenu.reauthenticating("alice.bsky.social")).toBe(
      "Reconnexion en tant que @alice.bsky.social…"
    );
    expect(fr.home.shareTitle("kodamachi")).toBe(
      "Envoie-moi des messages anonymes sur kodamachi !"
    );
    expect(fr.settingsPage.pdsSyncDescription("kodamachi")).toContain("kodamachi");
    expect(fr.settingsPage.feedTitle("kodamachi")).toBe("Flux kodamachi");
    expect(fr.settingsPage.feedDescription("kodamachi")).toContain("kodamachi");
    expect(fr.settingsPage.dailyNotificationsDescription("kodamachi")).toContain("kodamachi");
    expect(fr.settingsPage.deleteMyDataDescription("kodamachi")).toContain("kodamachi");
    expect(fr.openInPicker.openInLabel("Bluesky")).toBe("Ouvrir dans Bluesky");
    expect(fr.openInPicker.copyLinkLabel("Bluesky")).toBe("Copier le lien Bluesky");
    expect(fr.profileCard.viewOn("Tangled")).toBe("Voir sur Tangled");
    expect(fr.customisePage.openProfilesInApp("kodamachi")).toBe(
      "Ouvrir les profils dans kodamachi"
    );
    expect(fr.customisePage.openProfilesInAppDescription("kodamachi")).toContain("kodamachi");
    expect(fr.profileUrlBar.moreAtmosphereApps(2)).toBe("2 autres applis");
  });
});

describe("privacy page copy", () => {
  it.each([
    ["es", es],
    ["pt", pt],
    ["de", de],
    ["fr", fr],
  ])("names the app in every %s section that interpolates it", (_, catalog) => {
    const t = catalog.privacyPage;
    expect(t.intro("kodamachi")).toContain("kodamachi");
    for (const section of [t.signingIn, t.asking, t.inbox, t.notifications, t.deleting]) {
      expect(section.body("kodamachi")).toContain("kodamachi");
    }
  });
});

describe("loadCatalog", () => {
  it("returns the en catalog for locale 'en'", async () => {
    expect(await loadCatalog("en")).toEqual({ locale: "en", messages: en });
  });

  it("keeps a regional English tag, so dates and numbers stay regional", async () => {
    expect(await loadCatalog("en-GB")).toEqual({ locale: "en-GB", messages: en });
  });

  it("reports en, not the request, for a locale this bundle does not (yet) register", async () => {
    // Echoing the unsupported "it" would label an English page Italian.
    expect(await loadCatalog("it")).toEqual({ locale: "en", messages: en });
  });

  it("resolves the real es catalog for locale 'es'", async () => {
    expect(await loadCatalog("es")).toEqual({ locale: "es", messages: es });
  });

  it("keeps a regional Spanish tag, so dates and numbers stay regional", async () => {
    expect(await loadCatalog("es-MX")).toEqual({ locale: "es-MX", messages: es });
  });

  it("resolves the real pt catalog for locale 'pt'", async () => {
    expect(await loadCatalog("pt")).toEqual({ locale: "pt", messages: pt });
  });

  it("resolves the real de catalog for locale 'de'", async () => {
    expect(await loadCatalog("de")).toEqual({ locale: "de", messages: de });
  });

  it("resolves the real fr catalog for locale 'fr'", async () => {
    expect(await loadCatalog("fr")).toEqual({ locale: "fr", messages: fr });
  });

  it("reduces a malformed tag to one the Intl formatters accept", async () => {
    // "en-"/"es-" make `Intl.NumberFormat` throw RangeError.
    expect(await loadCatalog("en-")).toEqual({ locale: "en", messages: en });
    expect(await loadCatalog("es-")).toEqual({ locale: "es", messages: es });
  });

  it("hands back a tag every locale-aware formatter can consume", async () => {
    for (const requested of ["en-", "es-", "en--x", "es-MX", "en-GB", "fr"]) {
      const { locale } = await loadCatalog(requested);
      expect(() => new Intl.NumberFormat(locale).format(1234)).not.toThrow();
      expect(() => new Date(0).toLocaleString(locale, { month: "short" })).not.toThrow();
    }
  });

  it("reports en for a prototype key rather than treating it as a loader", async () => {
    // LOCALE_LOADERS is a Map, so `constructor`/`toString` are misses, not inherited functions.
    for (const key of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      expect(await loadCatalog(key)).toEqual({ locale: "en", messages: en });
    }
  });

  it("falls back to en when a registered loader rejects", async () => {
    vi.doMock("../../lib/i18n/es", () => {
      throw new Error("chunk load failed");
    });
    try {
      expect(await loadCatalog("es")).toEqual({ locale: "en", messages: en });
    } finally {
      vi.doUnmock("../../lib/i18n/es");
    }
  });
});

/** Seeded into `<html lang>` so assertions prove the provider wrote it; "en" would pass vacuously. */
const LANG_BEFORE_PROVIDER = "zz";

describe("I18nProvider / useTranslations / useLocale", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    document.documentElement.lang = LANG_BEFORE_PROVIDER;
  });

  it("throws when used outside an I18nProvider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Probe />)).toThrow(/must be used within an I18nProvider/);
    spy.mockRestore();
  });

  it("useLocale throws when used outside an I18nProvider", () => {
    function LocaleOnlyProbe() {
      useLocale();
      return null;
    }
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<LocaleOnlyProbe />)).toThrow(/must be used within an I18nProvider/);
    spy.mockRestore();
  });

  it("exposes the resolved locale via useLocale", async () => {
    mockUseSession.mockReturnValue({ data: { isLoggedIn: false }, isLoading: false } as any);
    mockUseUserSettings.mockReturnValue({ data: undefined, isLoading: false } as any);
    renderProvider();
    await waitFor(() => {
      expect(screen.getByTestId("probe")).toHaveAttribute("data-locale", "en");
    });
  });

  it("sets document.documentElement.lang to the locale being rendered", async () => {
    mockUseSession.mockReturnValue({ data: { isLoggedIn: true }, isLoading: false } as any);
    mockUseUserSettings.mockReturnValue({
      data: { uiLocale: "en-GB" },
      isLoading: false,
      isSuccess: true,
    } as any);
    renderProvider();
    await waitFor(() => {
      expect(document.documentElement.lang).toBe("en-GB");
    });
  });

  it("labels the page en when the requested locale has no catalog to render", async () => {
    mockUseSession.mockReturnValue({ data: { isLoggedIn: true }, isLoading: false } as any);
    mockUseUserSettings.mockReturnValue({
      data: { uiLocale: "it" },
      isLoading: false,
      isSuccess: true,
    } as any);
    renderProvider();
    await waitFor(() => {
      expect(screen.getByTestId("probe")).toHaveAttribute("data-locale", "en");
      expect(document.documentElement.lang).toBe("en");
    });
  });

  it("renders the es catalog end to end when uiLocale is 'es'", async () => {
    mockUseSession.mockReturnValue({ data: { isLoggedIn: true }, isLoading: false } as any);
    mockUseUserSettings.mockReturnValue({
      data: { uiLocale: "es" },
      isLoading: false,
      isSuccess: true,
    } as any);
    renderProvider();
    await waitFor(() => {
      expect(screen.getByTestId("probe")).toHaveAttribute("data-locale", "es");
      expect(document.documentElement.lang).toBe("es");
    });
    expect(screen.getByTestId("probe")).toHaveTextContent(JSON.stringify(es));
  });

  it.each([
    ["pt", pt],
    ["de", de],
    ["fr", fr],
  ])("renders the %s catalog end to end when uiLocale is '%s'", async (locale, catalog) => {
    mockUseSession.mockReturnValue({ data: { isLoggedIn: true }, isLoading: false } as any);
    mockUseUserSettings.mockReturnValue({
      data: { uiLocale: locale },
      isLoading: false,
      isSuccess: true,
    } as any);
    renderProvider();
    await waitFor(() => {
      expect(screen.getByTestId("probe")).toHaveAttribute("data-locale", locale);
      expect(document.documentElement.lang).toBe(locale);
    });
    expect(screen.getByTestId("probe")).toHaveTextContent(JSON.stringify(catalog));
  });

  it("updates document.documentElement.lang when the locale changes with no reload", async () => {
    mockUseSession.mockReturnValue({ data: { isLoggedIn: true }, isLoading: false } as any);
    mockUseUserSettings.mockReturnValue({
      data: { uiLocale: "en" },
      isLoading: false,
      isSuccess: true,
    } as any);
    const { rerender } = renderProvider();
    await waitFor(() => {
      expect(document.documentElement.lang).toBe("en");
    });

    mockUseUserSettings.mockReturnValue({
      data: { uiLocale: "en-GB" },
      isLoading: false,
      isSuccess: true,
    } as any);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    rerender(
      <QueryClientProvider client={queryClient}>
        <I18nProvider>
          <Probe />
        </I18nProvider>
      </QueryClientProvider>
    );
    await waitFor(() => {
      expect(document.documentElement.lang).toBe("en-GB");
    });
  });

  it("renders the en catalog by default", async () => {
    mockUseSession.mockReturnValue({ data: { isLoggedIn: false }, isLoading: false } as any);
    mockUseUserSettings.mockReturnValue({ data: undefined, isLoading: false } as any);
    renderProvider();
    await waitFor(() => {
      expect(screen.getByTestId("probe")).toHaveTextContent(JSON.stringify(en));
    });
  });

  it("writes the logged-in user's uiLocale through to localStorage", async () => {
    mockUseSession.mockReturnValue({ data: { isLoggedIn: true }, isLoading: false } as any);
    mockUseUserSettings.mockReturnValue({
      data: { uiLocale: "en" },
      isLoading: false,
      isSuccess: true,
    } as any);
    renderProvider();
    await waitFor(() => {
      expect(localStorage.getItem(STORAGE_KEY)).toBe(JSON.stringify("en"));
    });
  });

  it("does not write to localStorage for a logged-out visitor", async () => {
    mockUseSession.mockReturnValue({ data: { isLoggedIn: false }, isLoading: false } as any);
    mockUseUserSettings.mockReturnValue({
      data: undefined,
      isLoading: false,
      isSuccess: false,
    } as any);
    renderProvider();
    await waitFor(() => screen.getByTestId("probe"));
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("does not write to localStorage while the user has not set a uiLocale", async () => {
    mockUseSession.mockReturnValue({ data: { isLoggedIn: true }, isLoading: false } as any);
    mockUseUserSettings.mockReturnValue({
      data: { uiLocale: null },
      isLoading: false,
      isSuccess: true,
    } as any);
    renderProvider();
    await waitFor(() => screen.getByTestId("probe"));
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("a language picked while logged in survives a logged-out reload", async () => {
    mockUseSession.mockReturnValue({ data: { isLoggedIn: true }, isLoading: false } as any);
    mockUseUserSettings.mockReturnValue({
      data: { uiLocale: "en" },
      isLoading: false,
      isSuccess: true,
    } as any);
    renderProvider();
    await waitFor(() => {
      expect(localStorage.getItem(STORAGE_KEY)).toBe(JSON.stringify("en"));
    });

    mockUseSession.mockReturnValue({ data: { isLoggedIn: false }, isLoading: false } as any);
    mockUseUserSettings.mockReturnValue({
      data: undefined,
      isLoading: false,
      isSuccess: false,
    } as any);
    renderProvider();
    await waitFor(() => {
      expect(screen.getAllByTestId("probe")[1]).toHaveTextContent(JSON.stringify(en));
    });
    expect(localStorage.getItem(STORAGE_KEY)).toBe(JSON.stringify("en"));
  });

  it("does not update state after unmounting before the catalog load resolves", async () => {
    mockUseSession.mockReturnValue({ data: { isLoggedIn: false }, isLoading: false } as any);
    mockUseUserSettings.mockReturnValue({ data: undefined, isLoading: false } as any);
    const { unmount } = renderProvider();
    // Unmounting before the loadCatalog microtask resolves exercises the effect's cancelled guard.
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  it("falls back to navigator.language when navigator.languages is unavailable", async () => {
    const original = Object.getOwnPropertyDescriptor(window.navigator, "languages");
    Object.defineProperty(window.navigator, "languages", {
      value: undefined,
      configurable: true,
    });
    try {
      mockUseSession.mockReturnValue({ data: { isLoggedIn: false }, isLoading: false } as any);
      mockUseUserSettings.mockReturnValue({ data: undefined, isLoading: false } as any);
      renderProvider();
      await waitFor(() => {
        expect(screen.getByTestId("probe")).toHaveTextContent(JSON.stringify(en));
      });
    } finally {
      if (original) Object.defineProperty(window.navigator, "languages", original);
    }
  });
});
