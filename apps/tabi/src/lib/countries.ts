// 海外の場所の国(ISO 3166-1 の2文字)。よく行く国を先に並べる。国旗は2文字から作る。
export const COUNTRIES: readonly { code: string; name: string }[] = [
  { code: "KR", name: "韓国" }, { code: "TW", name: "台湾" }, { code: "CN", name: "中国" }, { code: "HK", name: "香港" },
  { code: "TH", name: "タイ" }, { code: "SG", name: "シンガポール" }, { code: "VN", name: "ベトナム" }, { code: "ID", name: "インドネシア" },
  { code: "MY", name: "マレーシア" }, { code: "PH", name: "フィリピン" }, { code: "IN", name: "インド" },
  { code: "US", name: "アメリカ" }, { code: "CA", name: "カナダ" }, { code: "MX", name: "メキシコ" },
  { code: "GB", name: "イギリス" }, { code: "FR", name: "フランス" }, { code: "DE", name: "ドイツ" }, { code: "IT", name: "イタリア" },
  { code: "ES", name: "スペイン" }, { code: "NL", name: "オランダ" }, { code: "CH", name: "スイス" }, { code: "AT", name: "オーストリア" },
  { code: "PT", name: "ポルトガル" }, { code: "GR", name: "ギリシャ" }, { code: "TR", name: "トルコ" },
  { code: "AU", name: "オーストラリア" }, { code: "NZ", name: "ニュージーランド" }, { code: "AE", name: "アラブ首長国連邦" }, { code: "EG", name: "エジプト" },
];

export function countryName(code: string): string {
  return code === "JP" ? "日本" : (COUNTRIES.find((c) => c.code === code)?.name ?? code);
}

/** 国旗の絵文字(地域指示記号)。 */
export function flag(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return "🏳️";
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}
