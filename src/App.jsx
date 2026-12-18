/* oxlint-disable react/only-export-components */
import React, { useEffect, useState } from "react";
import { useTaste } from "./hooks/useTaste";
import { useLibraryRows, useTitleSearch } from "./hooks/useCatalog";
import { useRecommendations } from "./hooks/useRecommendations";
import { useMatchStream } from "./hooks/useMatchStream";
import { TitleList } from "./components/PosterCard";
import WelcomeScreen from "./screens/WelcomeScreen";
import OnboardingScreen from "./screens/OnboardingScreen";
import PreferencesScreen from "./screens/PreferencesScreen";
import DiscoverScreen from "./screens/DiscoverScreen";
import MatchScreen from "./screens/MatchScreen";
import TasteScreen from "./screens/TasteScreen";
import InfoScreen from "./screens/InfoScreen";

// These optional answers help personalize recommendations.
const PREFERENCE_QUESTIONS = [
  {
    id: "mood",
    title: "What are you in the mood for?",
    options: [
      "Surprise me",
      "Something intense",
      "Feel-good",
      "Mind-bending",
      "Easy watching",
    ],
  },
  {
    id: "pace",
    title: "Your ideal pacing?",
    options: ["No preference", "Fast-paced", "Slow burn", "A bit of both"],
  },
  {
    id: "format",
    title: "What should we prioritize?",
    options: ["Movies and TV", "Movies", "TV shows"],
  },
];

const INFO_PAGES = ["about", "guides", "privacy", "terms", "contact"];

// How the match page's back link names the page the user came from.
const RETURN_PAGE_NAMES = {
  discover: "recommendations",
  taste: "your taste",
  onboarding: "picking favorites",
  welcome: "home",
};

export default function App() {
  const tasteStore = useTaste();
  const { taste } = tasteStore;

  // Returning visitors with saved favorites go straight to recommendations.
  const [page, setPage] = useState(() =>
    taste.favorites.length ? "discover" : "welcome",
  );
  const [pageToReturnTo, setPageToReturnTo] = useState("discover");
  const [errorMessage, setErrorMessage] = useState("");

  const library = useLibraryRows(setErrorMessage);
  const search = useTitleSearch(setErrorMessage);
  const recommendations = useRecommendations(tasteStore, setErrorMessage);
  const match = useMatchStream(tasteStore, setErrorMessage);

  // Request a first batch of picks whenever Discover opens without any.
  useEffect(() => {
    if (page === "discover" && taste.favorites.length) {
      recommendations.requestIfNeeded();
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [page, taste.favorites.length]);

  // Switches screens with a clean slate: no search text, no old error, at the top.
  function goTo(nextPage) {
    setPage(nextPage);
    search.setQuery("");
    setErrorMessage("");
    window.scrollTo({ top: 0 });
  }

  // Opens match details for a title, remembering where to come back to.
  function openMatch(title) {
    if (page !== "match") setPageToReturnTo(page);
    goTo("match");
    match.analyze(title);
  }

  // Renders title cards: a grid by default, or a sideways-scrolling row.
  function renderTitles(titles, mode, layout) {
    return (
      <TitleList
        items={titles}
        mode={mode}
        layout={layout}
        isFavorite={tasteStore.isFavorite}
        onToggleFavorite={tasteStore.toggleFavorite}
        onOpen={openMatch}
        getReaction={tasteStore.getReaction}
        onReact={tasteStore.toggleFeedback}
      />
    );
  }

  // Shared search field used on the onboarding and match screens.
  const searchField = (
    <label className="search">
      <span aria-hidden="true">⌕</span>
      <input
        value={search.query}
        onChange={(event) => search.setQuery(event.target.value)}
        placeholder="Search real movies & TV shows…"
        aria-label="Search movies and TV shows"
      />
      {search.isBusy && <span className="muted">Searching…</span>}
    </label>
  );

  const isCurrent = (name) => (page === name ? "current" : "");

  return (
    <div className="app">
      <header className="header">
        <button className="brand" onClick={() => goTo("welcome")}>
          reel<span>match</span>
        </button>
        <nav aria-label="Main navigation">
          <button
            className={isCurrent("discover")}
            onClick={() => goTo(taste.favorites.length ? "discover" : "onboarding")}
          >
            Discover
          </button>
          <button className={isCurrent("taste")} onClick={() => goTo("taste")}>
            My Taste
          </button>
          <button className={isCurrent("guides")} onClick={() => goTo("guides")}>
            Guides
          </button>
        </nav>
      </header>
      <main>
        {page === "welcome" && (
          <WelcomeScreen
            libraryRows={library.rows}
            onStart={() => goTo("onboarding")}
          />
        )}
        {page === "onboarding" && (
          <OnboardingScreen
            searchField={searchField}
            errorMessage={errorMessage}
            search={search}
            library={library}
            favorites={taste.favorites}
            onRemoveFavorite={tasteStore.toggleFavorite}
            renderTitles={renderTitles}
            onFinish={() => {
              recommendations.reset();
              goTo("preferences");
            }}
          />
        )}
        {page === "preferences" && (
          <PreferencesScreen
            questions={PREFERENCE_QUESTIONS}
            taste={taste}
            updatePreference={tasteStore.updatePreference}
            onContinue={() => goTo("discover")}
          />
        )}
        {page === "discover" && (
          <DiscoverScreen
            rows={recommendations.rows}
            isBusy={recommendations.isBusy}
            errorMessage={errorMessage}
            onRefresh={recommendations.request}
            onAddFavorites={() => goTo("onboarding")}
            onSearch={() => {
              match.clear();
              goTo("match");
            }}
            onOpen={openMatch}
            getReaction={tasteStore.getReaction}
            onReact={tasteStore.toggleFeedback}
            renderTitles={renderTitles}
          />
        )}
        {page === "match" && (
          <MatchScreen
            searchField={searchField}
            errorMessage={errorMessage}
            search={search}
            match={match}
            tasteStore={tasteStore}
            renderTitles={renderTitles}
            backLabel={`Back to ${RETURN_PAGE_NAMES[pageToReturnTo] || "recommendations"}`}
            onBack={() => goTo(pageToReturnTo)}
          />
        )}
        {page === "taste" && (
          <TasteScreen
            tasteStore={tasteStore}
            questions={PREFERENCE_QUESTIONS}
            renderTitles={renderTitles}
            onOpen={openMatch}
            onAddFavorites={() => goTo("onboarding")}
          />
        )}
        {INFO_PAGES.includes(page) && <InfoScreen type={page} />}
      </main>
      <footer>
        <div>
          <strong>
            reel<span>match</span>
          </strong>
          <p>Made for the indecisive movie lover.</p>
        </div>
        <div className="footer-links" aria-label="Footer navigation">
          <button onClick={() => goTo("about")}>About</button>
          <button onClick={() => goTo("guides")}>Guides</button>
          <button onClick={() => goTo("privacy")}>Privacy</button>
          <button onClick={() => goTo("terms")}>Terms</button>
          <button onClick={() => goTo("contact")}>Contact</button>
        </div>
        <div className="attribution">
          <img src="/tmdb-logo.svg" alt="TMDB logo" />
          <p>
            This product uses the TMDB API but is not endorsed or certified by
            TMDB.
          </p>
        </div>
      </footer>
    </div>
  );
}
