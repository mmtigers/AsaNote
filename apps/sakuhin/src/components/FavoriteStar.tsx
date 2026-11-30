// 額縁の右上の☆。お気に入りのオン・オフ。額縁(.frame)の中に置く(位置は globals.css の .frame-star)。
// 一覧では作品を開くリンクの外側に置き、押しても作品が開かないようにする。
export function FavoriteStar({ on, onToggle, disabled = false }: { on: boolean; onToggle: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label="お気に入り"
      disabled={disabled}
      onClick={onToggle}
      className="frame-star"
      data-on={on}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path
          d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"
          fill={on ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
