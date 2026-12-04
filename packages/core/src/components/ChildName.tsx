import { ChildAvatar } from "./ChildAvatar";

// 子どもの名前。左に丸い顔写真(無ければ頭文字)を添える。url は useChildAvatarUrls で引いた、その子の写真の URL。
export function ChildName({
  name,
  url,
  size = 16,
  className = "",
}: {
  name: string;
  url?: string | null;
  size?: number;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-1 align-middle ${className}`}>
      <ChildAvatar name={name} url={url} size={size} />
      <span>{name}</span>
    </span>
  );
}
