import Image from "next/image";
import Link from "next/link";

export default function Brand({
  href = "/",
  className = "",
  imageSize = 52,
  labelClassName = "text-base font-black tracking-wide",
  ariaLabel = "Sokamashinani home",
}) {
  return (
    <Link
      href={href}
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-3 ${className}`}
    >
      <Image
        src="/assets/logo.png"
        alt=""
        width={imageSize}
        height={imageSize}
        priority
        className="shrink-0 object-contain"
      />
      <span className={labelClassName}>sokamashinani</span>
    </Link>
  );
}
