// Where the player's fighters are kept: in their account (Firestore,
// users/<uid>/fighters/<id>) when signed in, in this browser for a guest. A
// guest who signs in brings their fighters along. Everything read back is
// checked (parseCustom) before the game uses it.

import { collection, deleteDoc, doc, getDocs, setDoc } from "firebase/firestore";
import { getAccount, subscribeAccount } from "../account/account";
import { firebase } from "../account/firebase";
import { STYLES } from "../data/styles";
import { parseCustom } from "./customCharacter";
import type { CustomCharacter } from "./customCharacter";
import { myFighters, setMyFighters } from "./customRegistry";

/** How many fighters one player can keep. */
export const MAX_FIGHTERS = 12;
const LOCAL_KEY = "elemental-benders.fighters.v1";

function readLocal(): CustomCharacter[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.flatMap((x) => { const r = parseCustom(x, STYLES); return r.ok ? [r.value] : []; }) : [];
  } catch {
    return [];
  }
}

function writeLocal(list: readonly CustomCharacter[]): void {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(list));
  } catch {
    // storage full or blocked: the fighters stay for this session only
  }
}

function cloud(): { uid: string; db: NonNullable<ReturnType<typeof firebase>>["db"] } | null {
  const fb = firebase();
  const p = getAccount().player;
  return fb && p ? { uid: p.uid, db: fb.db } : null;
}

const fightersOf = (c: NonNullable<ReturnType<typeof cloud>>) => collection(c.db, "users", c.uid, "fighters");

/** Load the player's fighters from wherever they are kept now. */
export async function loadFighters(): Promise<void> {
  const c = cloud();
  if (!c) {
    setMyFighters(readLocal());
    return;
  }
  // Signing in brings a guest's fighters into the account (once: they leave this browser after).
  const guest = readLocal();
  if (guest.length) {
    await Promise.all(guest.map((f) => setDoc(doc(fightersOf(c), f.id), f)));
    writeLocal([]);
  }
  const snap = await getDocs(fightersOf(c));
  setMyFighters(snap.docs.flatMap((d) => { const r = parseCustom(d.data(), STYLES); return r.ok ? [r.value] : []; }));
}

export type SaveResult = { ok: true; fighter: CustomCharacter } | { ok: false; errors: string[] };

/** Save a fighter (new or changed). */
export async function saveFighter(f: CustomCharacter): Promise<SaveResult> {
  const checked = parseCustom({ ...f, updatedAt: Date.now() }, STYLES);
  if (!checked.ok) return checked;
  const fighter = checked.value;
  const list = myFighters().filter((x) => x.id !== fighter.id);
  if (list.length >= MAX_FIGHTERS) return { ok: false, errors: [`You can keep up to ${MAX_FIGHTERS} fighters. Delete one first.`] };
  const c = cloud();
  if (c) await setDoc(doc(fightersOf(c), fighter.id), fighter);
  else writeLocal([fighter, ...list]);
  setMyFighters([fighter, ...list]);
  return { ok: true, fighter };
}

export async function deleteFighter(id: string): Promise<void> {
  const list = myFighters().filter((x) => x.id !== id);
  const c = cloud();
  if (c) await deleteDoc(doc(fightersOf(c), id));
  else writeLocal(list);
  setMyFighters(list);
}

let started = false;
/** Keep the list in step with who is signed in (call once, in the browser). */
export function startFighterSaves(): void {
  if (started) return;
  started = true;
  let lastUid: string | null | undefined;
  const sync = () => {
    const a = getAccount();
    if (a.status === "loading") return;
    const uid = a.player?.uid ?? null;
    if (uid === lastUid) return;
    lastUid = uid;
    void loadFighters().catch(() => setMyFighters(uid ? [] : readLocal()));
  };
  subscribeAccount(sync);
  sync();
}
