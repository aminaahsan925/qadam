import Image from "next/image";

/* Qadam's knitted buddy. "full" = whole body, "head" = face only (for small cards). */
export default function Mascot({ size = 300, variant = "bust", className = "", priority = false }: { size?: number; variant?: "head" | "bust"; className?: string; priority?: boolean }) {
  const head = variant === "head";
  const file = { head: ["/qadmi-head.webp", 300, 237], bust: ["/qadmi-bust.webp", 720, 606] }[variant] as [string, number, number];
  const [src, w, h] = file;
  return (
    <span className={`qm ${className}`} style={{ width: size }}>
      <Image src={src} alt={head ? "" : "Qadam's friendly knitted buddy"} width={w} height={h}
        sizes={`${size}px`} priority={priority} style={{ width: "100%", height: "auto", display: "block" }} />
    </span>
  );
}
