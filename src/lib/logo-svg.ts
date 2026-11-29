// โลโก้นกฮูกเป็นสตริง SVG สำหรับภาพที่ Next.js สร้างจากโค้ด (apple-icon, opengraph-image)
// ภาพพวกนี้อ่าน CSS token ไม่ได้ และตัววาดภาพ (ImageResponse) ไม่รู้จัก oklch() จึงใส่สีเป็น hex
// รูปต้องตรงกับ src/components/logo.tsx และ src/app/icon.svg — แก้ที่หนึ่งต้องแก้ทั้งสามที่
// hex แปลงจาก token โหมดสว่างใน globals.css: --ink, --status-now (primary), --year-3

export const BRAND = {
  ink: "#1c1b20",
  inkSoft: "#6a6874",
  primary: "#2c62c9",
  amber: "#b17000",
  canvas: "#ebeef4",
} as const;

export function logoSvg(): string {
  const { ink, primary, amber } = BRAND;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<path d="M13.5 42 C19 38 26 39 32 45 C38 39 45 38 50.5 42 C48 52 40 58 32 58 C24 58 16 52 13.5 42 Z" fill="${primary}"/>
<path d="M29 33 L32 37.5 L35 33 Z" fill="${amber}"/>
<g fill="none" stroke="${ink}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
<path d="M16 6 L23 16.5 Q32 12.5 41 16.5 L48 6 C53 20 54 32 51 42 C48 52 40 58 32 58 C24 58 16 52 13 42 C10 32 11 20 16 6 Z"/>
<path d="M13.5 42 C19 38 26 39 32 45 C38 39 45 38 50.5 42"/>
<circle cx="24.5" cy="26" r="5.75"/>
<circle cx="39.5" cy="26" r="5.75"/>
</g>
<circle cx="25.5" cy="26.5" r="2.5" fill="${ink}"/>
<circle cx="38.5" cy="26.5" r="2.5" fill="${ink}"/>
</svg>`;
}

export const logoDataUri = () => `data:image/svg+xml;utf8,${encodeURIComponent(logoSvg())}`;
