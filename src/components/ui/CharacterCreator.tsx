"use client";

import { useCallback, useMemo, useState } from "react";
import type { Ability, Element, MeleeAbility } from "@/game/core/abilities";
import { CLOTH_COLOURS, HAIR_COLOURS, SKIN_TONES, BODIES, RIGGED_BODIES } from "@/game/custom/bodies";
import {
  BODY_IDS, CHAIN_LENGTH, COMBO_NAME_MAX, GEAR, NAME_MAX, STATS, STAT_MAX, chainsOf, customPool, generateStyle, movesIn, newCustom, parseCustom, pointsLeft, toCharacterDef,
} from "@/game/custom/customCharacter";
import type { BodyId, CustomChain, CustomCharacter, Look, Stat } from "@/game/custom/customCharacter";
import { getCustomFighter } from "@/game/custom/customRegistry";
import { deleteFighter, saveFighter } from "@/game/custom/customSaves";
import { ELEMENT_DEFAULT_STYLE, STYLES } from "@/game/data/styles";
import { matchActions, useMatch } from "@/game/match/matchStore";
import { ELEMENT_COLOUR } from "@/game/match/roster";
import { FighterPreview } from "./FighterPreview";
import { FORM_LEVEL, SMALL_SHOTS, SHOT_FINISHERS, SPECIALS, ULTIMATE_FORMS, ULTIMATE_FORM_INFO, generateSpecials, nameSpecial } from "@/game/custom/specials";
import type { ShotFinisher } from "@/game/custom/specials";
import { buildKit } from "@/game/data/kitStore";
import { bodyModel } from "@/game/custom/bodies";
import type { Kit } from "@/game/core/kit";
import type { ComboDemo } from "./FighterPreview";
import { FINISHES } from "@/game/custom/customCharacter";
import type { Finish } from "@/game/custom/customCharacter";
import { playerLevel } from "@/game/progress/progress";
import { useProgress } from "@/game/progress/progressStore";
import { lookLock, moveLock } from "@/game/progress/unlocks";

type Tab = "look" | "element" | "combos" | "specials" | "stats";

const BODY_LABEL: Record<BodyId, string> = {
  "lean-m": "Lean · masculine", "strong-m": "Strong · masculine", "lean-f": "Lean · feminine", "strong-f": "Strong · feminine",
};
const CHAIN_LABEL: Record<CustomChain, { input: string; label: string }> = {
  light: { input: "Left click", label: "Combo" },
  heavy: { input: "Right click", label: "Heavy" },
  forward: { input: "W + Left click", label: "Advancing" },
  back: { input: "S + Left click", label: "Retreating" },
  side: { input: "D + Left click", label: "Moving right" },
  sideLeft: { input: "A + Left click", label: "Moving left" },
};
const STAT_LABEL: Record<Stat, { name: string; what: string }> = {
  power: { name: "Power", what: "How hard every move hits" },
  speed: { name: "Speed", what: "How fast every move comes out" },
  reach: { name: "Reach", what: "How far strikes and shots carry" },
};
const ELEMENTS: readonly Element[] = ["fire", "water", "earth", "air"];
const styleFor = (e: Element) => STYLES[ELEMENT_DEFAULT_STYLE[e]!];

/** Make a fighter of your own, or change one: body, colours, gear, element, combos and stats. */
export function CharacterCreator() {
  const { editing, creatorDraft } = useMatch();
  const [draft, setDraft] = useState<CustomCharacter>(() => {
    if (creatorDraft) return structuredClone(creatorDraft); // back from trying it out: as it was
    const existing = editing ? getCustomFighter(editing) : undefined;
    if (existing) return structuredClone(existing);
    const fresh = newCustom("fire", styleFor("fire"), STYLES); // a style of its own, not a hero's
    return { ...fresh, look: { ...fresh.look, skin: BODIES[fresh.look.body].skin } }; // the body's own skin to start
  });
  const [tab, setTab] = useState<Tab>("look");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const style = STYLES[draft.style];
  const pool = useMemo(() => customPool(draft.element, STYLES), [draft.element]);
  const [reroll, setReroll] = useState(0);
  /** What is being shown on the fighter (a combo or a special), and which of its moves is playing. */
  const [demo, setDemo] = useState<(ComboDemo & { key: string; label: string }) | null>(null);
  const [demoStep, setDemoStep] = useState(-1);
  const onStep = useCallback((i: number) => {
    setDemoStep(i);
    if (i < 0) setDemo(null);
  }, []);
  const showCombo = (chain: CustomChain) => {
    const byId = new Map(pool.map((m) => [m.id, m]));
    const moves = (draft.chains[chain] ?? []).flatMap((id) => byId.get(id) ?? []);
    const label = draft.comboNames[chain] || style?.comboNames?.[chain] || CHAIN_LABEL[chain].label;
    setDemo({ key: chain, label, moves, seq: Date.now() });
  };
  /** The fighter as the game will build it (its specials included), for showing and trying them. */
  const kit = useMemo(() => {
    const r = buildKit(toCharacterDef(draft, STYLES, bodyModel(draft.look.body)));
    return r.ok ? r.kit : null;
  }, [draft]);
  const showSpecial = (key: "special" | "ultimate" | "shots" | "evade") => {
    const sl = kit?.slots;
    if (!sl) return;
    const moves: Ability[] =
      key === "special" ? (sl.special ? [sl.special] : [])
        : key === "ultimate" ? (sl.ultimate ? [sl.ultimate.rush, ...sl.ultimate.flurry] : [])
          : key === "shots" ? [...(sl.shot ?? [])]
            : sl.evade ? [sl.evade] : [];
    const label = key === "special" ? sl.special?.name : key === "ultimate" ? sl.ultimate?.name : key === "shots" ? draft.shots.name : sl.evade?.name;
    setDemo({ key, label: label ?? "", moves, seq: Date.now() });
  };
  const newUltimate = () => {
    const next = reroll + 1;
    setReroll(next);
    const g = generateSpecials(draft.id, draft.element, movesIn(draft.chains, draft.element, STYLES), next);
    setDraft((d) => ({ ...d, ultimate: { ...g.ultimate, form: d.ultimate.form } })); // (the form chosen stays)
  };
  /** Try it in training (checked first, as a save would be). */
  const tryIt = () => {
    const r = parseCustom(JSON.parse(JSON.stringify(draft)), STYLES);
    if (!r.ok) {
      setError(r.errors.join(" "));
      return;
    }
    setError(null);
    matchActions.tryFighter(r.value);
  };
  const newStyle = () => {
    const next = reroll + 1;
    setReroll(next);
    const g = generateStyle(draft.id, draft.element, styleFor(draft.element), STYLES, next);
    setDraft((d) => ({ ...d, chains: g.chains, comboNames: g.comboNames }));
  };

  const patchLook = (p: Partial<Look>) => setDraft((d) => ({ ...d, look: { ...d.look, ...p } }));
  const setElement = (e: Element) => {
    if (e === draft.element) return;
    // A new element brings its own martial art, a fresh style of moves in it, and specials of its own.
    const g = generateStyle(draft.id, e, styleFor(e), STYLES, reroll);
    const sp = generateSpecials(draft.id, e, movesIn(g.chains, e, STYLES), reroll);
    setDraft((d) => ({ ...d, element: e, style: styleFor(e).id, chains: g.chains, comboNames: g.comboNames, ...sp }));
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await saveFighter(draft);
      if (r.ok) matchActions.leaveCreator(r.fighter.id);
      else setError(r.errors.join(" "));
    } catch {
      setError("Could not save. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!editing || !window.confirm(`Delete ${draft.name}? This cannot be undone.`)) return;
    await deleteFighter(editing);
    matchActions.leaveCreator();
  };

  return (
    <div className="absolute inset-0 grid grid-cols-[minmax(0,1fr)_minmax(0,30rem)] bg-[#0b0d12] text-white max-lg:grid-cols-1 max-lg:grid-rows-[45vh_1fr]">
      <div className="relative min-h-0">
        <FighterPreview look={draft.look} stance={style?.stance} fist={draft.element === "fire" || draft.element === "earth" ? 1 : 0.4} demo={demo} onStep={onStep} />
        {demo && (
          <div className="pointer-events-none absolute inset-x-0 top-16 text-center">
            <p className="font-display text-2xl tracking-wide text-[#f1d89a] drop-shadow">{demo.label}</p>
            <p className="mt-1 text-sm text-white/75">{demoStep >= 0 ? `${demoStep + 1} / ${demo.moves.length} · ${demo.moves[demoStep]?.name}` : "…"}</p>
          </div>
        )}
        <button type="button" data-pad="back" onClick={() => matchActions.leaveCreator()} className="absolute top-5 left-6 text-xs tracking-[0.3em] text-white/60 uppercase hover:text-white">
          ← Back
        </button>
        {!RIGGED_BODIES.has(draft.look.body) && (
          <p className="absolute bottom-4 left-6 max-w-sm text-[11px] leading-snug text-white/45">
            This body is still being rigged: for now it borrows a hero&apos;s model, and the colours show once its own model is in.
          </p>
        )}
      </div>

      <div className="flex min-h-0 flex-col border-l border-white/10 bg-[#0e1119] max-lg:border-t max-lg:border-l-0">
        <div className="px-6 pt-6">
          <p className="text-[10px] tracking-[0.3em] text-[#e3c27a] uppercase">{editing ? "Change your fighter" : "Create a fighter"}</p>
          <input
            value={draft.name}
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            maxLength={NAME_MAX}
            aria-label="Fighter name"
            className="mt-2 w-full border-b border-white/15 bg-transparent pb-1 font-display text-3xl outline-none focus:border-[#e3c27a]"
          />
          <p className="mt-1 text-[11px] tracking-[0.2em] text-white/55 uppercase">
            <span style={{ color: ELEMENT_COLOUR[draft.element] }}>{draft.element}</span> · {style?.name}
          </p>
          <nav className="mt-5 flex gap-1 border-b border-white/10">
            {(["look", "element", "combos", "specials", "stats"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`-mb-px border-b-2 px-3 py-2 text-xs tracking-[0.2em] uppercase ${tab === t ? "border-[#e3c27a] text-white" : "border-transparent text-white/50 hover:text-white"}`}
              >
                {t}
              </button>
            ))}
          </nav>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {tab === "look" && <LookTab look={draft.look} onChange={patchLook} />}
          {tab === "element" && <ElementTab element={draft.element} onChange={setElement} />}
          {tab === "combos" && style && (
            <CombosTab
              draft={draft} pool={pool} chains={chainsOf(style)} styleNames={style.comboNames ?? {}} onChange={setDraft}
              onPreview={showCombo} playing={(demo?.key as CustomChain) ?? null} onNewStyle={newStyle}
            />
          )}
          {tab === "specials" && kit && (
            <SpecialsTab draft={draft} kit={kit} onChange={setDraft} onPreview={showSpecial} playing={demo?.key ?? null} onNewUltimate={newUltimate} onTry={tryIt} />
          )}
          {tab === "stats" && <StatsTab stats={draft.stats} onChange={(stats) => setDraft((d) => ({ ...d, stats }))} />}
        </div>

        <footer className="flex items-center gap-3 border-t border-white/10 px-6 py-4">
          {error && <p className="flex-1 text-xs text-red-300">{error}</p>}
          {!error && editing && (
            <button type="button" onClick={() => void remove()} className="text-xs tracking-[0.2em] text-white/45 uppercase hover:text-red-300">
              Delete
            </button>
          )}
          <span className="flex-1" />
          <button
            type="button"
            onClick={tryIt}
            title="Fight straw dummies with this fighter as it is now, then come back here"
            className="border border-white/25 px-5 py-2.5 text-xs tracking-[0.2em] uppercase transition hover:border-white/70"
          >
            Try it
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void save()}
            className="border border-[#e3c27a] bg-[#e3c27a] px-8 py-2.5 font-display text-base tracking-widest text-[#14110a] transition hover:bg-[#f1d89a] disabled:opacity-60"
          >
            {busy ? "Saving…" : "Save fighter"}
          </button>
        </footer>
      </div>
    </div>
  );
}

// --- look -------------------------------------------------------------------------

const GEAR_LABEL: Record<string, string> = { head: "Head", shoulders: "Shoulders", arms: "Arms", waist: "Waist" };
const GEAR_NAME: Record<string, string> = { guards: "Shoulder guards" };
const FINISH_LABEL: Record<Finish, string> = { matte: "Matte", silk: "Silk", metallic: "Metallic", glow: "Glow" };
const FINISH_HINT: Record<Finish, string> = {
  matte: "As made.",
  silk: "A sheen on the top and trousers.",
  metallic: "The belt, shoes and gear as polished metal.",
  glow: "The belt, shoes and gear lit in their colour.",
};

function LookTab({ look, onChange }: { look: Look; onChange: (p: Partial<Look>) => void }) {
  // New gear and finishes come with the player's level (progress/unlocks.ts); what was here before is free.
  const level = playerLevel(useProgress().progress).level;
  const lockOf = (at: { level: number } | null) => (at && level < at.level ? `Level ${at.level}` : undefined);
  return (
    <div className="flex flex-col gap-6">
      <Section title="Body">
        <div className="grid grid-cols-2 gap-2">
          {BODY_IDS.map((b) => (
            <Choice key={b} on={look.body === b} onClick={() => onChange({ body: b, skin: BODIES[b].skin })}>
              {BODY_LABEL[b]}
            </Choice>
          ))}
        </div>
      </Section>
      {/* Colours need the body's own model (its texture is made for recolouring); a stand-in only takes the gear. */}
      {!RIGGED_BODIES.has(look.body) && (
        <p className="rounded-sm border border-[#e3c27a]/30 bg-[#e3c27a]/5 px-3 py-2 text-xs leading-relaxed text-[#f1d89a]/90">
          This body&apos;s own model is still being rigged, so the preview borrows a hero&apos;s. Colours switch on when it arrives; gear works now (it takes the belt colour below).
        </p>
      )}
      <div className={RIGGED_BODIES.has(look.body) ? "contents" : "pointer-events-none flex flex-col gap-6 opacity-35"} aria-disabled={!RIGGED_BODIES.has(look.body)}>
        <Swatches title="Skin" value={look.skin} options={SKIN_TONES} onChange={(skin) => onChange({ skin })} />
        <Swatches title="Hair" value={look.hair} options={HAIR_COLOURS} onChange={(hair) => onChange({ hair })} />
        <Swatches title="Top" value={look.outfit} options={CLOTH_COLOURS} onChange={(outfit) => onChange({ outfit })} />
        <Swatches title="Trousers" value={look.trousers} options={CLOTH_COLOURS} onChange={(trousers) => onChange({ trousers })} />
      </div>
      <Swatches title="Belt, shoes and gear" value={look.trim} options={CLOTH_COLOURS} onChange={(trim) => onChange({ trim })} />
      <Section title="Finish">
        <div className="flex flex-wrap gap-2">
          {FINISHES.map((f) => (
            <Choice key={f} on={(look.finish ?? "matte") === f} locked={lockOf(lookLock("finish", f))} onClick={() => onChange({ finish: f })}>
              {FINISH_LABEL[f]}
            </Choice>
          ))}
        </div>
        <p className="mt-1.5 text-[11px] text-white/45">{FINISH_HINT[look.finish ?? "matte"]}</p>
      </Section>
      {(Object.keys(GEAR) as (keyof typeof GEAR)[]).map((slot) => (
        <Section key={slot} title={GEAR_LABEL[slot]}>
          <div className="flex flex-wrap gap-2">
            {GEAR[slot].map((g) => (
              <Choice key={g} on={look.gear[slot] === g} locked={lockOf(lookLock("gear", g, slot))} onClick={() => onChange({ gear: { ...look.gear, [slot]: g } })}>
                {g === "none" ? "None" : (GEAR_NAME[g] ?? g[0].toUpperCase() + g.slice(1))}
              </Choice>
            ))}
          </div>
        </Section>
      ))}
    </div>
  );
}

function Swatches({ title, value, options, onChange }: { title: string; value: string; options: readonly string[]; onChange: (v: string) => void }) {
  return (
    <Section title={title}>
      <div className="flex flex-wrap items-center gap-1.5">
        {options.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`${title} ${c}`}
            onClick={() => onChange(c)}
            className={`h-7 w-7 rounded-full border-2 transition ${value === c ? "scale-110 border-[#e3c27a]" : "border-white/15 hover:border-white/50"}`}
            style={{ background: c }}
          />
        ))}
        <label className="relative ml-1 h-7 w-7 cursor-pointer overflow-hidden rounded-full border-2 border-dashed border-white/30 hover:border-white/70" title="Any colour">
          <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
          <span className="pointer-events-none absolute inset-0 grid place-items-center text-xs text-white/60">+</span>
        </label>
      </div>
    </Section>
  );
}

// --- element ------------------------------------------------------------------------

function ElementTab({ element, onChange }: { element: Element; onChange: (e: Element) => void }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs leading-relaxed text-white/55">Your element sets your martial art, your specials and the moves you can build combos from. Changing it starts the combos fresh.</p>
      {ELEMENTS.map((e) => {
        const s = styleFor(e);
        return (
          <button
            key={e}
            type="button"
            onClick={() => onChange(e)}
            className={`flex items-center gap-4 rounded-sm border p-3 text-left transition ${element === e ? "border-[#e3c27a] bg-[#e3c27a]/8" : "border-white/12 hover:border-white/40"}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/emblems/${e}.svg`} alt="" className="h-14 w-14 rounded-sm" />
            <span className="flex-1">
              <span className="block font-display text-lg capitalize" style={{ color: element === e ? ELEMENT_COLOUR[e] : undefined }}>{e}</span>
              <span className="block text-[11px] tracking-[0.15em] text-white/50 uppercase">{s.name}</span>
              <span className="mt-1 block text-xs leading-snug text-white/60">{s.summary}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

// --- combos -------------------------------------------------------------------------

function CombosTab({ draft, pool, chains, styleNames, onChange, onPreview, playing, onNewStyle }: {
  draft: CustomCharacter; pool: MeleeAbility[]; chains: CustomChain[]; styleNames: Partial<Record<string, string>>;
  onChange: (f: (d: CustomCharacter) => CustomCharacter) => void;
  onPreview: (chain: CustomChain) => void; playing: CustomChain | null; onNewStyle: () => void;
}) {
  const byId = useMemo(() => new Map(pool.map((m) => [m.id, m])), [pool]);
  // New moves come with the player's level (progress/unlocks.ts); every other move is free.
  const level = playerLevel(useProgress().progress).level;
  const setChain = (chain: CustomChain, ids: string[]) => onChange((d) => ({ ...d, chains: { ...d.chains, [chain]: ids } }));
  const setName = (chain: CustomChain, name: string) => onChange((d) => ({ ...d, comboNames: { ...d.comboNames, [chain]: name } }));
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start gap-3">
        <p className="flex-1 text-xs leading-relaxed text-white/55">
          Your fighter has a style of its own: moves from every martial art, recast in your element. Change any combo ({CHAIN_LENGTH.min} to {CHAIN_LENGTH.max} hits, in the order they play), name it, and press ▶ to see it. Your air combo, shots and specials come with your element.
        </p>
        <button
          type="button"
          onClick={onNewStyle}
          className="shrink-0 rounded-sm border border-[#e3c27a]/50 px-3 py-1.5 text-[11px] tracking-[0.15em] text-[#f1d89a] uppercase transition hover:bg-[#e3c27a]/10"
          title="Draw a whole new set of combos"
        >
          ↻ New style
        </button>
      </div>
      {chains.map((chain) => {
        const ids = draft.chains[chain] ?? [];
        return (
          <section key={chain} className="rounded-sm border border-white/10 p-3">
            <div className="flex items-baseline justify-between gap-3">
              <input
                value={draft.comboNames[chain] ?? ""}
                placeholder={styleNames[chain] ?? CHAIN_LABEL[chain].label}
                onChange={(e) => setName(chain, e.target.value)}
                maxLength={COMBO_NAME_MAX}
                aria-label={`${CHAIN_LABEL[chain].label} combo name`}
                className="min-w-0 flex-1 bg-transparent font-display text-lg outline-none placeholder:text-white/80 focus:placeholder:text-white/30"
              />
              <span className="font-mono text-[10px] whitespace-nowrap text-white/45">{CHAIN_LABEL[chain].input}</span>
              <button
                type="button"
                onClick={() => onPreview(chain)}
                aria-label={`Preview ${CHAIN_LABEL[chain].label} combo`}
                className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border text-[11px] transition ${
                  playing === chain ? "border-[#e3c27a] bg-[#e3c27a] text-[#14110a]" : "border-white/25 text-white/80 hover:border-[#e3c27a] hover:text-[#f1d89a]"
                }`}
              >
                ▶
              </button>
            </div>
            <ol className="mt-2 flex flex-col gap-1">
              {ids.map((id, i) => (
                <li key={`${id}-${i}`} className="flex items-center gap-2 rounded-sm bg-white/[0.03] px-2 py-1 text-xs">
                  <span className="w-4 text-white/35">{i + 1}</span>
                  <span className="flex-1">{byId.get(id)?.name ?? id}</span>
                  <IconButton label="Earlier" disabled={i === 0} onClick={() => setChain(chain, swap(ids, i, i - 1))}>↑</IconButton>
                  <IconButton label="Later" disabled={i === ids.length - 1} onClick={() => setChain(chain, swap(ids, i, i + 1))}>↓</IconButton>
                  <IconButton label="Remove" disabled={ids.length <= CHAIN_LENGTH.min} onClick={() => setChain(chain, ids.filter((_, k) => k !== i))}>×</IconButton>
                </li>
              ))}
            </ol>
            {ids.length < CHAIN_LENGTH.max && (
              <select
                value=""
                onChange={(e) => e.target.value && setChain(chain, [...ids, e.target.value])}
                className="mt-2 w-full rounded-sm border border-white/12 bg-[#151a24] px-2 py-1.5 text-xs text-white/75"
                aria-label={`Add a move to ${CHAIN_LABEL[chain].label}`}
              >
                <option value="">+ Add a move…</option>
                {pool.map((m) => {
                  // (a move the player's level has not unlocked yet shows, greyed, with the level it needs)
                  const lock = moveLock(m.id);
                  const locked = !!lock && level < lock.level;
                  return (
                    <option key={m.id} value={m.id} disabled={locked}>{m.name}{lock ? (locked ? ` 🔒 level ${lock.level}` : " ★") : ""}</option>
                  );
                })}
              </select>
            )}
          </section>
        );
      })}
    </div>
  );
}

function swap<T>(list: readonly T[], a: number, b: number): T[] {
  const out = [...list];
  [out[a], out[b]] = [out[b], out[a]];
  return out;
}

// --- specials -----------------------------------------------------------------------

function SpecialsTab({ draft, kit, onChange, onPreview, playing, onNewUltimate, onTry }: {
  draft: CustomCharacter; kit: Kit; onChange: (f: (d: CustomCharacter) => CustomCharacter) => void;
  onPreview: (key: "special" | "ultimate" | "shots" | "evade") => void; playing: string | null; onNewUltimate: () => void; onTry: () => void;
}) {
  const heroName: Record<Element, string> = { fire: "Kael", water: "Lian", earth: "Toren", air: "Aera" };
  const level = playerLevel(useProgress().progress).level;
  const movesById = useMemo(() => new Map(customPool(draft.element, STYLES).map((m) => [m.id, m])), [draft.element]);
  const ult = kit.slots.ultimate;
  const play = (key: "special" | "ultimate" | "shots" | "evade", label: string) => (
    <button
      type="button"
      onClick={() => onPreview(key)}
      aria-label={`Preview ${label}`}
      className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border text-[11px] transition ${
        playing === key ? "border-[#e3c27a] bg-[#e3c27a] text-[#14110a]" : "border-white/25 text-white/80 hover:border-[#e3c27a] hover:text-[#f1d89a]"
      }`}
    >
      ▶
    </button>
  );
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start gap-3 rounded-sm border border-[#e3c27a]/30 bg-[#e3c27a]/5 p-3">
        <p className="flex-1 text-xs leading-relaxed text-white/70">
          ▶ shows the movement here. To see the fire, water, stone or wind as well, try your fighter against straw dummies, then come straight back.
        </p>
        <button type="button" onClick={onTry} className="shrink-0 border border-[#e3c27a] px-3 py-1.5 text-[11px] tracking-[0.15em] text-[#f1d89a] uppercase hover:bg-[#e3c27a]/10">
          Try it
        </button>
      </div>

      <Section title="Special · E">
        <div className="mb-3 flex items-center gap-3 rounded-sm border border-white/10 p-3">
          <input
            value={draft.specialName}
            onChange={(e) => onChange((d) => ({ ...d, specialName: e.target.value }))}
            maxLength={COMBO_NAME_MAX}
            aria-label="Special name"
            className="min-w-0 flex-1 bg-transparent font-display text-lg outline-none"
          />
          {play("special", draft.specialName)}
        </div>
        <p className="mb-2 text-[11px] text-white/45">Its technique: pick one, and your special is named after you (rename it as you like).</p>
        <div className="flex flex-col gap-2">
          {SPECIALS[draft.element].map((sp) => {
            const on = draft.special === sp.id;
            // (an alternate special waits for the player's level)
            const locked = !!sp.at && level < sp.at.level && !on;
            return (
              <div
                key={sp.id}
                className={`flex items-center gap-3 rounded-sm border p-3 transition ${on ? "border-[#e3c27a] bg-[#e3c27a]/8" : locked ? "border-white/5 opacity-45" : "border-white/12 hover:border-white/40"}`}
              >
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => onChange((d) => (d.special === sp.id ? d : { ...d, special: sp.id, specialName: nameSpecial(d.id, d.element, sp.id) }))}
                  className="flex-1 text-left disabled:cursor-default"
                >
                  <span className={`block font-display text-base ${on ? "text-[#f1d89a]" : ""}`}>
                    {sp.name}
                    {sp.hero && <span className="ml-2 text-[10px] tracking-[0.15em] text-white/40 uppercase">{heroName[draft.element]}&apos;s</span>}
                    {sp.at && <span className="ml-2 text-[10px] tracking-[0.15em] text-white/40 uppercase">{locked ? `🔒 Level ${sp.at.level}` : "Unlocked"}</span>}
                  </span>
                  <span className="mt-0.5 block text-xs leading-snug text-white/55">{sp.what}</span>
                </button>

              </div>
            );
          })}
        </div>
      </Section>

      <Section title="Ultimate · R">
        <div className="rounded-sm border border-white/10 p-3">
          <div className="flex items-center gap-3">
            <input
              value={draft.ultimate.name}
              onChange={(e) => onChange((d) => ({ ...d, ultimate: { ...d.ultimate, name: e.target.value } }))}
              maxLength={COMBO_NAME_MAX}
              aria-label="Ultimate name"
              className="min-w-0 flex-1 bg-transparent font-display text-lg outline-none"
            />
            {play("ultimate", draft.ultimate.name)}
          </div>
          <div className="mt-3 flex flex-col gap-1.5">
            {ULTIMATE_FORMS.map((f) => {
              const on = draft.ultimate.form === f;
              // (the newer forms wait for the player's level)
              const need = FORM_LEVEL[f];
              const locked = !!need && level < need && !on;
              return (
                <button
                  key={f}
                  type="button"
                  disabled={locked}
                  onClick={() => onChange((d) => ({ ...d, ultimate: { ...d.ultimate, form: f } }))}
                  className={`rounded-sm border px-3 py-2 text-left transition ${on ? "border-[#e3c27a] bg-[#e3c27a]/8" : locked ? "cursor-default border-white/5 opacity-45" : "border-white/12 hover:border-white/40"}`}
                >
                  <span className={`block font-display text-sm ${on ? "text-[#f1d89a]" : ""}`}>
                    {ULTIMATE_FORM_INFO[f].name}
                    {need && <span className="ml-2 text-[10px] tracking-[0.15em] text-white/40 uppercase">{locked ? `🔒 Level ${need}` : "Unlocked"}</span>}
                  </span>
                  <span className="block text-[11px] leading-snug text-white/55">{ULTIMATE_FORM_INFO[f].what}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-white/45">
            Made of: {draft.ultimate.flurry.map((id) => kit.abilities.get(id)?.name ?? movesById.get(id)?.name ?? "").filter(Boolean).join(" › ")}
            {" "}· finishing with {movesById.get(draft.ultimate.finisher)?.name ?? "its strongest move"}
          </p>
          <button type="button" onClick={onNewUltimate} className="mt-2 text-[11px] tracking-[0.15em] text-[#f1d89a] uppercase hover:underline">
            ↻ New ultimate
          </button>
        </div>
      </Section>

      <Section title="Shots · Q">
        <div className="rounded-sm border border-white/10 p-3">
          <div className="flex items-center gap-3">
            <input
              value={draft.shots.name}
              onChange={(e) => onChange((d) => ({ ...d, shots: { ...d.shots, name: e.target.value } }))}
              maxLength={COMBO_NAME_MAX}
              aria-label="Volley name"
              className="min-w-0 flex-1 bg-transparent font-display text-lg outline-none"
            />
            {play("shots", draft.shots.name)}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-white/70">
            <span className="text-white/45">Quick shots</span>
            {Array.from({ length: SMALL_SHOTS.max - SMALL_SHOTS.min + 1 }, (_, i) => SMALL_SHOTS.min + i).map((n) => (
              <Choice key={n} on={draft.shots.small === n} onClick={() => onChange((d) => ({ ...d, shots: { ...d.shots, small: n } }))}>{n}</Choice>
            ))}
            <span className="ml-2 text-white/45">then a</span>
            {SHOT_FINISHERS.map((f: ShotFinisher) => (
              <Choice key={f} on={draft.shots.finisher === f} onClick={() => onChange((d) => ({ ...d, shots: { ...d.shots, finisher: f } }))}>
                {f === "homing" ? "homing" : f === "fast" ? "fast" : "wide"} shot
              </Choice>
            ))}
          </div>
        </div>
      </Section>

      <Section title="Evade · C">
        <div className="flex items-center gap-3 rounded-sm border border-white/10 p-3">
          <div className="flex-1">
            <div className="font-display text-base">{kit.slots.evade?.name}</div>
            <div className="text-xs text-white/55">How your element moves you: it comes with {draft.element}.</div>
          </div>
          {play("evade", kit.slots.evade?.name ?? "evade")}
        </div>
      </Section>
    </div>
  );
}

// --- stats --------------------------------------------------------------------------

function StatsTab({ stats, onChange }: { stats: Record<Stat, number>; onChange: (s: Record<Stat, number>) => void }) {
  const left = pointsLeft(stats);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs leading-relaxed text-white/55">
        Everyone has the same points, so a build is a choice, not an advantage. Two in a stat is the standard; each point moves it 4%.
        <span className="mt-1 block text-white/80">{left === 0 ? "All points spent." : `${left} point${left === 1 ? "" : "s"} left to spend.`}</span>
      </p>
      {STATS.map((k) => (
        <div key={k} className="flex items-center gap-4 rounded-sm border border-white/10 p-3">
          <div className="flex-1">
            <div className="font-display text-base">{STAT_LABEL[k].name}</div>
            <div className="text-[11px] text-white/50">{STAT_LABEL[k].what}</div>
          </div>
          <IconButton label={`Less ${k}`} disabled={stats[k] <= 0} onClick={() => onChange({ ...stats, [k]: stats[k] - 1 })}>−</IconButton>
          <div className="flex gap-1">
            {Array.from({ length: STAT_MAX }, (_, i) => (
              <span key={i} className={`h-3 w-5 rounded-[2px] ${i < stats[k] ? "bg-[#e3c27a]" : "bg-white/10"}`} />
            ))}
          </div>
          <IconButton label={`More ${k}`} disabled={stats[k] >= STAT_MAX || left <= 0} onClick={() => onChange({ ...stats, [k]: stats[k] + 1 })}>+</IconButton>
        </div>
      ))}
    </div>
  );
}

// --- bits ---------------------------------------------------------------------------

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-[10px] tracking-[0.3em] text-white/50 uppercase">{title}</h3>
      {children}
    </section>
  );
}

/** `locked`: what unlocks it (it shows greyed with that, and cannot be picked). */
function Choice({ on, onClick, children, locked }: { on: boolean; onClick: () => void; children: React.ReactNode; locked?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!!locked}
      title={locked ? `Unlocked at ${locked}` : undefined}
      className={`rounded-sm border px-3 py-2 text-left text-xs transition ${
        on ? "border-[#e3c27a] bg-[#e3c27a]/10 text-[#f1d89a]" : locked ? "cursor-default border-white/5 text-white/30" : "border-white/12 text-white/75 hover:border-white/40"
      }`}
    >
      {children}
      {locked && <span className="ml-1.5 text-[10px] text-white/35">🔒 {locked}</span>}
    </button>
  );
}

function IconButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-6 w-6 place-items-center rounded-sm border border-white/10 text-sm text-white/70 transition hover:border-white/40 hover:text-white disabled:opacity-25"
    >
      {children}
    </button>
  );
}
