/** 書き出しの中身(人が読める形)。お酒と記録は、実装タスク #3 以降で足す。 */
export function exportText(): string {
  const data = {
    app: "お酒ノート",
    exportedAt: new Date().toISOString(),
    drinks: [],
  };
  return JSON.stringify(data, null, 2);
}
