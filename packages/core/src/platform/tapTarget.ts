// 押せる範囲(タップ領域)の共通の決まり(#527)。押せる所は 44×44px 以上(おやノートは 48px 以上)にする。
//
// ふつうは、押せる要素そのものに `min-h-11`(と、文字だけのボタンなら `min-w-11`)を付けて大きくする。
// 見た目の大きさを変えたくないもの(写真の角の ×、小さな丸いピルなど)だけ、下の TAP_AREA_44 で、
// 透明な ::after を要素の中心に 44px 四方で重ね、当たり判定だけを広げる。
// - 要素は位置を持つ必要がある(`relative` か `absolute`)。TAP_AREA_44 自体は位置を付けない(absolute の × を壊さないため)。
// - 親が `overflow-hidden` だと、はみ出た分は押せない。親の角丸は子(画像)に付けて、親の overflow-hidden を外す。
// - 隣の押せる要素と 44px の範囲が重なる所では使わない(間が 8px 以上あく所、または隣が押せない所だけ)。
export const TAP_AREA_44 =
  "after:absolute after:left-1/2 after:top-1/2 after:h-11 after:w-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-['']";
