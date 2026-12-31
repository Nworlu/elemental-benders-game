// Sound outside the fight itself: start the audio on the first click or key, have
// the fight's sounds made meanwhile, play the menu or fight music by screen, the drums
// and gong of the rounds, a sting for a win or a loss, and a click for buttons in the
// menus. While the fight is paused (or out of sight) its sounds stop where they are.

import { useEffect } from "react";
import { getMatch, isPaused, subscribeMatch } from "../match/matchStore";
import type { MatchState } from "../match/matchStore";
import { dip, holdWorld, play, unlockAudioOnGesture } from "./audio";
import { makeSounds } from "./bank";
import { setTheme } from "./music";
import { sfxClick, sfxSting } from "./synth";

/** The fight's sounds are made once the page has had this long to itself (ms). */
const MAKE_AFTER_MS = 900;
/** A knockout: the music all but stops for it (dB, for how long, and how slowly it returns, ms). */
const KO_DIP = [16, 1500, 2200] as const;
/** How loud the drums of a round are (1: as they are made), and when the second beat of "Fight!" comes (s). */
const DRUM = 0.75;
const FLAM = 0.16;

export function useGameAudio(): void {
  useEffect(() => {
    const stopUnlock = unlockAudioOnGesture();
    const making = setTimeout(makeSounds, MAKE_AFTER_MS);

    let prev: MatchState = getMatch();
    const themeFor = (s: MatchState) => (s.screen === "versus" || s.screen === "training" ? "fight" : s.screen === "loading" ? null : "menu");
    const apply = (s: MatchState) => {
      const theme = themeFor(s);
      if (theme) setTheme(theme);
    };
    apply(prev);
    const hold = () => holdWorld(isPaused(getMatch()) || document.hidden);
    document.addEventListener("visibilitychange", hold);
    const unsub = subscribeMatch(() => {
      const s = getMatch();
      apply(s);
      hold();
      // The round: a drum for "Round N", two for "Fight!", the gong for a knockout, a sting at the end.
      if (s.screen === "versus") {
        if (s.phase === "intro" && (prev.phase !== "intro" || prev.round !== s.round)) play("drum", { via: "front", gain: DRUM });
        if (s.phase === "fight" && prev.phase === "intro") {
          play("drum", { via: "front", gain: DRUM, pitch: 1.06 });
          play("drum", { via: "front", gain: DRUM, delay: FLAM });
        }
        if (s.phase === "ko" && prev.phase === "fight") {
          play("gong", { via: "front" });
          dip(...KO_DIP);
        }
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
      clearTimeout(making);
      document.removeEventListener("visibilitychange", hold);
      unsub();
      document.removeEventListener("click", onClick, true);
    };
  }, []);
}
