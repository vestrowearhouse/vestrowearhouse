import ProfileClient from "./ProfileClient";

export default function ProfileLayout({ children }) {
  return (
    <>
      {children}
      <ProfileClient />
    </>
  );
}
