// お気に入りの☆(オン・オフ)。既定は額縁(.frame)の右上(位置は globals.css の .frame-star)。className="museum-star" で、枠なしの☆にする(一覧の作品名の行)。
// 一覧では作品を開くリンクの外側に置き、押しても作品が開かないようにする。
// 読み上げの名前には作品名を入れる(#528。一覧に並ぶ☆が、どの作品の☆か分かるように)。作品名が無い(収蔵の途中など)ときは「お気に入り」。
export function favoriteStarLabel(workTitle?: string): string {
  return workTitle ? `『${workTitle}』をお気に入り` : "お気に入り";
}

export function FavoriteStar({
  on,
  onToggle,
  disabled = false,
  className = "",
  workTitle,
}: {
  on: boolean;
  onToggle: () => void;
  disabled?: boolean;
  className?: string;
  /** 作品名。読み上げの名前に入れる。 */
  workTitle?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={favoriteStarLabel(workTitle)}
      disabled={disabled}
      onClick={onToggle}
      className={`frame-star ${className}`.trim()}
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
