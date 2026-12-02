"use client";

import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from "react";

// 文章の長さに合わせて高さが伸びる textarea。スクロールしなくても全文が見えるようにする。
// rows は「最低でも何行ぶん確保するか」として働く(中身が少ないときはその高さのまま)。
export function AutoGrowTextarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const { value, className = "", ...rest } = props;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    // border 分(box-sizing: border-box)を足さないと、最終行が欠ける。
    const border = el.offsetHeight - el.clientHeight;
    el.style.height = `${el.scrollHeight + border}px`;
  }, [value]);

  return <textarea ref={ref} value={value} className={`resize-none overflow-hidden ${className}`} {...rest} />;
}
