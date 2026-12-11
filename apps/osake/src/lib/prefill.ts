// 「もう一度飲んだ」から記録の入力へ、お酒を渡す(画面をまたぐので、メモリに一度だけ持つ。保存先は作らない)。
let pending: string | null = null;

export function setPrefillDrink(drinkId: string): void {
  pending = drinkId;
}

export function takePrefillDrink(): string | null {
  const id = pending;
  pending = null;
  return id;
}
