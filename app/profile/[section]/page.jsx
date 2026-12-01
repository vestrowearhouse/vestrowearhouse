import { redirect } from "next/navigation";
import ProfileClient from "../ProfileClient";

const ALLOWED_SECTIONS = new Set([
  "orders",
  "addresses",
  "wishlist",
  "reviews",
  "coupons",
  "notifications",
  "support",
  "settings",
  "cart",
]);

export default function ProfileSectionPage({ params }) {
  const section = typeof params?.section === "string" ? params.section.toLowerCase() : "";

  if (!ALLOWED_SECTIONS.has(section)) {
    redirect("/profile");
  }

  return <ProfileClient initialSection={section} />;
}
