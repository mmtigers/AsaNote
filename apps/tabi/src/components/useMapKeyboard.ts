"use client";

import { useRef, useState, type KeyboardEvent } from "react";

/**
 * 地図の県・市区町村を、キーボードで選べるようにする(#614)。
 * 地図ぜんたいを Tab の止まり1つにし(47県・市区町村の全部を Tab で回らずに済む)、矢印キーで隣へ、Home/End で先頭・最後へ移る。
 * Enter・Space で選ぶ。止まる場所は、選んでいるもの → 最後に移ったもの → 先頭 の順で決める。
 * ids は並べたい順(Tab で入ったあとに矢印で回る順)。pick がなければ何もしない(見るだけの地図)。
 */
export function useMapKeyboard(ids: readonly string[], selected: string | null, pick: ((id: string) => void) | undefined) {
  const [moved, setMoved] = useState<string | null>(null);
  const refs = useRef(new Map<string, SVGElement>());
  const stop = moved && ids.includes(moved) ? moved : selected && ids.includes(selected) ? selected : (ids[0] ?? null);

  const focusAt = (i: number) => {
    const id = ids[(i + ids.length) % ids.length];
    if (!id) return;
    setMoved(id);
    refs.current.get(id)?.focus();
  };

  /** 地図の1つ(県・市区町村)に付ける属性。pick がないときは何も付けない。 */
  const itemProps = (id: string, label: string) => {
    if (!pick) return {};
    const inList = ids.includes(id);
    return {
      ref: (el: SVGElement | null) => {
        if (el) refs.current.set(id, el);
        else refs.current.delete(id);
      },
      role: "button",
      "aria-label": label,
      "aria-pressed": selected === id,
      tabIndex: id === stop ? 0 : -1,
      onClick: () => pick(id),
      onKeyDown: (e: KeyboardEvent<SVGElement>) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          pick(id);
          return;
        }
        if (!inList) return;
        const i = ids.indexOf(id);
        const next: Record<string, number> = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: ids.length - 1 };
        if (e.key in next) {
          e.preventDefault();
          focusAt(next[e.key]!);
        }
      },
      style: { cursor: "pointer" },
    } as const;
  };

  return { itemProps };
}
