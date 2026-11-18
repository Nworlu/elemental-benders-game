// Sound outside the fight itself: start the audio on the first click or key,
// play the menu or fight music by screen, the drums and gong of the rounds,
// a sting for a win or a loss, and a click for buttons in the menus.

import { useEffect } from "react";
import { getMatch, subscribeMatch } from "../match/matchStore";
import type { MatchState } from "../match/matchStore";
import { sfxClick, sfxDrum, sfxGong, sfxSting, unlockAudioOnGesture } from "./audio";
import { setTheme } from "./music";

export function useGameAudio(): void {
  useEffect(() => {
    const stopUnlock = unlockAudioOnGesture();

    let prev: MatchState = getMatch();
    const themeFor = (s: MatchState) => (s.screen === "versus" || s.screen === "training" ? "fight" : s.screen === "loading" ? null : "menu");
    const apply = (s: MatchState) => {
      const theme = themeFor(s);
      if (theme) setTheme(theme);
    };
    apply(prev);
    const unsub = subscribeMatch(() => {
      const s = getMatch();
      apply(s);
      // The round: a drum for "Round N", two for "Fight!", the gong for a knockout, a sting at the end.
      if (s.screen === "versus") {
        if (s.phase === "intro" && (prev.phase !== "intro" || prev.round !== s.round)) sfxDrum();
        if (s.phase === "fight" && prev.phase === "intro") sfxDrum(true);
        if (s.phase === "ko" && prev.phase === "fight") sfxGong();
        if (s.phase === "over" && prev.phase !== "over" && s.result) sfxSting(s.result === "win" ? "win" : "lose");
      }
      prev = s;
    });

    // A click for buttons in the menus (not while playing: the mouse is captured then).
    const onClick = (e: MouseEvent) => {
      if (document.pointerLockElement) return;
      if ((e.target as HTMLElement | null)?.closest?.("button")) sfxClick();
    };
    document.addEventListener("click", onClick, true);

    return () => {
      stopUnlock();
      unsub();
      document.removeEventListener("click", onClick, true);
    };
  }, []);
}
