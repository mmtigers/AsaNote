// 「館に入った最初の1回」だけ、扉が開く演出を出すための印(docs/SPEC.md §5.1)。
// 画面の切り替え(下のタブで戻る)では消えず、アプリを開き直すと消える(モジュールの変数のため)。
let entered = false;

export function hasEnteredMuseum(): boolean {
  return entered;
}

export function markMuseumEntered(): void {
  entered = true;
}

/** テスト用。 */
export function resetMuseumEntered(): void {
  entered = false;
}
