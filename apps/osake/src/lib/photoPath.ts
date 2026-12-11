// ラベルの写真の置き場所(docs/SPEC.md §7)。DB の制約は <記録した人>/<お酒>/<記録>.jpg だけを許す。
export const PHOTO_BUCKET = "osake-labels";
export const SIGNED_URL_TTL_SECONDS = 10 * 60;

export function tastingPhotoPath(userId: string, drinkId: string, tastingId: string): string {
  return `${userId}/${drinkId}/${tastingId}.jpg`;
}
