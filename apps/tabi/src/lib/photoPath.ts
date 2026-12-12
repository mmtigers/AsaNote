// 写真の置き場所(docs/SPEC.md §8)。DB の制約は <記録した人>/<場所>/<記録>/<写真>.jpg だけを許す。
export const PHOTO_BUCKET = "tabi-photos";
export const SIGNED_URL_TTL_SECONDS = 10 * 60;

export function visitPhotoPath(userId: string, placeId: string, visitId: string, photoId: string): string {
  return `${userId}/${placeId}/${visitId}/${photoId}.jpg`;
}
