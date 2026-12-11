/** 書き出しの中身(人が読める形)。映画と観た記録・ランキングは、実装タスク #3 以降で足す。 */
export function exportText(): string {
  const data = {
    app: "えいがノート",
    exportedAt: new Date().toISOString(),
    drinks: [],
  };
  return JSON.stringify(data, null, 2);
}
