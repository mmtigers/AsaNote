"use client";

import { useEffect } from "react";
import { BalloonBall } from "@/components/Balloon";
import { colorOf, emojiOf, type Dream } from "@/lib/dreams";

/** 演出のあと、自動で次の画面へ移るまでの時間。 */
export const CELEBRATION_MS = 3200;

const CONFETTI_COLORS = ["#ff8fab", "#ffd166", "#06d6a0", "#5fb0e8", "#b68cf0"];

/** 紙吹雪の位置・遅れ・色(毎回同じ並び。描き直しても変わらない)。 */
const CONFETTI = Array.from({ length: 28 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: ((i * 7) % 10) / 10,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
}));

/**
 * 叶った演出(docs/SPEC.md §6.3。mock.html の「叶った演出」)。
 * 風船が「叶った雲」へ上がって届き、紙吹雪が降る。「動きを減らす」設定では動かさず、紙吹雪も出さない(globals.css)。
 * 少しすると自動で次の画面へ移る。ボタンでもすぐ移れる。
 */
export function FulfillCelebration({ dream, nth, nextLabel, onDone }: { dream: Dream; nth: number; nextLabel: string; onDone: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDone, CELEBRATION_MS);
    return () => clearTimeout(timer);
  }, [onDone]);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
      <div className="yume-goal" role="status" aria-label={`${dream.title}、叶った!叶った雲 ${nth}こ目`}>
        <div className="yume-goal-cloud" aria-hidden="true">
          <span className="yume-cloud inset-0 size-full opacity-100" />
          <b className="absolute inset-0 z-[1] grid place-items-center pt-1.5 text-[13px] text-[#26384a]">叶った雲 ☁️ {nth}こ目</b>
        </div>
        <span className="yume-goal-balloon yume-bl" aria-hidden="true">
          <BalloonBall color={colorOf(dream)} emoji={emojiOf(dream)} />
          <span className="yume-str" />
        </span>
        <p className="yume-goal-msg break-words">{dream.title}、叶った!</p>
        <div className="yume-confetti" aria-hidden="true">
          {CONFETTI.map((c, i) => (
            <i key={i} style={{ left: `${c.left}%`, background: c.color, animationDelay: `${c.delay}s` }} />
          ))}
        </div>
      </div>
      <button
        type="button"
        onClick={onDone}
        className="w-full rounded-full bg-[var(--surface-2)] px-4 py-3 text-sm font-bold text-[var(--sub)]"
      >
        {nextLabel}(少しすると自動で戻ります)
      </button>
    </main>
  );
}
