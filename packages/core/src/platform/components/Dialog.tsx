"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";

// シート・ダイアログ・全画面の共通の土台(#525・#526)。
// 開いている間の「初期フォーカス・フォーカスの閉じ込め・閉じたら元の場所へ戻す・Escape で閉じる・背面のスクロールの固定」を、
// どの部品でも同じに受け持つ。見た目(木の板・チケットの縁など)は各アプリから className で渡す。
//
// <dialog> の showModal() は使わない: iOS の Safari・PWA と、単体テスト(jsdom)での挙動を確かめられないため。
// 代わりに keydown を自前で処理する。重なったとき(シートの上の確認ダイアログなど)は、いちばん上のものだけが反応する。

const FOCUSABLE = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "audio[controls]",
  "video[controls]",
  '[contenteditable=""]',
  '[contenteditable="true"]',
  "[tabindex]",
].join(",");

/** 容器の中の、Tab で移れる要素(並び順)。 */
export function focusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.tabIndex >= 0 && !el.closest("[hidden],[inert]") && el.getAttribute("aria-hidden") !== "true"
  );
}

// 開いているもの(下から順)。キー操作と端末の「戻る」は、いちばん上のものだけが受け持つ。
const modalStack: { id: symbol; el: HTMLElement; requestClose: () => void }[] = [];

// 端末の「戻る」で、いちばん上のシート・全画面だけを閉じる(#644。えいがの FullPage の履歴の扱いを core へ移したもの)。
// 開くときに履歴を1つ積み(noteModalDepth = 開いている数)、戻るでその履歴が外れたら上を閉じる。
// 閉じる前に積み直すのは、入力途中の確認(DiscardChangesDialog)が出て閉じなかったときに、
// 次の「戻る」でも画面ごと離れないようにするため。実際に閉じたら、余った履歴を戻して消す(reconcile)。
let suppressPop = 0;
let suppressToken = 0;
const historyDepth = (): number => {
  const depth = (window.history.state as { noteModalDepth?: unknown } | null)?.noteModalDepth;
  return typeof depth === "number" ? depth : 0;
};
// 深さごとに、履歴を積んだときのURL。閉じるのと同時に画面を移ったか(router.push)を見分けるのに使う。
const entryUrls: string[] = [];
function pushHistoryEntry() {
  try {
    const state = window.history.state;
    window.history.pushState({ ...(typeof state === "object" && state !== null ? state : {}), noteModalDepth: modalStack.length }, "");
    entryUrls[modalStack.length] = window.location.href;
  } catch {
    // 履歴を積めなくても、ボタン・Escape で閉じられる
  }
}
// シートを閉じてすぐ別の画面へ移るときの印(prepareNavigationFromModal)。
let navigatingAwayUntil = 0;
/**
 * シート・全画面を閉じると同時に router.replace / router.push で別の画面へ移るときに、閉じる前に呼ぶ。
 * 閉じたあとの後片付けで history.back() すると、まだ終わっていない画面の移動を取り消してしまうため、
 * 移り終わるのを待ってから、移った先の深さの印だけを直す(戻さない)。
 * 履歴に余りを残さないよう、移るときは router.replace を使う。
 */
export function prepareNavigationFromModal(): void {
  navigatingAwayUntil = Date.now() + 3000;
}
/** 開いている数より履歴が余っていたら、余りが無くなるまで戻す(戻した分の popstate は無視する)。 */
function reconcileHistory() {
  const depth = historyDepth();
  if (navigatingAwayUntil > 0) {
    const from = entryUrls[depth];
    if (depth > modalStack.length && from !== undefined && from === window.location.href && Date.now() < navigatingAwayUntil) {
      // まだ移り終わっていない。少し待ってから、もう一度見る。
      setTimeout(reconcileHistory, 50);
      return;
    }
    navigatingAwayUntil = 0;
  }
  if (depth > modalStack.length && entryUrls[depth] !== undefined && entryUrls[depth] !== window.location.href) {
    // 閉じると同時に別の画面へ移った(Next.js は今の history.state を引き継いで積むので、深さの印が移った先にも付く)。
    // ここで back() すると、移った画面を取り消してしまう。戻さずに、移った先の印だけを今の深さに直す。
    try {
      window.history.replaceState({ ...(window.history.state as object), noteModalDepth: modalStack.length }, "");
    } catch {
      // 直せなくても、画面の移動は保たれる
    }
    return;
  }
  if (depth > modalStack.length) {
    suppressPop += 1;
    const token = ++suppressToken;
    // back() が効かなかった(履歴の先頭など)ときに、無視の印が残って次の「戻る」を食わないようにする。
    setTimeout(() => {
      if (suppressToken === token) suppressPop = 0;
    }, 100);
    window.history.back();
  }
}
function onPopState() {
  if (suppressPop > 0) {
    suppressPop -= 1;
    reconcileHistory();
    return;
  }
  if (modalStack.length === 0 || historyDepth() >= modalStack.length) return;
  // 閉じなかった場合(入力途中の確認が出る)に備えて積み直してから閉じる。閉じたら cleanup が余りを戻す。
  pushHistoryEntry();
  modalStack[modalStack.length - 1]?.requestClose();
}
const isTop = (id: symbol) => modalStack[modalStack.length - 1]?.id === id;

function pushModal(id: symbol, el: HTMLElement, requestClose: () => void) {
  // 親子で同時に開いたとき(子の effect が先に走る)も、中にある方を上にする。
  const nestedIndex = modalStack.findIndex((entry) => el.contains(entry.el));
  if (nestedIndex >= 0) modalStack.splice(nestedIndex, 0, { id, el, requestClose });
  else modalStack.push({ id, el, requestClose });
}
let scrollLocks = 0;
let savedBodyOverflow = "";

function lockBodyScroll() {
  if (scrollLocks === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  scrollLocks += 1;
}

function unlockBodyScroll() {
  scrollLocks = Math.max(0, scrollLocks - 1);
  if (scrollLocks === 0) document.body.style.overflow = savedBodyOverflow;
}

export interface ModalBehaviorOptions {
  /** Escape(と、部品によっては背景のタップ)で閉じるときに呼ぶ。 */
  onClose: () => void;
  /**
   * 開いたときにフォーカスを置く要素。無ければ、中の `data-autofocus` の要素 → 容器そのもの(名前=見出しが読まれる)。
   * 最初の入力欄へ自動で移さないのは、スマホで開いた途端にキーボードが出ないようにするため。
   */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Escape で閉じる(既定 true)。 */
  closeOnEscape?: boolean;
  /** 開いている間、背面(body)のスクロールを止める(既定 true)。 */
  lockScroll?: boolean;
}

/**
 * 開いている間だけ描画される部品の中で呼ぶ(マウント=開いた、アンマウント=閉じた)。
 * `containerRef` の要素は、フォーカスを受けられるよう `tabIndex={-1}` を付けておく。
 */
export function useModalBehavior(containerRef: RefObject<HTMLElement | null>, { onClose, initialFocusRef, closeOnEscape = true, lockScroll = true }: ModalBehaviorOptions) {
  // 開く前にフォーカスがあった要素。描画の時点で読む(中の autoFocus が先にフォーカスを奪うため、effect では遅い)。
  const [opener] = useState<Element | null>(() => (typeof document === "undefined" ? null : document.activeElement));
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  const optionsRef = useRef({ closeOnEscape });
  useEffect(() => {
    optionsRef.current = { closeOnEscape };
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const id = Symbol("modal");
    pushModal(id, container, () => onCloseRef.current());
    // popstate の受け付けは一度だけ付けて外さない(閉じたあとの reconcile の back() を受け取るため)。
    window.addEventListener("popstate", onPopState);
    // 全画面から別の全画面へ移るときは、積んである履歴をそのまま使う(深さが合っていれば積まない)。
    if (historyDepth() < modalStack.length) pushHistoryEntry();
    if (lockScroll) lockBodyScroll();

    // 初期フォーカス。中の autoFocus がすでに効いていれば、それを尊重する。
    if (!container.contains(document.activeElement)) {
      const target = initialFocusRef?.current ?? container.querySelector<HTMLElement>("[data-autofocus]") ?? container;
      target.focus();
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTop(id)) return;
      if (event.key === "Escape") {
        // 日本語の変換中の Escape は、変換の取り消しなので閉じない。
        if (event.isComposing || !optionsRef.current.closeOnEscape) return;
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusableElements(container);
      const active = document.activeElement;
      if (items.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const inside = container.contains(active);
      if (event.shiftKey) {
        if (!inside || active === first || active === container) {
          event.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    // 背面の要素へフォーカスが移った(画面の読み上げの操作など)ときは、中へ引き戻す。
    const onFocusIn = (event: FocusEvent) => {
      if (!isTop(id)) return;
      if (event.target instanceof Node && !container.contains(event.target)) {
        (focusableElements(container)[0] ?? container).focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocusIn);
      const index = modalStack.findIndex((entry) => entry.id === id);
      if (index >= 0) modalStack.splice(index, 1);
      // 履歴を戻すのは、移った先が開いたと分かってから(すぐ back() すると、遅れて届く popstate が移った先を閉じる)。
      setTimeout(reconcileHistory, 0);
      if (lockScroll) unlockBodyScroll();
      // 閉じたら、開く前のボタンへ戻す(消えていれば何もしない)。
      if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body) opener.focus();
    };
    // 開いている間は付け直さない(付け直すと、戻し先とスクロールの固定がずれる)。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  /** 見出しの id(aria-labelledby)。`label` とどちらかを渡す。 */
  labelledBy?: string;
  /** 見出しが画面に無いときの名前(aria-label)。 */
  label?: string;
  /** 本文の id(aria-describedby)。 */
  describedBy?: string;
  role?: "dialog" | "alertdialog";
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** 背景(パネルの外)のタップで閉じる(既定 true)。 */
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  lockScroll?: boolean;
  /** 背景(画面全体を覆う層)のクラス。位置・暗さ・z-index。 */
  overlayClassName?: string;
  /** パネル(role="dialog" の要素)のクラス。見た目は各アプリから渡す。 */
  className?: string;
  style?: CSSProperties;
}

/** 中央・全画面などの汎用のダイアログ。閉じているときは何も描画しない。 */
export function Dialog(props: DialogProps) {
  if (!props.open) return null;
  return <DialogBody {...props} />;
}

function DialogBody({
  onClose,
  children,
  labelledBy,
  label,
  describedBy,
  role = "dialog",
  initialFocusRef,
  closeOnBackdrop = true,
  closeOnEscape,
  lockScroll,
  overlayClassName = "fixed inset-0 z-50 flex items-center justify-center bg-black/60",
  className = "",
  style,
}: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  useModalBehavior(panelRef, { onClose, initialFocusRef, closeOnEscape, lockScroll });
  return (
    <div
      className={overlayClassName}
      onClick={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : label}
        aria-describedby={describedBy}
        tabIndex={-1}
        className={`outline-none ${className}`}
        style={style}
      >
        {children}
      </div>
    </div>
  );
}

export interface BottomSheetProps extends Omit<DialogProps, "labelledBy" | "open"> {
  /** 省略時は開いているとみなす(開いている間だけ描画する使い方)。 */
  open?: boolean;
  /** シートの名前。`title` を見出しとして出すときは `showTitle`。 */
  title: string;
  /** 見出し(h2)をシートの上に出す。出さないときは title を aria-label に使う。 */
  showTitle?: boolean;
  titleClassName?: string;
}

const SHEET_OVERLAY = "fixed inset-0 z-50 flex items-end bg-black/40";
const SHEET_PANEL = "mx-auto max-h-[88vh] w-full max-w-md overflow-auto overscroll-contain rounded-t-[22px] bg-[var(--surface)] px-4 pt-5 pb-8";

/** 下から出るシート。背景のタップと Escape で閉じる。見た目は className・overlayClassName で上書きできる。 */
export function BottomSheet({ open = true, title, showTitle = false, titleClassName = "mb-3 text-base font-bold", children, className = SHEET_PANEL, overlayClassName = SHEET_OVERLAY, ...rest }: BottomSheetProps) {
  const headingId = useId();
  return (
    <Dialog open={open} {...rest} className={className} overlayClassName={overlayClassName} labelledBy={showTitle ? headingId : undefined} label={showTitle ? undefined : title}>
      {showTitle && (
        <h2 id={headingId} className={titleClassName}>
          {title}
        </h2>
      )}
      {children}
    </Dialog>
  );
}
